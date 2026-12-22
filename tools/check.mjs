#!/usr/bin/env node
// Builds and tests every pack against the pinned engine release (engine.json),
// as an author outside the engine would: for each pack
//
//   1. its sources may import only the public packages' exported entry points
//      and its own files, and name no path outside the pack;
//   2. a native pack's library is built for this computer with CMake, and its
//      own tests run (live2d: the script side against the real plugin and a
//      mock Cubism Core, the Studio side);
//   3. a new project (`prismatix create`) takes the pack as its own extension:
//      `extension types`, committed generated files checked fresh, the pack's
//      tsconfig files type-checked, `extension pack --owner prisx`;
//   4. a second new project installs the package (`extension add`), takes
//      the pack's sample, or its test game when it has no sample (Story,
//      files, settings, journeys), and validates;
//   5. with the release's QA Player, the game is built and the sample's
//      journeys play (`prismatix test`); their screenshots are kept.
//
// The packages go to <output>/ with index.json (what installers read, see
// docs/studio.md), each pack's guide, README, manifests and screenshots
// under packs/<id>/, and SHA256SUMS.
//
//   node tools/check.mjs [id...] [--output dist] [--no-play] [--natives <dir>] [--keep]
//
//   --no-play          validate and pack only (no QA Player is downloaded)
//   --natives <dir>    a native pack's libraries for more platforms, as
//                      <dir>/<id>/<platform>/<files> (CI's release job); this
//                      computer's own is built unless --no-build is given
//   --signing-key <pem> signs native packages (PRISMATIX_EXTENSION_SIGNING_KEY
//                      too); without one they are signed with a throwaway key
//                      and index.json says so
import {spawnSync} from "node:child_process";
import {createHash} from "node:crypto";
import {cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {basename, dirname, join, relative, resolve, sep} from "node:path";

import {platform, prepareEngine} from "./lib/engine.mjs";
import {createProject, removeProject} from "./lib/project.mjs";
import {repository} from "./lib/paths.mjs";
import {owner, packs} from "./packs.mjs";

const args = process.argv.slice(2);
const option = (name) => {
  const index = args.indexOf(`--${name}`);
  if (index < 0) return undefined;
  const value = args[index + 1];
  args.splice(index, 2);
  return value;
};
const flag = (name) => {
  const index = args.indexOf(`--${name}`);
  if (index >= 0) args.splice(index, 1);
  return index >= 0;
};
const output = resolve(option("output") ?? join(repository, "dist"));
const nativesOption = option("natives");
const natives = nativesOption === undefined ? undefined : resolve(nativesOption);
const signingKeyOption = option("signing-key") ?? process.env.PRISMATIX_EXTENSION_SIGNING_KEY;
const play = !flag("no-play");
const build = !flag("no-build");
const keep = flag("keep");
const update = flag("update");
const unknown = args.filter((value) => value.startsWith("--"));
if (unknown.length > 0) throw new Error(`unknown option ${unknown.join(", ")}`);
const unknownPacks = args.filter((id) => !packs.some((pack) => pack.id === id));
if (unknownPacks.length > 0) throw new Error(`unknown pack: ${unknownPacks.join(", ")}`);
const selected = args.length > 0 ? packs.filter((pack) => args.includes(pack.id)) : packs;

const log = (message) => process.stderr.write(`${message}\n`);
const sha256 = (path) => createHash("sha256").update(readFileSync(path)).digest("hex");
const readJson = (path) => JSON.parse(readFileSync(path, "utf8").replace(/^\uFEFF/u, ""));
const writeJson = (path, value) => writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`);

const engine = await prepareEngine({qa: play, log});
log(`engine ${engine.version} (${engine.platform}) from ${engine.source}`);

/** The game a pack is played in: its sample, or a test game that is never packed or shown. */
const gameFolder = (pack) => join(repository, pack.sample ?? pack.testGame);

/** The import specifiers a pack may use: each public package's exported entry points. */
function publicEntryPoints() {
  const allowed = new Set();
  for (const manifest of Object.values(engine.manifests))
    for (const key of Object.keys(manifest.exports ?? {}))
      if (key !== "./package.json") allowed.add(key === "." ? manifest.name : `${manifest.name}/${key.slice(2)}`);
  return allowed;
}

/**
 * What would stop the pack building from its own folder: an import of
 * anything but a public entry point or a file of the pack, or a relative path
 * (in a source or a manifest) that leaves the pack.
 */
function isolationProblems(pack, allowed) {
  const source = join(repository, pack.source);
  const sampleRoot = gameFolder(pack);
  const problems = [];
  const inside = (root, from, path) => {
    const target = resolve(dirname(from), path);
    return target === root || target.startsWith(`${root}${sep}`);
  };
  const visit = (root, folder, tests) => {
    for (const entry of readdirSync(folder, {withFileTypes: true})) {
      const path = join(folder, entry.name);
      const shown = relative(repository, path).split(sep).join("/");
      if (entry.isDirectory()) {
        if (!["node_modules", ".engine", "dist"].includes(entry.name) && !(root === source && pack.exclude.includes(entry.name)))
          visit(root, path, tests || entry.name === "tests" || entry.name === "test");
        continue;
      }
      if (!/\.(?:[cm]?[jt]sx?|json|pxextension)$/u.test(entry.name) || entry.name.endsWith(".d.ts")) continue;
      if (root === source && pack.exclude.includes(entry.name)) continue;
      const text = readFileSync(path, "utf8");
      if (/\.(?:[cm]?[jt]sx?)$/u.test(entry.name)) {
        for (const match of text.matchAll(/(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s+|\brequire\s*\(\s*)["']([^"']+)["']/gu)) {
          const specifier = match[1];
          if (specifier.startsWith(".")) {
            if (!inside(root, path, specifier)) problems.push(`${shown}: imports ${specifier}, outside the pack`);
          } else if (specifier.startsWith("node:")) {
            if (!tests) problems.push(`${shown}: imports ${specifier}; the game side runs in the sandbox`);
          } else if (!allowed.has(specifier))
            problems.push(`${shown}: imports ${specifier}, not an entry point of a public package`);
        }
      }
      for (const match of text.matchAll(/["'`]((?:\.\.\/)+[^"'`\s]*|[A-Za-z]:[\\/][^"'`\s]*|\/(?:Users|home|tmp)\/[^"'`\s]*)["'`]/gu))
        if (/^[A-Za-z]:|^\//u.test(match[1]) || !inside(root, path, match[1]))
          problems.push(`${shown}: names ${match[1]}, outside the pack`);
    }
  };
  visit(source, source, false);
  if (existsSync(sampleRoot)) visit(sampleRoot, sampleRoot, true);
  return problems;
}

function run(command, commandArgs, options = {}) {
  const result = spawnSync(command, commandArgs, {encoding: "utf8", windowsHide: true, maxBuffer: 64 * 1024 * 1024, ...options});
  if (result.status !== 0)
    throw new Error(`${command} ${commandArgs.join(" ")} exited with ${result.status ?? result.signal}\n${result.stdout ?? ""}\n${result.stderr ?? ""}`);
  return result;
}

/** Copies a pack's folder, leaving out what is not part of the package and native libraries not asked for. */
function copyPack(pack, target, platforms) {
  const source = join(repository, pack.source);
  cpSync(source, target, {recursive: true, filter: (path) => {
    const parts = relative(source, path).split(sep);
    if (parts[0] === "") return true;
    if (["node_modules", ".engine"].includes(parts[0])) return false;
    return !pack.exclude.includes(parts[0]);
  }});
  if (!pack.native) return;
  for (const target_platform of platforms) {
    const library = nativeLibraryFolder(pack, target_platform);
    if (library === undefined) throw new Error(`no ${target_platform} library for ${pack.id}`);
    cpSync(library, join(target, "native", target_platform), {recursive: true});
  }
}

/** Where a native pack's library for `target` is: --natives, else this computer's build. */
function nativeLibraryFolder(pack, target) {
  const given = natives && join(natives, pack.id, target);
  if (given && existsSync(given)) return given;
  const built = join(repository, pack.source, "native", target);
  return existsSync(built) ? built : undefined;
}

const nativePlatforms = (pack) => {
  const manifest = readJson(join(repository, pack.source, `${pack.id}.pxextension`));
  return (manifest.platforms ?? []).filter((target) => nativeLibraryFolder(pack, target) !== undefined);
};

/** Merges a sample's prismatix.json settings into the game's, as its guide tells an author to. */
function mergeSettings(gameManifestPath, patch) {
  const merged = readJson(gameManifestPath);
  for (const [key, value] of Object.entries(patch)) {
    if (Array.isArray(value)) merged[key] = [...new Set([...(merged[key] ?? []), ...value])];
    else if (value !== null && typeof value === "object") merged[key] = {...merged[key] ?? {}, ...value};
    else merged[key] = value;
  }
  writeJson(gameManifestPath, merged);
}

const lastJson = (stdout) => JSON.parse(stdout.trim().split("\n").at(-1));

mkdirSync(output, {recursive: true});
// What an earlier run wrote there goes, so the folder holds exactly this run's packs.
for (const name of readdirSync(output))
  if (name.endsWith(".pxext") || ["index.json", "SHA256SUMS", "packs"].includes(name))
    rmSync(join(output, name), {recursive: true, force: true});
const packed = join(output, ".packages");
rmSync(packed, {recursive: true, force: true});
mkdirSync(packed, {recursive: true});
const frames = join(repository, "out", "frames");
const work = mkdtempSync(join(tmpdir(), "prismatix-extensions-"));
let throwawayKey;
const results = [];
const failures = [];

const blocked = selected.flatMap((pack) => isolationProblems(pack, publicEntryPoints()));
if (blocked.length > 0) throw new Error(`packs that would not build from their own folder:\n  ${blocked.join("\n  ")}`);

for (const pack of selected) {
  const started = Date.now();
  const manifest = readJson(join(repository, pack.source, `${pack.id}.pxextension`));
  const result = {id: `${owner}/${pack.id}`, version: manifest.version, platform: engine.platform, checks: []};
  const projects = [];
  try {
    // Native: the ABI header it builds with is the pinned engine's.
    if (pack.header !== undefined) {
      if (!existsSync(engine.pluginHeader)) throw new Error(`@prisx/prismatix-cli ${engine.version} ships no ${engine.pluginHeader}`);
      const normalize = (path) => readFileSync(path, "utf8").replaceAll("\r\n", "\n");
      if (normalize(join(repository, pack.header)) !== normalize(engine.pluginHeader))
        throw new Error(`${pack.header} differs from the PxPluginAbi.h of @prisx/prismatix-cli ${engine.version}; copy it over`);
      result.checks.push("native ABI header");
    }
    // Native: build this computer's library (and the mock Core) and run the pack's own tests.
    let nativeBuild;
    if (pack.native && build) {
      nativeBuild = join(work, `${pack.id}-native`);
      log(`${pack.id}: building the native library and running its tests`);
      run(process.execPath, [join(repository, pack.native.test), "--keep", nativeBuild], {stdio: ["ignore", "inherit", "inherit"]});
      result.checks.push("native build and tests");
    }
    const platforms = pack.native ? nativePlatforms(pack) : [];
    if (pack.native && !platforms.includes(platform) && play)
      throw new Error(`${pack.id} has no library for ${platform}: build it, or pass --no-play`);

    // 3. The pack as a project's own extension: types, generated files, type-check, pack.
    const authoring = createProject(engine, join(work, `${pack.id}-authoring`), `${pack.id} authoring`);
    projects.push(authoring.root);
    const folder = join(authoring.root, "Content", "Extensions", pack.id);
    copyPack(pack, folder, platforms);
    const projectFile = join(authoring.root, "prismatix.json");
    const project = readJson(projectFile);
    project.extensions = [...project.extensions ?? [], `Content/Extensions/${pack.id}/${pack.id}.pxextension`];
    writeJson(projectFile, project);
    authoring.run(["extension", "types", pack.id]);
    if (existsSync(join(folder, "studio.ts"))) authoring.run(["extension", "build", pack.id]);
    const stale = [];
    for (const generated of ["prismatix-extension.d.ts", "dist/studio.js"]) {
      const committed = join(repository, pack.source, generated);
      if (!existsSync(committed)) continue;
      const fresh = readFileSync(join(folder, generated), "utf8").replaceAll("\r\n", "\n");
      if (readFileSync(committed, "utf8").replaceAll("\r\n", "\n") === fresh) continue;
      if (update) writeFileSync(committed, fresh);
      else stale.push(relative(repository, committed).split(sep).join("/"));
    }
    if (stale.length > 0) throw new Error(`out of date with engine ${engine.version}: ${stale.join(", ")}; run node tools/check.mjs ${pack.id} --update`);
    const tsc = join(authoring.root, "node_modules", "typescript-compiler", "bin", "tsc");
    for (const config of readdirSync(folder).filter((name) => /^tsconfig(?:\.[a-z]+)?\.json$/u.test(name)))
      run(process.execPath, [tsc, "-p", join(folder, config)], {cwd: folder});
    result.checks.push("types and type-check");
    const packArgs = ["extension", "pack", pack.id, "--owner", owner, "--output", packed, "--json"];
    if (pack.native) {
      let key = signingKeyOption && resolve(signingKeyOption);
      if (!key) {
        throwawayKey ??= join(work, "throwaway-signing-key.pem");
        if (!existsSync(throwawayKey)) authoring.run(["extension", "keygen", throwawayKey]);
        key = throwawayKey;
      }
      packArgs.push("--signing-key", key);
      result.signature = signingKeyOption ? "release" : "throwaway";
    } else result.signature = "none";
    const before = new Set(readdirSync(packed));
    const packResult = lastJson(authoring.run(packArgs).stdout);
    const file = packResult.file ?? packResult.path ?? join(packed, `${owner}-${pack.id}-${manifest.version}.pxext`);
    result.file = basename(file);
    result.platformFiles = readdirSync(packed).filter((name) => !before.has(name) && name !== basename(file) && name.endsWith(".pxext"));
    result.checks.push("pack");

    // 4. Install the package into a new game with the pack's sample, and validate.
    const game = createProject(engine, join(work, `${pack.id}-game`), `${pack.id} sample`);
    projects.push(game.root);
    game.run(["extension", "inspect", file, "--json"]);
    game.run(["extension", "add", file, "--yes", "--json", ...(pack.native ? ["--allow-native", "--platform", platform] : [])]);
    if (pack.native) game.run(["extension", "verify"]);
    const gameManifestPath = join(game.root, "prismatix.json");
    const gameManifest = readJson(gameManifestPath);
    // The sample plays in zh-TW, ja and en: the screens' words change with the language.
    gameManifest.supportedLocales = ["zh-TW", "ja", "en"];
    writeJson(gameManifestPath, gameManifest);
    const base = readJson(join(game.root, "Content", "Localization", "zh-TW.json"));
    for (const locale of ["ja", "en"])
      writeJson(join(game.root, "Content", "Localization", `${locale}.json`), {...base, locale, fontChain: []});
    game.run(["add", "fonts", "--project", "."]);
    const sample = gameFolder(pack);
    for (const entry of readdirSync(sample, {withFileTypes: true}))
      if (entry.isDirectory()) cpSync(join(sample, entry.name), join(game.root, entry.name), {recursive: true, force: true});
    const scene = readdirSync(join(sample, "Story")).find((name) => name.endsWith(".pxstory"));
    if (scene !== undefined) {
      // The sample's scene is the Story the game starts with.
      const text = readFileSync(join(game.root, "Story", scene), "utf8");
      rmSync(join(game.root, "Story", scene));
      rmSync(join(game.root, "Story", "main.pxstory.pxids.json"), {force: true});
      writeFileSync(join(game.root, "Story", "main.pxstory"), text);
    }
    const indexPath = join(game.root, "Story", "story.pxindex");
    if (!existsSync(indexPath))
      writeJson(indexPath, {format: "PrismatiXStoryIndex", schemaRevision: 1, id: gameManifest.id ?? "sample",
        entryScene: "main", chapters: [{id: "main", title: "Main", scenes: ["main"]}],
        scenes: [{id: "main", sources: {"zh-TW": "Story/main.pxstory"}}]});
    const index = readJson(indexPath);
    for (const entry of index.scenes ?? []) {
      const source = entry.sources?.["zh-TW"] ?? Object.values(entry.sources ?? {})[0];
      entry.sources = {...entry.sources, ja: entry.sources?.ja ?? source, en: entry.sources?.en ?? source};
    }
    writeJson(indexPath, index);
    if (existsSync(join(sample, "prismatix.json"))) mergeSettings(gameManifestPath, readJson(join(sample, "prismatix.json")));
    if (pack.native && nativeBuild !== undefined) {
      const coreName = pack.native.userFiles[platform];
      const releaseFolder = existsSync(join(nativeBuild, "Release")) ? join(nativeBuild, "Release") : nativeBuild;
      const mock = readdirSync(releaseFolder).find((name) => pack.native.mock.test(name));
      if (coreName === undefined || mock === undefined) throw new Error(`no mock Core for ${platform} in ${releaseFolder}`);
      const userFiles = join(game.root, "NativeUserFiles", pack.id, platform);
      mkdirSync(userFiles, {recursive: true});
      cpSync(join(releaseFolder, mock), join(userFiles, coreName));
    }
    game.run(["ids", ".", "--write", "--json"]);
    const validated = game.run(["validate", ".", "--json", ...(pack.native ? ["--target", "desktop", "--platform", platform] : [])],
      {allowFailure: true});
    if (validated.status !== 0) throw new Error(`validate failed:\n${validated.stdout}\n${validated.stderr}`);
    result.checks.push("install and validate");

    // 5. Build with the QA Player and play the sample's journeys.
    if (play) {
      const qa = join(work, `${pack.id}-qa`);
      // The game's own Packager (its installed native package), as an author's build uses; only the Player is the QA one.
      game.run(["build", ".", "--player", engine.player, "--output", qa, "--no-transcode"]);
      const shots = join(frames, pack.id);
      rmSync(shots, {recursive: true, force: true});
      mkdirSync(shots, {recursive: true});
      const tested = game.run(["test", "--project", ".", "--package", qa, "--output", shots, "--json"], {allowFailure: true});
      let report;
      try {
        report = JSON.parse(tested.stdout);
      } catch {
        report = {ok: false, stdout: tested.stdout};
      }
      writeJson(join(shots, "journeys.json"), report);
      if (tested.status !== 0 || report.ok !== true) throw new Error(`the journeys failed:\n${tested.stdout}\n${tested.stderr}`);
      result.journeys = true;
      result.checks.push("journeys");
    }
    result.ok = true;
  } catch (error) {
    result.ok = false;
    result.error = String(error?.stack ?? error);
    failures.push(pack.id);
    log(`${pack.id}: FAILED\n${result.error}`);
  } finally {
    if (!keep) for (const folder of projects) removeProject(folder);
    result.seconds = Math.round((Date.now() - started) / 1000);
    results.push(result);
    log(`${pack.id}: ${result.ok ? "ok" : "failed"} (${result.checks.join(", ")}) in ${result.seconds} s`);
  }
}
if (!keep) removeProject(work);

// The release folder: packages, index.json, each pack's guide, manifests and screenshots, SHA256SUMS.
const commit = spawnSync("git", ["rev-parse", "HEAD"], {cwd: repository, encoding: "utf8"}).stdout.trim();
const dirty = spawnSync("git", ["status", "--porcelain"], {cwd: repository, encoding: "utf8"}).stdout.trim() !== "";
const entries = [];
for (const result of results.filter((item) => item.ok)) {
  const pack = packs.find((item) => `${owner}/${item.id}` === result.id);
  const source = join(repository, pack.source);
  const manifest = readJson(join(source, `${pack.id}.pxextension`));
  const metadata = readJson(join(source, "pxext.json"));
  const folder = join(output, "packs", pack.id);
  rmSync(folder, {recursive: true, force: true});
  mkdirSync(folder, {recursive: true});
  const copy = (from, to) => {
    if (!existsSync(from)) return undefined;
    mkdirSync(dirname(join(folder, to)), {recursive: true});
    cpSync(from, join(folder, to));
    return `packs/${pack.id}/${to}`;
  };
  const guide = copy(join(repository, pack.guide), "guide.md");
  const readme = copy(join(source, "README.md"), "README.md");
  const manifestPath = copy(join(source, `${pack.id}.pxextension`), `${pack.id}.pxextension`);
  copy(join(source, "pxext.json"), "pxext.json");
  const screenshots = (metadata.screenshots ?? []).map((path) => copy(join(source, path), path)).filter(Boolean);
  const describe = (name) => {
    const path = join(packed, name);
    cpSync(path, join(output, name));
    return {file: name, size: statSync(path).size, sha256: sha256(path)};
  };
  const main = describe(result.file);
  const platformFiles = result.platformFiles.map((name) => ({platform: /-((?:win32|linux|darwin|android)-[a-z0-9]+)\.pxext$/u.exec(name)?.[1] ?? null,
    ...describe(name)}));
  entries.push({
    id: result.id, name: pack.id, version: manifest.version,
    apiVersion: manifest.apiVersion ?? null, requiredEngineVersion: manifest.requiredEngineVersion ?? null,
    displayName: metadata.displayName, displayNames: metadata.displayNames, description: metadata.description,
    descriptions: metadata.descriptions, license: metadata.license, author: metadata.author,
    homepage: metadata.homepage, repository: metadata.repository, keywords: metadata.keywords ?? [],
    capabilities: manifest.capabilities ?? [], native: manifest.native !== undefined,
    platforms: manifest.native === undefined ? null : manifest.platforms ?? [],
    commands: (manifest.commands ?? []).map((command) => ({id: command.id, displayName: command.displayName,
      labels: command.labels, descriptions: command.descriptions})),
    routes: Object.keys(manifest.ui?.routes ?? {}),
    ...main, platformFiles, signature: result.signature,
    screenshots, guide: guide ?? null, readme: readme ?? null, manifest: manifestPath,
    tested: {platform: result.platform, validated: true, journeys: result.journeys === true},
  });
}
const indexDocument = {
  format: "PrismatiXExtensionPackIndex", formatVersion: 1,
  repository: "https://github.com/PrisX/prismatix-extensions", commit, dirty, builtAt: new Date().toISOString(),
  engine: {version: engine.version, tag: engine.tag, repository: `https://github.com/${engine.repository}`},
  packs: entries,
};
if (entries.length > 0) {
  writeJson(join(output, "index.json"), indexDocument);
  const files = [...entries.flatMap((entry) => [entry.file, ...entry.platformFiles.map((item) => item.file)]), "index.json"];
  writeFileSync(join(output, "SHA256SUMS"), `${files.map((name) => `${sha256(join(output, name))}  ${name}`).join("\n")}\n`);
}
rmSync(packed, {recursive: true, force: true});
process.stdout.write(`${JSON.stringify({ok: failures.length === 0, engine: {version: engine.version, source: engine.source},
  output, packs: results}, null, 2)}\n`);
process.exit(failures.length === 0 ? 0 : 1);

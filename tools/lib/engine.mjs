// The PrismatiX engine the packs are built and tested against, obtained the
// way any extension author gets it: the files of a GitHub Release of
// PrisX/PrismatiXEngine (engine.json pins which), checked against that
// release's SHA256SUMS, whose own SHA-256 engine.json records. Nothing comes
// from an engine checkout.
//
// Downloads go to .engine/downloads/<version>/ and are reused. The tools
// (@prisx/prismatix-cli and what it needs, from those tarballs) are
// installed into .engine/<version>/tools/ with npm, and the QA Player is
// unpacked beside a copy of this platform's runtime in
// .engine/<version>/qa-runtime/.
//
// PRISMATIX_ENGINE_ASSETS=<folder> takes the files from a folder instead of
// the release (the same names, with their SHA256SUMS), for testing an engine
// that is not released yet; the summary says so.
import {spawnSync} from "node:child_process";
import {createHash} from "node:crypto";
import {cpSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, renameSync, rmdirSync, rmSync, unlinkSync,
  writeFileSync} from "node:fs";
import {join, resolve} from "node:path";

import {repository} from "./paths.mjs";

export const platform = `${process.platform}-${process.arch}`;
const exe = process.platform === "win32" ? ".exe" : "";
// Windows' own tar reads C:\ paths; Git's tar would take C: for a host.
const tar = process.platform === "win32" ? join(process.env.SystemRoot ?? "C:\\Windows", "System32", "tar.exe") : "tar";

export function pinnedEngine() {
  return JSON.parse(readFileSync(join(repository, "engine.json"), "utf8"));
}

const sha256 = (path) => createHash("sha256").update(readFileSync(path)).digest("hex");

async function download(url, target) {
  const response = await fetch(url, {redirect: "follow"});
  if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
  const partial = `${target}.partial`;
  writeFileSync(partial, Buffer.from(await response.arrayBuffer()));
  renameSync(partial, target);
}

function run(command, args, options = {}) {
  const result = spawnSync(command, args, {encoding: "utf8", windowsHide: true, maxBuffer: 64 * 1024 * 1024,
    shell: process.platform === "win32" && command === "npm", ...options});
  if (result.status !== 0)
    throw new Error(`${command} ${args.join(" ")} exited with ${result.status ?? result.signal}\n${result.stdout ?? ""}\n${result.stderr ?? ""}`);
  return result;
}

/**
 * Makes sure the pinned engine's files are here and installed; returns where
 * everything is. `qa: false` skips the QA Player (validate and pack only).
 */
export async function prepareEngine({qa = true, log = () => {}} = {}) {
  const pin = pinnedEngine();
  const version = pin.version;
  const local = process.env.PRISMATIX_ENGINE_ASSETS ? resolve(process.env.PRISMATIX_ENGINE_ASSETS) : undefined;
  const downloads = local ?? join(repository, ".engine", "downloads", version);
  mkdirSync(downloads, {recursive: true});
  const base = `https://github.com/${pin.repository}/releases/download/${pin.tag}/`;

  const sumsPath = join(downloads, "SHA256SUMS");
  if (!existsSync(sumsPath)) {
    if (local) throw new Error(`${local} has no SHA256SUMS`);
    log(`downloading ${base}SHA256SUMS`);
    await download(`${base}SHA256SUMS`, sumsPath);
  }
  if (!local && sha256(sumsPath) !== pin.sha256sums) {
    rmSync(sumsPath, {force: true});
    throw new Error(`SHA256SUMS of ${pin.tag} is not the one engine.json pins (${pin.sha256sums}); the release changed`);
  }
  const sums = new Map(readFileSync(sumsPath, "utf8").split(/\r?\n/u).map((line) => line.trim().split(/\s+\*?/u))
    .filter((parts) => parts.length === 2).map(([hash, name]) => [name, hash.toLowerCase()]));

  const fetchAsset = async (name) => {
    const expected = sums.get(name);
    if (expected === undefined) throw new Error(`${pin.tag} has no ${name} (not in its SHA256SUMS)`);
    const path = join(downloads, name);
    if (existsSync(path) && sha256(path) === expected) return path;
    if (local) throw new Error(`${path} is missing or does not match SHA256SUMS`);
    log(`downloading ${base}${name}`);
    await download(`${base}${name}`, path);
    if (sha256(path) !== expected) {
      rmSync(path, {force: true});
      throw new Error(`${name} does not match the release's SHA256SUMS`);
    }
    return path;
  };

  const tarballs = {};
  for (const name of ["cli", "authoring-sdk", "runtime", `native-${platform}`])
    tarballs[name] = await fetchAsset(`prisx-prismatix-${name}-${version}.tgz`);
  const qaArchive = qa ? await fetchAsset(`prismatix-qa-player-${version}-${platform}.tar.gz`) : undefined;

  // The tools: the CLI and what it needs, installed from the tarballs.
  const root = join(repository, ".engine", version);
  const tools = join(root, "tools");
  const stamp = join(tools, ".installed");
  const wanted = JSON.stringify(Object.fromEntries(Object.entries(tarballs).map(([name, path]) => [name, sha256(path)])));
  if (!existsSync(stamp) || readFileSync(stamp, "utf8") !== wanted) {
    log(`installing @prisx/prismatix-cli ${version} into ${tools}`);
    removeInstall(tools);
    mkdirSync(tools, {recursive: true});
    writeFileSync(join(tools, "package.json"), `${JSON.stringify({name: "prismatix-engine-tools", private: true,
      dependencies: Object.fromEntries(Object.entries(tarballs).map(([name, path]) =>
        [`@prisx/prismatix-${name}`, `file:${path.split("\\").join("/")}`]))}, null, 2)}\n`);
    run("npm", ["install", "--no-audit", "--no-fund", "--loglevel", "error"], {cwd: tools});
    writeFileSync(stamp, wanted);
  }
  const nativeRoot = join(tools, "node_modules", "@prisx", `prismatix-native-${platform}`);
  const cli = join(tools, "node_modules", "@prisx", "prismatix-cli", "dist", "src", "cli.js");

  // The QA Player beside a copy of the runtime it was built with.
  let qaRuntime;
  if (qaArchive !== undefined) {
    qaRuntime = join(root, "qa-runtime");
    const qaStamp = join(qaRuntime, ".installed");
    const qaWanted = `${sha256(qaArchive)} ${sha256(tarballs[`native-${platform}`])}`;
    if (!existsSync(qaStamp) || readFileSync(qaStamp, "utf8") !== qaWanted) {
      rmSync(qaRuntime, {recursive: true, force: true});
      for (const folder of ["bin", "lib", "share"])
        if (existsSync(join(nativeRoot, folder))) cpSync(join(nativeRoot, folder), join(qaRuntime, folder), {recursive: true});
      run(tar, ["-xzf", qaArchive, "-C", qaRuntime]);
      writeFileSync(qaStamp, qaWanted);
    }
  }
  const packageJson = (name) => JSON.parse(readFileSync(join(tools, "node_modules", "@prisx", `prismatix-${name}`, "package.json"), "utf8"));
  return {
    version, tag: pin.tag, repository: pin.repository, source: local ? `local folder ${local}` : `${base}`,
    packages: downloads, tools, cli, platform,
    player: qaRuntime && join(qaRuntime, "bin", `PrismatiXPlayerQA${exe}`),
    packager: join(qaRuntime ?? nativeRoot, "bin", `PrismatiXPackager${exe}`),
    manifests: {cli: packageJson("cli"), "authoring-sdk": packageJson("authoring-sdk"), runtime: packageJson("runtime")},
    pluginHeader: join(tools, "node_modules", "@prisx", "prismatix-cli", "templates", "extension", "native", "PxPluginAbi.h"),
  };
}

/**
 * Removes an npm install made here. Its node_modules hold copies unpacked from
 * tarballs; a link there (a junction into some checkout) is unlinked first and
 * never followed, so removing the install can never reach what it points at.
 */
export function removeInstall(folder) {
  if (!existsSync(folder)) return;
  unlinkLinks(join(folder, "node_modules"));
  rmSync(folder, {recursive: true, force: true, maxRetries: 10, retryDelay: 100});
}

function unlinkLinks(folder) {
  let entries;
  try {
    entries = readdirSync(folder, {withFileTypes: true});
  } catch {
    return;
  }
  for (const entry of entries) {
    const path = join(folder, entry.name);
    const stat = lstatSync(path);
    if (stat.isSymbolicLink()) {
      try {
        unlinkSync(path);
      } catch {
        rmdirSync(path);
      }
    } else if (stat.isDirectory() && (entry.name.startsWith("@") || entry.name === "node_modules" || folder.endsWith("node_modules")))
      unlinkLinks(path);
  }
}

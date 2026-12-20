// Scratch PrismatiX projects made the way an author makes one: `prismatix
// create` from the pinned engine's CLI, whose tools it installs from that
// release's tarballs (PRISMATIX_PACKAGES), then the project's own CLI for
// everything after.
import {spawnSync} from "node:child_process";
import {join} from "node:path";

import {removeInstall} from "./engine.mjs";

/** Runs a CLI (`cli.js`) in `cwd`; throws with its output unless `allowFailure`. */
export function runCli(cli, cwd, args, {allowFailure = false, env = {}} = {}) {
  const result = spawnSync(process.execPath, [cli, ...args], {cwd, encoding: "utf8", windowsHide: true,
    maxBuffer: 64 * 1024 * 1024, env: {...process.env, ...env}});
  if (result.status !== 0 && !allowFailure)
    throw new Error(`prismatix ${args.join(" ")} exited with ${result.status ?? result.signal}\n${result.stdout}\n${result.stderr}`);
  return result;
}

/** A new project in `folder` (default template: the Starter's story, character and backgrounds). */
export function createProject(engine, folder, name) {
  runCli(engine.cli, join(folder, ".."), ["create", folder, "--name", name, "--package-manager", "npm", "--json"],
    {env: {PRISMATIX_PACKAGES: engine.packages}});
  const cli = join(folder, "node_modules", "@prisx", "prismatix-cli", "dist", "src", "cli.js");
  return {root: folder, cli, run: (args, options) => runCli(cli, folder, args, options)};
}

/** Deletes a scratch project; links in its node_modules are unlinked, never followed. */
export function removeProject(folder) {
  removeInstall(folder);
}

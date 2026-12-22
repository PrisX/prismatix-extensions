# Official packs for PrismatiX Studio

Where the Studio takes the official extension packs from, now that they are
not in the engine repository. Until now the Studio read them from an engine
checkout: `extensions/official/<name>/` and `docs/official/<name>.md`, packed
by the engine's `scripts/official-extensions.mjs` (the bridge's
`methods-official.ts` and `scripts/bundle-engine.mjs --official`). None of
those exist in the engine any more (engine commit `cc0b1fe5` and later,
release 0.1.0-rc.3 and later). The engine's releases no longer carry
`.pxext` files either.

## The release folder

This repository makes one folder that holds everything the Studio needs:

```sh
node tools/check.mjs            # every pack, built and tested; writes dist/
node tools/check.mjs --no-play  # validate and pack only, no QA Player
```

CI uploads the same folder, built with every platform's Live2D plugin, as
the workflow artifact **`official-packs`** of the "Packs" workflow
(`.github/workflows/ci.yml`, job "release folder").

```
dist/
  index.json                                   what is in the folder (below)
  SHA256SUMS                                   every .pxext and index.json
  prisx-map-select-1.1.0.pxext
  prisx-tips-1.1.0.pxext
  prisx-phone-1.1.0.pxext
  prisx-live2d-cubism-0.5.1.pxext              main package
  prisx-live2d-cubism-0.5.1-native-<platform>.pxext   one per platform built
  packs/<name>/guide.md                        the pack's guide (Markdown)
  packs/<name>/README.md                       its short README
  packs/<name>/<name>.pxextension              its manifest (commands, routes, strings)
  packs/<name>/pxext.json                      its package metadata
  packs/<name>/screenshots/*.jpg               the pictures pxext.json lists
```

Every path in `index.json` is relative to the folder. The `.pxext` files are
what `prismatix extension add <file>` installs (add `--allow-native` for
Live2D; its native packages must sit beside the main file).

## index.json

```jsonc
{
  "format": "PrismatiXExtensionPackIndex",
  "formatVersion": 1,
  "repository": "https://github.com/PrisX/prismatix-extensions",
  "commit": "<git commit the folder was built from>",
  "dirty": false,                        // true: built from uncommitted changes
  "builtAt": "2026-12-20T12:00:00.000Z",
  "engine": {                            // the engine release the packs were tested against
    "version": "0.1.0-rc.7",
    "tag": "v0.1.0-rc.7",
    "repository": "https://github.com/PrisX/PrismatiXEngine"
  },
  "packs": [
    {
      "id": "prisx/map-select",          // package id, as `extension add` records it
      "name": "map-select",              // the extension id and folder name
      "version": "1.1.0",
      "apiVersion": "0.1",               // the extension API line it is written for
      "requiredEngineVersion": ">=0.1.0 <0.2.0",
      "displayName": "Map select",
      "displayNames": {"zh-TW": "…", "zh-CN": "…", "ja": "…", "en": "…"},
      "description": "…",
      "descriptions": {"zh-TW": "…", "zh-CN": "…", "ja": "…", "en": "…"},
      "license": "MIT",
      "author": {"name": "PrisX", "url": "https://github.com/PrisX/prismatix-extensions"},
      "homepage": "https://github.com/PrisX/prismatix-extensions/blob/main/map-select/guide.md",
      "repository": "https://github.com/PrisX/prismatix-extensions",
      "keywords": ["official", "map", "choice", "hotspot"],
      "capabilities": ["runtime", "ui", "persistence"],
      "native": false,
      "platforms": null,                 // native packs: the platforms the manifest supports
      "commands": [{"id": "map.open", "displayName": "…", "labels": {…}, "descriptions": {…}}],
      "routes": ["map"],                 // screens it brings (manifest ui.routes)
      "file": "prisx-map-select-1.1.0.pxext",
      "size": 123456,
      "sha256": "…",
      "platformFiles": [],               // native packs: [{"platform": "win32-x64", "file", "size", "sha256"}]
      "signature": "none",               // "none" | "throwaway" | "release" (native packages only are signed)
      "screenshots": ["packs/map-select/screenshots/map.jpg", "packs/map-select/screenshots/map-focus.jpg"],
      "guide": "packs/map-select/guide.md",
      "readme": "packs/map-select/README.md",
      "manifest": "packs/map-select/map-select.pxextension",
      "tested": {"platform": "win32-x64", "validated": true, "journeys": true}
    }
  ]
}
```

`displayNames` and `descriptions` always have zh-TW, zh-CN, ja and en.
`signature` is `"throwaway"` for a native pack packed without the
maintainers' key (local runs and CI): such a package installs, but its
signature proves nothing, so an installer that ships to users should take
packs signed `"release"`. `tested.journeys` is false when the folder was
made with `--no-play` (CI's release job packs every platform with
`--no-play` after the per-platform jobs played the journeys).

## What the Studio should change

- **Development runs** (`methods-official.ts`, "an engine checkout"): read
  `index.json` from a release folder instead of `extensions/official/` and
  `docs/official/`. A sensible lookup: `PRISMATIX_OFFICIAL_PACKS=<folder>`,
  else a sibling checkout `../prismatix-extensions/dist/`. Each list entry
  maps directly: `OfficialPack.name` = `name`, `id` = `id`, `version`,
  `displayName(s)`, `description(s)`, `license`, `homepage`, `commands`,
  `routes`, `capabilities`; `screenshots` and `guide` are paths in the
  folder; `preview` is the first screenshot (`screenshots` is empty for a
  pack without pictures, as Live2D: show a neutral placeholder); `file` is the `.pxext` in the
  folder (no packing on first use any more).
- **Installer bundling** (`scripts/bundle-engine.mjs --official <engine
  checkout>`): take `--official <release folder>` (the `official-packs`
  artifact, unzipped, or a local `dist/`) instead. Check every file against
  its `SHA256SUMS` and `index.json`, check that `engine.version` is the
  engine the installer carries (or at least the same `requiredEngineVersion`
  line), then copy the folder as `engine/official/` unchanged. The bundled
  Studio then reads `engine/official/index.json` exactly as a development
  run reads the folder, so both paths share one reader.
- Live2D (`prisx/live2d-cubism`, formerly `owenliu0924/live2d-cubism`) is
  now one of the official packs: native (`native: true`, install needs
  `--allow-native`, and the main file's `platformFiles` beside it), with a
  Studio side (model inspector, "Add Live2D model"). Its Studio providers are
  named `prisx/live2d-cubism:<id>`.

Nothing is published to the extension registry from here; the registry
(`prismatix extension publish`) stays the maintainers' step.

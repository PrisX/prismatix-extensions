// The packs this repository builds. Each is an ordinary extension folder
// (`source`, holding <id>.pxextension and pxext.json) with a sample game
// (`sample`: Story, Content or Assets, tests/journeys, and optional
// prismatix.json settings to merge into the game) and a guide. `exclude`
// lists what in `source` is not part of the package. A pack that brings no
// sample names a `testGame` instead: the same kind of folder, for the checks
// only, never packed and never shown. A native pack also names its CMake
// project, built for this computer before it is packed.
export const owner = "prisx";

export const packs = [
  {id: "map-select", source: "map-select", sample: "map-select/sample", guide: "map-select/guide.md",
    exclude: ["sample", "guide.md"]},
  {id: "tips", source: "tips", sample: "tips/sample", guide: "tips/guide.md", exclude: ["sample", "guide.md"]},
  {id: "phone", source: "phone", sample: "phone/sample", guide: "phone/guide.md", exclude: ["sample", "guide.md"]},
  {id: "live2d-cubism", source: "live2d/extension", testGame: "live2d/test/game", guide: "live2d/docs/guide.md",
    exclude: ["test", "native", "node_modules"],
    // The copy of the engine's native ABI header the plugin builds with; must equal the pinned CLI's.
    header: "live2d/native/vendor/Engine/Native/PxPluginAbi.h",
    native: {
      cmake: "live2d/native",
      // The Cubism Core a game supplies, here the repository's mock Core (native/test/mock_cubism_core.c).
      userFiles: {
        "win32-x64": "Live2DCubismCore.dll", "linux-x64": "libLive2DCubismCore.so",
        "darwin-x64": "libLive2DCubismCore.dylib", "darwin-arm64": "libLive2DCubismCore.dylib",
      },
      mock: /^(?:lib)?mock_cubism_core\.(?:dll|so|dylib)$/u,
      // Its own tests: the script side against the real plugin and the mock Core, and the Studio side.
      test: "live2d/tools/test.mjs",
    }},
];

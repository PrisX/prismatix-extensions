# PrismatiX official extension packs

The extension packs the PrismatiX project makes and keeps, published as
`prisx/<name>`. Each is an ordinary PrismatiX extension: it uses only what
any extension author has (the public `@prisx/prismatix-runtime` and
`@prisx/prismatix-authoring-sdk` entry points), and this repository builds
and tests it against a released engine, the way an author outside the
engine would.

| Pack | Package | What it adds |
| --- | --- | --- |
| [Map select](map-select/guide.md) | `prisx/map-select` | A choice shown as places on a picture map: hotspots that jump where the Story says, hidden or locked by variables, with keyboard and gamepad navigation |
| [TIPS and character profiles](tips/guide.md) | `prisx/tips` | A glossary and profile pages the Story unlocks for the player, with notices, categories and unread marks |
| [Phone messages](phone/guide.md) | `prisx/phone` | A chat app on the player's phone whose messages are the Story's own lines, with typing dots, timestamps and replies |
| [Live2D (Cubism)](live2d/README.md) | `prisx/live2d-cubism` | Live2D Cubism models in the Story: idle, motions, expressions, lip sync, gaze, fades, saved with the game. Native code; you supply Live2D's Cubism Core |

Each pack's name and description are in zh-TW, zh-CN, ja and en (its
`pxext.json`), and so are its commands and screen words.

## Install a pack into a project

**Command line**, in the project's folder, with the pack's `.pxext` file:

```sh
prismatix extension add ./prisx-map-select-1.1.0.pxext
prismatix extension add ./prisx-live2d-cubism-0.5.1.pxext --allow-native
```

Live2D's native packages (`…-native-<platform>.pxext`) must be beside the
main file; add `--platform win32-x64,android-arm64` for every platform you
build for. Each pack's guide says what to add to the Story and the project.

**PrismatiX Studio**: Extensions, then **Install .pxext…** (or drag the file
onto the Extensions workspace). Studio shows what the pack can do and asks
before it installs. Studio installers that bundle the official packs list
them in Extensions ([docs/studio.md](docs/studio.md)).

## Build and test

Needs Node.js 22.18 or newer with npm, and for Live2D CMake and a C compiler
(Visual Studio on Windows, GCC or Clang on Linux, Xcode's Clang on macOS).

```sh
node tools/check.mjs                  # every pack (npm test does the same)
node tools/check.mjs map-select tips  # some of them
node tools/check.mjs --no-play        # validate and pack, no QA Player
```

For each pack it checks that the sources import only the public packages and
their own files, builds Live2D's plugin and runs its own tests, makes a new
project with `prismatix create`, packs the pack there with `prismatix
extension pack --owner prisx`, installs the package into a second new
project with the pack's sample (`<pack>/sample/`; for Live2D the test game in
`live2d/test/game/`), validates it, builds the
game with the QA Player and plays the sample's journeys (`prismatix test`).
Screenshots go to `out/frames/<pack>/`.

The output is a release folder, `dist/`: every `.pxext`, an `index.json`
describing them (ids, versions, names and descriptions in four languages,
screenshots, guides, API line, SHA-256), and `SHA256SUMS`.
[docs/studio.md](docs/studio.md) describes it for installers.

**The engine** comes from a GitHub Release of
[PrisX/PrismatiXEngine](https://github.com/PrisX/PrismatiXEngine), pinned in
`engine.json` with the SHA-256 of that release's `SHA256SUMS`: the
`@prisx/prismatix-cli`, `-authoring-sdk`, `-runtime` and this platform's
`-native-<platform>` tarballs, and the QA Player
(`prismatix-qa-player-<version>-<platform>.tar.gz`). `tools/check.mjs`
downloads them into `.engine/`, checks them, and installs the CLI from them
with npm; nothing comes from an engine checkout. To move to a newer engine,
change `version`, `tag` and `sha256sums` in `engine.json` and run the check.

**CI** (`.github/workflows/ci.yml`) runs the check on Windows, Linux and
macOS (Apple silicon) for every push, builds Live2D's plugin for Intel macOS
and Android too, and uploads the release folder with every platform's plugin
as the artifact `official-packs`. Native packages there are signed with a
throwaway key; release signing is the maintainers'.

## Layout

| Path | What |
| --- | --- |
| `map-select/`, `tips/`, `phone/` | A pack each: manifest, `pxext.json`, scripts, screens, `screenshots/`, `guide.md`, `sample/` |
| `live2d/` | Live2D: `extension/` (the pack), `native/` (the C plugin), `docs/guide.md`, `test/game/` (for the checks only; not packed), `tools/test.mjs` |
| `tools/check.mjs` | The one command that builds and tests everything |
| `tools/packs.mjs` | Which folders are packs |
| `engine.json` | The engine release the packs are built against |
| `docs/studio.md` | The release folder and `index.json`, for the Studio and other installers |

The history of `map-select/`, `tips/` and `phone/` comes from the engine
repository (`extensions/official/` and `docs/official/`), and `live2d/`
from the Live2D extension's own repository.

## License

MIT ([LICENSE](LICENSE)), copyright Owen Liu. The samples' files and
Live2D's test game are CC0-1.0 (each folder's `PROVENANCE.md`). The PrismatiX names and logo are not covered
by the MIT License: see [TRADEMARKS.md](TRADEMARKS.md). Live2D's Cubism Core
is not in this repository and never was; read [live2d/README.md](live2d/README.md)
before you release a game with it.

## 繁體中文

PrismatiX 官方擴充包：地圖選擇（`prisx/map-select`）、TIPS 與人物檔案
（`prisx/tips`）、手機訊息（`prisx/phone`）、Live2D（`prisx/live2d-cubism`）。
它們都是一般的擴充，只使用公開的 `@prisx/prismatix-runtime` 與
`@prisx/prismatix-authoring-sdk`，並對照已發行的引擎版本（`engine.json`）建置與測試。

- **安裝**：在專案資料夾執行 `prismatix extension add ./prisx-<名稱>-<版本>.pxext`
  （Live2D 另加 `--allow-native`，並把各平台的原生包放在同一個資料夾）；或在
  PrismatiX Studio 的「擴充」中選「安裝 .pxext…」，也可以直接把檔案拖進去。
- **建置與測試**：需要 Node.js 22.18 以上；Live2D 另需 CMake 與 C 編譯器。在根目錄執行
  `node tools/check.mjs`，輸出在 `dist/`（各 `.pxext`、`index.json`、`SHA256SUMS`）。
- **授權**：MIT，著作權人 Owen Liu；範例檔案為 CC0-1.0。Live2D 的 Cubism Core
  不在本儲存庫中，請自行向 Live2D 取得並同意其授權。

# Vendored: PxPluginAbi.h

`Engine/Native/PxPluginAbi.h` is the C ABI header of PrismatiXEngine, copied
unchanged from https://github.com/PrisX/PrismatiXEngine
(`PrismatiXEngine/Engine/Native/PxPluginAbi.h`, last changed in commit 8d988430;
`@prisx/prismatix-cli` ships the same file as
`templates/extension/native/PxPluginAbi.h`). It is licensed under the
engine's MIT license. It is here so the plugin builds without an engine
checkout; `node tools/check.mjs` at the repository root fails when it differs
from the copy in the pinned engine's CLI, so update it with the engine pin.

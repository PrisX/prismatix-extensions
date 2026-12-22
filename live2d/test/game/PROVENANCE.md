# Test game provenance

This folder is for the pack's own tests. It is not in the package and is not
a sample. Everything in it was made for this repository and is released under
CC0-1.0:

- `Assets/Live2D/Pattern/`: a test pattern of plain shapes (`pattern.png`),
  its `model3.json`, motions, expressions and pose, and `pattern.moc3`, which
  is not a Cubism moc at all but the 8-byte stand-in the repository's mock
  Core reads (`native/test/mock_cubism_core.c` draws the pattern). All of it
  is written by `tools/test-pattern.mjs`.
- `Assets/voice/tones.wav`: tone bursts for lip sync, also written by
  `tools/test-pattern.mjs`.
- `Story/` and `tests/journeys/`: written for these tests.

The background and the character 白音 are the Starter's, which every new
PrismatiX project has (see the Starter's `ASSET_PROVENANCE.md`).

The pattern runs only with the mock Core. No Live2D sample model, Cubism Core
or Cubism SDK file is in this repository.

// The inspector preview's logic (studio/preview-model.ts) on the test game's model files.

import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {dirname, join} from "node:path";
import {test} from "node:test";
import {fileURLToPath} from "node:url";

import {chartCurves, defaults, expressionValues, motionValues, parseMotion} from "../studio/preview-model.ts";

const pattern = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "test", "game", "Assets", "Live2D", "Pattern");
const read = (path: string) => readFileSync(join(pattern, path), "utf8");

test("motion values follow the curves and stay inside the standard ranges", () => {
  const swap = parseMotion(read("motions/swap.motion3.json"));
  assert.equal(motionValues(swap, 0).ParamMouthForm, 0);
  assert.ok(motionValues(swap, 1.2).ParamMouthForm! > 0.9, "at its highest mid-motion");
  assert.equal(motionValues(swap, 99).ParamMouthForm, motionValues(swap, swap.duration).ParamMouthForm, "clamped to the duration");
  assert.equal(motionValues(swap, 1).ParamEyeLOpen, 1, "untouched parameters keep their defaults");
});

test("expressions blend over the defaults: Overwrite, Multiply, Add", () => {
  const wide = expressionValues(read("expressions/wide.exp3.json"));
  assert.equal(wide.ParamMouthForm, 1);
  assert.equal(wide.ParamEyeLOpen, 0.75);
  const patch = expressionValues(read("expressions/patch.exp3.json"));
  assert.equal(patch.ParamCheek, 1);
  assert.equal(patch.ParamBrowLY, 0.4);
  assert.deepEqual(expressionValues("{}"), defaults());
});

test("chart curves: standard parameters first, each scaled to 0-1, part opacities kept", () => {
  const curves = chartCurves(parseMotion(read("motions/swap.motion3.json")), 50);
  assert.deepEqual(curves.map((curve) => curve.id),
    ["ParamAngleZ", "ParamBrowLY", "ParamMouthForm", "PartMarkA", "PartMarkB"]);
  for (const curve of curves) {
    assert.equal(curve.points.length, 50);
    assert.ok(curve.points.every((value) => value >= 0 && value <= 1));
  }
  assert.equal(curves.find((curve) => curve.id === "PartMarkB")!.target, "PartOpacity");
});

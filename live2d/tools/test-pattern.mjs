#!/usr/bin/env node
// Writes the test game's model (test/game): a test pattern of plain coloured
// shapes the mock Core draws (native/test/mock_cubism_core.c), its
// model3.json, motions, expressions and pose, a stand-in "moc", and a WAV of
// tone bursts for lip sync. For the tests only: none of it is in the package.
// Everything is drawn or computed here (CC0-1.0, see
// test/game/PROVENANCE.md). Run it again only to change the pattern:
//
//   node tools/test-pattern.mjs
import {mkdirSync, writeFileSync} from "node:fs";
import {dirname, join, resolve} from "node:path";
import {fileURLToPath} from "node:url";
import {deflateSync} from "node:zlib";

const here = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const model = join(here, "test", "game", "Assets", "Live2D", "Pattern");
const voice = join(here, "test", "game", "Assets", "voice");
mkdirSync(join(model, "motions"), {recursive: true});
mkdirSync(join(model, "expressions"), {recursive: true});
mkdirSync(voice, {recursive: true});

// ---- the texture page: 1024x1024 RGBA, shapes as signed distances ----------

const SIZE = 1024;
const pixels = new Float32Array(SIZE * SIZE * 4); // premultiplied while drawing

const hex = (value, alpha = 1) => [parseInt(value.slice(1, 3), 16) / 255, parseInt(value.slice(3, 5), 16) / 255,
  parseInt(value.slice(5, 7), 16) / 255, alpha];
const ellipse = (cx, cy, rx, ry) => (x, y) => (Math.hypot((x - cx) / rx, (y - cy) / ry) - 1) * Math.min(rx, ry);
const box = (x0, y0, x1, y1, r = 0) => (x, y) => {
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, hx = (x1 - x0) / 2 - r, hy = (y1 - y0) / 2 - r;
  const dx = Math.abs(x - cx) - hx, dy = Math.abs(y - cy) - hy;
  return Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) + Math.min(Math.max(dx, dy), 0) - r;
};
const union = (...shapes) => (x, y) => Math.min(...shapes.map((shape) => shape(x, y)));
const cut = (a, b) => (x, y) => Math.max(a(x, y), -b(x, y));
const polygon = (points) => (x, y) => {
  let d = Infinity, inside = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const [xi, yi] = points[i], [xj, yj] = points[j];
    const ex = xj - xi, ey = yj - yi, wx = x - xi, wy = y - yi;
    const t = Math.max(0, Math.min(1, (wx * ex + wy * ey) / (ex * ex + ey * ey)));
    d = Math.min(d, Math.hypot(wx - ex * t, wy - ey * t));
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside ? -d : d;
};

/** Paints `shape` in `color` (a function of x, y for gradients) inside the clip rectangle, anti-aliased. */
function paint(clip, shape, color, soft = 1) {
  const [x0, y0, x1, y1] = clip;
  for (let y = y0; y < y1; y += 1) {
    for (let x = x0; x < x1; x += 1) {
      const d = shape(x + 0.5, y + 0.5);
      const coverage = Math.max(0, Math.min(1, 0.5 - d / soft));
      if (coverage <= 0) continue;
      const [r, g, b, a] = typeof color === "function" ? color(x + 0.5, y + 0.5) : color;
      const alpha = a * coverage;
      const at = (y * SIZE + x) * 4;
      pixels[at] = r * alpha + pixels[at] * (1 - alpha);
      pixels[at + 1] = g * alpha + pixels[at + 1] * (1 - alpha);
      pixels[at + 2] = b * alpha + pixels[at + 2] * (1 - alpha);
      pixels[at + 3] = alpha + pixels[at + 3] * (1 - alpha);
    }
  }
}
const outline = (shape, width) => (x, y) => Math.abs(shape(x, y)) - width / 2;
const mix = (a, b, t) => a.map((value, at) => value + (b[at] - value) * t);

const INK = hex("#1f2430"), GREY = hex("#c9ced8"), PALE = hex("#eef0f4"), WHITE = hex("#ffffff");
const BLUE = hex("#2f7de1"), ORANGE = hex("#f28c28"), GREEN = hex("#2fae66"), RED = hex("#e0483e"), YELLOW = hex("#f2c230"), VIOLET = hex("#8a5bd6");
/** A plain shape filling a cell of the page, with an outline. */
const block = (clip, shape, color, line = 6) => {
  paint(clip, shape, color);
  paint(clip, outline(shape, line), INK);
};

// Card (0,0)-(512,512): a plain square.
block([0, 0, 512, 512], box(6, 6, 506, 506), GREY);
// Base (512,0)-(1024,512): a checkerboard.
{
  const cell = 62.5;
  block([512, 0, 1024, 512], box(518, 6, 1018, 506),
    (x, y) => (Math.floor((x - 518) / cell) + Math.floor((y - 6) / cell)) % 2 === 0 ? hex("#59616f") : hex("#8d95a3"));
}
// Panel (0,512)-(256,768).
block([0, 512, 256, 768], box(4, 516, 252, 764), PALE, 3);
// Window (256,512)-(384,640), a square, and the diamond it masks (384,512)-(512,640).
block([256, 512, 384, 640], box(259, 515, 381, 637), WHITE, 4);
block([384, 512, 512, 640], polygon([[448, 516], [508, 576], [448, 636], [388, 576]]), BLUE, 4);
// Edge of a window (256,640)-(384,704).
paint([256, 640, 384, 704], box(256, 640, 384, 704), INK);
// Tick on the scale (384,640)-(512,704).
block([384, 640, 512, 704], polygon([[388, 644], [388, 700], [508, 672]]), RED, 4);
// Level bar (512,512)-(640,640).
paint([512, 512, 640, 640], box(512, 512, 640, 640), GREEN);
// Patch (640,512)-(768,640): a disc.
block([640, 512, 768, 640], ellipse(704, 576, 58, 58), YELLOW, 4);
// Marks: a triangle (768,512)-(896,768) and a cross (896,512)-(1024,768).
block([768, 512, 896, 768], polygon([[832, 520], [890, 760], [774, 760]]), VIOLET, 5);
block([896, 512, 1024, 768], union(box(902, 606, 1018, 674), box(930, 518, 990, 762)), ORANGE, 5);
// Stripes (0,768)-(512,1024): colour bars.
{
  const bars = [WHITE, YELLOW, BLUE, GREEN, VIOLET, RED, ORANGE, INK];
  block([0, 768, 512, 1024], box(4, 772, 508, 1020), (x) => bars[Math.max(0, Math.min(7, Math.floor((x - 4) / 63)))]);
}

function png(width, height, rgba) {
  const crcTable = new Uint32Array(256).map((_, n) => {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (bytes) => {
    let c = 0xffffffff;
    for (const byte of bytes) c = crcTable[(c ^ byte) & 255] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type, data) => {
    const out = Buffer.alloc(12 + data.length);
    out.writeUInt32BE(data.length, 0);
    out.write(type, 4, "latin1");
    data.copy(out, 8);
    out.writeUInt32BE(crc(out.subarray(4, 8 + data.length)), 8 + data.length);
    return out;
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 6, 0, 0, 0], 8);
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y += 1) {
    raw[y * (width * 4 + 1)] = 0;
    for (let x = 0; x < width * 4; x += 1) raw[y * (width * 4 + 1) + 1 + x] = rgba[y * width * 4 + x];
  }
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", header),
    chunk("IDAT", deflateSync(raw, {level: 9})), chunk("IEND", Buffer.alloc(0))]);
}

const bytes = new Uint8Array(SIZE * SIZE * 4);
for (let at = 0; at < SIZE * SIZE; at += 1) {
  const alpha = pixels[at * 4 + 3];
  for (let c = 0; c < 3; c += 1) bytes[at * 4 + c] = alpha > 0 ? Math.round(Math.min(1, pixels[at * 4 + c] / alpha) * 255) : 0;
  bytes[at * 4 + 3] = Math.round(alpha * 255);
}
writeFileSync(join(model, "pattern.png"), png(SIZE, SIZE, bytes));

// ---- the mock Core's "moc": magic and version, nothing else ----------------
writeFileSync(join(model, "pattern.moc3"), Buffer.from("PATT\u0001\u0000\u0000\u0000", "latin1"));

// ---- motions, expressions, pose, model3.json -------------------------------

const FPS = 30;
/** A motion3.json from curves sampled every 0.1 s as linear segments. */
function motion(duration, loop, curves, fade = {}) {
  let segments = 0, points = 0;
  const out = curves.map(({target = "Parameter", id, at}) => {
    const values = [0, round(at(0))];
    points += 1;
    const steps = Math.round(duration / 0.1);
    for (let step = 1; step <= steps; step += 1) {
      const t = round((step * duration) / steps);
      values.push(0, t, round(at(t)));
      segments += 1;
      points += 1;
    }
    return {Target: target, Id: id, Segments: values};
  });
  return {
    Version: 3,
    Meta: {Duration: duration, Fps: FPS, Loop: loop, AreBeziersRestricted: true, CurveCount: out.length,
      TotalSegmentCount: segments, TotalPointCount: points, UserDataCount: 0, TotalUserDataSize: 0,
      ...(fade.in === undefined ? {} : {FadeInTime: fade.in}), ...(fade.out === undefined ? {} : {FadeOutTime: fade.out})},
    Curves: out,
  };
}
const round = (value) => Math.round(value * 1000) / 1000;
const wave = (period, amount, phase = 0) => (t) => amount * Math.sin(((t / period) + phase) * Math.PI * 2);
const json = (path, value) => writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`);

json(join(model, "motions", "idle_sway.motion3.json"), motion(4, true, [
  {id: "ParamAngleX", at: wave(4, 6)}, {id: "ParamAngleY", at: wave(2, 2.5)}, {id: "ParamBodyAngleX", at: wave(4, 2.5, 0.25)},
]));
json(join(model, "motions", "idle_tilt.motion3.json"), motion(4, true, [
  {id: "ParamAngleY", at: wave(4, 5)}, {id: "ParamEyeBallY", at: wave(4, 0.3)}, {id: "ParamAngleZ", at: wave(4, 4, 0.5)},
]));
const ease = (t) => t * t * (3 - 2 * t);
const window = (t, start, end, ramp = 0.2) => Math.min(ease(Math.max(0, Math.min(1, (t - start) / ramp))),
  ease(Math.max(0, Math.min(1, (end - t) / ramp))));
json(join(model, "motions", "swap.motion3.json"), motion(2.4, false, [
  {target: "PartOpacity", id: "PartMarkA", at: (t) => 1 - window(t, 0.1, 2.2)},
  {target: "PartOpacity", id: "PartMarkB", at: (t) => window(t, 0.1, 2.2)},
  {id: "ParamAngleZ", at: (t) => 10 * Math.sin(t * Math.PI * 2.5) * window(t, 0.2, 2.2)},
  {id: "ParamMouthForm", at: (t) => window(t, 0.1, 2.3)},
  {id: "ParamBrowLY", at: (t) => 0.6 * window(t, 0.1, 2.3)},
], {in: 0.3, out: 0.3}));
json(join(model, "motions", "dip.motion3.json"), motion(1.2, false, [
  {id: "ParamAngleY", at: (t) => -14 * Math.abs(Math.sin(t * Math.PI * 2 / 1.2 * 1))},
], {in: 0.2, out: 0.2}));

const expression = (parameters) => ({Type: "Live2D Expression", FadeInTime: 0.3, FadeOutTime: 0.3, Parameters: parameters});
json(join(model, "expressions", "wide.exp3.json"), expression([
  {Id: "ParamMouthForm", Value: 1, Blend: "Overwrite"}, {Id: "ParamEyeLOpen", Value: 0.75, Blend: "Multiply"},
  {Id: "ParamEyeROpen", Value: 0.75, Blend: "Multiply"},
]));
json(join(model, "expressions", "patch.exp3.json"), expression([
  {Id: "ParamCheek", Value: 1, Blend: "Overwrite"}, {Id: "ParamBrowLY", Value: 0.4, Blend: "Add"},
]));
json(join(model, "expressions", "narrow.exp3.json"), expression([
  {Id: "ParamBrowLY", Value: -0.8, Blend: "Overwrite"}, {Id: "ParamMouthForm", Value: -0.8, Blend: "Overwrite"},
]));
json(join(model, "pattern.pose3.json"), {Type: "Live2D Pose", FadeInTime: 0.3, Groups: [[{Id: "PartMarkA", Link: []}, {Id: "PartMarkB", Link: []}]]});
json(join(model, "pattern.model3.json"), {
  Version: 3,
  FileReferences: {
    Moc: "pattern.moc3",
    Textures: ["pattern.png"],
    Pose: "pattern.pose3.json",
    Expressions: [
      {Name: "wide", File: "expressions/wide.exp3.json"},
      {Name: "patch", File: "expressions/patch.exp3.json"},
      {Name: "narrow", File: "expressions/narrow.exp3.json"},
    ],
    Motions: {
      Idle: [{File: "motions/idle_sway.motion3.json", FadeInTime: 0.5, FadeOutTime: 0.5},
        {File: "motions/idle_tilt.motion3.json", FadeInTime: 0.5, FadeOutTime: 0.5}],
      TapBody: [{File: "motions/swap.motion3.json"}],
      Dip: [{File: "motions/dip.motion3.json"}],
    },
  },
  Groups: [
    {Target: "Parameter", Name: "EyeBlink", Ids: ["ParamEyeLOpen", "ParamEyeROpen"]},
    {Target: "Parameter", Name: "LipSync", Ids: ["ParamMouthOpenY"]},
  ],
});

// ---- the voice of a line: 2.4 s of tone bursts (16-bit mono WAV) ---------
{
  const rate = 22050, seconds = 2.4, count = Math.round(rate * seconds);
  const data = Buffer.alloc(count * 2);
  let noise = 12345;
  const bursts = [[0.10, 0.32], [0.38, 0.58], [0.66, 0.95], [1.10, 1.30], [1.36, 1.62], [1.70, 2.10]];
  for (let i = 0; i < count; i += 1) {
    const t = i / rate;
    let level = 0;
    for (const [start, end] of bursts) if (t >= start && t < end) level = Math.sin(((t - start) / (end - start)) * Math.PI) ** 2;
    noise = (Math.imul(noise, 1103515245) + 12345) >>> 0;
    const pitch = 190 + 25 * Math.sin(t * 3);
    const tone = 0.6 * Math.sin(2 * Math.PI * pitch * t) + 0.3 * Math.sin(4 * Math.PI * pitch * t) + 0.1 * ((noise / 4294967296) * 2 - 1);
    data.writeInt16LE(Math.round(tone * level * 0.35 * 32767), i * 2);
  }
  const header = Buffer.alloc(44);
  header.write("RIFF", 0, "latin1");
  header.writeUInt32LE(36 + data.length, 4);
  header.write("WAVEfmt ", 8, "latin1");
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(rate, 24);
  header.writeUInt32LE(rate * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write("data", 36, "latin1");
  header.writeUInt32LE(data.length, 40);
  writeFileSync(join(voice, "tones.wav"), Buffer.concat([header, data]));
}
console.log(`wrote ${model} and ${voice}`);

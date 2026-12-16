import test from "node:test";
import assert from "node:assert/strict";
import { findReference, shiftTime, alignmentFor, csvCell } from "../docs/alignment.mjs";
const signal = (y) => ({ t: Float64Array.from(y, (_, i) => i / 600), y: Float64Array.from(y) });
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-10, `${a} ≠ ${b}`);
test("center of one contiguous clipped peak; optional maximum", () => {
  const raw = signal([0, 2, 2499.99, 2500, 2500.04, 2499.99, 2, 0, 2500, 0]);
  near(findReference(raw).ref, 0.35);
  near(findReference(raw, "top").ref, 0.4);
  assert.equal(findReference(raw).method, "平顶中心");
});
test("local versus global and directional half height on negative baselines", () => {
  const raw = signal([-20, -18, -10, -15, -20, -20, -20, 45, -20]);
  near(findReference(raw, "front", 0.2 / 60, 0.16).ref, 0.1375);
  near(findReference(raw, "back", 0.2 / 60, 0.16).ref, 0.3);
  near(findReference(raw, "smart", 0.2 / 60, 0.16).ref, 0.2);
  near(findReference(raw).ref, 0.7);
});
test("reject incomplete, flat and out-of-bounds references", () => {
  for (const y of [
    [1, 1, 1],
    [0, 1, 2],
    [3, 2, 1],
  ])
    assert.throws(() => findReference(signal(y)));
  assert.throws(() => findReference(signal([0, 1, 0]), "smart", 2));
});
test("preserve negative time, peak spacing, length and original array", () => {
  const raw = signal([0, 3, 7, 5, 1, 2, 0]),
    copy = raw.t.slice();
  for (const target of [0, 0.2, 11, -4]) {
    const a = alignmentFor(findReference(raw), target),
      t = shiftTime(raw.t, a.shift);
    near(t[2] * 60, target);
    near(t[5] - t[2], raw.t[5] - raw.t[2]);
    assert.equal(t.length, raw.t.length);
    if (!target) assert.ok(t[0] < 0);
  }
  assert.deepEqual(raw.t, copy);
  assert.equal(alignmentFor({}, 0), null);
  assert.equal(alignmentFor({ ref: 3, override: -5 }, 8).shift, -5);
});
test("quote CSV labels and preserve numeric negative offsets", () => {
  assert.equal(csvCell('a,"b"'), '"a,""b"""');
  assert.equal(csvCell(-12.82), -12.82);
  assert.equal(csvCell("=foo"), "'=foo");
});

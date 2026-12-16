import test from "node:test";
import assert from "node:assert/strict";
import {
  initial,
  focus,
  toggleLink,
  localRange,
  ViewHistory,
  zoomAround,
  bounded,
} from "../docs/view.mjs";
const rows = [[{ t: [0, 1, 2, 3], values: [200, 5, 15, 300] }], [{ t: [0, 1, 2], values: [-20, 0, 0] }]];
const full = initial(rows, [0, 3]);
test("linked range uses only in-window points with constant and empty fallbacks", () => {
  const v = focus(full, rows, 0, [1, 2], "auto");
  assert.deepEqual(v.axes[0].y, [4, 16]);
  assert.deepEqual(v.axes[1].y, [-0.1, 0.1]);
  assert.deepEqual(localRange([rows[0][0], rows[1][0]], [1, 2]), [0, 15]);
  assert.equal(focus(v, rows, 0, [2.9, 3], "auto").axes[1].empty, true);
  assert.equal(localRange(rows[0], [1.1, 1.9]), null);
});
test("X-only keeps both prior Y ranges; XY affects only the active Y", () => {
  const xy = focus(full, rows, 0, [1, 2], "xy", [6, 11]);
  assert.deepEqual(xy.axes[0].y, [6, 11]);
  assert.deepEqual(xy.axes[1].y, [-0.1, 0.1]);
  const x = focus(xy, rows, 1, [0, 1], "x");
  assert.deepEqual(
    x.axes.map((a) => a.y),
    xy.axes.map((a) => a.y),
  );
  assert.deepEqual(
    x.axes.map((a) => a.x),
    [
      [0, 1],
      [0, 1],
    ],
  );
});
test("unlinked independent views, relink last active, history restores all axes", () => {
  const h = new ViewHistory(full);
  h.push(toggleLink(full, rows));
  h.push(focus(h.current, rows, 1, [0, 1], "xy", [-10, 5]));
  const v = h.current;
  assert.deepEqual(v.axes[0], full.axes[0]);
  h.push(toggleLink(v, rows));
  assert.deepEqual(h.current.axes[0].x, [0, 1]);
  assert.deepEqual(h.current.axes[1].y, [-10, 5]);
  h.step(-1);
  assert.equal(h.current, v);
  h.step(1);
  assert.equal(h.current.linked, true);
});
test("merge wheel events, branch and cap history", () => {
  const h = new ViewHistory(full);
  h.push({ i: 1 }, "wheel", 0);
  h.push({ i: 2 }, "wheel", 125);
  h.push({ i: 3 }, "wheel", 600);
  h.step(-1);
  assert.equal(h.current.i, 2);
  h.step(-1);
  assert.equal(h.current, full);
  h.push({ i: 4 });
  assert.equal(h.canForward, false);
  for (let i = 5; i <= 100; i++) h.push({ i });
  assert.equal(h.list.length, 50);
  for (let i = 0; i < 70; i++) h.step(-1);
  assert.equal(h.current.i, 51);
});
test("wheel anchoring and clamped pan", () => {
  assert.deepEqual(zoomAround([0, 4], 0.5, 0.25, [0, 4]), [0.5, 2.5]);
  assert.deepEqual(bounded(-1, 2, [0, 4]), [0, 2]);
  assert.deepEqual(bounded(3, 2, [0, 4]), [2, 4]);
});

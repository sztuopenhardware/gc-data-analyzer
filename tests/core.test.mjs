import test from "node:test";
import assert from "node:assert/strict";
import { parseCSV, extract, sg, slopes, nearest, examples } from "../docs/core.mjs";

test("select by channel name rather than position; keep internal zeros", () => {
  const f = parseCSV(
    "X通道3.csv",
    "\ufeffnum,ch2,ch4,ch3,ch1\r\n1,2,4,-1,1\r\n2,2,4,0,1\r\n3,2,4,5,1\r\n4,2,4,0,1",
  );
  const r = extract(f);
  assert.deepEqual(Array.from(r.y), [-1, 0, 5]);
  assert.equal(r.t[2], 2 / 6000);
  assert.equal(r.trimmed, 1);
  f.ch = 1;
  assert.equal(extract(f).trimmed, 0);
  f.rate = 50;
  assert.equal(extract(f).t[1], 1 / 3000);
});
test("time in seconds, numeric first row, quoted CSV, invalid time", () => {
  const f = parseCSV("X.csv", '"Time (s)";"a,b"\n10;2\n20;3');
  assert.equal(extract(f).t[0], 1 / 6);
  assert.equal(extract(parseCSV("X.csv", "1,8\n2,9")).y[0], 8);
  assert.throws(() => parseCSV("X.csv", "Time,Y\n1,2\n1,4"));
  assert.throws(() => parseCSV("X.csv", "Time,Y\n1,2\n2,"));
  assert.throws(() => sg(extract(parseCSV("X.csv", "Time,Y\n1,2\n2,4\n4,6")), 3, 2));
});
test("SG recovers cubic, both derivatives and interpolated boundaries", () => {
  const dt = 0.01,
    y = Float64Array.from({ length: 201 }, (_, i) => {
      const x = i * dt;
      return 3 * x ** 3 - 4 * x * x + 5 * x + 7;
    });
  const [smooth, d1, d2] = sg({ dt, y, uniform: true }, 31, 3);
  for (let i = 0; i < y.length; i++) {
    const x = i * dt;
    assert.ok(Math.abs(smooth[i] - y[i]) < 1e-10);
    assert.ok(Math.abs(d1[i] - (9 * x * x - 8 * x + 5)) < 1e-9);
    assert.ok(Math.abs(d2[i] - (18 * x - 8)) < 1e-8);
  }
  assert.throws(() => sg({ y, dt, uniform: true }, 10, 3));
});
test("slopes use actual time differences and zero-based indices", () => {
  const t = Array.from({ length: 15 }, (_, i) => i / 60),
    y = t.map((v) => v * 12 - 1);
  const [a, b, c] = slopes({ t, y }, "7,0，99", "index");
  assert.equal(a.length, 17);
  assert.equal(a[2], 7);
  for (let k = 6; k < 17; k += 2) assert.ok(Math.abs(a[k] - 12) < 1e-10);
  assert.equal(b[6], null);
  assert.equal(c[2], -1);
  assert.equal(nearest([1, 3], 2), 0);
  assert.equal(slopes({ t, y }, "0.05", "time")[0][2], 3);
});
test("examples are local synthetic traces", () => {
  for (const f of examples()) assert.equal(extract(f).t.at(-1), 2.8);
});

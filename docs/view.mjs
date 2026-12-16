// View coordinates are data units, never pixels. The same state drives screen and export.
import { nearest } from "./core.mjs";
export const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
export const span = ([a, b]) => b - a;
export const at = ([a, b], fraction) => a + (b - a) * fraction;
export function bounded(start, width, [a, b]) {
  if (width >= b - a) return [a, b];
  const lo = clamp(start, a, b - width);
  return [lo, Math.min(lo + width, b)];
}
export function zoomAround(domain, factor, fraction, extent) {
  const width = clamp(span(domain) * factor, span(extent) * 1e-8, span(extent));
  return bounded(at(domain, fraction) - fraction * width, width, extent);
}
export function localRange(row, [a, b]) {
  let lo = Infinity,
    hi = -Infinity;
  for (const { t, values } of row) {
    if (b < t[0] || a > t.at(-1)) continue;
    const first = nearest(t, a),
      last = nearest(t, b);
    for (let i = first; i <= last; i++) {
      if (t[i] < a || t[i] > b) continue;
      lo = Math.min(lo, values[i]);
      hi = Math.max(hi, values[i]);
    }
  }
  return lo <= hi ? [lo, hi] : null;
}
function axis(row, x, fixed = null) {
  const range = localRange(row, x);
  const [lo, hi] = range || [0, 1];
  const margin = (hi - lo || Math.abs(lo) || 1) * 0.1;
  return { x, y: fixed || [lo - margin, hi + margin], manual: !!fixed, empty: !range };
}
export function initial(rows, extent, linked = true) {
  return { linked, active: 0, axes: rows.map((row) => axis(row, extent)) };
}
export function focus(view, rows, index, x, mode, y = null) {
  if (!(x[1] > x[0]) || (y && !(y[1] > y[0]))) return view;
  const axes = view.axes.map((old, i) => {
    if (!view.linked && index !== i) return old;
    let fixed = null;
    if (mode === "x" || (mode === "pan" && old.manual)) fixed = old.y;
    if (i === index && y) fixed = y;
    return axis(rows[i], x, fixed);
  });
  return { ...view, active: index, axes };
}
export function toggleLink(view, rows) {
  if (view.linked) return { ...view, linked: false };
  const i = view.active,
    { x, y, manual } = view.axes[i];
  return focus({ ...view, linked: true }, rows, i, x, "auto", manual ? y : null);
}
export class ViewHistory {
  constructor(view) {
    this.list = [view];
    this.position = 0;
    this.endWheel();
  }
  get current() {
    return this.list[this.position];
  }
  get canBack() {
    return this.position > 0;
  }
  get canForward() {
    return this.position < this.list.length - 1;
  }
  endWheel() {
    this.wheel = null;
  }
  step(direction) {
    this.endWheel();
    this.position = clamp(this.position + direction, 0, this.list.length - 1);
  }
  push(view, wheelKey = null, now = performance.now()) {
    if (JSON.stringify(view) === JSON.stringify(this.current)) return;
    const merge = wheelKey !== null && this.wheel?.key === wheelKey && now - this.wheel.time < 350;
    this.wheel = wheelKey === null ? null : { key: wheelKey, time: now };
    this.list.length = this.position + 1;
    if (merge) this.list[this.position] = view;
    else {
      this.list.push(view);
      if (this.list.length > 50) this.list.shift();
      this.position = this.list.length - 1;
    }
  }
}

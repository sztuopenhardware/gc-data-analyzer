import { nearest } from "./core.mjs";
// Units: t in minutes, alignment parameters in seconds. No signal resampling.
export function shiftTime(t, seconds) {
  return seconds === 0 ? t : t.map((v) => (v * 60 + seconds) / 60);
}
export function findReference({ t, y }, feature = "smart", near = null, radius = 2) {
  const n = t.length;
  if (n < 3) throw Error("采样点不足");
  let start = 0,
    end = n - 1;
  if (near !== null) {
    if (near < t[0] || near > t[n - 1]) throw Error("点击位置超出采集范围");
    start = nearest(t, near - radius / 60);
    end = nearest(t, near + radius / 60);
  }
  let k = start;
  for (let i = start + 1; i <= end; i++) if (y[i] > y[k]) k = i;
  if (!k || k === n - 1 || y[k - 1] > y[k] || y[k + 1] > y[k])
    throw Error("未找到完整峰，请靠近峰顶选取");
  const top = y[k];
  // Estimate the two sides separately so a sloping or negative baseline is allowed.
  const left = nearest(t, t[k] - Math.max(3, radius) / 60),
    right = nearest(t, t[k] + Math.max(3, radius) / 60);
  let lowL = top,
    lowR = top;
  for (let i = left; i < k; i++) lowL = Math.min(lowL, y[i]);
  for (let i = k + 1; i <= right; i++) lowR = Math.min(lowR, y[i]);
  const prominence = top - Math.max(lowL, lowR);
  if (!(prominence > 0)) throw Error("峰不完整或无明显峰高，请手动指定");
  // Contiguous near-top samples only, not disjoint peaks with equal heights.
  let a = k,
    b = k;
  const tol = prominence * 0.00005;
  while (a > 0 && Math.abs(y[a - 1] - top) <= tol) a--;
  while (b < n - 1 && Math.abs(y[b + 1] - top) <= tol) b++;
  const plateau = b - a >= 2;
  if (!a || b === n - 1) throw Error("峰顶超出采集范围，请手动指定");
  let time = t[k],
    method = "峰顶";
  if (feature === "center" || (feature === "smart" && plateau)) {
    time = (t[a] + t[b]) / 2;
    method = plateau ? "平顶中心" : "峰顶中心";
  } else if (feature === "front" || feature === "back") {
    const front = feature === "front",
      step = front ? -1 : 1;
    const half = (top + (front ? lowL : lowR)) / 2;
    let i = front ? a : b;
    while (i > left && i < right && y[i] > half) i += step;
    if (y[i] > half || y[i] === y[i - step]) throw Error("半高点不明确，请手动指定");
    time = t[i] + ((half - y[i]) * (t[i - step] - t[i])) / (y[i - step] - y[i]);
    method = front ? "前沿半高" : "后沿半高";
  }
  return { ref: time * 60, method };
}
export function alignmentFor(draft, target) {
  const { ref = null, override = null, method = "未设置" } = draft || {};
  if (ref === null && override === null) return null;
  return { ref, method, target, shift: override ?? target - ref, manual: override !== null };
}
export function csvCell(value) {
  if (typeof value !== "string") return value ?? "";
  const safe = /^\s*[=+@-]/.test(value) ? "'" + value : value;
  return /[",\r\n]/.test(safe) ? '"' + safe.replaceAll('"', '""') + '"' : safe;
}

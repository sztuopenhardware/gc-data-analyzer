import { nearest } from "./core.mjs";
export const esc = (s) =>
  String(s)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
export function fmt(x, digits = 6) {
  return x == null ? "—" : String(+x.toPrecision(digits));
}
function ticks(a, b, n) {
  const step = (b - a) / n,
    base = 10 ** Math.floor(Math.log10(step));
  const dist = base * [1, 2, 2.5, 4, 5, 8, 10].find((k) => k >= step / base - 1e-9),
    list = [];
  if (!Number.isFinite(dist) || dist <= 0) return list;
  const start = Math.ceil(a / dist - 1e-9);
  for (let i = 0; i < 100 && (start + i) * dist <= b + dist * 1e-8; i++) list.push((start + i) * dist);
  return list;
}
export function range(y) {
  let min = Infinity,
    max = -Infinity;
  for (const v of y) {
    if (v < min) min = v;
    if (v > max) max = v;
  }
  return [min, max];
}
// Retain extrema as well as the first/last points for each screen column.
function trace(series, x, y, a, b, full) {
  const { t, values } = series;
  if (t[0] > b || t.at(-1) < a) return "";
  let first = Math.max(0, nearest(t, a) - 1),
    last = Math.min(t.length - 1, nearest(t, b) + 1);
  const coords = [];
  let prev = -1;
  const emit = (i) => {
    if (prev !== i) coords.push(`${x(t[i]).toFixed(3)},${y(values[i]).toFixed(3)}`);
    prev = i;
  };
  for (let i = first; i <= last; ) {
    let end = i,
      mi = i,
      ma = i,
      px = Math.floor(x(t[i]));
    if (!full)
      while (end < last && Math.floor(x(t[end + 1])) === px) {
        end++;
        if (values[end] < values[mi]) mi = end;
        if (values[end] > values[ma]) ma = end;
      }
    emit(i);
    emit(Math.min(mi, ma));
    emit(Math.max(mi, ma));
    emit(end);
    i = end + 1;
  }
  return coords.join(" ");
}
export function draw(
  { series, stacked, view, stroke, paper, markers, axisTitle },
  width,
  height,
  full = false,
) {
  const rows = stacked ? series.map((s) => [s]) : [series];
  const W = Math.max(310, Math.floor(width)),
    n = rows.length,
    small = W < 600;
  const L = small ? 67 : 92,
    R = W - (small ? 16 : 30),
    gap = (paper ? 9 : 14) + (!view.linked && n > 1 ? 23 : 0);
  const f = small ? 11 : 13,
    ink = paper ? "#171717" : "#52637b",
    axis = paper ? "#222" : "#bdc9d9";
  const out = [];
  const text = (x, y, s, anchor = "middle", size = f, color = ink, extra = "") =>
    out.push(
      `<text x="${x}" y="${y}" text-anchor="${anchor}" font-size="${size}" fill="${color}" ${extra}>${esc(s)}</text>`,
    );
  const line = (x1, y1, x2, y2, c = axis, extra = "") =>
    out.push(`<path d="M ${x1} ${y1} L ${x2} ${y2}" stroke="${c}" ${extra}/>`);
  const measure = document.createElement("canvas").getContext("2d");
  measure.font = `500 ${f}px "Microsoft YaHei", sans-serif`;
  const legends = rows.map((row) => {
    let left = L,
      top = 0;
    const items = [];
    for (const s of row) {
      let label = s.title;
      while (label.length > 3 && measure.measureText(label).width > R - L - 43)
        label = label.slice(0, -2) + "…";
      const length = measure.measureText(label).width + 49;
      if (left > L && left + length > R + 12) {
        top += 22;
        left = L;
      }
      items.push({ left, top, label, color: s.color });
      left += length;
    }
    return { items, h: top + 31 };
  });
  const ph = Math.max(
    n === 1 ? 295 : 110,
    Math.floor((height - 66 - gap * (n - 1) - legends.reduce((a, c) => a + c.h, 0)) / n),
  );
  const sameUnit = series.every((s) => s.unit === series[0].unit);
  let top = 3;
  const boxes = [];
  rows.forEach((row, j) => {
    const {
      x: [a, b],
      y: [min, max],
      empty,
    } = view.axes[j];
    const X = (v) => L + ((R - L) * (v - a)) / (b - a);
    const tickX = ticks(a, b, Math.max(2, Math.floor((R - L) / (b - a < 0.01 ? 88 : 62))));
    const T = top + legends[j].h,
      B = T + ph,
      Y = (v) => B - (ph * (v - min)) / (max - min);
    boxes.push({ T, B, row });
    out.push(
      `<clipPath id="r${j}"><rect x="${L}" y="${T}" width="${R - L}" height="${ph}"/></clipPath>`,
    );
    for (const item of legends[j].items) {
      line(
        item.left,
        top + 14 + item.top,
        item.left + 19,
        top + 14 + item.top,
        item.color,
        'stroke-width="2.5"',
      );
      text(
        item.left + 26,
        top + 18 + item.top,
        item.label,
        "start",
        f,
        paper ? "#111" : "#233650",
        'font-weight="500"',
      );
    }
    for (const v of ticks(min, max, Math.min(7, Math.max(4, Math.floor(ph / 30))))) {
      const y = Y(v);
      if (!paper) line(L, y, R, y, "#e0e7ef", 'stroke-dasharray="3 4"');
      line(L, y, L + (paper ? 5 : -4), y);
      if (paper) line(R, y, R - 5, y);
      const precision = Math.max(5, Math.min(12, Math.ceil(Math.log10(Math.abs(v) / (max - min))) + 2));
      const val =
        Math.abs(v) >= 1e5 || (Math.abs(v) > 0 && Math.abs(v) < 0.001)
          ? v.toExponential(Math.max(1, precision - 4))
          : fmt(v, precision);
      text(L - 9, y + 4, val, "end", Math.min(f, (L - 30) / (val.length * 0.54)));
    }
    for (const v of tickX) {
      const x = X(v);
      line(x, B, x, B + (paper ? -5 : 4));
      if (paper) line(x, T, x, T + 5);
      if (j === n - 1 || !view.linked) text(x, B + 21, fmt(v, 11), x > W - 34 ? "end" : "middle");
    }
    line(L, T, L, B);
    line(L, B, R, B);
    if (paper) {
      line(L, T, R, T);
      line(R, T, R, B);
    }
    if (!sameUnit && stacked)
      text(
        0,
        0,
        row[0].unit,
        "middle",
        f,
        ink,
        `transform="translate(${small ? 12 : 20} ${(T + B) / 2}) rotate(-90)"`,
      );
    out.push(`<g clip-path="url(#r${j})">`);
    if (empty) text((L + R) / 2, (T + B) / 2, "该时间范围内无采样点");
    else
      for (const s of row) {
        const points = trace(s, X, Y, a, b, full);
        if (points)
          out.push(
            `<polyline data-trace="${series.indexOf(s)}" points="${points}" fill="none" stroke="${s.color}" stroke-width="${stroke}" stroke-linejoin="round"/>`,
          );
      }
    for (const s of row) {
      if (s.ref == null || s.ref < a || s.ref > b) continue;
      const x = X(s.ref),
        y = Y(s.values[nearest(s.t, s.ref)]);
      out.push('<g data-trace="' + series.indexOf(s) + '">');
      line(x, T, x, B, s.color, 'stroke-dasharray="5 4" stroke-width="1.25"');
      out.push(
        `<circle cx="${x}" cy="${y}" r="4" stroke="white" stroke-width="1.5" fill="${s.color}"/></g>`,
      );
    }
    for (const mark of markers) {
      if (mark[2] < 0 || mark[3] < a || mark[3] > b) continue;
      const x = X(mark[3]);
      line(x, T, x, B, "#c76516", 'stroke-dasharray="4 4"');
      out.push(`<circle cx="${x}" cy="${Y(mark[4])}" r="4" fill="#c76516"/>`);
    }
    out.push("</g>");
    top = B + gap;
  });
  const H = boxes.at(-1).B + 58;
  if (sameUnit || !stacked)
    text(
      0,
      0,
      sameUnit
        ? series[0].unit === "归一化"
          ? "归一化响应"
          : `响应信号 (${series[0].unit})`
        : "缩放值（各曲线单位见图例）",
      "middle",
      f + 1,
      ink,
      `transform="translate(${small ? 12 : 20} ${H / 2 - 15}) rotate(-90)"`,
    );
  text((L + R) / 2, H - 10, axisTitle || "保留时间 (min)", "middle", f + 1);
  const font = paper ? "'Times New Roman', SimSun, serif" : "'Segoe UI', 'Microsoft YaHei', sans-serif";
  return {
    W,
    H,
    L,
    R,
    boxes,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="${font}" role="img" aria-label="气相色谱图"><rect width="100%" height="100%" fill="white"/>${out.join("")}</svg>`,
  };
}
export function save(blob, name) {
  const url = URL.createObjectURL(blob),
    a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
// Replace the browser's default pHYs with 600 dots per inch (pixels/metre).
export function density(bytes) {
  const chunk = new Uint8Array(21),
    view = new DataView(chunk.buffer);
  view.setUint32(0, 9);
  chunk.set([112, 72, 89, 115], 4);
  view.setUint32(8, 23622);
  view.setUint32(12, 23622);
  chunk[16] = 1;
  let crc = -1;
  for (let i = 4; i < 17; i++) {
    crc ^= chunk[i];
    for (let j = 0; j < 8; j++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  view.setUint32(17, ~crc);
  const parts = [bytes.slice(0, 33), chunk],
    data = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  for (let i = 33; i < bytes.length; ) {
    const end = i + 12 + data.getUint32(i);
    if (data.getUint32(i + 4) !== 0x70485973) parts.push(bytes.slice(i, end));
    i = end;
  }
  return new Blob(parts, { type: "image/png" });
}
export async function image(config, type) {
  const { svg, W, H } = draw(
    config,
    1100,
    config.stacked ? Math.max(640, config.series.length * 245) : 640,
    true,
  );
  const blob = new Blob([svg], { type: "image/svg+xml;charset=utf-8" });
  if (type === "svg") return save(blob, "GC-plot.svg");
  const canvas = document.createElement("canvas");
  canvas.width = 4800;
  canvas.height = Math.round((4800 * H) / W);
  if (canvas.height > 12000) throw Error("图片过高，请减少堆叠曲线或导出 SVG");
  const im = new Image(),
    src = URL.createObjectURL(blob);
  try {
    im.src = src;
    await im.decode();
    canvas.getContext("2d").drawImage(im, 0, 0, canvas.width, canvas.height);
  } finally {
    URL.revokeObjectURL(src);
  }
  const png = await new Promise((resolve) => canvas.toBlob(resolve));
  if (!png) throw Error("图片生成失败，请改用 SVG");
  save(density(new Uint8Array(await png.arrayBuffer())), "GC-plot-600dpi.png");
}

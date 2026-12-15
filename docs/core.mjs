export const palette = ["#265fda", "#029786", "#de7626", "#8050cb", "#bc486b", "#34647b", "#89801f"];
export const offsets = [-5, -3, -1, 1, 3, 5];
const numeric = (s) => s?.trim() !== "" && Number.isFinite(Number(s));
function row(s, sep) {
  let fields = [],
    part = "",
    quoted = false;
  for (let i = 0; i < s.length; i++) {
    if (s[i] === '"') {
      if (quoted && s[i + 1] === '"') {
        part += '"';
        i++;
      } else quoted = !quoted;
    } else if (s[i] === sep && !quoted) {
      fields.push(part.trim());
      part = "";
    } else part += s[i];
  }
  if (quoted) throw Error("不支持未闭合或跨行的引号");
  return [...fields, part.trim()];
}
export function parseCSV(name, text) {
  const lines = text
    .replace(/^\uFEFF/, "")
    .split(/\r\n?|\n/)
    .filter((l) => l.trim());
  const sep = [",", ";", "\t"].sort(
    (a, b) => row(lines[0] || "", b).length - row(lines[0] || "", a).length,
  )[0];
  if (lines.length < 2) throw Error("文件至少需要两行数据");
  const first = row(lines[0], sep),
    header = !first.every(numeric);
  if (first.length < 2) throw Error("需要时间或序号列和至少一个信号列");
  const names = header ? first : first.map((_, i) => (i ? "ch" + i : "时间"));
  if (header) lines.shift();
  const cols = names.map(() => new Float64Array(lines.length));
  lines.forEach((line, i) => {
    const items = row(line, sep);
    if (items.length !== cols.length || !items.every(numeric))
      throw Error(`数据行 ${i + 1} 列数异常、空白或非数值`);
    items.forEach((v, j) => (cols[j][i] = Number(v)));
    if (i && cols[0][i] <= cols[0][i - 1]) throw Error(`数据行 ${i + 1} 的时间或序号未递增`);
  });
  const match = name.match(/(?:通道|ch(?:annel)?)\s*[-_]?\s*(\d+)/i);
  const ch = match
    ? names.findIndex(
        (n, i) => i > 0 && new RegExp(`^(?:ch(?:annel)?|通道)\\s*0*${+match[1]}(?:$|\\D)`, "i").test(n),
      )
    : -1;
  const mode = /^(num(ber)?|index|point|序号|采样点|点号|no\.?)$/i.test(names[0])
    ? "num"
    : /秒|\b(s|sec|seconds?)\b/i.test(names[0])
      ? "sec"
      : "min";
  const label = name.replace(/\.csv$/i, "");
  return {
    name,
    label,
    cols,
    names,
    ch: ch > 0 ? ch : 1,
    mode,
    rate: 100,
    trim: true,
    visible: true,
    warning: ch < 0 && (match || names.length > 2) ? "未自动匹配通道，请手动确认" : "",
    color: palette[0],
  };
}
export function extract(f) {
  const c = f.cols[f.ch],
    x = f.cols[0];
  let n = c.length;
  if (f.trim) while (n && c[n - 1] === 0) n--;
  if (n < 2) throw Error("有效数据不足，请更换通道或关闭去尾零");
  if (f.mode === "num" && !(f.rate > 0 && Number.isFinite(f.rate))) throw Error("采样频率必须大于零");
  const t = x
    .slice(0, n)
    .map((v) => (f.mode === "num" ? (v - x[0]) / (60 * f.rate) : f.mode === "sec" ? v / 60 : v));
  const y = c.subarray(0, n),
    dt = (t[n - 1] - t[0]) / (n - 1);
  if (!Number.isFinite(dt) || dt <= 0) throw Error("时间范围无效");
  let uniform = true;
  for (let i = 1; i < n; i++) if (Math.abs(t[i] - t[i - 1] - dt) > dt * 0.01) uniform = false;
  return { t, y, dt, uniform, trimmed: c.length - n };
}
export function nearest(t, x) {
  let l = 0,
    r = t.length - 1;
  while (l < r) {
    const m = (l + r) >> 1;
    if (t[m] < x) l = m + 1;
    else r = m;
  }
  return l && x - t[l - 1] <= t[l] - x ? l - 1 : l;
}
export function slopes({ t, y }, input, mode) {
  const tokens = input
    .trim()
    .split(/[\s,，;；]+/)
    .filter(Boolean);
  if (!tokens.length || tokens.length > 1000) throw Error("请输入 1 至 1000 个目标点");
  return tokens.map((s) => {
    const v = Number(s);
    if (!Number.isFinite(v) || (mode === "index" && !Number.isInteger(v)))
      throw Error("请检查输入值，索引必须为整数");
    const i = mode === "index" ? v : nearest(t, v);
    if (i < 0 || i >= t.length) return [v, mode, -1, ...Array(14).fill(null)];
    return [
      v,
      mode,
      i,
      t[i],
      y[i],
      ...offsets.flatMap((sec) => {
        const j = nearest(t, t[i] + sec / 60);
        return [t[j], i === j ? null : (y[j] - y[i]) / (t[j] - t[i])];
      }),
    ];
  });
}
// Local polynomial least-squares fit. Reorthogonalize the scaled Vandermonde
// columns, then solve R^T z = derivative basis, weights = Q z.
export function sg({ y, dt, uniform }, width, order) {
  if (!uniform) throw Error("采样间隔不均匀（偏差超过 1%），请先重采样再计算导数");
  if (!Number.isInteger(width) || width < 3 || width > 1001 || width > y.length || !(width % 2))
    throw Error("窗口须为 3–1001 的奇数，且不能超过有效点数");
  if (!Number.isInteger(order) || order < 1 || order > 8 || order >= width)
    throw Error("阶数须为 1–8 的整数且小于窗口");
  const h = width >> 1,
    Q = [],
    R = [];
  for (let j = 0; j <= order; j++) {
    const u = Float64Array.from({ length: width }, (_, i) => ((i - h) / h) ** j);
    R[j] = new Float64Array(j + 1);
    for (let pass = 0; pass < 2; pass++)
      for (let k = 0; k < j; k++) {
        let dot = 0;
        for (let i = 0; i < width; i++) dot += u[i] * Q[k][i];
        R[j][k] += dot;
        for (let i = 0; i < width; i++) u[i] -= dot * Q[k][i];
      }
    R[j][j] = Math.sqrt(u.reduce((a, b) => a + b * b, 0));
    Q.push(u.map((v) => v / R[j][j]));
  }
  function weights(x, d) {
    const z = [],
      w = new Float64Array(width);
    for (let j = 0; j <= order; j++) {
      let a = j < d ? 0 : ((d === 0 ? 1 : d === 1 ? j : j * (j - 1)) * x ** (j - d)) / (h * dt) ** d;
      for (let k = 0; k < j; k++) a -= R[j][k] * z[k];
      z[j] = a / R[j][j];
      for (let i = 0; i < width; i++) w[i] += z[j] * Q[j][i];
    }
    return w;
  }
  return [0, 1, 2].map((d) => {
    const center = weights(0, d);
    return y.map((value, i) => {
      const start = Math.max(0, Math.min(i - h, y.length - width));
      const w = start === i - h ? center : weights((i - start - h) / h, d);
      let sum = d ? 0 : value;
      for (let k = 0; k < width; k++) sum += w[k] * (y[start + k] - value);
      return sum;
    });
  });
}
export function examples() {
  const peaks = [
    [0.24, 0.54, 0.83, 1.06, 1.52, 1.88, 2.14],
    [0.29, 0.63, 0.89, 1.24, 1.57, 1.85, 2.26],
    [0.32, 0.58, 0.92, 1.19, 1.67, 1.98, 2.38],
  ];
  const heights = [
    [86, 390, 152, 730, 302, 104, 182],
    [165, 630, 194, 283, 420, 198, 48],
    [54, 244, 806, 364, 146, 435, 118],
  ];
  return peaks.map((ps, j) => {
    const x = Float64Array.from({ length: 16801 }, (_, i) => i + 1);
    const y = x.map((v, i) => {
      const t = i / 6000;
      return (
        12 +
        2 * Math.sin(10 * t) +
        Math.sin(i * i + 6 * j) * 1.3 +
        ps.reduce((a, p, k) => {
          const u = (t - p) / (0.006 + 0.003 * ((k + j) % 3));
          return (
            a +
            heights[j][k] *
              (0.85 * Math.exp(-u * u * 0.5) + 0.15 * Math.exp(-Math.abs(u) / (u < 0 ? 0.8 : 3)))
          );
        }, 0)
      );
    });
    const label = "标准样品 " + String.fromCharCode(65 + j);
    return {
      name: label + ".csv",
      label,
      cols: [x, y],
      names: ["num", "ch1"],
      ch: 1,
      mode: "num",
      rate: 100,
      trim: true,
      visible: true,
      color: palette[j],
      demo: true,
    };
  });
}

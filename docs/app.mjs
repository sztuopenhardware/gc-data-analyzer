import { palette, offsets, parseCSV, extract, nearest, sg, slopes, examples } from "./core.mjs";
import { draw, fmt, esc, range, save, image } from "./plot.mjs";
const $ = (id) => document.getElementById(id),
  all = (s) => [...document.querySelectorAll(s)];
const icons = {
  shield: "M12 2 3 6v6q1 7 9 10 8-3 9-10V6Z M8 12l3 3 5-6",
  help: "M22 12a10 10 0 1 0-20 0 10 10 0 0 0 20 0 M9 9a3 3 0 1 1 4 3q-1 .5-1 2 M12 17h.1",
  up: "M12 16V3m-5 5 5-5 5 5 M4 14v6h16v-6",
  down: "M12 3v13m-5-5 5 5 5-5 M4 15v6h16v-6",
  plus: "M5 12h14M12 5v14",
  layers: "M2 7l10-5 10 5-10 5Z M2 12l10 5 10-5 M2 17l10 5 10-5",
  wave: "M2 12h4l3-9 5 18 3-9h5",
  slope: "M3 3v18h18M6 16l5-6 3 2 7-9",
  chev: "M6 9l6 6 6-6",
  stack: "M2 9h6l2-6 3 6h9M2 20h9l3-7 3 7h5",
  zoomin: "M18 10A8 8 0 1 1 2 10a8 8 0 0 1 16 0 M16 16l6 6M6 10h8M10 6v8",
  zoomout: "M18 10A8 8 0 1 1 2 10a8 8 0 0 1 16 0 M16 16l6 6M6 10h8",
  reset: "M3 4v6h6 M3 10a9 9 0 1 1 1 7",
  expand: "M3 9V3h6 M15 3h6v6 M21 15v6h-6M9 21H3v-6",
  mouse: "M5 10a7 7 0 0 1 14 0v5a7 7 0 0 1-14 0Z M12 7v4",
};
for (const el of all("[data-i]"))
  el.outerHTML = `<svg aria-hidden="true" class="icon" viewBox="0 0 24 24" stroke="currentColor" fill="none" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"><path d="${icons[el.dataset.i]}"/></svg>`;
let files = examples(),
  current = files[0],
  tab = "compare",
  stacked = true,
  sgStack = true,
  points = [],
  chart,
  config,
  extent,
  zoom = null,
  drag = null;
const titles = ["原始信号", "SG 平滑", "一阶导数", "二阶导数"];
$("scales").innerHTML = titles
  .map(
    (name, i) =>
      `<label><input id="show${i}" type="checkbox" checked> ${name} ×<input aria-label="${name}倍率" type="number" step="any" value="1" id="mult${i}"></label>`,
  )
  .join("");
function warn(msg = "") {
  $("warning").hidden = !msg;
  $("warning").firstElementChild.textContent = msg;
}
$("dismiss").onclick = () => warn();
$("help").onclick = () => $("guide").showModal();
$("close").onclick = () => $("guide").close();
function data(f) {
  return (f.data ??= extract(f));
}
function filtered() {
  const w = +$("window").value,
    p = +$("order").value,
    raw = data(current);
  if (raw.key !== `${w},${p}`) {
    raw.sg = sg(raw, w, p);
    raw.key = `${w},${p}`;
  }
  return raw.sg;
}
function choose(f) {
  if (f && f === current) return;
  current = f;
  points = [];
  $("targets").value = "";
  warn(f?.warning);
  refresh();
}
function list() {
  $("list").replaceChildren();
  $("count").textContent = files.length;
  for (const f of files) {
    const el = document.createElement("div");
    el.className = "file" + (f === current ? " active" : "");
    let desc;
    try {
      const { t } = data(f);
      desc = `${f.names[f.ch]} · ${t.length.toLocaleString("en-US")} 点 · ${(t.at(-1) - t[0]).toFixed(3)} min`;
    } catch {
      desc = "需要检查数据设置";
    }
    el.innerHTML = `<input type="checkbox" aria-label="参与对比" ${f.visible ? "checked" : ""}><input type="color" title="更改曲线颜色" aria-label="曲线颜色" value="${f.color}"><button class="select" title="${esc(f.name)}"><span>${esc(f.label)}</span><small>${esc(desc)}</small></button><button class="remove" aria-label="移除文件">×</button>`;
    const [check, color, sel, remove] = el.children;
    check.onchange = () => {
      f.visible = check.checked;
      render(true);
    };
    color.oninput = () => {
      f.color = color.value;
      render();
    };
    sel.onclick = () => choose(f);
    remove.onclick = () => {
      files = files.filter((g) => g !== f);
      if (f === current) choose(files[0]);
      else refresh();
    };
    $("list").append(el);
  }
}
function refresh(reset = true) {
  list();
  $("config").hidden = $("style").hidden = !current;
  $("demoNotice").hidden = !current?.demo;
  $("example").hidden = !!current;
  $("clear").disabled = !current;
  if (current) {
    const f = current;
    $("channel").replaceChildren(...f.names.slice(1).map((n, i) => new Option(n, i + 1)));
    for (const key of ["mode", "rate", "label"]) $(key).value = f[key];
    $("trim").checked = f.trim;
    $("channel").value = f.ch;
    $("rate").disabled = f.mode !== "num";
    try {
      $("trimmed").textContent = data(f).trimmed + " 点";
    } catch {
      $("trimmed").textContent = "";
    }
  }
  render(reset);
}
function update(keys) {
  if (!current) return;
  if ($("mode").value === "num" && !(+$("rate").value > 0)) {
    warn("采样频率必须大于零");
    $("rate").value = current.rate;
    return;
  }
  for (const f of keys) {
    f.mode = $("mode").value;
    f.trim = $("trim").checked;
    if (f.mode === "num") f.rate = +$("rate").value;
    if (f === current) {
      if (f.ch !== +$("channel").value) f.warning = "";
      f.ch = +$("channel").value;
    }
    f.data = null;
  }
  points = [];
  warn();
  refresh();
}
for (const k of ["mode", "trim", "channel", "rate"]) $(k).onchange = () => update([current]);
$("batch").onclick = () => update(files);
$("label").onchange = () => {
  current.label = $("label").value.trim() || current.name;
  refresh(false);
};
for (const el of all("#signal input,#adjust,#unit,#paper,#width")) el.onchange = () => render();
$("clear").onclick = () => {
  files = [];
  choose(null);
};
$("example").onclick = () => {
  files = examples();
  choose(files[0]);
};
async function load(incoming) {
  const good = [],
    errors = [];
  for (const file of incoming) {
    try {
      if (!/\.(csv|tsv|txt)$/i.test(file.name)) throw Error("请选择 CSV、TSV 或 TXT 文件");
      const buf = await file.arrayBuffer();
      let text;
      try {
        text = new TextDecoder("utf-8", { fatal: true }).decode(buf);
      } catch {
        text = new TextDecoder("gb18030").decode(buf);
      }
      const f = parseCSV(file.name, text);
      f.color = palette[((files[0]?.demo ? 0 : files.length) + good.length) % palette.length];
      if (f.warning) errors.push(`${f.name}：${f.warning}`);
      good.push(f);
    } catch (e) {
      errors.push(`${file.name}：${e.message}`);
    }
  }
  if (good.length) {
    if (files[0]?.demo) files = [];
    files.push(...good);
    choose(good[0]);
  }
  if (errors.length) warn(errors.join("\n"));
}
$("drop").onclick = $("upload").onclick = () => $("input").click();
$("input").onchange = (e) => {
  load([...e.target.files]);
  e.target.value = "";
};
window.ondragover = (e) => {
  e.preventDefault();
  $("veil").hidden = false;
};
window.ondragleave = (e) => {
  if (!e.relatedTarget) $("veil").hidden = true;
};
window.ondrop = (e) => {
  e.preventDefault();
  $("veil").hidden = true;
  load([...e.dataTransfer.files]);
};
function toggle(key, fn) {
  const buttons = all(`[data-${key}]`);
  buttons.forEach(
    (b) =>
      (b.onclick = () => {
        buttons.forEach((el) => el.classList.toggle("on", el === b));
        fn(b.dataset[key]);
        render(true);
      }),
  );
}
toggle("tab", (v) => {
  tab = v;
  for (const k of ["compare", "signal", "slope"]) $(k).hidden = k !== tab;
});
toggle("view", (v) => (stacked = v === "stack"));
toggle("sg", (v) => (sgStack = v === "stack"));
function curve(t, values, title, color, unit) {
  const [min, max] = range(values);
  if (!Number.isFinite(min + max)) throw Error("信号超出可绘制范围");
  return { t, values, title, color, unit, min, max };
}
function seriesForTab() {
  const unit = $("unit").value;
  if (tab === "compare")
    return files
      .filter((f) => f.visible)
      .map((f) => {
        const { t, y } = data(f),
          mode = $("adjust").value;
        let v = y;
        if (mode === "zero") v = y.map((x) => x - y[0]);
        if (mode === "norm") {
          const [lo, hi] = range(y);
          v = y.map((x) => (x - lo) / (hi - lo || 1));
        }
        return curve(t, v, `${f.label} · ${f.names[f.ch]}`, f.color, mode === "norm" ? "归一化" : unit);
      });
  const { t, y } = data(current);
  if (tab === "slope")
    return [curve(t, y, current.label + " · " + current.names[current.ch], current.color, unit)];
  return [y, ...filtered()].flatMap((values, i) => {
    const mult = +$("mult" + i).value;
    if (!$("show" + i).checked) return [];
    if (!Number.isFinite(mult) || !$("mult" + i).value) throw Error("倍率需为数值");
    const u = unit + ["", "", "/min", "/min²"][i];
    return [
      curve(
        t,
        mult === 1 ? values : values.map((v) => v * mult),
        titles[i] + (sgStack ? "" : ` (${u})`) + (mult === 1 ? "" : ` × ${mult}`),
        palette[i],
        u,
      ),
    ];
  });
}
function render(reset = false) {
  if (reset) zoom = null;
  hideTip();
  chart = config = null;
  $("status").textContent = $("info").textContent = "";
  $("results").hidden = tab !== "slope" || !points.length;
  $("calculate").disabled = !current;
  $("hint").textContent =
    tab === "slope" ? "单击添加目标 · 拖动平移 · 点击复位按钮还原" : "滚轮缩放 · 拖动平移 · 双击复位";
  for (const b of all("[data-output]"))
    b.disabled = !current || (b.dataset.output === "slope" && !points.length);
  if (points.length && tab === "slope") displayRows();
  try {
    if (!current) throw Error("导入 CSV 或载入示例数据开始分析");
    const series = seriesForTab();
    if (!series.length) throw Error("请至少勾选一条曲线");
    extent = [Math.min(...series.map((s) => s.t[0])), Math.max(...series.map((s) => s.t.at(-1)))];
    if (zoom && (zoom[0] < extent[0] || zoom[1] > extent[1])) zoom = null;
    config = {
      series,
      stacked: tab === "compare" ? stacked : tab === "signal" ? sgStack : false,
      domain: zoom || extent,
      stroke: Math.max(0.5, Math.min(6, +$("width").value || 1.7)),
      paper: $("paper").checked,
      markers: tab === "slope" ? points : [],
    };
    $("info").textContent =
      tab === "compare"
        ? `${series.length} 条曲线 · ${stacked ? "共享时间轴，独立纵轴" : "共享时间轴与纵轴"}`
        : `${current.label} · ${current.names[current.ch]} · Δt ${fmt(data(current).dt * 60)} s`;
    paint();
  } catch (e) {
    $("drawing").innerHTML = `<div class="empty">${esc(e.message)}</div>`;
  }
}
function paint() {
  if (!config) return;
  config.domain = zoom || extent;
  const wide = document.body.classList.contains("wide");
  chart = draw(config, $("plot").clientWidth, Math.max(480, innerHeight - (wide ? 246 : 342)));
  $("drawing").innerHTML = chart.svg;
  $("status").textContent = config.domain.map((x) => fmt(x)).join(" – ") + " min";
}
new ResizeObserver(() => paint()).observe($("plot"));
window.addEventListener("resize", paint);
$("expand").onclick = () => document.body.classList.toggle("wide");
window.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    document.body.classList.remove("wide");
    $("options").hidden = true;
  }
});
function limit(start, width) {
  const [a, b] = extent;
  const w = Math.min(b - a, Math.max((b - a) * 0.0001, width));
  const lo = Math.max(a, Math.min(start, b - w));
  zoom = w >= b - a ? null : [lo, lo + w];
  paint();
}
function magnify(factor, frac = 0.5) {
  if (!config) return;
  hideTip();
  const [l, r] = config.domain;
  limit(l + (r - l) * (1 - factor) * frac, (r - l) * factor);
}
$("zoomIn").onclick = () => magnify(0.65);
$("zoomOut").onclick = () => magnify(1.6);
$("reset").onclick = () => {
  zoom = null;
  paint();
};
const plot = $("plot");
function xy(e) {
  const rect = plot.getBoundingClientRect(),
    x = ((e.clientX - rect.left) * chart.W) / rect.width,
    y = ((e.clientY - rect.top) * chart.H) / rect.height;
  return { x, y, frac: (x - chart.L) / (chart.R - chart.L) };
}
function hideTip() {
  $("tooltip").hidden = $("cursor").hidden = true;
}
plot.onwheel = (e) => {
  if (!chart) return;
  const { frac } = xy(e);
  if (frac < 0 || frac > 1) return;
  e.preventDefault();
  magnify(e.deltaY < 0 ? 0.8 : 1.25, frac);
};
plot.onpointerdown = (e) => {
  if (!chart || e.button !== 0) return;
  const { frac } = xy(e);
  if (frac < 0 || frac > 1) return;
  plot.setPointerCapture(e.pointerId);
  drag = { frac, domain: config.domain, moved: false };
};
plot.onpointercancel = () => (drag = null);
plot.onpointerleave = hideTip;
plot.onpointermove = (e) => {
  if (!chart) return;
  const { x, y, frac } = xy(e);
  hideTip();
  if (drag) {
    const [a, b] = drag.domain;
    if (Math.abs(drag.frac - frac) * (chart.R - chart.L) > 3) drag.moved = true;
    if (drag.moved) limit(a + (drag.frac - frac) * (b - a), b - a);
    return;
  }
  if (frac < 0 || frac > 1) return;
  const [a, b] = config.domain,
    t = a + (b - a) * frac,
    tip = $("tooltip"),
    cursor = $("cursor");
  const rows = config.series
    .filter((s) => t >= s.t[0] && t <= s.t.at(-1))
    .map((s) => {
      const i = nearest(s.t, t);
      return `${s.title}：${fmt(s.values[i])} ${s.unit}`;
    });
  if (!rows.length) return;
  cursor.hidden = tip.hidden = false;
  cursor.style.cssText = `left:${x}px;top:${chart.boxes[0].T}px;height:${chart.boxes.at(-1).B - chart.boxes[0].T}px`;
  tip.textContent = [`${t.toFixed(6)} min`, ...rows].join("\n");
  tip.style.left =
    Math.max(0, x + tip.offsetWidth + 20 > chart.W ? x - tip.offsetWidth - 12 : x + 12) + "px";
  tip.style.top = Math.max(0, Math.min(y, chart.H - tip.offsetHeight)) + "px";
};
plot.onpointerup = (e) => {
  const old = drag;
  drag = null;
  if (!chart || !old || old.moved || tab !== "slope") return;
  const { frac } = xy(e),
    [a, b] = config.domain,
    t = data(current).t,
    i = nearest(t, a + (b - a) * frac);
  const add = $("targetMode").value === "time" ? fmt(t[i], 12) : i;
  $("targets").value = [$("targets").value.trim(), add].filter((x) => x !== "").join(", ");
  calculate();
};
plot.ondblclick = () => {
  if (tab !== "slope") $("reset").click();
};
function calculate() {
  if (!current) return;
  try {
    points = slopes(data(current), $("targets").value, $("targetMode").value);
    warn();
  } catch (e) {
    points = [];
    warn(e.message);
  }
  render();
}
$("calculate").onclick = calculate;
$("targets").onkeydown = (e) => {
  if (e.key === "Enter") calculate();
};
$("targetMode").onchange = () => {
  $("targets").value = "";
  points = [];
  render();
};
$("targets").oninput = () => {
  if (points.length) {
    points = [];
    render();
  }
};
function headers() {
  return [
    "输入值",
    "模式",
    "中心索引",
    "中心时间 (min)",
    `中心信号 (${$("unit").value})`,
    ...offsets.flatMap((v) => [
      `${v > 0 ? "+" : ""}${v}s 实际时间 (min)`,
      `${v > 0 ? "+" : ""}${v}s 斜率 (${$("unit").value}/min)`,
    ]),
  ];
}
function displayRows() {
  $("note").textContent = "使用原始信号。偏移超出范围时取最近端点，重合或索引越界显示 —。";
  $("table").innerHTML = `<table><thead><tr>${headers()
    .map((h) => `<th>${esc(h)}</th>`)
    .join(
      "",
    )}</tr></thead><tbody>${points.map((r) => `<tr>${r.map((v) => `<td>${typeof v === "string" ? esc(v) : fmt(v, 9)}</td>`).join("")}</tr>`).join("")}</tbody></table>`;
}
$("copy").onclick = async () => {
  try {
    await navigator.clipboard.writeText([headers(), ...points].map((r) => r.join("\t")).join("\n"));
    $("copy").textContent = "已复制";
    setTimeout(() => ($("copy").textContent = "复制表格"), 1600);
  } catch {
    warn("无法访问剪贴板，请导出 CSV");
  }
};
$("export").onclick = () => ($("options").hidden = !$("options").hidden);
document.addEventListener("click", (e) => {
  if (!e.target.closest(".menu")) $("options").hidden = true;
});
function csv(rows, name) {
  save(
    new Blob(["\ufeff", rows.map((row) => row.join(",")).join("\r\n")], {
      type: "text/csv;charset=utf-8",
    }),
    name + ".csv",
  );
}
for (const btn of all("[data-output]"))
  btn.onclick = async () => {
    $("options").hidden = true;
    const type = btn.dataset.output;
    try {
      if (["png", "svg"].includes(type)) {
        if (!config) throw Error("当前没有可导出的谱图");
        await image(config, type);
        return;
      }
      const file =
        current.label.replace(/[\\/:*?"<>|]/g, "_") +
        "-" +
        current.names[current.ch].replace(/[\\/:*?"<>|]/g, "_");
      if (type === "slope") {
        csv([headers(), ...points], file + "-slopes");
        return;
      }
      const { t, y } = data(current),
        u = $("unit").value,
        cols = [t, y],
        head = ["Time (min)", `Signal (${u})`];
      if (type === "sg") {
        cols.push(...filtered());
        head.push(`SG (${u})`, `D1 (${u}/min)`, `D2 (${u}/min²)`);
      }
      csv([head, ...Array.from(t, (_, i) => cols.map((c) => c[i]))], file + "-" + type);
    } catch (e) {
      warn("导出失败：" + e.message);
    }
  };
refresh();

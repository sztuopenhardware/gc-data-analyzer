import { palette, offsets, parseCSV, extract, nearest, sg, slopes, examples } from "./core.mjs";
import { draw, fmt, esc, range, save, image } from "./plot.mjs";
const $ = (id) => document.getElementById(id),
  all = (s) => [...document.querySelectorAll(s)];
import {
  initial,
  focus,
  toggleLink,
  bounded,
  zoomAround,
  localRange,
  ViewHistory,
  clamp,
  span,
  at,
} from "./view.mjs";
import { alignmentUI } from "./align-ui.mjs";
import { csvCell } from "./alignment.mjs";
const icons = {
  align: "M12 3v18M2 8h7m-3-3 3 3-3 3m16 5h-7m3-3-3 3 3 3",
  back: "M20 12H4m7-7-7 7 7 7",
  forward: "M4 12h16m-7-7 7 7-7 7",
  box: "M3 8V3h5m8 0h5v5M3 16v5h5m8 0h5v-5M7 12h10m-5-5v10",
  link: "M9 15l6-6M7 10l-3 3a5 5 0 0 0 7 7l3-3m3-3 3-3a5 5 0 0 0-7-7l-3 3",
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
  historyState,
  rows,
  linked = true,
  slopeClick,
  candidate,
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
  if (f?.visible) alignment.select(f);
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
      alignment.invalidate(f);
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
    const before = [f.mode, f.trim, f.rate, f.ch].join();
    f.mode = $("mode").value;
    f.trim = $("trim").checked;
    if (f.mode === "num") f.rate = +$("rate").value;
    if (f === current) {
      if (f.ch !== +$("channel").value) f.warning = "";
      f.ch = +$("channel").value;
    }
    if (before !== [f.mode, f.trim, f.rate, f.ch].join()) alignment.invalidate(f);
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
for (const el of all("#signal input,#adjust,#unit,#paper,#width"))
  el.onchange = () => render(el.matches("#signal input,#adjust"));
$("clear").onclick = () => {
  alignment.reset();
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
    if (files[0]?.demo) {
      alignment.reset();
      files = [];
    }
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
        return alignment.series(
          curve(t, v, `${f.label} · ${f.names[f.ch]}`, f.color, mode === "norm" ? "归一化" : unit),
          f,
        );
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
const alignment = alignmentUI({
  files: () => files,
  data,
  refresh: render,
  compare: () => tab === "compare",
  chart: () => chart,
  config: () => config,
  csv,
});
function render(reset = false, fine = false) {
  cancelDrag();
  slopeClick = null;
  if (reset) historyState = null;
  $("back").disabled = $("forward").disabled = true;
  hideTip();
  chart = config = null;
  $("status").textContent = $("info").textContent = "";
  $("results").hidden = tab !== "slope" || !points.length;
  $("calculate").disabled = !current;
  $("hint").textContent =
    (tab === "slope" ? "单击添加目标 · " : "") + "左键框选 · 右键平移 · 滚轮缩放 · 双击复位";
  for (const b of all("[data-output]"))
    b.disabled = !current || (b.dataset.output === "slope" && !points.length);
  if (points.length && tab === "slope") displayRows();
  try {
    if (!current) throw Error("导入 CSV 或载入示例数据开始分析");
    const series = seriesForTab();
    if (!series.length) throw Error("请至少勾选一条曲线");
    extent = [Math.min(...series.map((s) => s.t[0])), Math.max(...series.map((s) => s.t.at(-1)))];
    config = {
      series,
      axisTitle: alignment.axisTitle(),
      stacked: tab === "compare" ? stacked : tab === "signal" ? sgStack : false,
      stroke: Math.max(0.5, Math.min(6, +$("width").value || 1.7)),
      paper: $("paper").checked,
      markers: tab === "slope" ? points : [],
    };
    rows = config.stacked ? series.map((s) => [s]) : [series];
    if (fine && historyState) {
      const v = historyState.current;
      const axes = v.axes.map(
        (axis, i) => focus({ ...v, linked: false }, rows, i, axis.x, "pan").axes[i],
      );
      historyState = new ViewHistory({ ...v, axes });
    }
    historyState ??= new ViewHistory(initial(rows, extent, linked));
    paint();
  } catch (e) {
    $("drawing").innerHTML = `<div class="empty">${esc(e.message)}</div>`;
  }
  alignment.settings();
}
const plot = $("plot"),
  mode = () => $("boxMode").value;
function paint(preview = null) {
  if (!config) return;
  const view = preview || historyState.current;
  linked = view.linked;
  config.view = view;
  const wide = document.body.classList.contains("wide");
  chart = draw(config, plot.clientWidth, Math.max(480, innerHeight - (wide ? 276 : 372)));
  $("drawing").innerHTML = chart.svg;
  $("back").disabled = !historyState.canBack;
  $("forward").disabled = !historyState.canForward;
  $("link").disabled = rows.length === 1;
  $("link").setAttribute("aria-pressed", String(linked));
  $("info").textContent =
    tab === "compare"
      ? `${config.series.length} 条曲线 · ${!stacked ? "共享时间轴与纵轴" : linked ? "共享时间轴，独立纵轴" : "独立时间轴与纵轴"}`
      : `${current.label} · ${current.names[current.ch]} · Δt ${fmt(data(current).dt * 60)} s`;
  $("status").textContent =
    (!linked && rows.length > 1 ? `子图 ${view.active + 1} · ` : "") +
    view.axes[view.active].x.map((v) => fmt(v, 9)).join(" – ") +
    " min";
}
function resize() {
  cancelDrag();
  paint();
}
new ResizeObserver(resize).observe(plot);
window.addEventListener("resize", resize);
$("expand").onclick = () => document.body.classList.toggle("wide");
function commit(view, wheel = null) {
  hideTip();
  historyState.push(view, wheel);
  paint();
}
function step(direction) {
  if (!chart) return;
  cancelDrag();
  historyState.step(direction);
  paint();
}
$("back").onclick = () => step(-1);
$("forward").onclick = () => step(1);
$("link").onclick = () => {
  if (chart) commit(toggleLink(historyState.current, rows));
};
$("reset").onclick = () => {
  if (chart) {
    cancelDrag();
    commit(initial(rows, extent, linked));
  }
};
window.addEventListener("keydown", (e) => {
  if ($("guide").open) return;
  if (!drag) alignment.key(e);
  if (e.key === "Escape") {
    if (drag) {
      cancelDrag();
      return;
    }
    document.body.classList.remove("wide");
    $("options").hidden = true;
  }
  if (chart && e.altKey && !e.ctrlKey && !e.metaKey && ["ArrowLeft", "ArrowRight"].includes(e.key)) {
    e.preventDefault();
    step(e.key === "ArrowLeft" ? -1 : 1);
  }
});
function magnify(factor, index = historyState?.current.active, fraction = 0.5, wheel = false) {
  if (!chart || drag) return;
  const view = historyState.current,
    axis = view.axes[index];
  const x = zoomAround(axis.x, factor, fraction, extent);
  if (x[0] === axis.x[0] && x[1] === axis.x[1]) return;
  const next = focus(view, rows, index, x, mode(), mode() === "xy" && axis.manual ? axis.y : null);
  commit(next, wheel ? `${index}:${mode()}` : null);
}
$("zoomIn").onclick = () => magnify(0.65);
$("zoomOut").onclick = () => magnify(1.6);
function xy(e) {
  const r = plot.getBoundingClientRect(),
    x = ((e.clientX - r.left) * chart.W) / r.width,
    y = ((e.clientY - r.top) * chart.H) / r.height;
  const index = x < chart.L || x > chart.R ? -1 : chart.boxes.findIndex((b) => y >= b.T && y <= b.B);
  return { x, y, index, frac: (x - chart.L) / (chart.R - chart.L) };
}
function hideTip() {
  $("tooltip").hidden = $("cursor").hidden = true;
}
function tooltip(x, y, lines) {
  const tip = $("tooltip");
  tip.hidden = false;
  tip.textContent = lines.join("\n");
  tip.style.left =
    Math.max(0, x + tip.offsetWidth + 20 > chart.W ? x - tip.offsetWidth - 12 : x + 12) + "px";
  tip.style.top = Math.max(0, Math.min(y, chart.H - tip.offsetHeight)) + "px";
}
function hover({ x, y, index, frac }) {
  if (index < 0) return;
  const view = config.view,
    t = at(view.axes[index].x, frac);
  const group = linked ? config.series : rows[index];
  const lines = group
    .filter((s) => t >= s.t[0] && t <= s.t.at(-1))
    .map((s) => {
      const i = nearest(s.t, t);
      const line = s.title + "：" + fmt(s.values[i]) + " " + s.unit;
      if (!alignment.showing()) return line;
      return (
        line +
        "\n原始 " +
        fmt(s.original[i], 8) +
        " min · 调整后 " +
        fmt(s.t[i], 8) +
        " min（" +
        fmt(s.t[i] * 60, 8) +
        " s）"
      );
    });
  if (!lines.length) return;
  const top = chart.boxes[linked ? 0 : index].T,
    bottom = (linked ? chart.boxes.at(-1) : chart.boxes[index]).B;
  $("cursor").hidden = false;
  $("cursor").style.cssText = `left:${x}px;top:${top}px;height:${bottom - top}px`;
  tooltip(x, y, [`${t.toFixed(6)} min`, ...lines]);
}
plot.onwheel = (e) => {
  if (!chart || !e.deltaY) return;
  const p = xy(e);
  if (p.index < 0) return;
  e.preventDefault();
  magnify(e.deltaY < 0 ? 0.8 : 1.25, p.index, p.frac, true);
};
plot.oncontextmenu = (e) => {
  if (chart && (drag || xy(e).index >= 0)) e.preventDefault();
};
plot.onpointerdown = (e) => {
  if (!chart || drag || ![0, 2].includes(e.button)) return;
  candidate = null;
  const p = xy(e);
  if (p.index < 0) return;
  hideTip();
  historyState.endWheel();
  plot.setPointerCapture(e.pointerId);
  drag = {
    ...p,
    id: e.pointerId,
    pan: e.button === 2,
    moved: false,
    view: historyState.current,
    mode: mode(),
  };
  if (e.shiftKey && !drag.pan && tab === "compare") {
    if (!alignment.begin(drag, rows[p.index])) {
      endDrag();
      return;
    }
    plot.classList.add("shifting");
  }
  plot.classList.toggle("panning", drag.pan);
};
function endDrag() {
  const d = drag;
  drag = null;
  if (d && plot.hasPointerCapture(d.id)) plot.releasePointerCapture(d.id);
  $("selection").replaceChildren();
  plot.classList.remove("panning", "shifting");
  if (d?.shiftSeries) paint();
  hideTip();
}
function cancelDrag() {
  const restore = drag?.pan && drag.moved;
  endDrag();
  if (restore) paint();
}
plot.onpointercancel = plot.onlostpointercapture = (e) => {
  if (drag?.id === e.pointerId) cancelDrag();
};
plot.onpointerleave = hideTip;
window.addEventListener("blur", cancelDrag);
function selection(p, d) {
  const { T, B } = chart.boxes[d.index],
    axis = d.view.axes[d.index];
  const x = clamp(p.x, chart.L, chart.R),
    y = clamp(p.y, T, B);
  const x1 = Math.min(x, d.x),
    x2 = Math.max(x, d.x),
    y1 = Math.min(y, d.y),
    y2 = Math.max(y, d.y);
  const time = [x1, x2].map((v) => at(axis.x, (v - chart.L) / (chart.R - chart.L)));
  const rect = d.mode === "xy",
    signal = rect ? [y2, y1].map((v) => at(axis.y, (B - v) / (B - T))) : null;
  return { x, y, x1, x2, y1, y2, time, signal, valid: x2 - x1 >= 5 && (!rect || y2 - y1 >= 5) };
}
function showSelection(sel, d) {
  const { time, signal, x1, x2, y1, y2, x, y } = sel;
  const overlay = $("selection");
  overlay.replaceChildren();
  chart.boxes.forEach(({ T, B }, i) => {
    if (!linked && i !== d.index) return;
    const div = document.createElement("div"),
      rect = signal && i === d.index;
    div.style.cssText = `left:${x1}px;top:${rect ? y1 : T}px;width:${x2 - x1}px;height:${rect ? y2 - y1 : B - T}px`;
    if (i !== d.index) div.className = "secondary";
    overlay.append(div);
  });
  const row = rows[d.index],
    unit = row.every((s) => s.unit === row[0].unit) ? row[0].unit : "缩放值";
  const values = signal || localRange(row, time);
  tooltip(x, y, [
    `时间 ${fmt(time[0], 9)} – ${fmt(time[1], 9)} min`,
    `跨度 ${fmt(span(time))} min（${fmt(span(time) * 60)} s）`,
    values ? `信号 ${values.map((v) => fmt(v, 9)).join(" – ")} ${unit}` : "未选中采样点",
  ]);
}
function panTo(p, d) {
  const axis = d.view.axes[d.index],
    { T, B } = chart.boxes[d.index];
  const time = bounded(axis.x[0] + (d.frac - p.frac) * span(axis.x), span(axis.x), extent);
  let signal = null;
  if (axis.manual && d.mode === "xy") {
    const dy = ((p.y - d.y) * span(axis.y)) / (B - T);
    signal = axis.y.map((v) => v + dy);
  }
  return focus(d.view, rows, d.index, time, "pan", signal);
}
plot.onpointermove = (e) => {
  if (!chart) return;
  const p = xy(e);
  hideTip();
  if (!drag) return hover(p);
  if (drag.id !== e.pointerId) return;
  if (Math.hypot(p.x - drag.x, p.y - drag.y) >= 5) drag.moved = true;
  if (!drag.moved) return;
  if (drag.shiftSeries) {
    const s = drag.shiftSeries,
      delta = alignment.delta(drag, p.frac);
    const move = (p.frac - drag.frac) * (chart.R - chart.L);
    const idx = config.series.indexOf(s);
    for (const el of plot.querySelectorAll('[data-trace="' + idx + '"]'))
      el.setAttribute("transform", "translate(" + move + " 0)");
    tooltip(p.x, p.y, [s.f.label, "偏移量 " + fmt(s.offset + delta, 9) + " s"]);
    return;
  }
  if (drag.pan) paint(panTo(p, drag));
  else showSelection(selection(p, drag), drag);
};
function selectSlope(frac) {
  const t = data(current).t,
    i = nearest(t, at(config.view.axes[0].x, frac));
  const add = $("targetMode").value === "time" ? fmt(t[i], 12) : i;
  // Save the previous targets so a native double-click can undo its first click.
  const before = $("targets").value;
  $("targets").value = [before.trim(), add].filter((x) => x !== "").join(", ");
  calculate();
  slopeClick = before;
}
plot.onpointerup = (e) => {
  if (!chart || !drag || e.pointerId !== drag.id) return;
  const d = drag,
    p = xy(e);
  endDrag();
  if (d.shiftSeries) {
    if (Math.abs(p.x - d.x) >= 5) alignment.finish(d, p);
    return;
  }
  if (!d.moved && Math.hypot(p.x - d.x, p.y - d.y) < 5) {
    if (!d.pan && tab === "slope") candidate = d.frac;
    if (!d.pan && tab === "compare") candidate = { d, row: rows[d.index] };
    return;
  }
  if (d.pan) return commit(panTo(p, d));
  const sel = selection(p, d);
  if (!sel.valid) return;
  commit(focus(d.view, rows, d.index, sel.time, d.mode, sel.signal));
};
plot.onclick = (e) => {
  if (candidate != null && e.detail === 1) {
    if (tab === "slope") selectSlope(candidate);
    else if (tab === "compare") {
      alignment.clearPick();
      alignment.pick(candidate.d, candidate.row);
    }
  }
  candidate = null;
};
plot.ondblclick = (e) => {
  if (!chart || xy(e).index < 0) return;
  if (tab === "compare") alignment.undoPick();
  if (tab === "slope" && slopeClick !== null) {
    $("targets").value = slopeClick;
    if (slopeClick.trim()) calculate();
    else {
      points = [];
      render();
    }
  }
  $("reset").click();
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
    new Blob(["\ufeff", rows.map((row) => row.map(csvCell).join(",")).join("\r\n")], {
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
      if (["aligned", "params"].includes(type)) return alignment.exportData(type);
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

import { findReference, alignmentFor, shiftTime } from "./alignment.mjs";
import { esc } from "./plot.mjs";
import { at, span } from "./view.mjs";
const $ = (id) => document.getElementById(id);
const seconds = (v) => (v == null ? "" : String(+v.toFixed(9)));
export function alignmentUI({ files, data, refresh, compare, chart, config, csv }) {
  let open = location.hash === "#alignment-preview",
    after = false,
    selected,
    base,
    dirty = false,
    previousPick;
  const visible = () => files().filter((f) => f.visible);
  const applied = () => visible().some((f) => f.aligned);
  const showing = () => compare() && after && applied();
  const msg = (text) => ($("alignMsg").textContent = text);
  const mode = () => $("pickMode").value;
  const draft = (f) => f.draft ?? {};
  function target() {
    switch ($("target").value) {
      case "zero":
        return 0;
      case "base":
        return base?.draft?.ref ?? null;
      default:
        return $("custom").value === "" ? null : $("custom").valueAsNumber;
    }
  }
  function select(f) {
    selected = f;
    for (const [i, el] of [...$("entries").children].entries())
      el.classList.toggle("active", visible()[i] === f);
  }
  function settings() {
    const list = visible();
    if (!files().some((f) => f.draft || f.aligned) && !list.length) dirty = false;
    if (!list.includes(selected)) selected = list[0];
    if (!list.includes(base)) base = list[0];
    $("alignment").hidden = !compare() || !open;
    $("alignOpen").setAttribute("aria-expanded", String(open));
    $("compareTime").hidden = !applied();
    $("original").classList.toggle("on", !after);
    $("shifted").classList.toggle("on", after);
    $("feature").disabled = ["point", "manual"].includes(mode());
    $("base").hidden = $("target").value !== "base";
    $("custom").hidden = $("target").value !== "custom";
    $("base").replaceChildren(...list.map((f, i) => new Option(f.label, i, false, f === base)));
    const picking = mode() === "point" || mode() === "near";
    $("alignHelp").textContent =
      (picking
        ? (config()?.stacked ? "单击各子图" : "叠加时先选上表中的谱图，再单击曲线") +
          (mode() === "point" ? "指定时间。" : "在 ±2 s 内找峰。")
        : "可直接输入原始参考时间或偏移量。") + " Shift + 拖动或 ← / → 微调所选曲线。";
    const table = $("entries");
    table.replaceChildren();
    list.forEach((f) => {
      const d = draft(f),
        goal = target();
      const row = document.createElement("div");
      row.className = "alignRow";
      const preview = d.override ?? (d.ref != null && goal != null ? goal - d.ref : null);
      row.innerHTML = `<button title="${esc(f.name)}"><b style="background:${f.color}"></b><span>${esc(f.label)}</span></button><input aria-label="原始参考时间（秒）" type="number" step="any" placeholder="未选择" value="${seconds(d.ref)}"><input aria-label="时间偏移量（秒）" type="number" step="any" placeholder="${seconds(preview) || "—"}" value="${seconds(d.override)}"><span>${esc(d.override != null ? "手动偏移" : d.method || "未对齐")}</span>`;
      const [name, ref, offset] = row.children;
      name.onclick = () => {
        select(f);
        name.blur();
      };
      for (const el of [ref, offset]) {
        el.onfocus = () => select(f);
        el.onchange = () => {
          try {
            const val = el.value === "" ? null : el.valueAsNumber;
            if (el.validity.badInput || (val !== null && (!Number.isFinite(val) || Math.abs(val) > 1e9)))
              throw Error("请输入有效秒数");
            if (el === ref) {
              const { t } = data(f);
              if (val !== null && (val < t[0] * 60 - 1e-9 || val > t.at(-1) * 60 + 1e-9))
                throw Error("参考时间超出采集范围");
              f.draft = val == null ? {} : { ref: val, method: "手动时间" };
            } else f.draft = { ...d, override: val };
            changed();
          } catch (e) {
            msg(e.message);
            settings();
          }
        };
      }
      table.append(row);
    });
    select(selected);
    if (!dirty && applied())
      msg("已应用 " + list.filter((f) => f.aligned).length + " / " + list.length + " 条曲线");
    for (const type of ["aligned", "params"]) {
      const b = document.querySelector(`[data-output=${type}]`);
      b.hidden = !compare();
      b.disabled = !applied();
    }
  }
  function changed(text = "设置待应用") {
    dirty = true;
    msg(text);
    refresh(false);
  }
  function recognize() {
    const failed = [];
    for (const f of visible()) {
      try {
        f.draft = { ...findReference(data(f), $("feature").value), source: "global" };
      } catch (e) {
        f.draft = {};
        failed.push(f.label);
      }
    }
    changed(failed.length ? "请手动选峰：" + failed.join("、") : "已标记最高峰，请核对后应用");
  }
  $("alignOpen").onclick = () => {
    open = !open;
    refresh(false);
  };
  $("guideLine").onchange = () => refresh(false);
  $("autoFind").onclick = recognize;
  $("pickMode").onchange = () => {
    if (mode() === "max") recognize();
    else settings();
  };
  $("feature").onchange = () => {
    if (mode() === "max") return recognize();
    for (const f of visible()) {
      const d = draft(f);
      if (d.seed == null && d.source !== "global") continue;
      try {
        f.draft = {
          ...findReference(data(f), $("feature").value, d.seed ?? null),
          seed: d.seed,
          source: d.source,
        };
      } catch {
        f.draft = {};
      }
    }
    changed("请核对参考位置后应用");
  };
  $("target").onchange = () => changed();
  $("custom").onchange = () => changed();
  $("base").onchange = () => {
    base = visible()[+$("base").value];
    changed();
  };
  $("apply").onclick = () => {
    const goal = target();
    if (!Number.isFinite(goal) || Math.abs(goal) > 1e9)
      return msg($("target").value === "base" ? "请先为基准谱图选峰" : "请填写有效的目标时间（秒）");
    const list = visible();
    const proposals = list.map((f) => alignmentFor(draft(f), goal));
    if (!proposals.some(Boolean)) return msg("请先选峰或输入偏移量");
    list.forEach((f, i) => {
      f.aligned = proposals[i];
    });
    after = true;
    dirty = false;
    msg(`已应用 ${proposals.filter(Boolean).length} / ${list.length} 条曲线`);
    refresh(true);
  };
  $("restore").onclick = () => {
    for (const f of files()) {
      delete f.draft;
      delete f.aligned;
    }
    after = false;
    dirty = false;
    msg("已恢复原始时间");
    refresh(true);
  };
  $("original").onclick = () => {
    after = false;
    refresh(true);
  };
  $("shifted").onclick = () => {
    after = true;
    refresh(true);
  };
  function series(s, f) {
    const a = showing() ? f.aligned : null,
      offset = a?.shift ?? 0;
    const ref = open && dirty ? draft(f).ref : (a?.ref ?? (open ? draft(f).ref : null));
    const title = s.title + (showing() ? (a ? ` · Δt ${seconds(offset)} s` : " · 未对齐") : "");
    return {
      ...s,
      f,
      title,
      original: s.t,
      t: shiftTime(s.t, offset),
      offset,
      ref: $("guideLine").checked && ref != null ? (ref + offset) / 60 : null,
    };
  }
  function axisTitle() {
    if (!showing()) return "保留时间 (min)";
    return visible().every((f) => f.aligned?.target === 0 && !f.aligned.manual)
      ? "相对保留时间 (min)"
      : "调整后时间 (min)";
  }
  function active(row) {
    return row.length === 1 ? row[0] : row.find((s) => s.f === selected) || row[0];
  }
  function pick(d, row) {
    if (!compare() || !open || !["near", "point"].includes(mode())) return;
    const s = active(row),
      f = s.f;
    select(f);
    previousPick = { f, before: f.draft, dirty, message: $("alignMsg").textContent };
    const time = at(d.view.axes[d.index].x, d.frac) - s.offset / 60;
    try {
      const raw = data(f);
      if (time < raw.t[0] || time > raw.t.at(-1)) throw Error("此处没有采样数据");
      f.draft =
        mode() === "point"
          ? { ref: time * 60, method: "手动选点" }
          : { ...findReference(raw, $("feature").value, time), seed: time };
      changed(`${f.label}：${seconds(f.draft.ref)} s，待应用`);
    } catch (e) {
      msg(e.message);
    }
  }
  function undoPick() {
    if (!previousPick) return;
    const state = previousPick;
    previousPick = null;
    state.f.draft = state.before;
    dirty = state.dirty;
    msg(state.message);
    refresh(false);
  }
  function fineTune(f, shift) {
    if (!Number.isFinite(shift)) return;
    select(f);
    const existing = f.aligned;
    const ref = existing?.ref ?? draft(f).ref ?? null;
    const method = existing?.method ?? draft(f).method ?? "手动偏移";
    f.draft = { ref, method, override: shift };
    f.aligned = { ref, method, shift, target: existing?.target ?? target(), manual: true };
    after = true;
    msg(`微调已生效：${seconds(shift)} s`);
    refresh(false, true);
  }
  function canTune() {
    if (dirty) {
      msg("请先应用设置，再微调");
      return false;
    }
    if (applied() && !after) {
      msg("请切换到对齐后再微调");
      return false;
    }
    return true;
  }
  function begin(d, row) {
    if (!canTune()) {
      if (!open) {
        open = true;
        settings();
      }
      return false;
    }
    const s = active(row);
    select(s.f);
    d.shiftSeries = s;
    return true;
  }
  function delta(d, frac) {
    return (frac - d.frac) * span(d.view.axes[d.index].x) * 60;
  }
  function finish(d, p) {
    fineTune(d.shiftSeries.f, d.shiftSeries.offset + delta(d, p.frac));
  }
  function key(e) {
    if (
      !compare() ||
      !chart() ||
      !selected ||
      !e.shiftKey ||
      e.altKey ||
      e.ctrlKey ||
      e.metaKey ||
      !["ArrowLeft", "ArrowRight"].includes(e.key) ||
      e.target.matches("input,select,textarea,[contenteditable]")
    )
      return;
    e.preventDefault();
    if (!canTune()) {
      if (!open) {
        open = true;
        settings();
      }
      return;
    }
    const direction = e.key === "ArrowRight" ? 1 : -1;
    fineTune(selected, (selected.aligned?.shift ?? 0) + direction * data(selected).dt * 60);
  }
  function exportData(kind) {
    const list = visible();
    if (!applied()) throw Error("请先应用对齐");
    if (dirty) throw Error("对齐参数有未应用的更改，请先应用");
    const head = [
      "File",
      "Channel",
      "Status",
      "Reference_s",
      "Target_s",
      "Shift_s",
      "Method",
      "Manual_shift",
    ];
    const clean = (v) => (v == null ? "" : Number(v.toPrecision(15)));
    const param = (f) => [
      f.name,
      f.names[f.ch],
      f.aligned ? "已调整" : "未对齐",
      clean(f.aligned?.ref),
      clean(f.aligned?.target),
      clean(f.aligned?.shift ?? 0),
      f.aligned?.method,
      f.aligned?.manual ? "yes" : "no",
    ];
    if (kind === "params") return csv([head, ...list.map(param)], "GC-alignment-parameters");
    const out = [[...head, "Original_min", "Aligned_min", "Aligned_s", `Signal (${$("unit").value})`]];
    for (const f of list) {
      const { t, y } = data(f),
        info = param(f);
      for (let i = 0; i < t.length; i++) {
        const value = t[i] * 60 + (f.aligned?.shift ?? 0);
        const sec = Math.abs(value) < 1e-12 ? 0 : value;
        out.push([...info, t[i], sec / 60, sec, y[i]]);
      }
    }
    csv(out, "GC-aligned");
  }
  function invalidate(f) {
    delete f.draft;
    delete f.aligned;
    if (f === selected) selected = null;
    if (f === base) base = null;
    msg("");
  }
  function reset() {
    selected = base = null;
    after = dirty = false;
    msg("");
  }
  function clearPick() {
    previousPick = null;
  }
  return {
    settings,
    series,
    showing,
    axisTitle,
    pick,
    begin,
    finish,
    key,
    delta,
    exportData,
    invalidate,
    reset,
    select,
    undoPick,
    clearPick,
  };
}

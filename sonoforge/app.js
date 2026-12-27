// SonoForge Studio — web editor (vanilla JS, no dependencies).
//
// Single source of truth: `state.doc`, the full Sound Graph document being
// edited. Simple mode edits macro values, advanced mode edits node parameters,
// graph mode edits nodes/connections/events; every render, A/B slot, export
// and save sends this document. Edits go through mutate() for undo/redo.
"use strict";

const $ = (sel) => document.querySelector(sel);
const clone = (x) => JSON.parse(JSON.stringify(x));
const SVG_NS = "http://www.w3.org/2000/svg";

const state = {
  presets: [],
  current: null,        // preset descriptor (id, name, group, ...)
  baseDoc: null,        // document as loaded (for "modified" markers / resets)
  doc: null,            // document being edited
  registry: {},         // "type@version" -> descriptor
  render: null,         // {buffer, report, spectrum}
  slots: { a: null, b: null },
  seq: 0,
  selectSeq: 0,
  timer: null,
  mode: "simple",
  playing: null,
  undo: [],
  redo: [],
  coalesce: null,       // {key, time}: merges continuous slider edits into one undo step
  collapsed: {},
  selection: null,      // {kind: "node", id} | {kind: "edge", index}
  view: { x: 0, y: 0, scale: 1 },
};

let audioCtx = null;
let gainNode = null;

// ================================================================ utilities
function css(name) {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

function setStatus(text, kind) {
  const el = $("#status");
  el.textContent = text;
  el.className = `status ${kind}`;
}

async function api(path, body) {
  const opts = body === undefined ? {} : {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  };
  const res = await fetch(path, opts);
  const data = await res.json().catch(() => ({ ok: false, error: `HTTP ${res.status}` }));
  if (!res.ok && data.ok === undefined) data.ok = false;
  return data;
}

function base64ToArrayBuffer(b64) {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes.buffer;
}

// From the server as base64, from the engine in the browser (tools/web) as it is
const wavOf = (report) => report.wav || (report.wav_base64 && base64ToArrayBuffer(report.wav_base64));

const db = (x) => (x > 0 ? 20 * Math.log10(x) : -Infinity);
const fmtDb = (x) => (Number.isFinite(x) ? `${x.toFixed(1)} dB` : "−∞");

function fmtParam(id, v) {
  if (typeof v !== "number") return String(v);
  if (id.endsWith("_hz")) return v >= 1000 ? `${(v / 1000).toFixed(2)} kHz` : `${v.toFixed(1)} Hz`;
  if (id.endsWith("_ms")) return `${v.toFixed(2)} ms`;
  if (id.endsWith("_s")) return `${v.toFixed(3)} s`;
  if (id.endsWith("_db")) return `${v.toFixed(1)} dB`;
  return Number.isInteger(v) ? String(v) : v.toFixed(3);
}

let toastTimer = null;
function toast(msg, ok = false) {
  const el = $("#toast");
  if (!el) return;
  el.textContent = msg;
  el.className = `toast${ok ? " ok" : ""}`;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (el.hidden = true), 2600);
}

// ================================================================ document model
function nodeById(id) {
  return (state.doc.nodes || []).find((n) => n.id === id);
}

function descriptorFor(node) {
  return node ? state.registry[`${node.type}@${node.node_version || 1}`] : null;
}

function portChannels(port) {
  if (port.kind !== "audio") return 0;
  return port.channels === "project" ? state.doc.audio.output_channels : port.channels;
}

function macroList(doc = state.doc) {
  const targets = {};
  for (const b of doc.bindings || []) {
    const src = String(b.source || "");
    if (src.startsWith("macros.")) (targets[src.slice(7)] ||= []).push(b.target);
  }
  return Object.entries(doc.macros || {}).map(([id, m0]) => {
    const m = typeof m0 === "object" && m0 !== null ? m0 : { value: m0 };
    return {
      id,
      type: m.type || "float",
      label: t(m.label || id),
      value: m.value,
      minimum: m.minimum ?? 0,
      maximum: m.maximum ?? 1,
      options: m.options || [],
      stops: m.stops || [],
      targets: targets[id] || [],
    };
  });
}

function setMacroValue(doc, id, value) {
  const m = doc.macros[id];
  if (typeof m === "object" && m !== null) m.value = value;
  else doc.macros[id] = value;
}

function boundMacro(nodeId, paramId) {
  const b = (state.doc.bindings || []).find((x) => x.target && x.target.node === nodeId && x.target.parameter === paramId);
  if (!b) return null;
  const id = String(b.source).replace(/^macros\./, "");
  const m = macroList().find((x) => x.id === id);
  return m ? m.label : id;
}

function isAutomated(nodeId, paramId) {
  return (state.doc.automation || []).some((t) => t.target && t.target.node === nodeId && t.target.parameter === paramId);
}

function paramValue(node, pd) {
  return node.parameters && pd.id in node.parameters ? node.parameters[pd.id] : pd.default;
}

function baseParamValue(nodeId, pd) {
  const base = (state.baseDoc.nodes || []).find((n) => n.id === nodeId);
  return base && base.parameters && pd.id in base.parameters ? base.parameters[pd.id] : pd.default;
}

function isModified(node, pd) {
  const base = (state.baseDoc.nodes || []).find((n) => n.id === node.id);
  if (!base) return true;  // node added in this session
  return JSON.stringify(paramValue(node, pd)) !== JSON.stringify(baseParamValue(node.id, pd));
}

// ================================================================ history
// fn(doc) mutates the document. opts: key (merge rapid edits with the same key
// into one undo step), rebuild:false (skip view rebuild, for live sliders),
// play (play after render), delay (render debounce in ms).
function mutate(fn, opts = {}) {
  const now = performance.now();
  const merge = opts.key && state.coalesce && state.coalesce.key === opts.key && now - state.coalesce.time < 1500;
  if (!merge) {
    state.undo.push(JSON.stringify(state.doc));
    if (state.undo.length > 200) state.undo.shift();
    state.redo = [];
  }
  state.coalesce = opts.key ? { key: opts.key, time: now } : null;
  fn(state.doc);
  if (opts.rebuild !== false) rebuildViews();
  else if (state.mode === "graph") drawGraph();
  updateHistoryButtons();
  scheduleRender(!!opts.play, opts.delay);
}

function undo() {
  if (!state.undo.length) return;
  state.redo.push(JSON.stringify(state.doc));
  state.doc = JSON.parse(state.undo.pop());
  afterHistoryJump();
}

function redo() {
  if (!state.redo.length) return;
  state.undo.push(JSON.stringify(state.doc));
  state.doc = JSON.parse(state.redo.pop());
  afterHistoryJump();
}

function afterHistoryJump() {
  state.coalesce = null;
  const sel = state.selection;
  if (sel && sel.kind === "node" && !nodeById(sel.id)) state.selection = null;
  if (sel && sel.kind === "edge" && !state.doc.connections[sel.index]) state.selection = null;
  $("#seed").value = state.doc.seed;
  rebuildViews();
  updateHistoryButtons();
  scheduleRender(false, 0);
}

function updateHistoryButtons() {
  const u = $("#btn-undo"), r = $("#btn-redo");
  if (u) u.disabled = !state.undo.length;
  if (r) r.disabled = !state.redo.length;
  refreshReview();   // says when hand edits would not reach the next AI version
}

function rebuildViews() {
  if (!state.doc) return;
  buildMacroControls();
  buildAdvanced();
  buildInspector();
  drawGraph();
  if (state.render) {
    updateDerived(state.render.report.resolved_parameters);
    updateBoundValues(state.render.report.resolved_parameters);
  }
}

// ================================================================ presets
// opts.keep: refresh the list only, leave the open sound (and unsaved edits) alone
async function loadPresets(selectId, opts = {}) {
  const [presets] = await Promise.all([api("/api/presets"), loadDescribed()]);
  state.presets = [...describedPresets(), ...presets];
  const list = $("#preset-list");
  list.innerHTML = "";
  buildDescribedList(list);
  const groups = new Map();
  for (const p of state.presets) {
    if (p.sound) continue;
    if (!groups.has(p.group)) groups.set(p.group, []);
    groups.get(p.group).push(p);
  }
  for (const [group, items] of groups) {
    const g = document.createElement("div");
    g.className = "preset-group";
    g.innerHTML = `<div class="preset-group-title"></div>`;
    g.firstElementChild.textContent = t(group);
    for (const p of items) {
      const b = document.createElement("button");
      b.className = "preset";
      b.dataset.id = p.id;
      b.innerHTML = `<div class="preset-name"></div>`;
      b.querySelector(".preset-name").textContent = p.name;
      b.title = `${p.description ? t(p.description) + "\n" : ""}${t(p.channels === 1 ? "mono" : "stereo")} · ${t("{n} nodes", { n: p.node_count })}`;
      b.addEventListener("click", () => selectPreset(p.id));
      g.appendChild(b);
    }
    list.appendChild(g);
  }
  if (opts.keep) {
    markActive();
    return;
  }
  const newest = describe.sounds[0] && versionId(describe.sounds[0].id, last(describe.sounds[0].versions).v);
  const first = selectId || (state.current && state.current.id) || newest || (state.presets[0] && state.presets[0].id);
  if (first) await selectPreset(first, opts);
}

function markActive() {
  document.querySelectorAll(".preset").forEach((el) => el.classList.toggle("active", el.dataset.id === state.current.id));
  showDescribed();
}

async function selectPreset(id, opts = {}) {
  const p = state.presets.find((x) => x.id === id);
  if (!p) return;
  const seq = ++state.selectSeq;
  const doc = await api(p.sound ? `/api/described/document?id=${encodeURIComponent(p.sound)}&v=${p.version}` : `/api/document?id=${encodeURIComponent(id)}`);
  if (seq !== state.selectSeq) return;   // something else was chosen meanwhile
  if (!doc || doc.format !== "sonoforge.soundgraph") {
    setStatus(t("Cannot read this project"), "error");
    return;
  }
  flushRating();
  stashEdits();
  state.current = p;
  state.baseDoc = doc;
  state.doc = clone(describe.edited[id] || doc);
  state.undo = [];
  state.redo = [];
  state.coalesce = null;
  state.selection = null;
  state.render = null;
  ensureLayout();
  markActive();
  $("#project-name").textContent = p.title || p.name;
  $("#project-desc").textContent = p.title ? "" : t(p.description || p.id);
  $("#seed").value = state.doc.seed;
  $("#save-name").value = "";
  $("#save-result").textContent = "";
  rebuildViews();
  updateHistoryButtons();
  fitGraph();
  scheduleRender(!!opts.play, 0);
}

// ================================================================ simple mode (macros)
function nearestStop(m, v) {
  if (!m.stops || !m.stops.length) return null;
  let best = m.stops[0];
  for (const s of m.stops) if (Math.abs(s.value - v) < Math.abs(best.value - v)) best = s;
  return best;
}

function fmtMacro(m, v) {
  const stop = nearestStop(m, v);
  if (stop) return `${Math.abs(stop.value - v) < 1e-6 ? "" : "≈ "}${t(stop.label)} · ${Number(v).toFixed(2)}`;
  if (m.type === "int") return String(Math.round(v));
  if (m.type === "float") return Number(v).toFixed(2);
  return String(v);
}

function buildMacroControls() {
  const box = $("#macros");
  box.innerHTML = "";
  const macros = macroList();
  $("#macros-card").hidden = state.mode !== "simple" || !macros.length;
  for (const m of macros) {
    const row = document.createElement("div");
    row.className = "macro";
    row.innerHTML = `
      <div class="macro-top"><span class="macro-label"></span><span class="macro-value"></span></div>
      <div class="macro-control"></div>
      <div class="macro-derived"></div>`;
    row.querySelector(".macro-derived").dataset.macro = m.id;
    row.querySelector(".macro-label").textContent = m.label;
    row.querySelector(".macro-label").title = m.id;
    const valueEl = row.querySelector(".macro-value");
    const control = row.querySelector(".macro-control");
    const set = (v, play) =>
      mutate((doc) => setMacroValue(doc, m.id, v), { key: `macro:${m.id}`, play, rebuild: false, delay: play ? 0 : undefined });

    if (m.type === "float" || m.type === "int") {
      const input = document.createElement("input");
      input.type = "range";
      input.min = m.minimum;
      input.max = m.maximum;
      input.step = m.type === "int" ? 1 : (m.maximum - m.minimum) / 1000;
      input.value = m.value;
      valueEl.textContent = fmtMacro(m, m.value);
      const read = () => (m.type === "int" ? Math.round(+input.value) : +input.value);
      input.addEventListener("input", () => {
        valueEl.textContent = fmtMacro(m, read());
        set(read(), false);
      });
      input.addEventListener("change", () => scheduleRender($("#autoplay").checked, 0));
      control.appendChild(input);
      if (m.stops.length) {
        const ticks = document.createElement("div");
        ticks.className = "macro-stops";
        for (const st of m.stops) {
          const b = document.createElement("button");
          b.type = "button";
          b.className = "stop";
          b.textContent = t(st.label);
          b.style.left = `${((st.value - m.minimum) / (m.maximum - m.minimum)) * 100}%`;
          b.addEventListener("click", () => {
            input.value = st.value;
            valueEl.textContent = fmtMacro(m, st.value);
            set(st.value, $("#autoplay").checked);
          });
          ticks.appendChild(b);
        }
        control.appendChild(ticks);
      }
    } else if (m.type === "enum") {
      const sel = document.createElement("select");
      for (const o of m.options) sel.add(new Option(o, o, false, o === m.value));
      sel.addEventListener("change", () => set(sel.value, $("#autoplay").checked));
      control.appendChild(sel);
    } else if (m.type === "bool") {
      const cb = document.createElement("input");
      cb.type = "checkbox";
      cb.checked = !!m.value;
      cb.addEventListener("change", () => set(cb.checked, $("#autoplay").checked));
      control.appendChild(cb);
    }
    box.appendChild(row);
  }
}

function resetMacros() {
  mutate((doc) => {
    for (const m of macroList(state.baseDoc)) setMacroValue(doc, m.id, m.value);
  }, { play: $("#autoplay").checked, delay: 0 });
}

function updateDerived(resolved) {
  for (const m of macroList()) {
    const el = document.querySelector(`.macro-derived[data-macro="${CSS.escape(m.id)}"]`);
    if (!el) continue;
    el.innerHTML = "";
    for (const t of m.targets) {
      const v = resolved && resolved[t.node] ? resolved[t.node][t.parameter] : undefined;
      const s = document.createElement("span");
      s.textContent = `→ ${t.node}.${t.parameter} = ${v === undefined ? "?" : fmtParam(t.parameter, v)}`;
      el.appendChild(s);
    }
  }
}

// ================================================================ parameter rows (advanced + inspector)
function toPos(pd, v) {
  const lo = pd.minimum, hi = pd.maximum;
  if (pd.display_mapping === "log" && lo > 0) return (Math.log(v / lo) / Math.log(hi / lo)) * 1000;
  return ((v - lo) / (hi - lo)) * 1000;
}

function fromPos(pd, pos) {
  const lo = pd.minimum, hi = pd.maximum, t = pos / 1000;
  const v = pd.display_mapping === "log" && lo > 0 ? lo * Math.pow(hi / lo, t) : lo + (hi - lo) * t;
  return Math.min(hi, Math.max(lo, Number(v.toPrecision(6))));
}

function setParam(nodeId, paramId, value, opts = {}) {
  mutate((doc) => {
    const n = doc.nodes.find((x) => x.id === nodeId);
    if (n) (n.parameters ||= {})[paramId] = value;
  }, { key: `param:${nodeId}.${paramId}`, rebuild: false, ...opts });
  refreshParamMarkers(nodeId);
}

function buildParamRow(node, pd) {
  const row = document.createElement("div");
  row.className = "param";
  row.dataset.node = node.id;
  row.dataset.param = pd.id;
  row.innerHTML = `
    <div class="param-top">
      <span class="param-dot" title="${t("changed")}"></span>
      <span class="param-label"></span><span class="param-id"></span>
      <span class="param-badges"></span>
      <button class="param-reset" title="${t("Back to the project's value")}">↺</button>
    </div>
    <div class="param-row"></div>`;
  row.querySelector(".param-label").textContent = tm(pd.label || pd.id);
  row.querySelector(".param-id").textContent = pd.id;
  if (pd.description) row.title = pd.description;
  const badges = row.querySelector(".param-badges");
  const addBadge = (text, cls, title) => {
    const b = document.createElement("span");
    b.className = `badge ${cls || ""}`;
    b.textContent = text;
    if (title) b.title = title;
    badges.appendChild(b);
  };
  const macro = boundMacro(node.id, pd.id);
  if (macro) addBadge(t(macro), "bound", t("Set by this control in Simple"));
  if (isAutomated(node.id, pd.id)) addBadge(t("curve"), "", t("Follows a curve over time; this is where it starts"));
  if (pd.rebuild_required) addBadge(t("static"), "", t("In real time, a change rebuilds the node"));
  row.classList.toggle("modified", isModified(node, pd));
  row.querySelector(".param-reset").addEventListener("click", () => {
    mutate((doc) => {
      const n = doc.nodes.find((x) => x.id === node.id);
      const base = (state.baseDoc.nodes || []).find((x) => x.id === node.id);
      if (!n) return;
      if (base && base.parameters && pd.id in base.parameters) (n.parameters ||= {})[pd.id] = clone(base.parameters[pd.id]);
      else if (n.parameters) delete n.parameters[pd.id];
    }, { play: $("#autoplay").checked, delay: 0 });
  });

  const ctl = row.querySelector(".param-row");
  const stored = paramValue(node, pd);
  const autoplay = () => $("#autoplay").checked;
  if (macro) {
    const info = document.createElement("div");
    info.className = "param-bound";
    info.dataset.bound = `${node.id}\u0000${pd.id}`;
    info.textContent = "= …";
    ctl.appendChild(info);
  } else if (pd.type === "float") {
    const range = document.createElement("input");
    range.type = "range";
    range.min = 0;
    range.max = 1000;
    range.step = 1;
    range.value = toPos(pd, stored);
    const num = document.createElement("input");
    num.type = "number";
    num.min = pd.minimum;
    num.max = pd.maximum;
    num.step = pd.step || "any";
    num.value = Number(Number(stored).toPrecision(6));
    const unit = document.createElement("span");
    unit.className = "param-unit";
    unit.textContent = pd.unit && pd.unit !== "normalized" ? pd.unit : "";
    range.addEventListener("input", () => {
      const v = fromPos(pd, +range.value);
      num.value = v;
      setParam(node.id, pd.id, v);
    });
    range.addEventListener("change", () => scheduleRender(autoplay(), 0));
    num.addEventListener("change", () => {
      let v = +num.value;
      if (!Number.isFinite(v)) return;
      v = Math.min(pd.maximum, Math.max(pd.minimum, v));
      num.value = v;
      range.value = toPos(pd, v);
      setParam(node.id, pd.id, v, { play: autoplay(), delay: 0 });
    });
    ctl.append(range, num, unit);
  } else if (pd.type === "int" || pd.type === "seed") {
    const range = document.createElement("input");
    range.type = "range";
    range.min = pd.minimum;
    range.max = pd.maximum;
    range.step = 1;
    range.value = stored;
    const num = document.createElement("input");
    num.type = "number";
    num.min = pd.minimum;
    num.max = pd.maximum;
    num.step = 1;
    num.value = stored;
    const apply = (v, play) => {
      v = Math.round(Math.min(pd.maximum, Math.max(pd.minimum, v)));
      num.value = v;
      range.value = v;
      setParam(node.id, pd.id, v, play === undefined ? {} : { play, delay: 0 });
    };
    range.addEventListener("input", () => apply(+range.value));
    range.addEventListener("change", () => apply(+range.value, autoplay()));
    num.addEventListener("change", () => apply(+num.value, autoplay()));
    ctl.append(range, num);
  } else if (pd.type === "enum") {
    const sel = document.createElement("select");
    for (const o of pd.enum_values) sel.add(new Option(o, o, false, o === stored));
    sel.addEventListener("change", () => setParam(node.id, pd.id, sel.value, { play: autoplay(), delay: 0 }));
    ctl.appendChild(sel);
  } else if (pd.type === "bool") {
    const cb = document.createElement("input");
    cb.type = "checkbox";
    cb.checked = !!stored;
    cb.addEventListener("change", () => setParam(node.id, pd.id, cb.checked, { play: autoplay(), delay: 0 }));
    ctl.appendChild(cb);
  }
  return row;
}

function refreshParamMarkers(nodeId) {
  const node = nodeById(nodeId);
  const desc = descriptorFor(node);
  if (!desc) return;
  document.querySelectorAll(`.param[data-node="${CSS.escape(nodeId)}"]`).forEach((row) => {
    const pd = desc.parameters.find((x) => x.id === row.dataset.param);
    if (pd) row.classList.toggle("modified", isModified(node, pd));
  });
}

function updateBoundValues(resolved) {
  if (!resolved) return;
  document.querySelectorAll(".param-bound").forEach((el) => {
    const [nodeId, paramId] = el.dataset.bound.split("\u0000");
    const v = resolved[nodeId] ? resolved[nodeId][paramId] : undefined;
    el.textContent = `= ${v === undefined ? "?" : fmtParam(paramId, v)}`;
  });
}

function highlightParamErrors(list) {
  document.querySelectorAll(".param.error").forEach((el) => el.classList.remove("error"));
  if (!state.doc) return;
  for (const d of list || []) {
    const m = /^nodes\[(\d+)\]\.parameters\.(\w+)/.exec(d.field_path || "");
    if (!m || d.severity !== "error") continue;
    const node = state.doc.nodes[+m[1]];
    if (!node) continue;
    document.querySelectorAll(`.param[data-node="${CSS.escape(node.id)}"][data-param="${CSS.escape(m[2])}"]`)
      .forEach((row) => row.classList.add("error"));
  }
}

// ================================================================ advanced mode
function setNodeEnabled(nodeId, enabled) {
  mutate((doc) => {
    const n = doc.nodes.find((x) => x.id === nodeId);
    if (n) n.enabled = enabled;
  }, { play: $("#autoplay").checked, delay: 0 });
}

function buildAdvanced() {
  const box = $("#advanced");
  box.innerHTML = "";
  if (state.mode !== "advanced" || !state.doc) return;
  for (const node of state.doc.nodes) {
    const desc = descriptorFor(node);
    const card = document.createElement("div");
    card.className = "node-card";
    if (state.collapsed[node.id]) card.classList.add("collapsed");
    if (node.enabled === false) card.classList.add("disabled");
    card.innerHTML = `
      <div class="node-head">
        <span class="caret"></span><span class="node-id"></span><span class="node-type"></span>
        <label class="node-enable" title="${t("Off: the node is silent")}"><input type="checkbox"> ${t("On")}</label>
      </div>
      <div class="node-body"></div>`;
    card.querySelector(".caret").textContent = state.collapsed[node.id] ? "▶" : "▼";
    card.querySelector(".node-id").textContent = node.id;
    card.querySelector(".node-type").textContent = desc ? `${desc.label} · ${node.type}` : `${node.type} (${t("unknown")})`;
    card.querySelector(".node-head").addEventListener("click", (e) => {
      if (e.target.closest(".node-enable")) return;
      state.collapsed[node.id] = !state.collapsed[node.id];
      buildAdvanced();
      if (state.render) updateBoundValues(state.render.report.resolved_parameters);
    });
    const enable = card.querySelector(".node-enable input");
    enable.checked = node.enabled !== false;
    enable.addEventListener("change", () => setNodeEnabled(node.id, enable.checked));
    const body = card.querySelector(".node-body");
    if (!desc || !desc.parameters.length) {
      body.innerHTML = `<div class="empty">${desc ? t("No parameters") : t("The engine has no such node")}</div>`;
    } else {
      for (const pd of desc.parameters) body.appendChild(buildParamRow(node, pd));
    }
    box.appendChild(card);
  }
}

function resetNodeParameters() {
  mutate((doc) => {
    const baseById = Object.fromEntries((state.baseDoc.nodes || []).map((n) => [n.id, n]));
    for (const n of doc.nodes) {
      const b = baseById[n.id];
      if (b) {
        n.parameters = clone(b.parameters || {});
        n.enabled = b.enabled !== false;
      }
    }
  }, { play: $("#autoplay").checked, delay: 0 });
}

// ================================================================ graph mode
const NODE_W = 184;
const HEAD_H = 36;
const ROW_H = 20;
// what a node does, told by the bar on its left edge
const CATEGORY_KIND = {
  physics: "make", excitation: "make", source: "make", resonator: "shape", filter: "shape", envelope: "shape", faust: "shape", effect: "effect",
};

function nodePorts(node) {
  const desc = descriptorFor(node);
  const ports = desc ? desc.ports : [];
  return {
    inputs: ports.filter((p) => p.direction === "input"),
    outputs: ports.filter((p) => p.direction === "output"),
  };
}

function nodeHeight(node) {
  const { inputs, outputs } = nodePorts(node);
  return HEAD_H + Math.max(inputs.length, outputs.length, 1) * ROW_H + 10;
}

function nodePos(node) {
  const ui = node.ui || {};
  return { x: Number.isFinite(ui.x) ? ui.x : 0, y: Number.isFinite(ui.y) ? ui.y : 0 };
}

function portPos(node, portId) {
  const { inputs, outputs } = nodePorts(node);
  const p = nodePos(node);
  let i = inputs.findIndex((x) => x.id === portId);
  if (i >= 0) return { x: p.x, y: p.y + HEAD_H + i * ROW_H + ROW_H / 2 };
  i = outputs.findIndex((x) => x.id === portId);
  if (i >= 0) return { x: p.x + NODE_W, y: p.y + HEAD_H + i * ROW_H + ROW_H / 2 };
  return p;
}

// Positions nodes without ui.x/y by signal depth (left to right). The base
// document receives the same layout so auto-layout never counts as an edit.
function ensureLayout() {
  const nodes = state.doc.nodes || [];
  const placed = (n) => n.ui && Number.isFinite(n.ui.x) && Number.isFinite(n.ui.y);
  if (nodes.every(placed)) return;
  const depth = Object.fromEntries(nodes.map((n) => [n.id, 0]));
  for (let iter = 0; iter < nodes.length; iter++) {
    for (const c of state.doc.connections || []) {
      if (c.from.node in depth && c.to.node in depth) depth[c.to.node] = Math.max(depth[c.to.node], depth[c.from.node] + 1);
    }
  }
  const rows = {};
  for (const n of nodes) {
    if (placed(n)) continue;
    const d = depth[n.id];
    rows[d] = (rows[d] || 0) + 1;
    n.ui = { ...(n.ui || {}), x: 30 + d * (NODE_W + 70), y: 30 + (rows[d] - 1) * 140 };
  }
  for (const n of nodes) {
    const b = (state.baseDoc.nodes || []).find((x) => x.id === n.id);
    if (b) b.ui = clone(n.ui);
  }
}

function svgEl(tag, attrs = {}, parent) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  if (parent) parent.appendChild(el);
  return el;
}

function bezier(a, b) {
  const dx = Math.max(40, Math.abs(b.x - a.x) * 0.5);
  return `M ${a.x} ${a.y} C ${a.x + dx} ${a.y}, ${b.x - dx} ${b.y}, ${b.x} ${b.y}`;
}

function worldTransform() {
  return `translate(${state.view.x} ${state.view.y}) scale(${state.view.scale})`;
}

function drawGraph() {
  const svg = $("#graph");
  if (!svg || state.mode !== "graph" || !state.doc) return;
  svg.innerHTML = "";
  const world = svgEl("g", { id: "world", transform: worldTransform() }, svg);
  const edges = svgEl("g", {}, world);
  const nodesLayer = svgEl("g", {}, world);

  (state.doc.connections || []).forEach((c, index) => {
    const a = nodeById(c.from.node), b = nodeById(c.to.node);
    if (!a || !b) return;
    const d = bezier(portPos(a, c.from.port), portPos(b, c.to.port));
    const fromPort = nodePorts(a).outputs.find((p) => p.id === c.from.port);
    const selected = state.selection && state.selection.kind === "edge" && state.selection.index === index;
    const stereo = fromPort && portChannels(fromPort) === 2;
    svgEl("path", { d, class: `edge${stereo ? " stereo" : ""}${selected ? " selected" : ""}` }, edges);
    const hit = svgEl("path", { d, class: "edge-hit" }, edges);
    hit.dataset.index = index;
    hit.addEventListener("pointerdown", (e) => {
      if (e.button) return;
      e.stopPropagation();
      state.selection = { kind: "edge", index };
      drawGraph();
      buildInspector();
    });
  });

  const triggerCounts = {};
  for (const e of state.doc.events || []) {
    const key = `${e.target.node}\u0000${e.target.port}`;
    triggerCounts[key] = (triggerCounts[key] || 0) + 1;
  }

  for (const node of state.doc.nodes || []) {
    const desc = descriptorFor(node);
    const { inputs, outputs } = nodePorts(node);
    const p = nodePos(node);
    const selected = state.selection && state.selection.kind === "node" && state.selection.id === node.id;
    const g = svgEl("g", {
      class: `gnode${selected ? " selected" : ""}${node.enabled === false ? " disabled" : ""}`,
      transform: `translate(${p.x} ${p.y})`,
    }, nodesLayer);
    g.dataset.node = node.id;
    svgEl("rect", { class: "body", width: NODE_W, height: nodeHeight(node), rx: 4 }, g);
    svgEl("rect", { class: `head ${CATEGORY_KIND[desc ? desc.category : ""] || "route"}`, x: 0.5, y: 0.5, width: 3, height: nodeHeight(node) - 1 }, g);
    svgEl("text", { class: "title", x: 10, y: 20 }, g).textContent = node.id;
    svgEl("text", { class: "subtitle", x: 10, y: 32 }, g).textContent = desc ? desc.label : `${node.type} (${t("unknown")})`;
    inputs.forEach((port, i) => drawPort(g, node, port, 0, HEAD_H + i * ROW_H + ROW_H / 2, true, triggerCounts));
    outputs.forEach((port, i) => drawPort(g, node, port, NODE_W, HEAD_H + i * ROW_H + ROW_H / 2, false, triggerCounts));
    g.addEventListener("pointerdown", (e) => startNodeDrag(e, node));
  }
}

function drawPort(g, node, port, x, y, isInput, triggerCounts) {
  const ch = portChannels(port);
  const label = svgEl("text", { class: "plabel", x: isInput ? 11 : NODE_W - 11, y: y + 3.5, "text-anchor": isInput ? "start" : "end" }, g);
  label.textContent = port.id;
  if (port.kind === "event" && isInput) {
    const n = triggerCounts[`${node.id}\u0000${port.id}`] || 0;
    if (n) svgEl("text", { class: "trig-badge", x: 18 + port.id.length * 6.2, y: y + 3.5 }, g).textContent = `×${n}`;
  }
  const circle = svgEl("circle", { class: `port ${port.kind}${ch === 2 ? " stereo" : ""}`, cx: x, cy: y, r: 6 }, g);
  circle.dataset.node = node.id;
  circle.dataset.port = port.id;
  circle.dataset.dir = isInput ? "in" : "out";
  svgEl("title", {}, circle).textContent =
    `${port.id} · ${port.kind}${ch ? ` · ${t(ch === 1 ? "mono" : "stereo")}` : ""}${port.multi_input ? ` · ${t("takes several inputs")}` : ""}`;
  if (!isInput && port.kind !== "event") circle.addEventListener("pointerdown", (e) => startWire(e, node, port));
}

function toWorld(e) {
  const r = $("#graph").getBoundingClientRect();
  return { x: (e.clientX - r.left - state.view.x) / state.view.scale, y: (e.clientY - r.top - state.view.y) / state.view.scale };
}

function startNodeDrag(e, node) {
  if (e.button || e.target.classList.contains("port")) return;
  e.stopPropagation();
  const start = toWorld(e);
  const origin = nodePos(node);
  const before = JSON.stringify(state.doc);
  let moved = false;
  if (!(state.selection && state.selection.kind === "node" && state.selection.id === node.id)) {
    state.selection = { kind: "node", id: node.id };
    buildInspector();
    if (state.render) updateBoundValues(state.render.report.resolved_parameters);
    drawGraph();
  }
  const move = (ev) => {
    const w = toWorld(ev);
    const nx = Math.round(origin.x + w.x - start.x), ny = Math.round(origin.y + w.y - start.y);
    if (!moved && Math.hypot(nx - origin.x, ny - origin.y) < 3) return;
    moved = true;
    node.ui = { ...(node.ui || {}), x: nx, y: ny };
    drawGraph();
  };
  const up = () => {
    window.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", up);
    if (moved) {  // one undo step per drag; layout only, no re-render
      state.undo.push(before);
      state.redo = [];
      state.coalesce = null;
      updateHistoryButtons();
    }
  };
  window.addEventListener("pointermove", move);
  window.addEventListener("pointerup", up);
}

function startWire(e, node, port) {
  if (e.button) return;
  e.stopPropagation();
  const world = $("#graph").querySelector("#world");
  const a = portPos(node, port.id);
  const wire = svgEl("path", { class: "wire", d: bezier(a, a) }, world);
  let hovered = null;
  const move = (ev) => {
    wire.setAttribute("d", bezier(a, toWorld(ev)));
    const el = document.elementFromPoint(ev.clientX, ev.clientY);
    if (hovered && hovered !== el) hovered.classList.remove("target-ok");
    hovered = null;
    if (el && el.classList && el.classList.contains("port") && el.dataset.dir === "in") {
      hovered = el;
      el.classList.add("target-ok");
    }
  };
  const up = (ev) => {
    window.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", up);
    wire.remove();
    const el = document.elementFromPoint(ev.clientX, ev.clientY);
    if (el && el.classList && el.classList.contains("port") && el.dataset.dir === "in") {
      connect(node.id, port.id, el.dataset.node, el.dataset.port);
    } else {
      drawGraph();
      if (el === $("#graph")) openAddMenu(ev.clientX, ev.clientY, toWorld(ev), { node: node.id, port: port.id });
    }
  };
  window.addEventListener("pointermove", move);
  window.addEventListener("pointerup", up);
}

function reaches(fromId, toId) {
  const seen = new Set([fromId]);
  const stack = [fromId];
  while (stack.length) {
    const cur = stack.pop();
    if (cur === toId) return true;
    for (const c of state.doc.connections || []) {
      if (c.from.node === cur && !seen.has(c.to.node)) {
        seen.add(c.to.node);
        stack.push(c.to.node);
      }
    }
  }
  return false;
}

// Client-side checks mirror the engine's rules for immediate feedback; the
// engine still validates every render.
function connect(fromNode, fromPort, toNode, toPort) {
  const a = nodeById(fromNode), b = nodeById(toNode);
  const out = nodePorts(a).outputs.find((p) => p.id === fromPort);
  const inp = nodePorts(b).inputs.find((p) => p.id === toPort);
  if (!out || !inp) return drawGraph();
  if (fromNode === toNode || reaches(toNode, fromNode)) {
    drawGraph();
    return toast(t("That would be a loop; feedback is not supported"));
  }
  if (out.kind !== inp.kind) {
    drawGraph();
    return toast(inp.kind === "event" ? t("Triggers are added on the right, with the node selected") : t("{a} does not fit {b}", { a: out.kind, b: inp.kind }));
  }
  if (portChannels(out) !== portChannels(inp)) {
    drawGraph();
    return toast(t("Mono and stereo do not match; put a Mono to Stereo node between them"));
  }
  if (state.doc.connections.some((c) => c.from.node === fromNode && c.from.port === fromPort && c.to.node === toNode && c.to.port === toPort)) {
    return drawGraph();
  }
  mutate((doc) => {
    if (!inp.multi_input) doc.connections = doc.connections.filter((c) => !(c.to.node === toNode && c.to.port === toPort));
    doc.connections.push({ from: { node: fromNode, port: fromPort }, to: { node: toNode, port: toPort } });
  }, { play: $("#autoplay").checked, delay: 0 });
  toast(t("Connected {a} → {b}", { a: `${fromNode}.${fromPort}`, b: `${toNode}.${toPort}` }), true);
}

function deleteSelection() {
  const sel = state.selection;
  if (!sel) return;
  state.selection = null;
  if (sel.kind === "edge") {
    mutate((doc) => doc.connections.splice(sel.index, 1), { delay: 0 });
  } else if (sel.kind === "node") {
    const id = sel.id;
    mutate((doc) => {
      doc.nodes = doc.nodes.filter((n) => n.id !== id);
      doc.connections = doc.connections.filter((c) => c.from.node !== id && c.to.node !== id);
      doc.bindings = (doc.bindings || []).filter((b) => !b.target || b.target.node !== id);
      doc.automation = (doc.automation || []).filter((t) => !t.target || t.target.node !== id);
      doc.events = (doc.events || []).filter((e) => !e.target || e.target.node !== id);
    }, { delay: 0 });
    toast(t("Removed {id} and everything attached to it", { id }), true);
  }
}

function uniqueNodeId(type) {
  const base = type.split(".").pop().replace(/[^\w]/g, "_");
  let id = base, i = 2;
  while (nodeById(id)) id = `${base}_${i++}`;
  return id;
}

// at: world position; from: {node, port} of an output to connect to the new node
function addNode(typeKey, at, from = null) {
  const desc = state.registry[typeKey];
  if (!desc || !state.doc) return;
  const id = uniqueNodeId(desc.type), node = { id, type: desc.type, node_version: desc.node_version, enabled: true, parameters: {} };
  const out = from && nodePorts(nodeById(from.node)).outputs.find((p) => p.id === from.port), into = out && fittingInput(desc, out);
  const dy = into ? HEAD_H + nodePorts(node).inputs.findIndex((p) => p.id === into.id) * ROW_H + ROW_H / 2 : 0;
  node.ui = { x: Math.round(at.x), y: Math.round(at.y - dy) };
  state.selection = { kind: "node", id };
  mutate((doc) => {
    doc.nodes.push(node);
    if (into) doc.connections.push({ from: { ...from }, to: { node: id, port: into.id } });
  }, { delay: 0 });
}

function fitGraph() {
  const svg = $("#graph");
  if (!svg || !state.doc || state.mode !== "graph") return;
  const nodes = state.doc.nodes || [];
  const r = svg.getBoundingClientRect();
  if (!nodes.length || r.width < 10) return;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const n of nodes) {
    const p = nodePos(n);
    x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y);
    x1 = Math.max(x1, p.x + NODE_W); y1 = Math.max(y1, p.y + nodeHeight(n));
  }
  const pad = 30;
  const scale = Math.min(1.2, (r.width - pad * 2) / (x1 - x0), (r.height - pad * 2) / (y1 - y0));
  state.view = {
    scale,
    x: (r.width - (x1 - x0) * scale) / 2 - x0 * scale,
    y: (r.height - (y1 - y0) * scale) / 2 - y0 * scale,
  };
  drawGraph();
}

function initGraphPan() {
  const svg = $("#graph");
  svg.addEventListener("pointerdown", (e) => {
    if (e.button || e.target !== svg) return;
    if (state.selection) {
      state.selection = null;
      buildInspector();
      drawGraph();
    }
    const start = { x: e.clientX, y: e.clientY, vx: state.view.x, vy: state.view.y };
    svg.classList.add("panning");
    const move = (ev) => {
      state.view.x = start.vx + ev.clientX - start.x;
      state.view.y = start.vy + ev.clientY - start.y;
      const world = svg.querySelector("#world");
      if (world) world.setAttribute("transform", worldTransform());
    };
    const up = () => {
      svg.classList.remove("panning");
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  });
  svg.addEventListener("wheel", (e) => {
    e.preventDefault();
    const r = svg.getBoundingClientRect();
    const mx = e.clientX - r.left, my = e.clientY - r.top;
    const scale = Math.min(2.5, Math.max(0.3, state.view.scale * Math.exp(-e.deltaY * 0.0015)));
    state.view.x = mx - ((mx - state.view.x) * scale) / state.view.scale;
    state.view.y = my - ((my - state.view.y) * scale) / state.view.scale;
    state.view.scale = scale;
    const world = svg.querySelector("#world");
    if (world) world.setAttribute("transform", worldTransform());
  }, { passive: false });
}

// ---------------------------------------------------------------- inspector
function buildInspector() {
  const box = $("#inspector");
  if (!box) return;
  box.innerHTML = "";
  const sel = state.selection;
  $("#graph-panel").hidden = state.mode !== "graph" || !sel;
  if (state.mode !== "graph" || !state.doc) return;
  if (!sel) return;
  if (sel.kind === "edge") {
    const c = state.doc.connections[sel.index];
    if (!c) return;
    const head = document.createElement("div");
    head.className = "inspector-head";
    head.innerHTML = `<span class="node-id"></span>`;
    head.querySelector(".node-id").textContent = `${c.from.node}.${c.from.port} → ${c.to.node}.${c.to.port}`;
    const del = document.createElement("button");
    del.className = "btn small";
    del.textContent = t("Remove");
    del.addEventListener("click", deleteSelection);
    head.appendChild(del);
    box.appendChild(head);
    return;
  }
  const node = nodeById(sel.id);
  if (!node) return;
  const desc = descriptorFor(node);
  const head = document.createElement("div");
  head.className = "inspector-head";
  head.innerHTML = `<span class="node-id"></span><label class="node-enable"><input type="checkbox"> ${t("On")}</label>`;
  head.querySelector(".node-id").textContent = node.id;
  const en = head.querySelector("input");
  en.checked = node.enabled !== false;
  en.addEventListener("change", () => setNodeEnabled(node.id, en.checked));
  const del = document.createElement("button");
  del.className = "btn small";
  del.textContent = t("Remove");
  del.title = t("Remove the node (Delete)");
  del.addEventListener("click", deleteSelection);
  head.appendChild(del);
  box.appendChild(head);
  const info = document.createElement("p");
  info.className = "muted small";
  info.textContent = desc
    ? `${desc.label} · ${node.type} v${node.node_version}${desc.description ? " — " + desc.description : ""}`
    : `${node.type} (${t("unknown")})`;
  box.appendChild(info);
  if (!desc) return;

  const sr = state.doc.audio.sample_rate;
  for (const port of desc.ports.filter((p) => p.kind === "event" && p.direction === "input")) {
    const title = document.createElement("h2");
    title.textContent = `${t("Triggers")} · ${port.id}`;
    title.style.marginTop = "12px";
    box.appendChild(title);
    (state.doc.events || []).forEach((ev, index) => {
      if (ev.target.node !== node.id || ev.target.port !== port.id) return;
      const row = document.createElement("div");
      row.className = "trigger-row";
      row.innerHTML = `<input type="number" min="0" step="1"><span>ms</span>`;
      const input = row.querySelector("input");
      input.value = Math.round((ev.frame / sr) * 1000);
      input.addEventListener("change", () => {
        const ms = Math.max(0, +input.value || 0);
        mutate((doc) => { doc.events[index].frame = Math.round((ms / 1000) * sr); }, { play: $("#autoplay").checked, delay: 0 });
      });
      const rm = document.createElement("button");
      rm.className = "btn small ghost";
      rm.textContent = "✕";
      rm.title = t("Remove this trigger");
      rm.addEventListener("click", () => mutate((doc) => doc.events.splice(index, 1), { delay: 0 }));
      row.appendChild(rm);
      box.appendChild(row);
    });
    const add = document.createElement("button");
    add.className = "btn small";
    add.textContent = t("Add a trigger");
    add.addEventListener("click", () => {
      const existing = (state.doc.events || []).filter((e) => e.target.node === node.id && e.target.port === port.id);
      const ms = existing.length ? Math.max(...existing.map((e) => (e.frame / sr) * 1000)) + 250 : 0;
      mutate((doc) => {
        (doc.events ||= []).push({ frame: Math.round((ms / 1000) * sr), target: { node: node.id, port: port.id }, type: "trigger" });
      }, { play: $("#autoplay").checked, delay: 0 });
    });
    box.appendChild(add);
  }

  if (desc.parameters.length) {
    const title = document.createElement("h2");
    title.textContent = t("Parameters");
    title.style.marginTop = "14px";
    box.appendChild(title);
    for (const pd of desc.parameters) box.appendChild(buildParamRow(node, pd));
  }
}

// ================================================================ mode switching
function setMode(mode) {
  state.mode = mode;
  document.querySelectorAll(".mode-tab[data-mode]").forEach((t) => t.classList.toggle("active", t.dataset.mode === mode));
  $("#advanced-card").hidden = mode !== "advanced";
  $("#graph-card").hidden = mode !== "graph";
  rebuildViews();
  if (mode === "graph") requestAnimationFrame(fitGraph);
  drawAll();
}

// ================================================================ rendering
function scheduleRender(play, delay = 120) {
  clearTimeout(state.timer);
  state.timer = setTimeout(() => doRender(play), delay);
}

function renderRequest(bitDepth) {
  return { id: state.current.id, document: state.doc, bit_depth: bitDepth };
}

async function doRender(play) {
  if (!state.current || !state.doc) return;
  const seq = ++state.seq;
  pushLive();
  setStatus(t("Rendering…"), "busy");
  let report;
  try {
    report = await api("/api/render", renderRequest("32f"));
  } catch (e) {
    if (seq === state.seq) setStatus(t("The Studio does not answer"), "error");
    return;
  }
  if (seq !== state.seq) return;
  showDiagnostics(report.diagnostics || (report.error ? [{ code: "E_STUDIO", severity: "error", message: report.error }] : []));
  if (!report.ok || !wavOf(report)) {
    setStatus(t("Could not render"), "error");
    return;
  }
  ensureAudio();
  const buffer = await audioCtx.decodeAudioData(wavOf(report));
  if (seq !== state.seq) return;
  state.render = { buffer, report };
  $("#status").title = t("Rendered in {ms} ms", { ms: report.render_ms });
  updateDerived(report.resolved_parameters);
  updateBoundValues(report.resolved_parameters);
  drawAll();
  const warnings = (report.diagnostics || []).filter((d) => d.severity === "warning").length;
  setStatus(warnings ? t("Done, {n} notes", { n: warnings }) : t("Done"), "ok");
  const p = state.playing;      // a loop goes on with the new sound, at the same point if it is the same one
  if (p && p.source.loop) playBuffer(buffer, p.id === state.current.id ? playPosition() % buffer.duration : 0);
  else if (play) playBuffer(buffer, 0);
}

function showDiagnostics(list) {
  highlightParamErrors(list);
  const ul = $("#diagnostics");
  ul.innerHTML = "";
  if (!list.length) {
    ul.innerHTML = `<li class="muted small">${t("No problems")}</li>`;
    return;
  }
  for (const d of list) {
    const li = document.createElement("li");
    li.className = `diag ${d.severity}`;
    li.innerHTML = `<div class="diag-code"></div><div class="diag-msg"></div><div class="diag-path"></div>`;
    li.querySelector(".diag-code").textContent = d.code;
    li.querySelector(".diag-msg").textContent = d.message;
    li.querySelector(".diag-path").textContent = [d.field_path, d.node_id && d.node_id].filter(Boolean).join(" · ");
    if (d.node_id && state.doc && nodeById(d.node_id)) {
      li.style.cursor = "pointer";
      li.title = t("Select this node in the graph");
      li.addEventListener("click", () => {
        state.selection = { kind: "node", id: d.node_id };
        setMode("graph");
      });
    }
    ul.appendChild(li);
  }
}

// ================================================================ audio
function ensureAudio() {
  if (audioCtx) return;
  audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  gainNode = audioCtx.createGain();
  gainNode.gain.value = +$("#volume").value;
  gainNode.connect(audioCtx.destination);
}

function stopPlayback() {
  if (state.playing) {
    try { state.playing.source.stop(); } catch (_) { /* already stopped */ }
    state.playing = null;
  }
}

function playBuffer(buffer, offset = 0) {
  if (!buffer) return;
  ensureAudio();
  audioCtx.resume();
  stopPlayback();
  const source = audioCtx.createBufferSource();
  source.buffer = buffer;
  source.loop = $("#loop").checked;
  source.connect(gainNode);
  source.start(0, offset);
  const entry = { source, startedAt: audioCtx.currentTime, offset, buffer, id: state.current && state.current.id };
  state.playing = entry;
  source.onended = () => {
    if (state.playing === entry) state.playing = null;
    drawWave();
  };
  requestAnimationFrame(animatePlayhead);
}

function playPosition() {
  const p = state.playing, at = p.offset + (audioCtx.currentTime - p.startedAt);
  return p.source.loop ? at % p.buffer.duration : at;
}

function animatePlayhead() {
  if (!state.playing) return;
  drawWave();
  requestAnimationFrame(animatePlayhead);
}

// ================================================================ waveform & spectrum
function prepCanvas(canvas) {
  const dpr = window.devicePixelRatio || 1;
  const w = canvas.clientWidth, h = canvas.clientHeight;
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
  }
  const ctx = canvas.getContext("2d");
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  return { ctx, w, h };
}

function drawAll() {
  drawWave();
  drawSpectrum();
}

function drawWave() {
  const canvas = $("#wave");
  const { ctx, w, h } = prepCanvas(canvas);
  const r = state.render;
  ctx.strokeStyle = css("--grid");
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, h / 2);
  ctx.lineTo(w, h / 2);
  ctx.stroke();
  if (!r) return;
  const buf = r.buffer;
  const ch = [];
  for (let c = 0; c < buf.numberOfChannels; c++) ch.push(buf.getChannelData(c));
  const n = buf.length, dur = buf.duration;

  ctx.fillStyle = css("--muted");
  ctx.font = "11px " + css("--mono");
  const step = dur > 4 ? 1 : dur > 1.5 ? 0.5 : dur > 0.6 ? 0.2 : dur > 0.25 ? 0.05 : 0.02;
  for (let t = step; t < dur - 1e-9; t += step) {
    const x = (t / dur) * w;
    ctx.strokeStyle = css("--grid");
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, h);
    ctx.stroke();
    ctx.fillText(step < 0.1 ? `${Math.round(t * 1000)}ms` : `${t.toFixed(1)}s`, x + 3, h - 4);
  }

  const mid = h / 2, amp = h / 2 - 6;
  ctx.fillStyle = css("--wave-fill");
  ctx.strokeStyle = css("--wave");
  ctx.beginPath();
  const top = [], bottom = [];
  for (let x = 0; x < w; x++) {
    const a = Math.floor((x / w) * n);
    const b = Math.max(a + 1, Math.floor(((x + 1) / w) * n));
    let lo = 0, hi = 0;
    for (let i = a; i < b && i < n; i++) {
      let s = 0;
      for (const d of ch) s += d[i];
      s /= ch.length;
      if (s < lo) lo = s;
      if (s > hi) hi = s;
    }
    top.push(mid - hi * amp);
    bottom.push(mid - lo * amp);
  }
  ctx.moveTo(0, top[0]);
  for (let x = 1; x < w; x++) ctx.lineTo(x, top[x]);
  for (let x = w - 1; x >= 0; x--) ctx.lineTo(x, bottom[x]);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  const p = state.playing;
  if (p && p.buffer === buf) {
    const t = playPosition();
    const x = Math.min(w, (t / dur) * w);
    ctx.strokeStyle = css("--accent");
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, h);
    ctx.stroke();
  }
  const st = state.render.report.stats || {};
  $("#wave-info").textContent = `${dur.toFixed(2)} s · ${t("peak")} ${fmtDb(db(st.peak))} · RMS ${fmtDb(db(st.rms))}${st.clipped_samples ? ` · ${t("clipped")} ${st.clipped_samples}` : ""}`;
}

function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len, wr = Math.cos(ang), wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const u = i + k, v = i + k + len / 2;
        const ar = re[v] * cr - im[v] * ci, ai = re[v] * ci + im[v] * cr;
        re[v] = re[u] - ar; im[v] = im[u] - ai;
        re[u] += ar; im[u] += ai;
        const t = cr * wr - ci * wi;
        ci = cr * wi + ci * wr;
        cr = t;
      }
    }
  }
}

function spectrumOf(buffer) {
  const sr = buffer.sampleRate;
  const want = Math.min(buffer.length, Math.round(sr * 0.35));
  let n = 1024;
  while (n * 2 <= Math.max(want, 1024) && n < 32768) n *= 2;
  const re = new Float64Array(n), im = new Float64Array(n);
  const chans = [];
  for (let c = 0; c < buffer.numberOfChannels; c++) chans.push(buffer.getChannelData(c));
  for (let i = 0; i < n && i < buffer.length; i++) {
    let s = 0;
    for (const d of chans) s += d[i];
    re[i] = (s / chans.length) * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (n - 1)));
  }
  fft(re, im);
  const mag = new Float64Array(n / 2);
  let maxMag = 0, peakBin = 1;
  for (let k = 1; k < n / 2; k++) {
    mag[k] = Math.hypot(re[k], im[k]);
    if (mag[k] > maxMag && (k * sr) / n >= 20) { maxMag = mag[k]; peakBin = k; }
  }
  let peakHz = (peakBin * sr) / n;
  if (peakBin > 1 && peakBin < n / 2 - 1) {
    const a = db(mag[peakBin - 1]), b = db(mag[peakBin]), c = db(mag[peakBin + 1]);
    const p = (0.5 * (a - c)) / (a - 2 * b + c);
    if (Number.isFinite(p)) peakHz = ((peakBin + p) * sr) / n;
  }
  let num = 0, den = 0;
  for (let k = 1; k < n / 2; k++) { num += ((k * sr) / n) * mag[k]; den += mag[k]; }
  return { mag, maxMag, n, sr, peakHz, centroid: den > 0 ? num / den : 0 };
}

function drawSpectrum() {
  const canvas = $("#spectrum");
  const { ctx, w, h } = prepCanvas(canvas);
  const r = state.render;
  if (!r) return;
  const s = r.spectrum || (r.spectrum = spectrumOf(r.buffer));
  if (!(s.maxMag > 0)) {
    $("#spec-info").textContent = t("silent");
    return;
  }
  const fMin = 20, fMax = s.sr / 2;
  const lx = (f) => (Math.log10(f / fMin) / Math.log10(fMax / fMin)) * w;
  const floorDb = -90;
  const ly = (d) => (Math.max(floorDb, d) / floorDb) * (h - 16) + 2;
  ctx.font = "11px " + css("--mono");
  ctx.fillStyle = css("--muted");
  for (const f of [50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000]) {
    if (f >= fMax) continue;
    const x = lx(f);
    ctx.strokeStyle = css("--grid");
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, h);
    ctx.stroke();
    ctx.fillText(f >= 1000 ? `${f / 1000}k` : `${f}`, x + 2, h - 3);
  }
  for (const d of [-30, -60]) {
    const y = ly(d);
    ctx.strokeStyle = css("--grid");
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
    ctx.fillText(`${d} dB`, 3, y - 3);
  }
  ctx.beginPath();
  ctx.moveTo(0, h);
  for (let x = 0; x < w; x++) {
    const f0 = fMin * Math.pow(fMax / fMin, x / w), f1 = fMin * Math.pow(fMax / fMin, (x + 1) / w);
    const k0 = Math.max(1, Math.floor((f0 * s.n) / s.sr));
    const k1 = Math.min(s.mag.length - 1, Math.max(k0, Math.ceil((f1 * s.n) / s.sr)));
    let m = 0;
    for (let k = k0; k <= k1; k++) m = Math.max(m, s.mag[k]);
    ctx.lineTo(x, ly(db(m / s.maxMag)));
  }
  ctx.lineTo(w, h);
  ctx.closePath();
  ctx.fillStyle = css("--spec-fill");
  ctx.fill();
  ctx.strokeStyle = css("--spec");
  ctx.stroke();
  const px = lx(s.peakHz);
  ctx.strokeStyle = css("--text");
  ctx.setLineDash([4, 3]);
  ctx.beginPath();
  ctx.moveTo(px, 0);
  ctx.lineTo(px, h);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = css("--text");
  ctx.fillText(`${s.peakHz.toFixed(0)} Hz`, Math.min(px + 4, w - 60), 12);
  $("#spec-info").textContent = `${t("centroid")} ${s.centroid.toFixed(0)} Hz`;
}

// ================================================================ A / B
function slotSummary(slot) {
  const parts = macroList(slot.doc).map((m) => `${m.label} ${fmtMacro(m, m.value)}`);
  return `${slot.name} · ${t("seed")} ${slot.doc.seed}${parts.length ? " · " + parts.join(" · ") : ""} · ${t("{n} nodes", { n: slot.doc.nodes.length })}`;
}

function storeSlot(key) {
  if (!state.render) return;
  state.slots[key] = { name: state.current.name, presetId: state.current.id, doc: clone(state.doc), buffer: state.render.buffer };
  const box = $(`#slot-${key}`);
  box.classList.add("filled");
  $(`#slot-${key}-summary`).textContent = slotSummary(state.slots[key]);
  box.querySelectorAll("button[data-play], button[data-load]").forEach((b) => (b.disabled = false));
}

function playSlot(key) {
  const s = state.slots[key];
  if (s) playBuffer(s.buffer, 0);
}

async function loadSlot(key) {
  const s = state.slots[key];
  if (!s) return;
  if (!state.current || state.current.id !== s.presetId) await selectPreset(s.presetId);
  mutate((doc) => {
    for (const k of Object.keys(doc)) delete doc[k];
    Object.assign(doc, clone(s.doc));
  }, { delay: 0 });
  $("#seed").value = state.doc.seed;
}

// ================================================================ export / save
async function exportWav() {
  if (!state.current) return;
  const depth = $("#bit-depth").value;
  setStatus(t("Exporting…"), "busy");
  const report = await api("/api/render", { ...renderRequest(depth), export: true });
  if (!report.ok || !wavOf(report)) {
    setStatus(t("Could not export"), "error");
    showDiagnostics(report.diagnostics || []);
    return;
  }
  const blob = new Blob([wavOf(report)], { type: "audio/wav" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `${state.current.name}_seed${state.doc.seed}_${depth}.wav`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  setStatus(t("Exported"), "ok");
}

async function saveProject() {
  if (!state.current) return;
  const name = $("#save-name").value.trim();
  const out = $("#save-result");
  if (!name) {
    out.textContent = t("Give it a name first.");
    return;
  }
  const res = await api("/api/save", { id: state.current.id, document: state.doc, name });
  if (!res.ok) {
    out.textContent = `${t("Not saved:")} ${tm(res.error || "the engine refuses it")}`;
    if (res.diagnostics) showDiagnostics(res.diagnostics);
    return;
  }
  delete describe.edited[state.current.id];      // it is in the project now; the source goes back to what it was
  state.doc = clone(state.baseDoc);
  await loadPresets(res.id);
  $("#save-result").textContent = t("Saved as {id}", { id: res.id });
}

// ================================================================ wiring
function setSeed(v) {
  const seed = Math.max(0, Math.floor(v) || 0);
  $("#seed").value = seed;
  mutate((doc) => { doc.seed = seed; }, { rebuild: false, play: $("#autoplay").checked, delay: 0 });
}

function typingInField(e) {
  const tag = (e.target.tagName || "").toLowerCase();
  return (tag === "input" && !["range", "checkbox"].includes(e.target.type)) || tag === "select" || tag === "textarea";
}

function init() {
  $("#btn-play").addEventListener("click", () => state.render && playBuffer(state.render.buffer, 0));
  $("#btn-stop").addEventListener("click", () => { stopPlayback(); drawWave(); });
  $("#loop").addEventListener("change", () => {      // also for what is playing: from here on
    const p = state.playing;
    if (!p) return;
    p.offset = playPosition();
    p.startedAt = audioCtx.currentTime;
    p.source.loop = $("#loop").checked;
  });
  $("#btn-reset").addEventListener("click", resetMacros);
  $("#btn-clear-overrides").addEventListener("click", resetNodeParameters);
  $("#volume").addEventListener("input", (e) => { if (gainNode) gainNode.gain.value = +e.target.value; });
  $("#seed").addEventListener("change", (e) => setSeed(+e.target.value));
  $("#seed-prev").addEventListener("click", () => setSeed(state.doc.seed - 1));
  $("#seed-next").addEventListener("click", () => setSeed(state.doc.seed + 1));
  $("#seed-random").addEventListener("click", () => setSeed(Math.floor(Math.random() * 1e6)));
  document.querySelectorAll("[data-store]").forEach((b) => b.addEventListener("click", () => storeSlot(b.dataset.store)));
  document.querySelectorAll("[data-play]").forEach((b) => b.addEventListener("click", () => playSlot(b.dataset.play)));
  document.querySelectorAll("[data-load]").forEach((b) => b.addEventListener("click", () => loadSlot(b.dataset.load)));
  $("#btn-export").addEventListener("click", exportWav);
  $("#btn-save").addEventListener("click", saveProject);
  $("#btn-undo").addEventListener("click", undo);
  $("#btn-redo").addEventListener("click", redo);
  $("#btn-fit").addEventListener("click", fitGraph);
  initGraphMenu();
  document.querySelectorAll(".mode-tab[data-mode]").forEach((t) => t.addEventListener("click", () => setMode(t.dataset.mode)));
  $("#wave").addEventListener("click", (e) => {
    if (!state.render) return;
    const rect = e.target.getBoundingClientRect();
    playBuffer(state.render.buffer, ((e.clientX - rect.left) / rect.width) * state.render.buffer.duration);
  });
  initGraphPan();
  initDescribe();
  initLive();
  initConnect();
  document.addEventListener("keydown", (e) => {
    const mod = e.metaKey || e.ctrlKey;
    if (mod && (e.key === "z" || e.key === "Z")) {
      if (typingInField(e)) return;
      e.preventDefault();
      if (e.shiftKey) redo(); else undo();
      return;
    }
    if (mod && (e.key === "y" || e.key === "Y")) {
      e.preventDefault();
      redo();
      return;
    }
    if (typingInField(e) || mod) return;
    if (e.code === "Space") {
      e.preventDefault();
      if (state.playing) { stopPlayback(); drawWave(); } else if (state.render) playBuffer(state.render.buffer, 0);
    } else if ((e.key === "Delete" || e.key === "Backspace") && state.mode === "graph" && state.selection) {
      e.preventDefault();
      deleteSelection();
    } else if (e.key === "r" || e.key === "R") {
      setSeed(Math.floor(Math.random() * 1e6));
    } else if (e.key === "l" || e.key === "L") {
      $("#loop").click();
    } else if (e.key === "a" || e.key === "A") {
      playSlot("a");
    } else if (e.key === "b" || e.key === "B") {
      playSlot("b");
    }
  });
  window.addEventListener("resize", () => { drawAll(); drawGraph(); });

  updateHistoryButtons();
  api("/api/info").then((info) => {
    $(".brand").title = `engine ${info.engine_version}`;
  });
  api("/api/nodes").then((nodes) => {
    for (const d of nodes) state.registry[`${d.type}@${d.node_version}`] = d;
    return reopenLive();
  }).catch(() => setStatus(t("The Studio does not answer"), "error"));
}

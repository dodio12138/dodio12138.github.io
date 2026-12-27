// An AI on the visitor's own computer works on the sound open in this page.
// Its MCP program (mcp.py) listens on 127.0.0.1; this page asks it for work
// and does the work here, with the engine in the browser. The tools behave as
// in the local Studio (tools/studio/live.py).
"use strict";

const agent = { address: "http://127.0.0.1:8766", page: crypto.randomUUID(), on: false, connected: false, nodes: null, measured: null };

// ---------------------------------------------------------------- engine
function channelsOf(wav) {
  const v = new DataView(wav), n = v.getUint16(22, true);
  let at = 12;
  while (v.getUint32(at, false) !== 0x64617461) at += 8 + v.getUint32(at + 4, true);      // "data"
  const count = v.getUint32(at + 4, true) / 4 / n;
  return Array.from({ length: n }, (_, c) => Float32Array.from({ length: count }, (_, i) => v.getFloat32(at + 8 + 4 * (i * n + c), true)));
}
const engineForAI = {
  validate: async (doc) => (await askEngine({ cmd: "validate", doc })).diagnostics,
  render: async (doc) => {
    const r = await askEngine({ cmd: "render", doc, depth: "32f" });
    const bad = (r.diagnostics || []).filter((d) => d.severity === "error");
    if (!r.ok) throw new Error(("the engine refuses this: " + bad.slice(0, 6).map((d) => `${d.field_path || d.node_id || ""} ${d.message}`).join("; "))
      .replace(/nodes\[(\d+)\]\.parameters\./g, (m, i) => (doc.nodes[i] ? `${doc.nodes[i].id}.` : m)));     // the engine counts nodes; people know them by id
    return channelsOf(r.wav);
  },
};
async function nodeTypes() {
  return (agent.nodes ||= Object.fromEntries((await api("/api/nodes")).map((n) => [n.type, n])));
}

// ---------------------------------------------------------------- a picture for the AI: spectrogram above, level below
function picture(y) {
  const m = Design.mono(y), w = 660, top = 220, h = 360, left = 44, c = document.createElement("canvas"), hop = Math.max(256, Math.floor(m.length / (w - left)));
  c.width = w;
  c.height = h;
  const g = c.getContext("2d"), rows = Design.spectra(m, 1024, hop, { centre: true }), peak = Math.max(...rows.map((p) => Math.max(...p)));
  const place = (f) => top - (Math.log(f / 60) / Math.log(20000 / 60)) * top, image = g.createImageData(rows.length, top);
  for (let py = 0; py < top; py++) {
    const bin = Math.min(512, Math.round((60 * (20000 / 60) ** ((top - py) / top)) / (Design.SR / 1024)));
    rows.forEach((p, x) => {
      const v = Math.max(0, Math.min(1, 1 + (10 * Math.log10(p[bin] / peak + 1e-12)) / 80)), i = 4 * (py * rows.length + x);
      image.data.set([255 * v, 235 * v * v, 90 * v * (1 - v) * 2 + 20, 255], i);
    });
  }
  g.fillStyle = "#fff";
  g.fillRect(0, 0, w, h);
  createStretched(g, image, left, 0, w - left, top);
  g.fillStyle = g.strokeStyle = "#222";
  g.font = "11px sans-serif";
  for (const f of [100, 300, 1000, 3000, 10000]) g.fillText(f >= 1000 ? `${f / 1000}k` : f, 4, place(f) + 4);
  const env = Design.envelope(m), high = Math.max(...env), low = top + 12, room = h - low - 18;
  g.beginPath();
  env.forEach((v, i) => g.lineTo(left + (i / env.length) * (w - left), low + Math.min(1, (high - v) / 80) * room));
  g.stroke();
  for (const d of [0, 40, 80]) g.fillText(`-${d} dB`, 2, low + (d / 80) * room + 4);
  const seconds = m.length / Design.SR, step = [0.1, 0.25, 0.5, 1, 2, 5].find((s) => seconds / s <= 10) || 10;
  for (let s = 0; s < seconds; s += step) g.fillText(`${+s.toFixed(2)} s`, left + (s / seconds) * (w - left), h - 4);
  return c.toDataURL("image/png").split(",")[1];
}
function createStretched(g, image, x, y, w, h) {
  const c = document.createElement("canvas");
  c.width = image.width;
  c.height = image.height;
  c.getContext("2d").putImageData(image, 0, 0);
  g.drawImage(c, x, y, w, h);
}

async function measure(doc) {
  const key = JSON.stringify({ ...doc, ui: 0, metadata: 0, name: 0 });
  if (agent.measured?.key !== key) {
    const y = await engineForAI.render(doc);
    if (Design.peakDb(y) < -150) throw new Error("the sound is silent like this");
    agent.measured = { key, notes: [`length ${(y[0].length / Design.SR).toFixed(2)} s, peak ${Design.peakDb(y).toFixed(1)} dBFS`, ...Design.report(y)], png: picture(y) };
  }
  return agent.measured;
}

// ---------------------------------------------------------------- the open sound
const timesOf = (doc, id) => (doc.events || []).filter((e) => e.target.node === id).map((e) => +(e.frame / doc.audio.sample_rate).toFixed(4));

const targetOf = (x) => `${x.target.node}.${x.target.parameter}`;
const curvesOf = (doc) => Object.fromEntries((doc.automation || []).map((a) => [targetOf(a), { between_points: a.interpolation || "linear",
  points: a.points.map((p) => [+(p.frame / doc.audio.sample_rate).toFixed(4), p.value]) }]));

// An error that says what to write instead
function suggest(wrong, known, what) {
  const pairs = (s) => new Set(Array.from({ length: Math.max(0, s.length - 1) }, (_, i) => s.slice(i, i + 2)));
  const a = pairs(String(wrong)), near = [...known].map((k) => { const b = pairs(k); return [k, (2 * [...a].filter((x) => b.has(x)).length) / (a.size + b.size || 1)]; })
    .filter(([k, v]) => v > 0.45 || (String(wrong).length > 2 && k.includes(wrong))).sort((x, y) => y[1] - x[1]).slice(0, 4).map(([k]) => k);
  return near.length ? `${what}; did you mean ${near.join(", ")}` : what;
}

// Parameters whose own value has no effect, and what sets them instead
function drivenBy(doc) {
  return Object.fromEntries([...(doc.bindings || []).map((b) => [targetOf(b), `macro.${String(b.source).replace("macros.", "")}`]),
    ...(doc.automation || []).map((a) => [targetOf(a), "a curve over time"])]);
}

// Four digits are enough to read
const short = (v) => (typeof v === "number" ? +v.toPrecision(4) : v);

// What a binding sets when its macro is at v: the same sums as the engine's validator.cpp
function bound(transform, v) {
  const t = transform || {}, kind = t.kind || "linear", x = typeof v === "string" ? 0 : Number(v), low = t.minimum ?? null, high = t.maximum ?? null;
  if (kind === "lookup") return (Array.isArray(t.table) ? (Number.isInteger(v) ? t.table[v] : null) : (t.table || {})[String(v)]) ?? null;
  if (kind === "exponential") return low > 0 && high > 0 ? low * (high / low) ** Math.min(1, Math.max(0, x)) : null;
  if (kind === "piecewise") {
    const points = t.points || [];
    if (!points.length || x <= points[0][0]) return points.length ? points[0][1] : null;
    for (let i = 1; i < points.length; i++) {
      const [ax, ay] = points[i - 1], [bx, by] = points[i], u = (x - ax) / (bx - ax);
      if (x < bx) return t.interpolation === "log" ? ay * (by / ay) ** u : ay + (by - ay) * u;
    }
    return points.at(-1)[1];
  }
  let y = (t.scale ?? 1) * x + (t.offset ?? 0);
  if (kind === "clamped_linear") {
    if (low !== null) y = Math.max(low, y);
    if (high !== null) y = Math.min(high, y);
  }
  return y;
}

// The engine rounds what a binding gives and keeps it inside the parameter's own range
function fit(spec, v) {
  if (!spec || typeof v !== "number") return v;
  const names = spec.enum_values || [];
  if (spec.type === "bool") return v >= 0.5;
  if (["int", "enum", "seed"].includes(spec.type)) v = Math.sign(v) * Math.floor(Math.abs(v) + 0.5);
  if (spec.type === "enum") return names[Math.min(names.length - 1, Math.max(0, v))];
  return short(Math.min(spec.maximum ?? Infinity, Math.max(spec.minimum ?? -Infinity, v)));
}
const isMacro = (m) => m !== null && typeof m === "object";

// Where to show what a macro does: its choices, or both ends and the middle
function macroPlaces(m) {
  if (!isMacro(m)) return [];
  if (m.type === "enum") return [...(m.options || [])];
  if (m.type === "bool") return [false, true];
  if (m.stops?.length) return m.stops.map((s) => s.value);
  if (m.minimum == null || m.maximum == null) return [];
  const middle = (m.minimum + m.maximum) / 2;
  return [m.minimum, m.type === "int" ? Math.floor(middle) : short(middle), m.maximum];
}

// [parameter, macro, what the parameter becomes for a macro value] wherever a macro has the last word
function bindingsOf(doc, types) {
  const driven = drivenBy(doc), specOf = (t) => types[doc.nodes.find((n) => n.id === t.node)?.type]?.parameters.find((p) => p.id === t.parameter);
  return (doc.bindings || []).map((b) => [targetOf(b), String(b.source).replace("macros.", ""), (v) => fit(specOf(b.target), bound(b.transform, v))])
    .filter(([key, macro]) => driven[key] === `macro.${macro}` && macro in (doc.macros || {}));
}
const setByMacros = (doc, types) => Object.fromEntries(bindingsOf(doc, types).map(([key, macro, gives]) => {
  const m = doc.macros[macro];
  return [key, gives(isMacro(m) ? m.value : m)];
}));

// Each macro's value, and what it sets its parameters to at a few places
function macrosOf(doc, types) {
  return Object.fromEntries(Object.entries(doc.macros || {}).map(([name, m]) => {
    const out = { value: isMacro(m) ? m.value : m }, places = macroPlaces(m);
    for (const k of ["label", "variation"]) if (m?.[k]) out[k] = m[k];
    if (places.length) {
      out.at = places;
      if (m.stops?.length) out.at_means = m.stops.map((s) => s.label);
      out.sets = Object.fromEntries(bindingsOf(doc, types).filter(([, macro]) => macro === name).map(([key, , gives]) => [key, places.map(gives)]));
    }
    return [name, out];
  }));
}

function setMacro(doc, name, value, refuse) {
  const macros = doc.macros || {}, names = Object.keys(macros), number = typeof value === "number" && Number.isFinite(value);
  if (!names.includes(name)) refuse(suggest(name, names, `no macro '${name}'`) + (names.length ? `. There are: ${names.join(", ")}` : ". This sound has none"));
  const m = macros[name];
  if (!isMacro(m)) {
    if (!number) refuse(`macro.${name} must be a number`);
    macros[name] = value;
    return m;
  }
  const low = m.minimum ?? null, high = m.maximum ?? null;
  let ok, want;
  if (m.type === "enum") [ok, want] = [(m.options || []).includes(value), `one of ${(m.options || []).join(", ")}`];
  else if (m.type === "bool") [ok, want] = [typeof value === "boolean", "true or false"];
  else {
    ok = number && (m.type !== "int" || Number.isInteger(value)) && (low === null || value >= low) && (high === null || value <= high);
    want = (m.type === "int" ? "a whole number" : "a number") + (low !== null && high !== null ? ` from ${short(low)} to ${short(high)}` : "");
  }
  if (!ok) refuse(`macro.${name} must be ${want}`);
  const old = m.value;
  m.value = value;
  return old;
}

function setValues(doc, changes, types) {
  const nodes = Object.fromEntries(doc.nodes.map((n) => [n.id, n])), driven = drivenBy(doc), lines = [];
  const refuse = (message) => { throw new Error(message); }, number = (v) => typeof v === "number" && Number.isFinite(v);
  for (const [key, value] of Object.entries(changes)) {
    const dot = key.indexOf("."), owner = dot < 0 ? key : key.slice(0, dot), param = dot < 0 ? "" : key.slice(dot + 1);
    let old;
    if (key === "seed") {
      if (!Number.isInteger(value) || value < 0) refuse("seed must be a whole number, 0 or more");
      [old, doc.seed] = [doc.seed, value];
    } else if (owner === "macro") {
      old = setMacro(doc, param, value, refuse);
    } else if (!nodes[owner]) refuse(`no node '${owner}'; there are: ${Object.keys(nodes).join(", ")}, and macro.<name>, seed`);
    else if (param === "enabled") {
      if (typeof value !== "boolean") refuse(`${key} must be true or false`);
      [old, nodes[owner].enabled] = [nodes[owner].enabled !== false, value];
    } else if (param === "at_s") {
      old = timesOf(doc, owner);
      if (!old.length || !Array.isArray(value) || !value.length || !value.every((t) => number(t) && t >= 0 && t < 600)) refuse(`${key} must be a list of times in seconds, for a node that is triggered`);
      const first = doc.events.find((e) => e.target.node === owner);
      doc.events = [...doc.events.filter((e) => e.target.node !== owner), ...value.map((t) => ({ ...clone(first), frame: Math.round(t * doc.audio.sample_rate) }))]
        .sort((a, b) => a.frame - b.frame).map((e, k) => ({ ...e, event_id: k + 1 }));
    } else {
      const known = Object.fromEntries((types[nodes[owner].type]?.parameters || []).map((p) => [p.id, p]));
      if (!known[param]) refuse(suggest(param, Object.keys(known), `${owner} (${nodes[owner].type}) has no parameter '${param}'`) + ". `guide` with this node type lists them all");
      if (driven[key]?.startsWith("macro.")) {
        const m = macrosOf(doc, types)[driven[key].slice(6)];
        refuse(`${key} is set by ${driven[key]}, change that instead${m?.sets?.[key] ? `: at ${JSON.stringify(m.at)} it makes this ${JSON.stringify(m.sets[key])}` : ""}`);
      }
      if (driven[key]) {
        if (!Array.isArray(value) || !value.length || !value.every((p) => Array.isArray(p) && p.length === 2 && p.every(number) && p[0] >= 0)) {
          refuse(`${key} follows a curve (a trigger time with a velocity makes one too). Give the whole curve: [[seconds, value], ...]; \`look\` shows it under curves`);
        }
        const before = curvesOf(doc)[key].points, frames = [];
        for (const [t, v] of [...value].sort((a, b) => a[0] - b[0])) {
          const frame = Math.round(t * doc.audio.sample_rate);
          frames.push({ frame: frames.length ? Math.max(frame, frames.at(-1).frame + 1) : frame, value: v });
        }
        doc.automation.find((a) => targetOf(a) === key).points = frames;
        if (JSON.stringify(before) !== JSON.stringify(value)) lines.push(`${key} ${JSON.stringify(before)} → ${JSON.stringify(value)}`);
        continue;
      }
      if (!number(value) && !["string", "boolean"].includes(typeof value)) refuse(`${key}: bad value`);
      const params = (nodes[owner].parameters ||= {});
      [old, params[param]] = [params[param] ?? known[param].default, value];
    }
    if (JSON.stringify(old) !== JSON.stringify(value)) lines.push(`${key} ${JSON.stringify(old)} → ${JSON.stringify(value)}`);
  }
  return lines;
}

const said = (rating) => [...((rating || {}).tags || []), (rating || {}).note || ""].filter(Boolean).join("; ");
const text = (v) => String(v ?? "").slice(0, 500);

async function show(id, doc, why, changes) {
  await applyLive({ id, doc, ai: { why, changes } }, $("#autoplay").checked, true);
}

const TOOLS_HERE = {
  async sounds() {
    const presets = await api("/api/presets");
    return { described: describe.sounds.flatMap((s) => s.versions.map((v) => ({ id: versionId(s.id, v.v), description: s.prompt, verdict: v.rating?.verdict ?? null, said: said(v.rating) }))),
      projects: presets.map((p) => ({ id: p.id, description: p.description })) };
  },

  // the open sound, or another one without opening it
  async look({ id: other } = {}) {
    const p = other ? state.presets.find((x) => x.id === other) : state.current;
    if (!p) throw new Error(suggest(other, state.presets.map((x) => x.id), `no such sound: ${other}`) + ". `sounds` lists them all");
    const id = p.id, open = id === state.current.id;
    const doc = open ? state.doc : describe.edited[id] || await api(p.sound ? `/api/described/document?id=${encodeURIComponent(p.sound)}&v=${p.version}` : `/api/document?id=${encodeURIComponent(id)}`);
    const { notes, png } = await measure(doc), v = versionOf(p), types = await nodeTypes();
    const nodes = Object.fromEntries(doc.nodes.map((n) => [n.id, { type: n.type, parameters: { ...n.parameters }, ...(n.enabled === false ? { enabled: false } : {}),
      ...(timesOf(doc, n.id).length ? { at_s: timesOf(doc, n.id) } : {}) }]));
    for (const [key, value] of Object.entries(setByMacros(doc, types))) {       // what is heard, not the unused number in the file
      const dot = key.indexOf(".");
      nodes[key.slice(0, dot)].parameters[key.slice(dot + 1)] = value;
    }
    return { id, open, unsaved_changes: open ? isEdited() : !!describe.edited[id], name: doc.name, description: (doc.metadata || {}).description || "", nodes,
      connections: (doc.connections || []).map((c) => `${c.from.node}.${c.from.port} -> ${c.to.node}.${c.to.port}`),
      macros: macrosOf(doc, types),
      driven: drivenBy(doc), curves: curvesOf(doc), seed: doc.seed, measured: notes,
      ...(v ? { listener: v.rating ? { verdict: v.rating.verdict, said: said(v.rating) } : "not rated yet", design_sheet: made().find((s) => s.id === p.sound)?.versions.find((x) => x.v === v.v)?.sheet } : {}),
      picture_png: png };
  },

  async change({ changes, why }) {
    if (!changes || typeof changes !== "object" || Array.isArray(changes) || !Object.keys(changes).length) throw new Error('changes must look like {"hit.contact_ms": 0.2}');
    const before = JSON.stringify(state.doc), id = state.current.id, doc = clone(state.doc), types = await nodeTypes(), was = await measure(state.doc), lines = setValues(doc, changes, types);
    if (!lines.length) throw new Error("those are already the values");
    const now = await measure(doc);
    if (state.current.id !== id || JSON.stringify(state.doc) !== before) throw new Error("the user changed the sound meanwhile; look again, then repeat the change");
    await show(id, doc, text(why), lines);
    const from = setByMacros(JSON.parse(before), types), moved = Object.entries(setByMacros(doc, types)).filter(([k, v]) => from[k] !== v).map(([k, v]) => [k, [from[k], v]]);
    return { changed: lines, ...(moved.length ? { macros_moved: Object.fromEntries(moved) } : {}), before: was.notes, after: now.notes, picture_png: now.png };
  },

  async open({ id }) {
    if (!state.presets.some((p) => p.id === id)) throw new Error(suggest(id, state.presets.map((p) => p.id), `no such sound: ${id}`) + ". `sounds` lists them all");
    await selectPreset(id, { play: $("#autoplay").checked });
    return TOOLS_HERE.look();
  },

  async create({ sheet, why, revises }) {
    if (!sheet || typeof sheet !== "object") throw new Error("sheet must be a design sheet object; see the guide");
    const list = made(), [kind, sound, from] = String(revises || "").split(":"), old = revises ? list.find((s) => s.id === sound)?.versions.find((v) => v.v === Number(from)) : null;
    if (revises && (kind !== "described" || !old)) throw new Error(`no such sound: ${revises}`);
    const { doc, y, notes } = await Design.build(sheet, await nodeTypes(), engineForAI);
    const entry = old ? list.find((s) => s.id === sound) : { id: new Date().toISOString().replace(/[-:]/g, "").replace("T", "-").slice(0, 15), prompt: text(sheet.description || sheet.name), versions: [] };
    if (!old) list.unshift(entry);
    const v = 1 + Math.max(0, ...entry.versions.map((x) => x.v));
    entry.versions.push({ v, sheet, doc, words: text(why), rating: null, ...(old ? { based_on: old.v, feedback: said(old.rating) || text(why) } : {}) });
    keepMade(list);
    await show(versionId(entry.id, v), doc, text(why), []);
    return { id: versionId(entry.id, v), measured: notes, picture_png: picture(y) };
  },

  async guide({ nodes }) {
    const guide = await file("guide.json"), unknown = (nodes || []).filter((n) => !guide.nodes[n]);
    if (unknown.length) throw new Error(unknown.map((n) => suggest(n, Object.keys(guide.nodes), `no such node: ${n}`)).join("; "));
    return { text: nodes?.length ? nodes.map((n) => guide.nodes[n]).join("\n") : guide.all };
  },
};

// ---------------------------------------------------------------- the connection
const ask = (path, body) => fetch(agent.address + path, body && { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })
  .then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); });

function setAgent(on, connected) {
  Object.assign(agent, { on, connected });
  showAgent();
}
function rememberAgent(on) {             // connect again after a reload
  try { localStorage.setItem("sonoforge.agent", on ? "on" : ""); } catch (e) { /* private window */ }
}

async function work({ job, tool, args }) {
  let reply;
  try {
    if (!Object.hasOwn(TOOLS_HERE, tool)) throw new Error(`no tool '${tool}'`);
    reply = { job, ok: true, out: await TOOLS_HERE[tool](args || {}) };
  } catch (e) {
    reply = { job, ok: false, error: e instanceof Design.SheetError ? `the sheet has a mistake, nothing was made: ${e.message}` : e.message };
  }
  await ask("/result", reply);
}

async function connectAgent() {
  if (agent.on) return;
  setAgent(true, false);
  rememberAgent(true);
  for (let hello = true; agent.on;) {
    try {
      const job = await ask(`/next?page=${agent.page}${hello ? "&hello=1" : ""}`);
      if (job.replaced) { setAgent(false, false); return; }        // another tab took over
      if (!agent.connected) setAgent(true, true);
      hello = false;
      if (job.job) await work(job);
    } catch (e) {
      if (agent.connected) setAgent(agent.on, false);
      hello = true;
      await new Promise((r) => setTimeout(r, 2500));
    }
  }
}

function disconnectAgent() {
  rememberAgent(false);
  setAgent(false, false);
}

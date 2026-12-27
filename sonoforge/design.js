// Design sheet -> balanced, measured Sound Graph, in the browser.
// The same steps and the same words as python/semantic/design.py;
// tools/web/check_design.mjs compares the two.
"use strict";

const Design = (() => {
  const SR = 48000, PEAK_DB = -6, MAX_SOURCES = 12, SEEDS = [null, 5, 6];
  const isNumber = (v) => typeof v === "number" && Number.isFinite(v);
  const isObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
  const fixed = (v, n) => Number(v.toFixed(n));
  const signed = (v) => { const s = v.toFixed(0).replace("-0", "0"); return s.startsWith("-") ? s : `+${s}`; };

  class SheetError extends Error {}
  function fail(cond, where, message) {
    if (cond) throw new SheetError(`${where}: ${message}`);
  }

  function points(list, where) {
    fail(!Array.isArray(list) || !list.length, where, "expects a list of [seconds, value]");
    for (const p of list) fail(!(Array.isArray(p) && p.length === 2 && p.every(isNumber) && p[0] >= 0), where, `${JSON.stringify(p)} is not [seconds, value]`);
    fail(list.some((p, i) => i && p[0] < list[i - 1][0]), where, "times must not go backwards");
    return list.map((p) => [p[0], p[1]]);
  }

  const audioIn = (reg) => reg.ports.find((p) => p.direction === "input" && p.kind === "audio");

  function checkSheet(sheet, nodes) {
    fail(!isObject(sheet), "sheet", "must be a JSON object");
    fail(typeof sheet.name !== "string" || !/^[a-z][a-z0-9_]{0,63}$/.test(sheet.name), "name", "use snake_case");
    fail(!isNumber(sheet.duration_s) || sheet.duration_s < 0.2 || sheet.duration_s > 20, "duration_s", "must be 0.2 .. 20");
    fail(!Array.isArray(sheet.sources) || sheet.sources.length < 1 || sheet.sources.length > MAX_SOURCES, "sources", `expects 1 .. ${MAX_SOURCES} sources`);
    const seen = new Set();
    sheet.sources.forEach((s, i) => {
      let w = `sources[${i}]`;
      fail(!isObject(s), w, "must be an object");
      fail(typeof s.id !== "string" || !/^[a-z][a-z0-9]{0,23}$/.test(s.id), w, "id: lower case letters and digits");
      w = `source '${s.id}'`;
      fail(seen.has(s.id) || ["mix", "space", "stereo", "out"].includes(s.id), w, "id is taken");
      seen.add(s.id);
      const reg = nodes[s.node];
      fail(!reg, w, `unknown node '${s.node}'`);
      fail(audioIn(reg), w, `${s.node} is not a source`);
      fail(!isNumber(s.level_db) || s.level_db < -80 || s.level_db > 0, w, "level_db must be -80 .. 0");
      const params = s.params ?? {}, curves = s.curves ?? {};
      fail(!isObject(params), w, "params must be an object");
      fail("gain_db" in params, w, "gain_db is measured from level_db; leave it out");
      const known = Object.fromEntries(reg.parameters.map((p) => [p.id, p]));
      for (const k of [...Object.keys(params), ...Object.keys(curves)]) fail(!known[k], w, `${s.node} has no parameter '${k}'`);
      const shaped = ["fundamental_hz", "base_t60", "inharmonicity"].filter((k) => k in params);
      fail(known.source && shaped.length && (params.source ?? known.source.default) === "table" && !("mode1_hz" in params), w,
        `${shaped.join(", ")} have no effect with source 'table' (the default): set source to bar, membrane, bell or harmonic`);
      const at = s.at ?? [];
      fail(at.length && !reg.ports.some((p) => p.kind === "event"), w, `${s.node} has no trigger; shape it with curves or fade`);
      for (const t of at) {
        const pair = Array.isArray(t) && t.length === 2 && t.every(isNumber);
        fail(!(isNumber(t) || pair) || (pair ? t[0] : t) < 0, w, `at: ${JSON.stringify(t)} is not a time or [time, velocity]`);
        fail(pair && !known.velocity, w, `${s.node} has no velocity; use plain times`);
      }
      for (const [k, pts] of Object.entries(curves)) points(pts, `${w} curve ${k}`);
      if (s.fade != null) points(s.fade, `${w} fade`);
      for (const f of s.filters ?? []) fail(!isObject(f) || !nodes[f.node] || !audioIn(nodes[f.node]), w, `filter ${JSON.stringify(f)} is not a node with an audio input`);
    });
    const space = new Set(nodes["sf.effect.space"].parameters.map((p) => p.id));
    for (const k of Object.keys(sheet.space ?? {})) fail(!space.has(k), "space", `no parameter '${k}'`);
  }

  function frames(pts) {
    const out = [];
    for (const [t, v] of pts) {
      let f = Math.round(t * SR);
      if (out.length && f <= out.at(-1).frame) f = out.at(-1).frame + 1;       // a jump becomes one sample long
      out.push({ frame: f, value: fixed(v, 6) });
    }
    return out;
  }

  function toDocument(sheet, nodes, gains, outDb = 0, solo = null) {
    const N = [], C = [], A = [], E = [];
    const node = (id, type, parameters) => N.push({ id, type, node_version: nodes[type].node_version ?? 1, enabled: true, parameters });
    const wire = (a, b) => C.push({ from: { node: a, port: "audio_out" }, to: { node: b, port: audioIn(nodes[N.find((n) => n.id === b).type]).id } });
    const track = (id, parameter, pts, interpolation = "linear") => A.push({ target: { node: id, parameter }, interpolation, points: frames(pts) });
    if (solo === null) {
      node("mix", "sf.utility.mix", { gain_db: 0 });
      node("space", "sf.effect.space", { ...sheet.space });
      node("stereo", "sf.utility.stereo_width", { width: sheet.width ?? 0.4, high_boost: 0.3, balance: 0 });
    } else node("mix", "sf.utility.mono_to_stereo", { pan: 0 });
    node("out", "sf.io.output", { gain_db: fixed(outDb, 2) });
    const time = (t) => (Array.isArray(t) ? t[0] : t);
    let first = Math.min(...sheet.sources.flatMap((s) => (s.at ?? []).map(time)));
    if (sheet.sources.some((s) => !(s.at ?? []).length)) first = 0;             // something continuous starts at 0
    const shift = (pts) => {
      const q = pts.map(([t, v]) => [Math.max(0, t - first), v]), head = q.filter((x) => x[0] === 0);
      return [...head.slice(-1), ...q.filter((x) => x[0] > 0)];
    };
    for (const s of sheet.sources) {
      if (solo !== null && s.id !== solo) continue;
      const reg = nodes[s.node], params = { ...s.params }, own = reg.parameters.some((p) => p.id === "gain_db"), g = fixed(gains[s.id] ?? 0, 2);
      if (own) params.gain_db = g;
      node(s.id, s.node, params);
      let last = s.id;
      const then = (id, type, p) => { node(id, type, p); wire(last, id); last = id; };
      (s.filters ?? []).forEach((f, k) => then(`${s.id}_f${k + 1}`, f.node, { ...f.params }));
      if (!own) then(`${s.id}_level`, "sf.utility.mix", { gain_db: g });
      if (s.fade?.length) {
        then(`${s.id}_fade`, "sf.utility.mix", { gain_db: 0 });
        track(last, "gain_db", shift(points(s.fade, "fade")));
      }
      wire(last, "mix");
      for (const [k, pts] of Object.entries(s.curves ?? {})) track(s.id, k, shift(points(pts, k)));
      const hits = (s.at ?? []).map((t) => (Array.isArray(t) ? t : [t, null])).sort((a, b) => a[0] - b[0]);
      if (hits.some(([, v]) => v !== null) && !("velocity" in (s.curves ?? {}))) {
        const base = params.velocity ?? reg.parameters.find((p) => p.id === "velocity")?.default ?? 1;
        track(s.id, "velocity", hits.map(([t, v]) => [Math.max(0, t - first), v ?? base]), "step");
      }
      for (const [t] of hits) E.push([Math.max(0, t - first), s.id]);
    }
    if (solo === null) { wire("mix", "space"); wire("space", "stereo"); wire("stereo", "out"); } else wire("mix", "out");
    E.sort((a, b) => a[0] - b[0]);
    return {
      format: "sonoforge.soundgraph", schema_version: "0.1.0", engine_min_version: "0.1.0",
      project_id: `described-${sheet.name.replaceAll("_", "-")}`, name: sheet.name,
      audio: { sample_rate: SR, output_channels: 2, max_block_frames: 256 }, seed: Math.trunc(sheet.seed ?? 11),
      nodes: N, connections: C, macros: {}, bindings: [], automation: A, assets: [],
      events: E.map(([t, id], k) => ({ frame: Math.round(t * SR), target: { node: id, port: "trigger" }, type: "trigger", event_id: k + 1 })),
      render: { mode: "fixed", duration_frames: Math.round((sheet.duration_s - first) * SR) },
      metadata: { description: sheet.description ?? "", tags: ["described"] }, ui: {},
    };
  }

  // ---------------------------------------------------------------- listening with numbers; a sound is a list of channels
  const peakDb = (y) => 20 * Math.log10(y.reduce((m, c) => c.reduce((a, v) => Math.max(a, Math.abs(v)), m), 0) + 1e-9);
  const mono = (y) => Float64Array.from(y[0], (_, i) => y.reduce((s, c) => s + c[i], 0) / y.length);

  function fft(re, im) {
    const n = re.length;
    for (let i = 1, j = 0; i < n; i++) {
      let bit = n >> 1;
      for (; j & bit; bit >>= 1) j ^= bit;
      j ^= bit;
      if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
    }
    for (let len = 2; len <= n; len <<= 1) {
      const half = len >> 1;
      for (let k = 0; k < half; k++) {
        const c = Math.cos((-2 * Math.PI * k) / len), s = Math.sin((-2 * Math.PI * k) / len);
        for (let i = k; i < n; i += len) {
          const j = i + half, xr = re[j] * c - im[j] * s, xi = re[j] * s + im[j] * c;
          re[j] = re[i] - xr; im[j] = im[i] - xi;
          re[i] += xr; im[i] += xi;
        }
      }
    }
  }
  const hann = (n) => Float64Array.from({ length: n }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n));

  // Power spectrum of each frame. centre: frames reach half a window past both ends.
  function spectra(m, size, hop, { centre = false, flat = false } = {}) {
    const w = hann(size), sum = w.reduce((a, b) => a + b, 0), out = [];
    let x = m;
    if (centre) {
      const n = m.length + size, extra = (hop - ((n - size) % hop)) % hop;
      x = new Float64Array(n + extra);
      x.set(m, size / 2);
    }
    for (let a = 0; a + size <= x.length; a += hop) {
      const re = x.slice(a, a + size), im = new Float64Array(size), mean = flat ? re.reduce((s, v) => s + v, 0) / size : 0;
      for (let i = 0; i < size; i++) re[i] = (re[i] - mean) * w[i];
      fft(re, im);
      out.push(Float64Array.from({ length: size / 2 + 1 }, (_, k) => (re[k] ** 2 + im[k] ** 2) / sum ** 2));
    }
    return out;
  }

  // Spectral flatness of 1.5-14 kHz, weighted by the energy there: 0 = a few steady lines, about 0.56 = white noise
  function noisiness(m) {
    let total = 0, weighted = 0;
    const lo = Math.floor(1500 / (SR / 2048)) + 1, hi = Math.ceil(14000 / (SR / 2048));
    for (const p of spectra(m, 2048, 512, { centre: true })) {
      let w = 0, logs = 0;
      for (let k = lo; k < hi; k++) { w += p[k]; logs += Math.log(p[k] + 1e-14); }
      total += w;
      weighted += w * (Math.exp(logs / (hi - lo)) / (w / (hi - lo) + 1e-14));
    }
    return total <= 1e-15 ? 0 : weighted / total;
  }

  function envelope(m) {
    const h = SR / 100;
    return Array.from({ length: Math.floor(m.length / h) }, (_, k) => {
      let s = 0;
      for (let i = k * h; i < (k + 1) * h; i++) s += m[i] ** 2;
      return 20 * Math.log10(Math.sqrt(s / h) + 1e-9);
    });
  }

  function report(y, alone = {}) {
    const m = mono(y), env = envelope(m), top = Math.max(...env), out = [];
    const loud = env.flatMap((v, k) => (v > top - 45 ? [k] : [])), end = Math.max(...env.slice(-3));
    if (loud[0] > 3) out.push(`PROBLEM nothing is heard for the first ${loud[0] * 10} ms: a trigger must answer at once`);
    if (end > top - 45) out.push(`PROBLEM the end is cut off (${(end - top).toFixed(0)} dB below the loudest moment): lengthen duration_s or fade out`);
    if (env.length - loud.at(-1) > 100) out.push(`NOTE the last ${((env.length - loud.at(-1)) / 100).toFixed(1)} s are practically silent: shorten duration_s`);
    const hits = [];                      // rises of 9 dB or more within 30 ms count as separate touches
    for (let k = 0; k < env.length;) {
      const rise = k ? env[k] - Math.min(...env.slice(Math.max(0, k - 3), k)) : 99;
      if (rise >= 9 && env[k] > top - 35) {
        const next = env.slice(k, k + 4), p = k + next.indexOf(Math.max(...next));
        hits.push(`${(k / 100).toFixed(2)} s (${signed(env[p] - top)} dB)`);
        k = p + 3;
      } else k++;
    }
    out.push(`onsets: ${hits.length}: ${hits.slice(0, 16).join(", ")}${hits.length > 16 ? " ..." : ""}`);
    const step = Math.max(1, Math.floor(env.length / 24)), blocks = [];
    for (let a = 0; a < env.length; a += step) blocks.push((Math.max(...env.slice(a, a + step)) - top).toFixed(0));
    out.push(`loudness every ${step * 10} ms, dB below the loudest: ${blocks.join(" ")}`);
    const size = 8192, x = m.length < size ? Float64Array.from({ length: size }, (_, i) => m[i] ?? 0) : m, q = new Float64Array(size / 2 + 1);
    for (const p of spectra(x, size, size / 2, { flat: true })) p.forEach((v, k) => { q[k] += v; });
    let all = 0;
    const raw = q.slice();
    const freq = (k) => (k * SR) / size;
    q.forEach((v, k) => {
      const f = freq(k), a = (12194 ** 2 * f ** 4) / ((f ** 2 + 20.6 ** 2) * Math.sqrt((f ** 2 + 107.7 ** 2) * (f ** 2 + 737.9 ** 2)) * (f ** 2 + 12194 ** 2) + 1e-9) / 0.7943;
      q[k] = v * a ** 2;
      all += q[k];
    });
    const share = (a, b) => 10 * Math.log10(q.reduce((s, v, k) => (freq(k) >= a && freq(k) < b ? s + v : s), 0) / all + 1e-9);
    out.push("what the ear gets (A-weighted, dB of the whole): " + [["<250 Hz", 0, 250], ["250-1k", 250, 1000], ["1-2.5k", 1000, 2500], ["2.5-6k", 2500, 6000], [">6k", 6000, 24000]]
      .map(([n, a, b]) => `${n} ${signed(share(a, b))}`).join(", "));
    let plain = 0;
    const low = [0, 0, 0, 0];
    raw.forEach((v, k) => { plain += v; low[freq(k) < 60 ? 0 : freq(k) < 120 ? 1 : freq(k) < 250 ? 2 : 3] += freq(k) < 24000 ? v : 0; });
    out.push("weight, unweighted energy (dB of the whole): " + ["<60 Hz", "60-120", "120-250", ">250"].map((n, i) => `${n} ${signed(10 * Math.log10(low[i] / plain + 1e-9))}`).join(", "));
    const flat = noisiness(m);
    out.push(`treble noisiness ${flat.toFixed(2)}` + (flat < 0.1 ? " (below 0.10: the treble is a few steady lines; 22 rated versions: 'too shrill' ones had a median of 0.05, "
      + "liked ones 0.16. Fine for things that really whistle, creak or ring)" : ""));
    if (Object.keys(alone).length > 1) {
      out.push("time of the loudest moment per source: " + Object.entries(alone).map(([id, a]) => {
        let best = 0, at = 0;
        for (let i = 0; i < a[0].length; i++) { const v = Math.max(...a.map((c) => Math.abs(c[i]))); if (v > best) { best = v; at = i; } }
        return `${id} ${(at / SR).toFixed(2)} s`;
      }).join(", "));
    }
    return out;
  }

  // engine: {validate(doc) -> diagnostics, render(doc) -> channels}, both async
  async function build(sheet, nodes, engine) {
    checkSheet(sheet, nodes);
    const bad = (await engine.validate(toDocument(sheet, nodes, {}))).filter((d) => d.severity === "error");
    if (bad.length) throw new SheetError(bad.slice(0, 6).map((d) => `${d.code} ${d.field_path ?? ""}: ${d.message}`).join("; "));
    const notes = [], alone = {}, gains = {};
    for (const s of sheet.sources) {
      alone[s.id] = await engine.render(toDocument(sheet, nodes, {}, 0, s.id));
      const p = peakDb(alone[s.id]);
      if (p < -150) {
        notes.push(`PROBLEM source '${s.id}' is silent: check its trigger times, curves and fade`);
        gains[s.id] = 0;
        continue;
      }
      const own = nodes[s.node].parameters.find((q) => q.id === "gain_db"), lo = own ? own.minimum : -96, hi = own ? own.maximum : 24, g = s.level_db - p;
      if (g < lo || g > hi) {
        notes.push(`PROBLEM source '${s.id}' is ${Math.abs(g - Math.min(hi, Math.max(lo, g))).toFixed(0)} dB away from its level: `
          + (g > hi ? "too weak, raise velocity / speed / pressure or mass" : "too strong, lower velocity / speed / mass"));
      }
      gains[s.id] = Math.min(hi, Math.max(lo, g));
    }
    let loudest = -999;
    for (const seed of SEEDS) {
      const doc = toDocument(sheet, nodes, gains);
      if (seed !== null) doc.seed = seed;
      loudest = Math.max(loudest, peakDb(await engine.render(doc)));
    }
    const doc = toDocument(sheet, nodes, gains, Math.max(-90, Math.min(24, PEAK_DB - loudest))), y = await engine.render(doc);
    return { doc, y, notes: [...notes, ...report(y, alone)] };
  }

  // What differs between two design sheets, one line per source (describe.py: changes)
  function changes(old, now) {
    const flat = (d) => Object.fromEntries(Object.entries({ ...d, ...d.params }).filter(([k]) => !["params", "id", "why"].includes(k)));
    const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
    const show = (v) => { const s = v === undefined ? "default" : typeof v === "string" ? v : JSON.stringify(v); return s.length <= 40 ? s : "(a curve or list)"; };
    const diff = (a, b) => Object.keys({ ...a, ...b }).filter((k) => !same(a[k], b[k]))
      .map((k) => (show(a[k]) !== show(b[k]) ? `${k} ${show(a[k])} → ${show(b[k])}` : `${k} changed`)).join(", ");
    const [a, b] = [old, now].map((d) => Object.fromEntries(d.sources.map((s) => [s.id, s])));
    const lines = Object.keys(b).filter((k) => a[k] && !same(flat(a[k]), flat(b[k]))).map((k) => `${k}: ${diff(flat(a[k]), flat(b[k]))}`);
    lines.push(...Object.keys(b).filter((k) => !a[k]).map((k) => `${k}: added, ${b[k].why ?? b[k].node}`), ...Object.keys(a).filter((k) => !b[k]).map((k) => `${k}: removed`));
    const space = diff(old.space ?? {}, now.space ?? {});
    return space ? [...lines, `space: ${space}`] : lines;
  }

  return { SR, SheetError, checkSheet, toDocument, build, report, changes, peakDb, mono, spectra, envelope };
})();

if (typeof module !== "undefined") module.exports = Design;

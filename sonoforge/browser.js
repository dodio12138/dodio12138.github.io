// The Studio without its server, for a static web site: the engine runs in a
// worker, presets are files, saved projects stay in this browser. Loaded after
// app.js, whose api() it replaces. An AI connects through ai.js. What needs the
// local Studio (the box at the bottom, comparing with recordings) is hidden by
// the "web" class.
"use strict";

const engineWorker = new Worker("engine_worker.js");
const waiting = new Map();
let calls = 0, busy = null, queue = [];

function next() {
  if (busy || !queue.length) return;
  busy = queue.shift();
  engineWorker.postMessage(busy.message);
}
function askEngine(message, preview = false) {
  return new Promise((resolve) => {
    const id = ++calls;
    if (preview) {                       // while a slider moves, only the newest position matters
      for (const q of queue.filter((x) => x.preview)) { waiting.delete(q.message.id); q.resolve({ ok: false, diagnostics: [] }); }
      queue = queue.filter((x) => !x.preview);
    }
    waiting.set(id, resolve);
    queue.push({ message: { id, ...message }, preview, resolve });
    next();
  });
}
engineWorker.onmessage = ({ data: { id, reply } }) => {
  const resolve = waiting.get(id);
  waiting.delete(id);
  busy = null;
  next();
  if (resolve) resolve(reply);
};
engineWorker.onerror = (e) => {          // the engine could not be loaded
  for (const resolve of waiting.values()) resolve({ ok: false, diagnostics: [{ code: "E_ENGINE", severity: "error", message: e.message || "The engine could not be loaded" }] });
  waiting.clear();
  busy = null;
  queue = [];
};

// ---------------------------------------------------------------- what the page asks for
const file = (path) => fetch(path).then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); });
const presetFiles = file("presets.json");
const STORE = "sonoforge.projects", OPEN = "sonoforge.open", MADE = "sonoforge.made";

// Sounds an AI made here: [{id, prompt, versions: [{v, sheet, doc, words, based_on, feedback, rating}]}], newest first
const made = () => JSON.parse(localStorage.getItem(MADE) || "[]");
function keepMade(list) {
  try {
    localStorage.setItem(MADE, JSON.stringify(list));
  } catch (e) {
    throw new Error("This browser has no room to store the sound");
  }
}
function madeList() {
  return made().map((s) => ({ id: s.id, prompt: s.prompt, versions: s.versions.map(({ doc, sheet, ...v }) => ({ ...v, name: doc.name, node_count: doc.nodes.length,
    channels: doc.audio.output_channels, changes: v.based_on ? Design.changes(s.versions.find((x) => x.v === v.based_on).sheet, sheet) : [] })) }));
}
function madeVersion(sound, v) {
  const list = made(), version = list.find((s) => s.id === sound)?.versions.find((x) => x.v === Number(v));
  return { list, version };
}
function rateMade({ id, version: v, verdict, tags, note }) {
  const { list, version } = madeVersion(id, v);
  if (!version) return { ok: false, error: "no such version" };
  version.rating = { verdict, tags, note };
  keepMade(list);
  return { ok: true, rating: version.rating };
}

function savedProjects() {
  return JSON.parse(localStorage.getItem(STORE) || "{}");
}
function describeProject(id, doc) {
  return { id, group: "My projects", name: doc.name, description: "", tags: [], channels: doc.audio.output_channels, node_count: doc.nodes.length, macros: macroList(doc) };
}

async function save({ document: source, name: wanted }) {
  const name = String(wanted).replace(/[^\p{L}\p{N}_-]+/gu, "_").replace(/^_+|_+$/g, "").slice(0, 64);
  if (!name) return { ok: false, error: "Give it a name first." };
  const id = `projects/${name}`, saved = savedProjects();
  if (saved[id]) return { ok: false, error: "There is already a project with this name" };
  const doc = { ...clone(source), name, project_id: "user-project" };
  const check = await askEngine({ cmd: "validate", doc });
  if (!check.ok) return { ok: false, diagnostics: check.diagnostics };
  try {
    localStorage.setItem(STORE, JSON.stringify({ ...saved, [id]: doc }));
  } catch (e) {
    return { ok: false, error: "This browser does not let the page store anything" };
  }
  return { ok: true, id };
}

api = async (path, body) => {
  const url = new URL(path, location.origin), id = url.searchParams.get("id");
  switch (url.pathname) {
    case "/api/render": return askEngine({ cmd: "render", doc: body.document, depth: body.bit_depth }, body.bit_depth === "32f" && !body.export);
    case "/api/save": return save(body);
    case "/api/nodes": return file("nodes.json");
    case "/api/presets": return [...Object.entries(savedProjects()).map(([k, doc]) => describeProject(k, doc)), ...await presetFiles];
    case "/api/document": return savedProjects()[id] || file(id);
    case "/api/info": return { engine_version: (await file("version.json")).version, describe: { ok: false, detail: "" } };
    case "/api/described": return madeList();
    case "/api/described/document": return madeVersion(id, url.searchParams.get("v")).version?.doc;
    case "/api/described/rate": return rateMade(body);
    case "/api/describe": return { state: "none" };
    case "/api/live":
      if (body) { try { sessionStorage.setItem(OPEN, JSON.stringify({ id: body.id, doc: body.doc })); } catch (e) { /* only for reloading */ } return { ok: true }; }
      if (url.searchParams.has("seen")) return new Promise(() => {});        // an AI changes the page directly (ai.js)
      return { rev: 0, ai: { rev: 0 }, ...JSON.parse(sessionStorage.getItem(OPEN) || '{"id":null,"doc":null}') };
    default: return { ok: false, error: `no ${url.pathname}` };
  }
};

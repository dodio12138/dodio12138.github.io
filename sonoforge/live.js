// The open sound is shared with an AI (tools/mcp/server.py): this page sends
// what it has, follows the AI's changes, plays them, and can undo them.
// Loaded after describe.js; shares the globals of app.js.
"use strict";

const live = { seen: 0, note: null };
const sound = (doc) => JSON.stringify({ ...doc, ui: 0, nodes: doc.nodes.map((n) => ({ ...n, ui: 0 })) });   // where the nodes are drawn does not count
const sameSound = (a, b) => sound(a) === sound(b);

function pushLive() {
  stashEdits();
  const id = state.current.id, doc = state.doc;
  api("/api/live", { id, doc, seen: live.seen }).catch(() => {});   // a stale answer: the change is arriving below
  if (live.note && (live.note.id !== id || !sameSound(live.note.after, doc))) hideAiNote();
}

function hideAiNote() {
  live.note = null;
  $("#ai-note").hidden = true;
}

async function applyLive(snap, play, show = false) {
  if (!snap.id || !snap.doc) return;
  if (!state.presets.some((p) => p.id === snap.id)) await loadPresets(undefined, { keep: !!state.current });
  if (!state.presets.some((p) => p.id === snap.id)) return;
  if (!state.current || state.current.id !== snap.id) await selectPreset(snap.id);
  else if (snap.id.startsWith("described:")) { await loadDescribed(); showDescribed(); }
  const changed = !sameSound(state.doc, snap.doc);
  if (changed) mutate(() => { state.doc = { ...clone(snap.doc), ui: state.doc.ui }; }, { play, delay: 0 });
  else if (play) scheduleRender(true, 0);
  $("#seed").value = state.doc.seed;
  const text = [snap.ai.why, (snap.ai.changes || []).join("，")].filter(Boolean).join(" ");
  if (!show || !text) return;
  live.note = { id: snap.id, after: clone(state.doc) };
  $("#ai-why").textContent = snap.ai.why || snap.ai.changes.join("，");
  $("#ai-why").title = (snap.ai.changes || []).join("\n");
  $("#ai-undo").hidden = !changed;
  $("#ai-note").hidden = false;
}

// Open what was open before the page was reloaded, edits included.
async function reopenLive() {
  const snap = await api("/api/live").catch(() => null);
  if (snap && snap.ai) live.seen = snap.ai.rev;
  await loadPresets(snap && snap.id ? snap.id : undefined);
  if (!state.current) await loadPresets();
  if (snap && snap.doc && state.current && state.current.id === snap.id) await applyLive(snap, false);
  followLive();
}

async function followLive() {
  for (;;) {
    let snap = null;
    try { snap = await api(`/api/live?seen=${live.seen}`); } catch (e) { /* server restarting */ }
    if (!snap || !snap.ai) { await new Promise((r) => setTimeout(r, 3000)); continue; }
    if (snap.ai.rev < live.seen) live.seen = 0;          // the server was restarted and counts from the start
    if (snap.ai.rev <= live.seen) continue;
    live.seen = snap.ai.rev;
    try { await applyLive(snap, $("#autoplay").checked, true); } catch (e) { console.error(e); }
  }
}

function initLive() {
  $("#ai-undo").addEventListener("click", () => { hideAiNote(); undo(); scheduleRender($("#autoplay").checked, 0); });
}

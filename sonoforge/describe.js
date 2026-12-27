// Description -> sound, listen, say what is wrong, next version.
// Loaded after app.js and shares its globals (state, api, selectPreset, ...).
//
// Each version of a described sound is a preset descriptor with the id
// "described:<sound>:<version>"; the sidebar shows one entry per sound.
"use strict";

const TAGS = ["too dull", "too shrill", "muddy", "mechanical", "too light", "too heavy", "too short", "too long", "something missing"];
const VERDICTS = { yes: t("Yes"), near: t("Almost"), no: t("No") };
const STAGES = { write: t("The AI is designing"), build: t("Rendering and measuring"), check: t("The AI is checking the measurements") };

const describe = {
  sounds: [],
  ready: { ok: false, detail: "" },
  target: "revise",     // what the box at the bottom does when a described version is open
  draft: "",
  message: "",
  job: { state: "none" },
  startedOn: null,      // what was open when the run started: only then may the result open itself
  pollTimer: null,
  notes: {},            // version id -> words typed before giving a verdict
  edited: {},           // sound id -> its document with unsaved changes, kept until saved or put back
};

const versionId = (sound, v) => `described:${sound}:${v}`;
const running = () => describe.job.state === "running";
const last = (list) => list[list.length - 1];

function soundOf(preset) {
  return preset && preset.sound ? describe.sounds.find((s) => s.id === preset.sound) : null;
}
function versionOf(preset) {
  const s = soundOf(preset);
  return s ? s.versions.find((v) => v.v === preset.version) : null;
}

async function loadDescribed() {
  const list = await api("/api/described");
  if (!Array.isArray(list)) throw new Error("described");
  for (const v of list.flatMap((s) => s.versions)) {      // tags given before the Studio spoke English
    if (v.rating) v.rating.tags = v.rating.tags.map((x) => TAGS.find((tag) => ZH[tag] === x) || x);
  }
  describe.sounds = list;
}

function describedPresets() {
  return describe.sounds.flatMap((s) => s.versions.map((v) => ({
    id: versionId(s.id, v.v), sound: s.id, version: v.v, group: "Described",
    name: v.name, title: s.prompt, tags: [], channels: v.channels, node_count: v.node_count, macros: [],
  })));
}

function buildDescribedList(list) {
  if (!describe.sounds.length) return;
  const g = document.createElement("div");
  g.className = "preset-group";
  g.innerHTML = `<div class="preset-group-title">${t("Described")}</div>`;
  for (const s of describe.sounds) {
    const newest = last(s.versions);
    const b = document.createElement("button");
    b.className = "preset described";
    b.dataset.sound = s.id;
    b.title = s.prompt;
    b.innerHTML = `<div class="preset-name"></div><div class="preset-meta"></div>`;
    b.querySelector(".preset-name").textContent = s.prompt;
    const verdict = newest.rating ? VERDICTS[newest.rating.verdict] : t("not rated");
    b.querySelector(".preset-meta").textContent = `v${newest.v} · ${verdict}`;
    b.addEventListener("click", () => selectPreset(versionId(s.id, newest.v)));
    g.appendChild(b);
  }
  list.appendChild(g);
}

// ================================================================ hand edits
function stashEdits() {
  const p = state.current;
  if (!p || !state.doc) return;
  if (isEdited()) describe.edited[p.id] = clone(state.doc);
  else delete describe.edited[p.id];
  $("#edited").hidden = !isEdited();
  try { localStorage.setItem("sonoforge.edited", JSON.stringify(describe.edited)); } catch (e) { /* no room or a private window: kept until the page is closed */ }
}

// ================================================================ the current sound: versions and verdict
function showDescribed() {
  const p = state.current, s = soundOf(p), v = versionOf(p);
  $("#versions").hidden = !v;
  $("#review").hidden = !v;
  showAsk();
  $("#why").hidden = !v || !(v.words || v.feedback || v.changes.length);
  document.querySelectorAll(".preset.described").forEach((el) => el.classList.toggle("active", !!v && el.dataset.sound === s.id));
  if (!v) return;
  const row = $("#versions");
  row.innerHTML = "";
  for (const x of s.versions) {
    const b = document.createElement("button");
    b.className = "version";
    b.setAttribute("aria-pressed", String(x.v === v.v));
    b.textContent = `v${x.v}${x.rating ? ` · ${VERDICTS[x.rating.verdict]}` : ""}`;
    b.addEventListener("click", () => selectPreset(versionId(s.id, x.v), { play: true }));
    row.appendChild(b);
  }
  const why = $("#review-why");
  why.innerHTML = "";
  if (v.feedback) why.appendChild(line("p", t("After v{n}: “{said}”", { n: v.based_on, said: v.feedback.split(/；|; /).map((x) => t(x)).join(t("; ")) }), "muted"));
  if (v.words) why.appendChild(line("p", v.words.replace(/\*\*|`/g, ""), "words"));
  if (v.changes.length) {
    const d = document.createElement("details");
    d.appendChild(line("summary", t("{k} changes since v{n}", { n: v.based_on, k: v.changes.length })));
    const ul = document.createElement("ul");
    for (const c of v.changes) ul.appendChild(line("li", tm(c)));
    d.appendChild(ul);
    why.appendChild(d);
  }

  const r = v.rating || { verdict: null, tags: [], note: "" };
  document.querySelectorAll("#review-verdicts button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.verdict === r.verdict)));
  document.querySelectorAll("#review-tags button").forEach((b) => b.setAttribute("aria-pressed", String(r.tags.includes(b.dataset.tag))));
  $("#review-message").textContent = "";
}

function line(tag, text, cls) {
  const el = document.createElement(tag);
  el.textContent = text;
  if (cls) el.className = cls;
  return el;
}

function pressed(sel) {
  return [...document.querySelectorAll(`${sel} button[aria-pressed=true]`)];
}

function currentRating() {
  const verdict = pressed("#review-verdicts")[0];
  return { verdict: verdict ? verdict.dataset.verdict : null, tags: pressed("#review-tags").map((b) => b.dataset.tag),
           note: revising() ? $("#ask").value.trim() : (versionOf(state.current).rating || {}).note || describe.notes[state.current.id] || "" };
}

function feedbackText(r) {
  return [...(r.verdict === "yes" ? [] : r.tags), r.note].filter(Boolean).join("; ");
}

// ================================================================ the box at the bottom: one box, two uses
// "revise": what is wrong with the open version (kept as its rating's note);
// "new": a description (kept in this browser until it is sent).
function revising() {
  return describe.target === "revise" && !!versionOf(state.current);
}

function showAsk() {
  const v = versionOf(state.current);
  $("#ask-target").hidden = !v;
  document.querySelectorAll("#ask-target button").forEach((b) => b.setAttribute("aria-pressed", String((b.dataset.target === "revise") === revising())));
  $("#ask").value = revising() ? describe.notes[state.current.id] || (v.rating || {}).note || "" : describe.draft;
  $("#ask").placeholder = revising() ? t("What is wrong?") : t("Describe a sound");
  $("#ask").setAttribute("aria-label", $("#ask").placeholder);
  $("#ask-send").textContent = revising() ? t("Revise") : t("Create");
  refreshReview();
}

function refreshReview() {
  const v = versionOf(state.current), wrong = pressed("#review-verdicts").some((b) => b.dataset.verdict !== "yes");
  $("#review-tags").hidden = !v || !wrong;
  const text = revising() ? feedbackText(currentRating()) : $("#ask").value.trim(), j = describe.job;
  $("#ask-send").hidden = running();
  $("#ask-cancel").hidden = !running();
  $("#ask-send").disabled = !describe.ready.ok || !text;
  $("#ask-note").textContent = running() ? `${STAGES[j.stage] || ""}… ${Math.round(j.seconds)} s`
    : describe.message ? describe.message
    : !describe.ready.ok ? tm(describe.ready.detail)
    : revising() && text && isEdited() ? t("Values you changed by hand do not carry over")
    : text ? t("about 1 min") : "";
}

function say(message) {
  describe.message = message;
  refreshReview();
}

function isEdited() {
  return !!state.baseDoc && !sameSound(state.doc, state.baseDoc);
}

let rateTimer = null;
let rateChain = Promise.resolve();
function saveRating(delay = 0) {
  const p = state.current, v = versionOf(p), r = currentRating();
  if (!v || !r.verdict) return;
  v.rating = r;          // kept here even if saving fails, so switching versions does not lose it
  clearTimeout(rateTimer);
  const send = () => {
    rateTimer = null;
    rateChain = rateChain.then(() => api("/api/described/rate", { id: p.sound, version: p.version, ...v.rating })).catch(() => ({ ok: false })).then((res) => {
      if (state.current && state.current.id === p.id) $("#review-message").textContent = res.ok ? "" : t("Your verdict was not saved. Click it again.");
      if (res.ok) refreshLabels();
    });
  };
  saveRating.flush = send;
  if (delay) rateTimer = setTimeout(send, delay); else send();
}
function flushRating() {
  if (rateTimer) { clearTimeout(rateTimer); saveRating.flush(); }
}

function refreshLabels() {
  const s = soundOf(state.current);
  for (const x of describe.sounds) {
    const el = document.querySelector(`.preset.described[data-sound="${x.id}"] .preset-meta`), r = last(x.versions).rating;
    if (el) el.textContent = `v${last(x.versions).v} · ${r ? VERDICTS[r.verdict] : t("not rated")}`;
  }
  if (s) {
    [...$("#versions").children].forEach((b, i) => {
      const x = s.versions[i];
      b.textContent = `v${x.v}${x.rating ? ` · ${VERDICTS[x.rating.verdict]}` : ""}`;
    });
  }
}

// ================================================================ running
async function startJob(body) {
  flushRating();
  describe.startedOn = state.current && state.current.id;
  let res;
  try {
    res = await api("/api/describe", body);
  } catch (e) {
    res = { ok: false, error: "The Studio does not answer" };
  }
  if (!res.ok) return tm(res.error || "The Studio does not answer");
  describe.job = res;
  showJob();
  schedulePoll();
  return null;
}

function schedulePoll() {
  clearTimeout(describe.pollTimer);
  describe.pollTimer = setTimeout(poll, 1000);
}

async function poll() {
  const job = await api("/api/describe").catch(() => null);
  if (!job || !job.state) {
    setStatus(t("The Studio does not answer"), "error");
    schedulePoll();
    return;
  }
  const was = running();
  describe.job = job;
  if (running()) {
    showJob();
    schedulePoll();
    return;
  }
  if (was) await finished(job);
}

async function finished(job) {
  if (job.state === "done") {
    const id = versionId(job.sound, job.version);
    const stay = state.current && describe.startedOn && state.current.id !== describe.startedOn;
    if (!job.from && describe.draft.trim() === job.text) setDraft("");
    describe.target = "revise";
    await loadPresets(stay ? undefined : id, { keep: stay, play: true });
    say("");
    if (stay) {          // the user moved on to something else: do not pull it away
      const b = line("button", t("Listen"), "link");
      b.addEventListener("click", () => { say(""); selectPreset(id, { play: true }); });
      $("#ask-note").replaceChildren(line("span", `${job.from ? t("v{n} is ready.", { n: job.version }) : t("Your sound is ready.")} `), b);
    }
    return;
  }
  say((job.state === "cancelled" ? t("Cancelled") : tm(job.error)));
}

function showJob() {
  refreshReview();
}

async function cancelJob(e) {
  e.currentTarget.disabled = true;
  const button = e.currentTarget;
  await api("/api/describe/cancel", {}).catch(() => null);
  button.disabled = false;
  poll();
}

function setDraft(text) {
  describe.draft = text;
  try { localStorage.setItem("sonoforge.prompt", text); } catch (e) { /* private window */ }
}

async function send() {
  if ($("#ask-send").disabled || running()) return;
  $("#ask-send").disabled = true;
  describe.message = "";
  let body = { prompt: $("#ask").value.trim() };
  if (revising()) {
    if (!pressed("#review-verdicts").length) document.querySelector("#review-verdicts [data-verdict=near]").setAttribute("aria-pressed", "true");
    saveRating();
    body = { id: state.current.sound, version: state.current.version, feedback: feedbackText(currentRating()) };
  }
  say(await startJob(body) || "");
}

// ================================================================ wiring
function initDescribe() {
  try {
    describe.draft = localStorage.getItem("sonoforge.prompt") || "";
    describe.edited = JSON.parse(localStorage.getItem("sonoforge.edited") || "{}");
  } catch (e) { /* private window */ }
  $("#btn-original").addEventListener("click", () => {
    mutate(() => { state.doc = clone(state.baseDoc); ensureLayout(); }, { play: $("#autoplay").checked, delay: 0 });
    $("#seed").value = state.doc.seed;
  });
  $("#ask").addEventListener("input", () => {
    describe.message = "";
    if (revising()) { describe.notes[state.current.id] = $("#ask").value; saveRating(600); } else setDraft($("#ask").value);
    refreshReview();
  });
  $("#ask").addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); send(); }
  });
  $("#ask-send").addEventListener("click", send);
  $("#ask-cancel").addEventListener("click", cancelJob);
  document.querySelectorAll("#ask-target button").forEach((b) => b.addEventListener("click", () => {
    flushRating();
    describe.target = b.dataset.target;
    describe.message = "";
    showAsk();
    $("#ask").focus();
  }));

  for (const tag of TAGS) {
    const b = line("button", t(tag), "chip");
    b.dataset.tag = tag;
    b.setAttribute("aria-pressed", "false");
    b.addEventListener("click", () => {
      b.setAttribute("aria-pressed", String(b.getAttribute("aria-pressed") !== "true"));
      saveRating();
      refreshReview();
    });
    $("#review-tags").appendChild(b);
  }
  document.querySelectorAll("#review-verdicts button").forEach((b) => b.addEventListener("click", () => {
    document.querySelectorAll("#review-verdicts button").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
    saveRating();
    refreshReview();
  }));
  window.addEventListener("pagehide", flushRating);

  api("/api/info").then((info) => {
    describe.ready = info.describe || { ok: false, detail: "The Studio is an older version; restart it" };
    refreshReview();
  }).catch(() => {});
  api("/api/describe").then((job) => {        // a run survives reloading the page
    describe.job = job;
    if (running()) { showJob(); schedulePoll(); }
  }).catch(() => {});
  showAsk();
}

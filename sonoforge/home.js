// The introduction page. Its sounds were rendered by the engine beforehand
// (tools/studio/home/build.py) and are listed in home/data.js.
"use strict";

const css = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
const audio = new Audio();
let playing = null;      // {sound, draw}: whose playhead is moving
const drawings = [];

function make(tag, props = {}, ...children) {
  const el = Object.assign(document.createElement(tag), props);
  el.append(...children);
  return el;
}

function context(canvas) {
  const r = canvas.getBoundingClientRect(), k = devicePixelRatio || 1;
  canvas.width = Math.round(r.width * k);
  canvas.height = Math.round(r.height * k);
  const g = canvas.getContext("2d");
  g.scale(k, k);
  return [g, r.width, r.height];
}

function drawWave(canvas, sound, at) {
  const [g, w, h] = context(canvas), n = sound.peaks.length;
  if (!w) return;
  g.fillStyle = css("--wave");
  const step = 3, bars = Math.floor(w / step);
  for (let i = 0; i < bars; i++) {
    let p = 0;
    for (let k = Math.floor((i * n) / bars); k <= Math.floor(((i + 1) * n) / bars) && k < n; k++) p = Math.max(p, sound.peaks[k]);
    const y = Math.max(1, Math.sqrt(p) * p ** 0.25 * h * 0.98);
    g.fillRect(i * step, (h - y) / 2, 1.5, y);
  }
  if (at !== null) {
    g.fillStyle = css("--accent");
    g.fillRect(Math.min(w - 2, (at / sound.seconds) * w), 0, 2, h);
  }
}

function play(sound, draw, from = 0) {
  if (playing) playing.draw(null);
  playing = { sound, draw };
  if (!audio.src.endsWith(sound.src)) audio.src = sound.src;
  audio.currentTime = from;
  audio.play().then(tick, () => stop());
}
function stop() {
  audio.pause();
  if (playing) playing.draw(null);
  playing = null;
}
function tick() {
  if (!playing) return;
  if (audio.ended) { stop(); return; }
  playing.draw(audio.currentTime);
  requestAnimationFrame(tick);
}
const isPlaying = (sound) => playing && playing.sound === sound;

// A waveform button: click to play from there; a key press plays or stops
function wave(sound, label, also = () => {}) {
  const canvas = make("canvas"), b = make("button", { className: "wave" }, canvas);
  b.setAttribute("aria-label", label);
  const draw = (at) => { drawWave(canvas, sound, at); also(at); };
  drawings.push(() => draw(isPlaying(sound) ? audio.currentTime : null));
  b.addEventListener("click", (e) => {
    if (!e.detail) { if (isPlaying(sound)) stop(); else play(sound, draw); return; }
    const r = canvas.getBoundingClientRect(), at = ((e.clientX - r.left) / r.width) * sound.seconds;
    play(sound, draw, at < sound.seconds * 0.04 ? 0 : at);
  });
  return b;
}

// ---------------------------------------------------------------- the well
{
  const sound = HOME.list[0];
  const events = [[0, 0.8, "it knocks the wall"], [0.8, 1.2, "the splash"], [1.22, 1.9, "drops fall back"], [1.92, 9, "the shaft hums"]];
  const marks = events.map(([from, , text]) => {
    const m = make("span", {}, make("time", { textContent: `${from.toFixed(1)} s` }), t(text));
    m.style.left = `${(from / sound.seconds) * 100}%`;
    return m;
  });
  document.getElementById("well").append(
    wave(sound, t("Play"), (at) => marks.forEach((m, i) => m.classList.toggle("on", at !== null && at >= events[i][0] && at < events[i][1]))),
    make("div", { className: "events" }, ...marks));
}

// ---------------------------------------------------------------- one number
{
  const knob = document.getElementById("contact"), canvas = document.getElementById("contact-spectrum"), value = document.getElementById("contact-value");
  let shown = null, frame = 0;
  const sound = () => HOME.contact[+knob.value];
  const paint = () => {
    const [g, w, h] = context(canvas), n = shown.length;
    g.beginPath();
    g.moveTo(0, h);
    shown.forEach((d, i) => g.lineTo((i / (n - 1)) * w, h - (1 + d / 72) * h * 0.92));
    g.lineTo(w, h);
    g.fillStyle = css("--wave-fill");
    g.fill();
    g.strokeStyle = css("--wave");
    g.lineWidth = 1.5;
    g.stroke();
  };
  const show = () => {
    value.textContent = `${sound().ms} ms`;
    knob.setAttribute("aria-valuetext", value.textContent);
    const from = shown || sound().spectrum, to = sound().spectrum, start = performance.now();
    const still = !shown || matchMedia("(prefers-reduced-motion: reduce)").matches;
    cancelAnimationFrame(frame);
    const move = (now) => {
      const k = still ? 1 : Math.min(1, (now - start) / 180), e = 1 - (1 - k) ** 3;
      shown = to.map((d, i) => from[i] + (d - from[i]) * e);
      paint();
      if (k < 1) frame = requestAnimationFrame(move);
    };
    move(start);
  };
  knob.addEventListener("input", () => { show(); play(sound(), () => {}); });
  knob.addEventListener("pointerup", () => { if (!playing) play(sound(), () => {}); });
  show();
  drawings.push(() => paint());
}

// ---------------------------------------------------------------- a revision
{
  const said = [["Almost", "Muddy, too dull."], ["Yes", ""]];
  document.getElementById("water").append(...HOME.water.map((sound, i) => make("div", {},
    wave(sound, `${t("Play")} v${i + 1}`),
    make("blockquote", {}, make("b", { textContent: `v${i + 1} · ${t(said[i][0])}` }), said[i][1] ? ` ${t(said[i][1])}` : ""))));
}

// ---------------------------------------------------------------- the index
{
  document.getElementById("sounds").append(...HOME.list.slice(1).map((sound) => {
    const canvas = make("canvas"), b = make("button", { className: "line" }, make("span", { textContent: t(sound.text) }), canvas,
      make("time", { textContent: `${sound.seconds.toFixed(1)} s` }));
    const draw = (at) => { drawWave(canvas, sound, at); b.classList.toggle("playing", at !== null); };
    drawings.push(() => draw(isPlaying(sound) ? audio.currentTime : null));
    b.addEventListener("click", () => { if (isPlaying(sound)) stop(); else play(sound, draw); });
    return make("li", {}, b);
  }));
}

{
  const code = document.getElementById("command"), b = document.getElementById("copy-command");
  b.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(code.textContent);
      b.textContent = t("Copied");
      setTimeout(() => { b.textContent = t("Copy"); }, 2000);
    } catch (e) {                      // no permission: select it, so that it can be copied by hand
      getSelection().selectAllChildren(code);
    }
  });
}

const redraw = () => drawings.forEach((d) => d());
redraw();
addEventListener("resize", redraw);
matchMedia("(prefers-color-scheme: dark)").addEventListener("change", redraw);

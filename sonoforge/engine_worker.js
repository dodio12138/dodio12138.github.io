// The engine in the browser: the sonoforge command line compiled to
// WebAssembly, run off the page's thread with its files in memory.
"use strict";
importScripts("sonoforge.js");

let out = [], err = [];
const engine = SonoForgeEngine({ print: (s) => out.push(s), printErr: (s) => err.push(s) });

function run(m, args) {
  out = [];
  err = [];
  const code = m.callMain(args);
  return { code, out: out.join("\n"), err: err.join("\n") };
}

onmessage = async ({ data: { id, cmd, doc, depth } }) => {
  let reply;
  try {
    const m = await engine;
    m.FS.writeFile("/project.json", JSON.stringify(doc));
    if (cmd === "validate") {
      const r = run(m, ["validate", "/project.json", "--json"]);
      reply = { ok: r.code === 0, diagnostics: r.out.trim().startsWith("[") ? JSON.parse(r.out) : [] };
    } else {
      const started = performance.now(), r = run(m, ["render", "/project.json", "-o", "/out.wav", "--bit-depth", depth, "--json"]);
      reply = JSON.parse(r.out);
      reply.render_ms = Math.round((performance.now() - started) * 10) / 10;
      if (reply.ok) {
        reply.wav = m.FS.readFile("/out.wav").buffer;
        m.FS.unlink("/out.wav");
      }
    }
  } catch (e) {
    reply = { ok: false, diagnostics: [{ code: "E_ENGINE", severity: "error", message: err.join(" ") || String(e) }] };
  }
  postMessage({ id, reply }, reply.wav ? [reply.wav] : []);
};

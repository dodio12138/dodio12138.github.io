// "Connect an AI": the command that connects an agent to this Studio (tools/mcp/server.py).
// On the public site the command fetches that program first, and the page then
// calls it when "Connect" is pressed (tools/web/ai.js).
"use strict";

const setup = { path: "", agent: "Claude Code" };
const quoted = (s) => (/^[\w./:=-]+$/.test(s) ? s : `'${s.replace(/'/g, "'\\''")}'`);
const elsewhere = () => location.origin !== "http://127.0.0.1:8765" && location.origin !== "http://localhost:8765";

const online = document.body.classList.contains("web");
const FILE = "~/.sonoforge-mcp.py";
const download = () => `curl -fsSo ${FILE} ${new URL("mcp.py", location.href)}`;
const usual = () => location.origin === "https://dodio12138.github.io" || /^http:\/\/(localhost|127\.0\.0\.1):/.test(location.origin);
const origins = (flag) => (usual() ? "" : `${flag} SONOFORGE_ORIGINS=${location.origin} `);
const RUN = online ? t("Run once in a terminal, start a new conversation, then press Connect") : t("Run it in a terminal, then start a new conversation");

// The name goes before -e: that option takes every word up to the next one.
const AGENTS = {
  "Claude Code": { where: RUN,
    text: () => (online ? `${download()} && claude mcp add --scope user sonoforge ${origins("-e")}-- python3 ${FILE}` : `claude mcp add --scope user sonoforge ${elsewhere() ? `-e SONOFORGE_STUDIO=${location.origin} ` : ""}-- python3 ${quoted(setup.path)}`) },
  Codex: { where: RUN,
    text: () => (online ? `${download()} && codex mcp add sonoforge ${origins("--env")}-- python3 ${FILE}` : `codex mcp add sonoforge ${elsewhere() ? `--env SONOFORGE_STUDIO=${location.origin} ` : ""}-- python3 ${quoted(setup.path)}`) },
  Other: { where: t("Add this to its MCP settings"),
    text: () => (online ? `${download()}\n\n${JSON.stringify({ mcpServers: { sonoforge: { command: "sh", args: ["-c", `python3 ${FILE}`],
      ...(usual() ? {} : { env: { SONOFORGE_ORIGINS: location.origin } }) } } }, null, 2)}` : JSON.stringify({ mcpServers: { sonoforge: { command: "python3", args: [setup.path],
      ...(elsewhere() ? { env: { SONOFORGE_STUDIO: location.origin } } : {}) } } }, null, 2)) },
};

function showConnect() {
  document.querySelectorAll("#connect-tabs button").forEach((b) => {
    const on = b.dataset.agent === setup.agent;
    b.classList.toggle("active", on);
    b.setAttribute("aria-pressed", String(on));
  });
  $("#connect-code").textContent = AGENTS[setup.agent].text();
  $("#connect-where").textContent = AGENTS[setup.agent].where;
  $("#connect-copy").textContent = t("Copy");
  if (online) showAgent();
}

// On the public site: is an AI connected? (agent and connectAgent are in tools/web/ai.js)
function showAgent() {
  $("#connect").textContent = agent.connected ? t("AI connected") : t("Connect an AI");
  $("#connect").classList.toggle("on", agent.connected);
  $("#connect-go").textContent = agent.on ? t("Disconnect") : t("Connect");
  if (agent.connected) $("#connect-where").textContent = t("Connected. Tell your AI what you want to hear.");
  else if (agent.on) $("#connect-where").textContent = /^((?!chrome|android).)*safari/i.test(navigator.userAgent) ? t("Safari does not allow this. Use Chrome, Edge or Firefox.") : t("Waiting for your AI…");
  else $("#connect-where").textContent = AGENTS[setup.agent].where;
}

async function copyCommand() {
  const code = $("#connect-code");
  try {
    await navigator.clipboard.writeText(code.textContent);
    $("#connect-copy").textContent = t("Copied");
  } catch (e) {                       // no permission: select it, so that ⌘C works
    getSelection().selectAllChildren(code);
    $("#connect-where").textContent = t("Selected; press ⌘C");
  }
}

function initConnect() {
  for (const name of Object.keys(AGENTS)) {
    const b = document.createElement("button");
    b.className = "mode-tab";
    b.textContent = t(name);
    b.dataset.agent = name;
    b.addEventListener("click", () => { setup.agent = name; showConnect(); });
    $("#connect-tabs").appendChild(b);
  }
  $("#connect").addEventListener("click", async () => {
    setup.path = (await api("/api/info").catch(() => ({}))).mcp || "tools/mcp/server.py";
    showConnect();
    $("#connect-dialog").showModal();
  });
  $("#connect-close").addEventListener("click", () => $("#connect-dialog").close());
  $("#connect-dialog").addEventListener("click", (e) => { if (e.target === e.currentTarget) e.currentTarget.close(); });
  $("#connect-copy").addEventListener("click", copyCommand);
  if (!online) return;
  $("#connect-go").hidden = false;
  $("#connect-copy").classList.remove("primary");
  $("#connect-go").addEventListener("click", () => (agent.on ? disconnectAgent() : connectAgent()));
  try { if (localStorage.getItem("sonoforge.agent")) connectAgent(); } catch (e) { /* private window */ }
}

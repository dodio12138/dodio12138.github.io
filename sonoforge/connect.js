// "Connect an AI": the command that connects an agent to this Studio (tools/mcp/server.py).
"use strict";

const setup = { path: "", agent: "Claude Code" };
const quoted = (s) => (/^[\w./:=-]+$/.test(s) ? s : `'${s.replace(/'/g, "'\\''")}'`);
const elsewhere = () => location.origin !== "http://127.0.0.1:8765" && location.origin !== "http://localhost:8765";

const AGENTS = {
  "Claude Code": { where: t("Run it in a terminal, then start a new conversation"),
    text: () => `claude mcp add --scope user ${elsewhere() ? `-e SONOFORGE_STUDIO=${location.origin} ` : ""}sonoforge -- python3 ${quoted(setup.path)}` },
  Codex: { where: t("Run it in a terminal, then start a new conversation"),
    text: () => `codex mcp add sonoforge ${elsewhere() ? `--env SONOFORGE_STUDIO=${location.origin} ` : ""}-- python3 ${quoted(setup.path)}` },
  Other: { where: t("Add this to its MCP settings"),
    text: () => JSON.stringify({ mcpServers: { sonoforge: { command: "python3", args: [setup.path],
      ...(elsewhere() ? { env: { SONOFORGE_STUDIO: location.origin } } : {}) } } }, null, 2) },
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
}

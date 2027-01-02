#!/usr/bin/env python3
"""MCP server: lets an AI hear with numbers and turn the knobs of the sound that
is open in SonoForge, while the user watches, listens and can undo.

    claude mcp add --scope user sonoforge -- python3 /path/to/server.py

(.mcp.json in the repository root does this for Claude Code.) One file, standard
library only, JSON-RPC over stdio. It works with whichever page is open:

  the web page   https://dodio12138.github.io/sonoforge/studio.html, after
                 "Connect an AI" is pressed there. The page asks this program for
                 work (class Bridge) and does it itself: its engine is in the browser.
  the Studio     tools/studio/server.py on this computer (tools/studio/live.py)

SONOFORGE_STUDIO: address of the Studio, default http://127.0.0.1:8765
SONOFORGE_BRIDGE: port the web page calls, default 8766
SONOFORGE_ORIGINS: more web addresses allowed to connect, separated by commas
"""
from __future__ import annotations

import json
import os
import re
import socketserver
import sys
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

STUDIO = os.environ.get("SONOFORGE_STUDIO", "http://127.0.0.1:8765").rstrip("/")
PORT = int(os.environ.get("SONOFORGE_BRIDGE", "8766"))
PAGE = "https://dodio12138.github.io/sonoforge/studio.html"
ORIGINS = {"https://dodio12138.github.io", *filter(None, os.environ.get("SONOFORGE_ORIGINS", "").split(","))}
VERSIONS = ("2025-06-18", "2025-03-26", "2024-11-05")

HOW = """SonoForge computes sounds from physical quantities; there are no samples. You and the user share the sound that is open in the SonoForge web page.
You cannot hear it. `look` gives you measurements, a spectrogram and what the listener said; only the listener decides whether it sounds right, so never claim that it does.
Work from the event: what touches what, how hard, how often, where it is heard. Find the source that causes the complaint, change that, compare the measurements, then ask the user to listen.
Use `change` for a few values. Use `guide` and `create` for a new sound, or when sources have to be added, removed or timed differently.
Measurements marked PROBLEM or NOTE are advice for a sound you are making; in a finished preset leave them alone unless the user minds.
Unsaved changes stay with their sound when another is opened, in this browser. "Save project" in the page keeps them for good; say so when the user is satisfied."""

WHY = {"type": "string", "description": "One short sentence for the user, in their language: what was wrong and what this does about it"}
TOOLS = [
    {"name": "look", "description": "The sound open in the page: nodes, parameters, trigger times, curves, measurements, spectrogram, the listener's verdict and words. With an id: another sound, for reference, without opening it.",
     "inputSchema": {"type": "object", "properties": {"id": {"type": "string", "description": "An id from `sounds`; leave out for the open one"}}}, "annotations": {"readOnlyHint": True, "destructiveHint": False, "idempotentHint": True, "openWorldHint": False}},
    {"name": "change", "description": "Change values in the open sound. Checked by the engine first: if it refuses, nothing changes. The page plays the result and the user can undo it. "
     "Returns the measurements before and after.",
     "inputSchema": {"type": "object", "required": ["changes", "why"], "properties": {"why": WHY, "changes": {
         "type": "object", "description": 'Keys: "node.parameter", "node.at_s" (list of trigger times in seconds), "node.enabled", "macro.name", "seed". A parameter that follows a curve takes the whole curve, [[seconds, value], ...]. '
                                          'A parameter listed under driven is set by its macro: change "macro.name". `look` shows under macros what each one sets (sets) at a few of its values (at). '
                                          'Example: {"hit.contact_ms": 0.2, "hit.at_s": [0, 0.35]}'}}}, "annotations": {"readOnlyHint": False, "destructiveHint": False, "idempotentHint": True, "openWorldHint": False}},
    {"name": "sounds", "description": "Every sound that can be opened: the described ones with the listener's verdicts, and the presets.",
     "inputSchema": {"type": "object", "properties": {}}, "annotations": {"readOnlyHint": True, "destructiveHint": False, "idempotentHint": True, "openWorldHint": False}},
    {"name": "open", "description": "Open a sound in the user's page. Unsaved changes of the one that was open are kept with it. To look something up, use `look` with an id instead.",
     "inputSchema": {"type": "object", "required": ["id"], "properties": {"id": {"type": "string", "description": "An id from `sounds`"}}}, "annotations": {"readOnlyHint": False, "destructiveHint": False, "idempotentHint": True, "openWorldHint": False}},
    {"name": "guide", "description": "The design sheet format, an example and the list of nodes; with nodes, their parameters, units and ranges. Read both before `create`.",
     "inputSchema": {"type": "object", "properties": {"nodes": {"type": "array", "items": {"type": "string"}, "description": "Full names such as sf.physics.impact: their parameters"}}},
     "annotations": {"readOnlyHint": True, "destructiveHint": False, "idempotentHint": True, "openWorldHint": False}},
    {"name": "create", "description": "Make a sound from a design sheet: sources are rendered alone, balanced to their level_db and mixed. It becomes a new version and opens in the user's page; nothing is overwritten, and unsaved changes of the sound that was open stay with it.",
     "inputSchema": {"type": "object", "required": ["sheet", "why"], "properties": {"why": WHY, "sheet": {"type": "object"}, "revises": {
         "type": "string", "description": "Id of the described version this improves on, e.g. described:20261226-110002:2. Leave out for a new sound"}}}, "annotations": {"readOnlyHint": False, "destructiveHint": False, "idempotentHint": False, "openWorldHint": False}},
]


class LocalServer(ThreadingHTTPServer):
    daemon_threads = True
    allow_reuse_address = sys.platform != "win32"      # there it would let two programs share the port

    def server_bind(self) -> None:
        socketserver.TCPServer.server_bind(self)       # HTTPServer also looks up the host's name, which can take seconds
        self.server_name, self.server_port = self.server_address[:2]

    def handle_error(self, request, client_address) -> None:      # a page that went away is not worth a traceback
        pass


class Bridge:
    """Work for the web page: it fetches a job, does it, and sends the result.

    Browsers always say which site a request comes from, so only the known pages
    are let in. A second copy of this program (another conversation) finds the
    port taken and passes its jobs to the first through /call.
    """

    def __init__(self) -> None:
        self.cond = threading.Condition()
        self.page: str | None = None      # the page that connected last
        self.seen = 0.0                   # when it last asked for work
        self.jobs: list[dict] = []
        self.results: dict[int, dict] = {}
        self.count = 0
        self.server: ThreadingHTTPServer | None = None

    def listen(self) -> bool:
        if self.server is None:
            try:
                self.server = LocalServer(("127.0.0.1", PORT), type("Handler", (BridgeHandler,), {"bridge": self}))
            except OSError:
                return False
            threading.Thread(target=self.server.serve_forever, daemon=True).start()
        return True

    def connected(self) -> bool:
        return self.page is not None and time.monotonic() - self.seen < 40

    def take(self, page: str, hello: bool, seconds: float = 20) -> dict:
        with self.cond:
            if hello or self.page is None:             # None: this program was restarted, the page was not
                self.page = page
                self.cond.notify_all()
            until = time.monotonic() + seconds
            while True:
                if self.page != page:
                    return {"replaced": True}          # another tab has connected since
                self.seen = time.monotonic()
                if self.jobs:
                    return self.jobs.pop(0)
                if hello or time.monotonic() >= until:
                    return {}
                self.cond.wait(min(5, max(0.0, until - time.monotonic())))

    def give_back(self, job: dict) -> None:
        if "job" in job:
            with self.cond:
                self.jobs.insert(0, job)
                self.cond.notify_all()

    def finish(self, job: int, reply: dict) -> None:
        with self.cond:
            self.results[job] = reply
            self.cond.notify_all()

    def ask(self, tool: str, args: dict, seconds: float = 170) -> dict:
        with self.cond:
            self.count += 1
            job = self.count
            self.jobs.append({"job": job, "tool": tool, "args": args})
            self.cond.notify_all()
            until = time.monotonic() + seconds
            while job not in self.results:
                if time.monotonic() > until or not self.connected():
                    self.jobs = [j for j in self.jobs if j["job"] != job]
                    raise RuntimeError("The web page did not answer. Is its tab still open?")
                self.cond.wait(2)
            reply = self.results.pop(job)
        if not reply.get("ok"):
            raise RuntimeError(str(reply.get("error") or "the page could not do it"))
        return reply["out"]


class BridgeHandler(BaseHTTPRequestHandler):
    bridge: Bridge

    def log_message(self, *args) -> None:       # stdout and stderr belong to MCP
        pass

    def reply(self, status: int, body: dict) -> None:
        data = json.dumps(body, ensure_ascii=False).encode()
        self.send_response(status)
        origin = self.headers.get("Origin")
        if origin and self.known(origin):
            for name, value in (("Access-Control-Allow-Origin", origin), ("Vary", "Origin"), ("Access-Control-Allow-Headers", "Content-Type"),
                                ("Access-Control-Allow-Methods", "GET, POST"), ("Access-Control-Allow-Private-Network", "true"),
                                ("Access-Control-Allow-Local-Network", "true")):
                self.send_header(name, value)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    @staticmethod
    def known(origin: str) -> bool:
        return origin in ORIGINS or re.fullmatch(r"http://(localhost|127\.0\.0\.1):\d+", origin) is not None

    def allowed(self, from_page: bool) -> bool:
        origin = self.headers.get("Origin")
        local = self.headers.get("Host", "").rsplit(":", 1)[0] in ("127.0.0.1", "localhost")
        if local and (self.known(origin or "") if from_page else origin is None):
            return True
        self.reply(403, {"error": "refused"})
        return False

    def do_OPTIONS(self) -> None:  # noqa: N802
        if self.allowed(True):
            self.reply(200, {})

    def do_GET(self) -> None:  # noqa: N802
        path, _, query = self.path.partition("?")
        if path == "/next" and self.allowed(True):
            q = urllib.parse.parse_qs(query)
            job = self.bridge.take(q.get("page", [""])[0], "hello" in q)
            try:
                self.reply(200, job)
            except OSError:                    # the page was closed or reloaded while it waited
                self.bridge.give_back(job)
        elif path != "/next":
            self.reply(404, {"error": "not found"})

    def do_POST(self) -> None:  # noqa: N802
        if not self.allowed(self.path != "/call"):
            return
        length = int(self.headers.get("Content-Length") or 0)
        if not 0 < length <= 32 << 20:
            self.reply(400, {"error": "missing or oversized body"})
            return
        try:
            data = json.loads(self.rfile.read(length))
            if self.path == "/result":
                self.bridge.finish(int(data["job"]), data)
                self.reply(200, {})
            elif self.path == "/call":
                self.reply(200, self.bridge.ask(data["tool"], data["args"]) if self.bridge.connected() else {"no_page": True})
            else:
                self.reply(404, {"error": "not found"})
        except RuntimeError as e:
            self.reply(422, {"error": str(e)})
        except (ValueError, KeyError, TypeError):
            self.reply(400, {"error": "bad request"})


BRIDGE = Bridge()


def keep_listening() -> None:
    """Take the port over when the conversation that held it ends."""
    while not BRIDGE.listen():
        time.sleep(3)


def fetch(url: str, body: dict | None = None) -> dict:
    """JSON from a program on this computer; OSError if it is not running."""
    req = urllib.request.Request(url, data=None if body is None else json.dumps(body).encode(), headers={"Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=180) as r:
            return json.loads(r.read())
    except urllib.error.HTTPError as e:
        try:
            message = json.loads(e.read())["error"]
        except (ValueError, KeyError):
            message = f"HTTP {e.code}; the Studio may be an older version, restart it"
        raise RuntimeError(message) from None


def call(name: str, a: dict) -> dict:
    if name not in {t["name"] for t in TOOLS}:
        raise RuntimeError(f"no tool '{name}'")
    if BRIDGE.listen():                 # a connected web page comes first: the user pressed a button there
        if BRIDGE.connected():
            return BRIDGE.ask(name, a)
    else:
        try:
            out = fetch(f"http://127.0.0.1:{PORT}/call", {"tool": name, "args": a})
            if not out.get("no_page"):
                return out
        except OSError:
            pass
    try:
        if name == "guide":
            return fetch(STUDIO + "/api/live/guide?" + urllib.parse.urlencode([("node", n) for n in a.get("nodes") or []]))
        if name in ("look", "sounds"):
            return fetch(f"{STUDIO}/api/live/{name}" + ("?" + urllib.parse.urlencode({"id": a["id"]}) if a.get("id") else ""))
        return fetch(f"{STUDIO}/api/live/{name}", a)
    except OSError:
        raise RuntimeError(f"No SonoForge page is connected. Ask the user to open {PAGE} and press \"Connect an AI\", "
                           f"or to start the Studio on this computer (python3 tools/studio/server.py), then try again.") from None


def result(name: str, a: dict) -> dict:
    try:
        out = call(name, a)
    except RuntimeError as e:
        return {"content": [{"type": "text", "text": str(e)}], "isError": True}
    picture = out.pop("picture_png", None)
    content = [{"type": "text", "text": out["text"] if name == "guide" else json.dumps(out, ensure_ascii=False, indent=1)}]
    if picture:
        content.append({"type": "image", "data": picture, "mimeType": "image/png"})
    return {"content": content}


def answer(m: dict) -> dict | None:
    if not isinstance(m, dict) or "method" not in m:
        return {"error": {"code": -32600, "message": "invalid request"}}
    method, p = m["method"], m.get("params") or {}
    if "id" not in m:
        return None        # a notification
    if method == "initialize":
        asked = p.get("protocolVersion")
        return {"result": {"protocolVersion": asked if asked in VERSIONS else VERSIONS[0], "capabilities": {"tools": {}},
                           "serverInfo": {"name": "sonoforge", "version": "0.1.0"}, "instructions": HOW}}
    if method == "ping":
        return {"result": {}}
    if method == "tools/list":
        return {"result": {"tools": TOOLS}}
    if method == "tools/call":
        return {"result": result(p.get("name", ""), p.get("arguments") or {})}
    return {"error": {"code": -32601, "message": f"no method {method}"}}


def main() -> int:
    for stream in (sys.stdin, sys.stdout):
        stream.reconfigure(encoding="utf-8")
    threading.Thread(target=keep_listening, daemon=True).start()
    for line in sys.stdin:
        if not line.strip():
            continue
        try:
            m = json.loads(line)
        except ValueError:
            out, m = {"error": {"code": -32700, "message": "not JSON"}}, {}
        else:
            out = answer(m)
        if out is not None:
            print(json.dumps({"jsonrpc": "2.0", "id": m.get("id") if isinstance(m, dict) else None, **out}, ensure_ascii=False), flush=True)
    return 0


if __name__ == "__main__":
    sys.exit(main())

// English by default, Chinese on request (zh.js). The choice is kept in this browser.
"use strict";

const LANG = (() => {
  const asked = new URLSearchParams(location.search).get("lang");
  try {
    if (asked) localStorage.setItem("sonoforge.lang", asked === "zh" ? "zh" : "en");
    return localStorage.getItem("sonoforge.lang") === "zh" ? "zh" : "en";
  } catch (e) { return asked === "zh" ? "zh" : "en"; }        // private window
})();

const fill = (s, v) => s.replace(/\{(\w+)\}/g, (m, k) => (k in v ? v[k] : m));

// A text of ours, by its English
function t(s, v = {}) {
  return fill(LANG === "zh" && Object.hasOwn(ZH, s) ? ZH[s] : s, v);
}

// A message made elsewhere (server, engine) with its values already in it
const PATTERNS = LANG !== "zh" ? [] : Object.keys(ZH).filter((k) => k.includes("{")).map((k) => {
  const names = [];
  const re = k.split(/(\{\w+\})/).map((x) => (/^\{\w+\}$/.test(x) ? (names.push(x.slice(1, -1)), "(.+)") : x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))).join("");
  return { re: new RegExp(`^${re}$`, "s"), names, to: ZH[k] };
});
function tm(s) {
  s = String(s);
  if (LANG !== "zh" || Object.hasOwn(ZH, s)) return t(s);
  for (const p of PATTERNS) {
    const m = s.match(p.re);
    if (m) return fill(p.to, Object.fromEntries(p.names.map((n, i) => [n, m[i + 1]])));
  }
  return s;
}

function translatePage() {
  document.documentElement.lang = LANG === "zh" ? "zh-CN" : "en";
  if (LANG === "zh") {
    document.title = t(document.title);
    const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      const s = n.nodeValue.trim();
      if (s && Object.hasOwn(ZH, s)) n.nodeValue = n.nodeValue.replace(s, () => ZH[s]);
    }
    for (const a of ["title", "placeholder", "aria-label"]) {
      for (const el of document.querySelectorAll(`[${a}]`)) el.setAttribute(a, t(el.getAttribute(a)));
    }
  }
  const b = document.getElementById("lang");
  if (b) {
    b.textContent = LANG === "zh" ? "English" : "中文";
    b.lang = LANG === "zh" ? "en" : "zh-CN";
    b.addEventListener("click", () => {
      const to = LANG === "zh" ? "en" : "zh", url = new URL(location.href);
      try { localStorage.setItem("sonoforge.lang", to); url.searchParams.delete("lang"); } catch (e) { url.searchParams.set("lang", to); }
      if (url.href === location.href) location.reload(); else location.href = url.href;
    });
  }
}
translatePage();

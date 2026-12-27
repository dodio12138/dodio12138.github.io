// The menu of the node graph: right-click (or double-click) the background to
// add a node there, let go of a wire over nothing to add one already connected,
// right-click a node or a connection for what can be done with it.
// Loaded after app.js and shares its globals.
"use strict";

const CATEGORY_ORDER = ["physics", "source", "effect", "filter", "resonator", "envelope", "excitation", "utility", "io"];
const graphMenu = { choices: [], at: 0 };

function closeGraphMenu() {
  $("#graph-menu").hidden = true;
}

function placeGraphMenu(x, y) {
  const el = $("#graph-menu");
  el.hidden = false;
  const r = el.getBoundingClientRect();
  el.style.left = `${Math.max(8, Math.min(x, innerWidth - r.width - 8))}px`;
  el.style.top = `${Math.max(8, Math.min(y, innerHeight - r.height - 8))}px`;
}

function menuItem(label, action, note) {
  const b = document.createElement("button");
  b.className = "menu-item";
  b.setAttribute("role", "menuitem");
  b.appendChild(document.createTextNode(label));
  if (note) {
    const s = document.createElement("span");
    s.textContent = note;
    b.appendChild(s);
  }
  b.addEventListener("click", () => { closeGraphMenu(); action(); });
  return b;
}

// The input of a node type that a given output fits, if any
function fittingInput(desc, out) {
  return desc.ports.find((p) => p.direction === "input" && p.kind === out.kind && portChannels(p) === portChannels(out));
}

// x, y: where the menu opens; world: where the node goes; from: {node, port} when a wire was let go
function openAddMenu(x, y, world, from = null) {
  const el = $("#graph-menu"), search = document.createElement("input"), list = document.createElement("div");
  const out = from && nodePorts(nodeById(from.node)).outputs.find((p) => p.id === from.port);
  const about = ([key, d]) => [key, d, [d.label, d.type, d.category, t(d.category), d.description, ...d.parameters.flatMap((p) => p.enum_values || [])].join(" ").toLowerCase()];
  const types = Object.entries(state.registry).filter(([, d]) => !out || fittingInput(d, out))
    .sort(([, a], [, b]) => (CATEGORY_ORDER.indexOf(a.category) + 99) % 99 - (CATEGORY_ORDER.indexOf(b.category) + 99) % 99 || a.label.localeCompare(b.label)).map(about);
  search.type = "text";
  search.placeholder = t("Search nodes");
  search.setAttribute("aria-label", search.placeholder);
  list.className = "menu-list";
  const mark = () => graphMenu.choices.forEach((b, i) => {
    b.classList.toggle("active", i === graphMenu.at);
    if (i === graphMenu.at) b.scrollIntoView({ block: "nearest" });
  });
  const fill = () => {
    const words = search.value.toLowerCase().split(/\s+/).filter(Boolean);
    list.innerHTML = "";
    graphMenu.choices = [];
    graphMenu.at = 0;
    let group = "";
    for (const [key, d, text] of types) {
      if (!words.every((w) => text.includes(w))) continue;
      if (d.category !== group) {
        const h = document.createElement("div");
        h.className = "menu-group";
        h.textContent = t(group = d.category);
        list.appendChild(h);
      }
      const b = menuItem(d.label, () => addNode(key, world, from), d.type.replace("sf.", ""));
      b.title = d.description || "";
      list.appendChild(b);
      graphMenu.choices.push(b);
    }
    if (!graphMenu.choices.length) list.textContent = t("Nothing found");
    mark();
  };
  search.addEventListener("input", fill);
  search.addEventListener("keydown", (e) => {
    const n = graphMenu.choices.length;
    if ((e.key === "ArrowDown" || e.key === "ArrowUp") && n) {
      e.preventDefault();
      graphMenu.at = (graphMenu.at + (e.key === "ArrowDown" ? 1 : n - 1)) % n;
      mark();
    } else if (e.key === "Enter" && !e.isComposing && n) {
      e.preventDefault();
      graphMenu.choices[graphMenu.at].click();
    }
  });
  el.replaceChildren(search, list);
  fill();
  placeGraphMenu(x, y);
  search.focus({ preventScroll: true });
}

function duplicateNode(id) {
  const copy = clone(nodeById(id)), p = nodePos(nodeById(id));
  copy.id = uniqueNodeId(copy.type);
  copy.ui = { ...copy.ui, x: p.x + 24, y: p.y + 24 };
  state.selection = { kind: "node", id: copy.id };
  mutate((doc) => {
    doc.nodes.push(copy);
    const next = 1 + Math.max(0, ...(doc.events || []).map((e) => e.event_id || 0));
    doc.events = [...(doc.events || []), ...(doc.events || []).filter((e) => e.target.node === id)
      .map((e, k) => ({ ...clone(e), target: { ...e.target, node: copy.id }, event_id: next + k }))].sort((a, b) => a.frame - b.frame);
  }, { delay: 0 });
}

function openItemMenu(x, y, items) {
  const el = $("#graph-menu");
  el.replaceChildren(...items);
  placeGraphMenu(x, y);
  items[0].focus({ preventScroll: true });
}

function initGraphMenu() {
  const svg = $("#graph");
  svg.addEventListener("contextmenu", (e) => {
    e.preventDefault();
    const node = e.target.closest(".gnode"), edge = e.target.closest(".edge-hit");
    if (node) {
      const id = node.dataset.node, on = nodeById(id).enabled !== false;
      state.selection = { kind: "node", id };
      drawGraph();
      buildInspector();
      openItemMenu(e.clientX, e.clientY, [
        menuItem(t("Duplicate"), () => duplicateNode(id)),
        menuItem(on ? t("Turn off") : t("Turn on"), () => { setNodeEnabled(id, !on); rebuildViews(); }),
        menuItem(t("Remove"), deleteSelection, "Delete"),
      ]);
    } else if (edge) {
      state.selection = { kind: "edge", index: Number(edge.dataset.index) };
      drawGraph();
      buildInspector();
      openItemMenu(e.clientX, e.clientY, [menuItem(t("Remove"), deleteSelection, "Delete")]);
    } else {
      openAddMenu(e.clientX, e.clientY, toWorld(e));
    }
  });
  svg.addEventListener("dblclick", (e) => { if (e.target === svg) openAddMenu(e.clientX, e.clientY, toWorld(e)); });
  $("#btn-add-node").addEventListener("click", (e) => {
    const r = e.currentTarget.getBoundingClientRect(), g = svg.getBoundingClientRect();
    openAddMenu(r.left, r.bottom + 4, toWorld({ clientX: g.left + g.width / 2 - 80, clientY: g.top + g.height / 2 - 30 }));
  });
  addEventListener("pointerdown", (e) => { if (!e.target.closest("#graph-menu, #btn-add-node")) closeGraphMenu(); }, true);
  addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !$("#graph-menu").hidden) { closeGraphMenu(); e.stopPropagation(); }
  }, true);
  addEventListener("wheel", (e) => { if (!e.target.closest("#graph-menu")) closeGraphMenu(); }, { passive: true });
  addEventListener("resize", closeGraphMenu);
}

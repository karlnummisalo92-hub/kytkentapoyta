// editor.js - the drawing surface: parts, wires, panning, zooming.
import { store, current, touch, newId, onChange } from "./store.js";
import { LIBRARY, defOf, pinOf, pinKind } from "./parts.js";
import { infoOf } from "./describe.js";
import { partNames, retag } from "./tags.js";

export const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
export const COLORS = ["#d62828", "#1d1f21", "#f08c00", "#e3b505", "#2b9348", "#1c7ed6", "#7b2cbf", "#d6418f"];
const OUT = { l: [-1, 0], r: [1, 0], t: [0, -1], b: [0, 1] };

const svg = document.getElementById("cv"), hint = document.getElementById("hint");
const view = { x: 0, y: 0, k: 1 };
export const sel = { kind: null, id: null };
let pending = null;                 // a pin waiting for its other end
let drag = null;                    // what the finger or mouse is doing now
let undo = [], redo = [], last = null, shown = null;
let picker = null, idle = "";        // while the user writes, a tap gives the part or pin to picker instead of selecting it
let play = null;                    // while the program runs: play(part, "down" | "up" | "tap", place in the part); nothing can be edited
const held = new Map();             // finger -> the part it presses
let refit = false, refitTimer = null; // show everything again when the surface changes size
let notify = () => {};
export const onSelect = f => { notify = f; };

// ---- drawing ----
const partOf = id => current()?.parts.find(p => p.id === id);
const pinPos = e => { const p = partOf(e.p), q = p && pinOf(p, e.pin); return q ? { x: p.x + q.x, y: p.y + q.y, o: OUT[q.side] } : null; };

function curve(a, b) {
  const d = Math.hypot(a.x - b.x, a.y - b.y), c = Math.min(110, Math.max(18, d * 0.4)), o = b.o || [0, 0];
  return `M${a.x} ${a.y}C${a.x + a.o[0] * c} ${a.y + a.o[1] * c} ${b.x + o[0] * c} ${b.y + o[1] * c} ${b.x} ${b.y}`;
}

function pinSvg(q) {
  const kind = pinKind(q.label), [dx, dy] = OUT[q.side];
  const tx = q.x - dx * 10, ty = q.y - dy * 10;
  const text = q.side === "l" || q.side === "r"
    ? `<text x="${tx}" y="${ty}" text-anchor="${q.side === "l" ? "start" : "end"}" dominant-baseline="central">`
    : `<text transform="translate(${tx} ${ty}) rotate(-90)" text-anchor="${q.side === "t" ? "end" : "start"}" dominant-baseline="central">`;
  return `<circle class="pin ${kind}" cx="${q.x}" cy="${q.y}" r="5"/>${text}${esc(q.label)}</text>`;
}

const light = c => { const n = parseInt(c.slice(1), 16); return (n >> 16) * 0.3 + (n >> 8 & 255) * 0.59 + (n & 255) * 0.11 > 150; };

export function partSvg(def) {
  const body = def.bare ? "" : `<rect class="body" width="${def.w}" height="${def.h}" rx="7" fill="${def.color}"/>`;
  return `<g class="${light(def.color) ? "onlight" : "ondark"}">${body}${def.art}${def.pins.map(pinSvg).join("")}</g>`;
}

export function render() {
  const p = current();
  document.body.classList.toggle("empty", !!p && !p.parts.length);
  if (!p) { svg.innerHTML = ""; return; }
  const parts = p.parts.map(x => {
    const d = defOf(x), on = sel.kind === "part" && sel.id === x.id;
    return `<g data-part="${x.id}" transform="translate(${x.x} ${x.y})">${on ? `<rect class="selring" x="-10" y="-10" width="${d.w + 20}" height="${d.h + 20}" rx="13"/>` : ""}${partSvg(d)}</g>`;
  }).join("");
  const names = p.parts.map(x => { // above the wires, so that a wire never hides a name
    const d = defOf(x), [nx, ny] = d.nameAt || [d.w / 2, d.pins.some(q => q.side === "b") ? -12 : d.h + 20];
    return `<text class="name${d.nameAt ? " inside" : ""}" data-name="${x.id}" transform="translate(${x.x} ${x.y})" x="${nx}" y="${ny}" text-anchor="middle">${esc(x.label)}${x.value ? ` <tspan class="val">${esc(x.value)}</tspan>` : ""}</text>`;
  }).join("");
  const wires = p.wires.map(w => {
    const a = pinPos(w.a), b = pinPos(w.b);
    if (!a || !b) return "";
    const d = curve(a, b), on = sel.kind === "wire" && sel.id === w.id;
    return `<g data-wire="${w.id}"><path class="halo${on ? " on" : ""}" d="${d}"/><path class="wire" d="${d}" stroke="${esc(w.color)}"/><path class="wirehit" d="${d}"/></g>`;
  }).join("");
  svg.innerHTML = `<g id="world">${parts}${wires}${names}<path id="rubber"/><circle id="snap" r="9"/><circle id="from" r="9"/></g>`;
  place();
  markPending();
}

function place() {
  document.getElementById("world")?.setAttribute("transform", `translate(${view.x} ${view.y}) scale(${view.k})`);
  const g = 20 * view.k * (view.k < 0.5 ? 2 : 1);
  svg.style.backgroundSize = `${g}px ${g}px`;
  svg.style.backgroundPosition = `${view.x}px ${view.y}px`;
}

function moveDrawn(p) {
  svg.querySelectorAll(`[data-part="${p.id}"], [data-name="${p.id}"]`).forEach(x => x.setAttribute("transform", `translate(${p.x} ${p.y})`));
  for (const w of current().wires) {
    if (w.a.p !== p.id && w.b.p !== p.id) continue;
    const a = pinPos(w.a), b = pinPos(w.b);
    if (a && b) svg.querySelectorAll(`[data-wire="${w.id}"] path`).forEach(x => x.setAttribute("d", curve(a, b)));
  }
}

const dot = (id, at) => { const c = document.getElementById(id); if (!c) return; c.style.display = at ? "block" : "none"; if (at) { c.setAttribute("cx", at.x); c.setAttribute("cy", at.y); } };
const nameOf = e => { const p = partOf(e.p), q = p && pinOf(p, e.pin); return q ? `${p.label} · ${q.label}` : ""; };
export function say(text) { hint.textContent = text || idle; hint.hidden = !hint.textContent; }
function markPending() {
  if (pending && !pinPos(pending)) pending = null;
  dot("from", pending && pinPos(pending)); dot("snap", null);
  say(pending ? `${nameOf(pending)} → valitse toinen pinni` : "");
}

// ---- history ----
export function commit(change) {
  const p = current();
  if (!p) return;
  const before = JSON.stringify([p.parts, p.wires]);
  change(p);
  if (JSON.stringify([p.parts, p.wires]) === before) return;
  undo.push(before); if (undo.length > 100) undo.shift();
  redo = [];
  touch(p);
}
function step(from, to) {
  const p = current();
  if (!p || !from.length) return;
  const names = partNames(p);
  to.push(JSON.stringify([p.parts, p.wires]));
  [p.parts, p.wires] = JSON.parse(from.pop());
  retag(p, names);
  select(null);
  touch(p);
}
export const undoStep = () => step(undo, redo);
export const redoStep = () => step(redo, undo);
export const canUndo = () => undo.length > 0;
export const canRedo = () => redo.length > 0;

onChange(why => {
  // a change from another device makes the old steps unsafe: undoing them would also undo the other device's work
  if (why !== "edit" || last !== store.current) { undo = []; redo = []; }
  if (last !== store.current) { last = store.current; pending = null; sel.kind = sel.id = null; }
  if (drag?.mode === "move") drag = null;
  if (sel.kind && !(sel.kind === "part" ? partOf(sel.id) : current()?.wires.some(w => w.id === sel.id))) sel.kind = sel.id = null;
  if (shown !== store.current) { shown = store.current; fit(); }
  render();
});

// ---- actions ----
export function select(kind, id) { sel.kind = kind; sel.id = kind ? id : null; render(); notify(); }

function freeLabel(p, name) {
  const taken = new Set(p.parts.map(x => x.label));
  if (!taken.has(name)) return name;
  let n = 2;
  while (taken.has(`${name} ${n}`)) n++;
  return `${name} ${n}`;
}

export function addPart(type, at, custom) {
  const box = svg.getBoundingClientRect(), id = newId();
  commit(p => {
    const x = { id, type, label: "", value: "", note: "", x: 0, y: 0 };
    if (custom) { x.pins = custom.pins; x.label = freeLabel(p, custom.name); }
    else x.label = freeLabel(p, LIBRARY[type].name);
    const d = defOf(x), c = at || { x: box.left + box.width / 2, y: box.top + box.height / 2 }, w = toWorld(c.x, c.y);
    x.x = snap(w.x - d.w / 2); x.y = snap(w.y - d.h / 2);
    // when not dropped on a chosen spot, look for a free place near the middle
    const hits = () => p.parts.some(o => { const e = defOf(o); return x.x < o.x + e.w + 40 && x.x + d.w + 40 > o.x && x.y < o.y + e.h + 50 && x.y + d.h + 50 > o.y; });
    if (!at) for (let i = 1, cx = x.x, cy = x.y; hits() && i < 400; i++) { const a = i * 0.7, r = 14 * i; x.x = snap(cx + Math.cos(a) * r); x.y = snap(cy + Math.sin(a) * r); }
    p.parts.push(x);
  });
  select("part", id);
  if (!at) reveal(partOf(id));
}

export function removeSelected() {
  if (!sel.kind) return;
  const { kind, id } = sel;
  commit(p => {
    if (kind === "part") { p.parts = p.parts.filter(x => x.id !== id); p.wires = p.wires.filter(w => w.a.p !== id && w.b.p !== id); }
    else p.wires = p.wires.filter(w => w.id !== id);
  });
  select(null);
}

export function setWireColor(id, color) { commit(p => { p.wires.find(w => w.id === id).color = color; }); }

export function autoColor(p, a, b) {
  const kinds = [a, b].map(e => pinKind(pinOf(p.parts.find(x => x.id === e.p), e.pin).label));
  if (kinds.includes("gnd")) return COLORS[1];
  if (kinds.includes("power")) return COLORS[0];
  const free = COLORS.slice(2), used = p.wires.filter(w => free.includes(w.color)).length;
  return free[used % free.length];
}

function connect(a, b) {
  const same = (x, y) => x.p === y.p && x.pin === y.pin;
  pending = null;
  if (same(a, b)) return markPending();
  commit(p => {
    if (p.wires.some(w => (same(w.a, a) && same(w.b, b)) || (same(w.a, b) && same(w.b, a)))) return;
    p.wires.push({ id: newId(), a, b, color: autoColor(p, a, b) });
  });
  render();
}

// ---- view ----
const snap = v => Math.round(v / 10) * 10;
const toWorld = (cx, cy) => { const b = svg.getBoundingClientRect(); return { x: (cx - b.left - view.x) / view.k, y: (cy - b.top - view.y) / view.k }; };

export function zoomAt(cx, cy, f) {
  refit = false;
  const b = svg.getBoundingClientRect(), k = Math.min(3, Math.max(0.2, view.k * f)), x = cx - b.left, y = cy - b.top;
  view.x = x - (x - view.x) * (k / view.k); view.y = y - (y - view.y) * (k / view.k); view.k = k;
  place();
}
export function zoomMiddle(f) { const b = svg.getBoundingClientRect(); zoomAt(b.left + b.width / 2, b.top + b.height / 2, f); }

function bounds(parts) {
  const a = parts.map(p => { const d = defOf(p); return [p.x - 30, p.y - 40, p.x + d.w + 30, p.y + d.h + 40]; });
  return [Math.min(...a.map(r => r[0])), Math.min(...a.map(r => r[1])), Math.max(...a.map(r => r[2])), Math.max(...a.map(r => r[3]))];
}
export function fit() {
  const p = current(), b = svg.getBoundingClientRect();
  if (!b.width) return;
  if (!p || !p.parts.length) { view.k = b.width < 700 ? 0.8 : 1; view.x = view.y = 0; return place(); }
  const [x1, y1, x2, y2] = bounds(p.parts), h = Math.max(100, b.height - 56); // the buttons at the bottom need their own room
  view.k = Math.min(1.4, b.width / (x2 - x1), h / (y2 - y1));
  view.x = (b.width - (x1 + x2) * view.k) / 2; view.y = (h - (y1 + y2) * view.k) / 2;
  place();
}
new ResizeObserver(() => { if (refit) fit(); }).observe(svg);
function reveal(p) {
  const b = svg.getBoundingClientRect(), d = defOf(p), x = p.x * view.k + view.x, y = p.y * view.k + view.y;
  if (x < 0 || y < 0 || x + d.w * view.k > b.width || y + d.h * view.k > b.height - 56) fit();
}

// ---- finger and mouse ----
function nearestPin(cx, cy, reach) {
  const p = current(), w = toWorld(cx, cy), max = reach / view.k;
  let best = null, bd = max;
  for (const x of p?.parts || []) {
    const d = defOf(x);
    if (w.x < x.x - max || w.y < x.y - max || w.x > x.x + d.w + max || w.y > x.y + d.h + max) continue;
    for (const q of d.pins) { const e = Math.hypot(x.x + q.x - w.x, x.y + q.y - w.y); if (e <= bd) { bd = e; best = { p: x.id, pin: q.id }; } }
  }
  return best;
}
const partAt = (cx, cy) => { const w = toWorld(cx, cy); return [...(current()?.parts || [])].reverse().find(x => { const d = defOf(x); return w.x >= x.x - 6 && w.y >= x.y - 6 && w.x <= x.x + d.w + 6 && w.y <= x.y + d.h + 6; }); };
const wireAt = (cx, cy) => document.elementsFromPoint(cx, cy).find(e => e.classList?.contains("wirehit"))?.parentNode.dataset.wire;

// ---- giving names to the text ----
export function setPicker(f) {
  picker = f; pending = null;
  idle = f && current()?.parts.length ? "Napauta osaa tai pinniä, niin sen nimi tulee tekstiin." : "";
  svg.classList.toggle("picking", !!f);
  refit = true; clearTimeout(refitTimer);
  if (!f) refitTimer = setTimeout(() => { refit = false; }, 1000); // the keyboard closes a moment later
  markPending();
}

// ---- while the simulation runs ----
let tipTimer = null;
const tipOff = () => { if (play) { idle = ""; say(""); } };
export function setPlay(f, text = "") {
  play = f; pending = null; held.clear(); sel.kind = sel.id = null; idle = text;
  refit = true; clearTimeout(refitTimer);
  refitTimer = setTimeout(() => { refit = false; }, 1000);
  clearTimeout(tipTimer);
  tipTimer = setTimeout(tipOff, 3500); // the tip covers the drawing on a small screen
  render(); notify();
}

function pickAt(cx, cy, reach) {
  const w = toWorld(cx, cy), q = nearestPin(cx, cy, reach), at = q && pinPos(q);
  // on a board the pin is what one usually means; on a small part a pin needs an exact tap, so that the part itself is easy to hit
  const pin = q && (infoOf(partOf(q.p)).fqbn || Math.hypot(at.x - w.x, at.y - w.y) <= 8) ? q : null, x = pin ? partOf(pin.p) : partAt(cx, cy);
  if (!x) return;
  idle = ""; say("");
  picker({ p: x.id, pin: pin?.pin });
  if (pin) dot("from", pinPos(pin));
  else svg.querySelector(`[data-part="${x.id}"]`)?.insertAdjacentHTML("afterbegin", `<rect class="selring" data-flash x="-10" y="-10" width="${defOf(x).w + 20}" height="${defOf(x).h + 20}" rx="13"/>`);
  setTimeout(() => { svg.querySelectorAll("[data-flash]").forEach(e => e.remove()); if (!pending && !drag) dot("from", null); }, 700);
}
svg.addEventListener("mousedown", e => { if (picker) e.preventDefault(); }); // the cursor stays in the text

const pointers = new Map();
let pinch = null;

svg.addEventListener("pointerdown", e => {
  if (e.button > 1) return;
  if (!picker) document.activeElement?.blur?.();
  svg.setPointerCapture(e.pointerId);
  const pressed = play && partAt(e.clientX, e.clientY);
  const inPart = x => { const w = toWorld(e.clientX, e.clientY); return { x: w.x - x.x, y: w.y - x.y }; };
  if (pressed && play(pressed, "down", inPart(pressed))) { tipOff(); return held.set(e.pointerId, pressed); }
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pointers.size === 2) {
    if (drag?.mode === "move" && drag.moved) { Object.assign(drag.part, drag.from); moveDrawn(drag.part); }
    drag = null; markPending(); document.getElementById("rubber").removeAttribute("d");
    const [a, b] = [...pointers.values()];
    pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    return;
  }
  if (pointers.size > 2) return;
  const base = { x: e.clientX, y: e.clientY, moved: false, touch: e.pointerType !== "mouse" };
  const pin = e.button === 0 && nearestPin(e.clientX, e.clientY, base.touch ? 16 : 9);
  const part = !pin && e.button === 0 && partAt(e.clientX, e.clientY);
  if (play) drag = { ...base, mode: "pan", vx: view.x, vy: view.y };
  else if (pin) drag = { ...base, mode: "wire", pin };
  else if (part) drag = { ...base, mode: "move", part, from: { x: part.x, y: part.y } };
  else drag = { ...base, mode: "pan", vx: view.x, vy: view.y };
});

svg.addEventListener("pointermove", e => {
  if (!pointers.has(e.pointerId)) {
    if (e.pointerType === "mouse" && !play) { const q = nearestPin(e.clientX, e.clientY, 9); dot("snap", q && pinPos(q)); say(q ? (pending ? `${nameOf(pending)} → ${nameOf(q)}` : nameOf(q)) : pending ? `${nameOf(pending)} → valitse toinen pinni` : ""); }
    return;
  }
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pinch && pointers.size >= 2) {
    const [a, b] = [...pointers.values()], d = Math.hypot(a.x - b.x, a.y - b.y), x = (a.x + b.x) / 2, y = (a.y + b.y) / 2;
    view.x += x - pinch.x; view.y += y - pinch.y;
    zoomAt(x, y, d / (pinch.d || 1));
    pinch = { d, x, y };
    return;
  }
  if (!drag) return;
  const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
  if (!drag.moved && Math.hypot(dx, dy) < (drag.touch ? 8 : 4)) return;
  drag.moved = true;
  if (drag.mode === "pan") { refit = false; view.x = drag.vx + dx; view.y = drag.vy + dy; place(); }
  else if (drag.mode === "move") { drag.part.x = snap(drag.from.x + dx / view.k); drag.part.y = snap(drag.from.y + dy / view.k); moveDrawn(drag.part); }
  else {
    const q = nearestPin(e.clientX, e.clientY, drag.touch ? 26 : 16), other = q && !(q.p === drag.pin.p && q.pin === drag.pin.pin) ? q : null;
    drag.target = other;
    const a = pinPos(drag.pin), b = other ? pinPos(other) : toWorld(e.clientX, e.clientY);
    document.getElementById("rubber").setAttribute("d", curve(a, b));
    dot("from", a); dot("snap", other && b);
    say(`${nameOf(drag.pin)} → ${other ? nameOf(other) : "vedä toiseen pinniin"}`);
  }
});

function up(e) {
  if (held.has(e.pointerId)) { play?.(held.get(e.pointerId), "up"); held.delete(e.pointerId); return; }
  if (!pointers.delete(e.pointerId)) return;
  if (pinch) { if (!pointers.size) pinch = null; return; }
  const d = drag;
  drag = null;
  if (!d) return;
  if (e.type === "pointercancel") { if (d.mode === "move") Object.assign(d.part, d.from); return render(); }
  if (play) { const x = !d.moved && partAt(e.clientX, e.clientY); if (x) play(x, "tap"); return; }
  if (picker && !d.moved) return pickAt(e.clientX, e.clientY, d.touch ? 16 : 9);
  if (d.mode === "wire") {
    document.getElementById("rubber").removeAttribute("d");
    if (d.moved) return d.target ? connect(d.pin, d.target) : markPending();
    if (pending) return connect(pending, d.pin);
    pending = d.pin;
    return markPending();
  }
  if (d.mode === "move" && d.moved) {
    const to = { x: d.part.x, y: d.part.y };
    Object.assign(d.part, d.from);
    commit(p => Object.assign(p.parts.find(x => x.id === d.part.id), to));
    return;
  }
  if (d.moved) return;
  pending = null;
  const w = wireAt(e.clientX, e.clientY);
  if (w) select("wire", w); else if (d.mode === "move") select("part", d.part.id); else select(null);
}
svg.addEventListener("pointerup", up);
svg.addEventListener("pointercancel", up);
svg.addEventListener("wheel", e => { e.preventDefault(); zoomAt(e.clientX, e.clientY, Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015))); }, { passive: false });

addEventListener("keydown", e => {
  if (play || /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName) || document.querySelector("dialog[open]")) return;
  const k = e.key.toLowerCase(), cmd = e.ctrlKey || e.metaKey;
  if (cmd && (k === "y" || (k === "z" && e.shiftKey))) { e.preventDefault(); redoStep(); }
  else if (cmd && k === "z") { e.preventDefault(); undoStep(); }
  else if (k === "delete" || k === "backspace") { e.preventDefault(); removeSelected(); }
  else if (k === "escape") { pending = null; select(null); }
});

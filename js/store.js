// store.js - all projects on this device, and the rules for combining two versions of one project.

const KEY = "kp-projects-v1";
const listeners = new Set();

export const store = { projects: {}, deleted: {}, current: null };

export const sum = s => { let h = 5381; for (const c of s) h = (h * 33 ^ c.charCodeAt(0)) >>> 0; return h; }; // tells whether a text has changed
export const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), b => (b % 36).toString(36)).join("");

function load() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY));
    if (s && s.projects) { store.projects = s.projects; store.deleted = s.deleted || {}; }
  } catch (e) { /* nothing saved yet */ }
}
load();
store.current = localStorage.getItem("kp-current");

// "why" tells the listeners where the change came from: "edit", "import" (a file), "remote" (the cloud), "tab" or "open"
export function save(why, id) {
  localStorage.setItem(KEY, JSON.stringify({ projects: store.projects, deleted: store.deleted }));
  listeners.forEach(f => f(why, id));
}
export const onChange = f => listeners.add(f);

// the same app open in another tab of this browser
addEventListener("storage", e => { if (e.key === KEY) { load(); listeners.forEach(f => f("tab")); } });

export const list = () => Object.values(store.projects).sort((a, b) => a.created - b.created);
export const current = () => store.projects[store.current] || null;
export function setCurrent(id) { store.current = id; localStorage.setItem("kp-current", id || ""); }

export function slug(name) {
  return name.toLowerCase().replace(/[äå]/g, "a").replace(/ö/g, "o").normalize("NFD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "projekti";
}

export function create(name) {
  const base = slug(name), taken = new Set(list().map(p => p.folder));
  let folder = base, n = 2;
  while (taken.has(folder)) folder = base + "-" + n++;
  const now = Date.now(), p = { id: newId(), name, folder, goal: "", created: now, m: now, parts: [], wires: [] };
  store.projects[p.id] = p;
  setCurrent(p.id);
  save("edit", p.id);
  return p;
}

// The empty project that a new device starts with. It is not sent anywhere until the user puts something in it.
const STARTER = "Ensimmäinen projekti";
export function createStarter() { localStorage.setItem("kp-starter", create(STARTER).id); }
export const isStarter = p => p.id === localStorage.getItem("kp-starter") && p.name === STARTER && !p.parts.length && !p.goal;

export function touch(p) { p.m = Math.max(Date.now(), (p.m || 0) + 1); save("edit", p.id); }

export function remove(id) {
  delete store.projects[id];
  store.deleted[id] = 1;
  if (store.current === id) setCurrent(list()[0]?.id || null);
  save("edit", id);
}

// One fixed text form, so two copies can be compared.
export function canon(p) {
  return JSON.stringify({
    id: p.id, name: p.name, folder: p.folder, goal: p.goal || "", created: p.created, m: p.m,
    parts: p.parts.map(x => ({ id: x.id, type: x.type, x: Math.round(x.x), y: Math.round(x.y), label: x.label, value: x.value || "", note: x.note || "", ...(x.type === "custom" ? { pins: x.pins || [] } : {}) })),
    wires: p.wires.map(w => ({ id: w.id, a: { p: w.a.p, pin: w.a.pin }, b: { p: w.b.p, pin: w.b.pin }, color: w.color })),
    ...(p.code ? { code: p.code } : {})
  });
}

// b = the version both devices last agreed on, l = this device, r = the other one.
// Additions on either side stay, removals of untouched things go, and when both changed the same thing the newer edit wins.
function mergeList(b, l, r, preferLocal) {
  const S = JSON.stringify, map = a => new Map(a.map(x => [x.id, x]));
  const bm = map(b), lm = map(l), rm = map(r), out = [];
  for (const x of r) {
    const lx = lm.get(x.id), bx = bm.get(x.id);
    if (!lx) { if (!bx || S(bx) !== S(x)) out.push(x); continue; }
    const lc = !bx || S(lx) !== S(bx), rc = !bx || S(x) !== S(bx);
    out.push(lc && (!rc || preferLocal) ? lx : x);
  }
  for (const x of l) {
    if (rm.has(x.id)) continue;
    const bx = bm.get(x.id);
    if (!bx || S(bx) !== S(x)) out.push(x);
  }
  return out;
}

export function merge(base, local, remote) {
  const b = base ? JSON.parse(canon(base)) : { parts: [], wires: [] };
  const l = JSON.parse(canon(local)), r = JSON.parse(canon(remote)), preferLocal = l.m >= r.m;
  const pick = k => { const lc = l[k] !== b[k], rc = r[k] !== b[k]; return lc && (!rc || preferLocal) ? l[k] : r[k]; };
  const parts = mergeList(b.parts, l.parts, r.parts, preferLocal), ids = new Set(parts.map(p => p.id));
  const wires = mergeList(b.wires, l.wires, r.wires, preferLocal).filter(w => ids.has(w.a.p) && ids.has(w.b.p));
  return { ...r, name: pick("name"), goal: pick("goal"), code: pick("code"), m: Math.max(l.m, r.m), parts, wires };
}

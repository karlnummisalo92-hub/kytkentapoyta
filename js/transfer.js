// transfer.js - moves projects between devices as a file, and hands a plan to an AI as text.
// In the Android app (android/) window.AndroidApp does what a browser would do with a download or a share.
import { store, list, canon, merge, save, setCurrent, slug, isStarter } from "./store.js";
import { LIBRARY, pinOf } from "./parts.js";
import { planMarkdown } from "./plan.js";
import { DESIGN_MD } from "./design.js";

export const app = window.AndroidApp || null;
const FORMAT = "kytkentapoyta-projects", BASE = "kp-file-base-v1";

// ---- out ----
export function saveFile() {
  const d = new Date(), two = n => String(n).padStart(2, "0");
  const name = `kytkentapoyta-${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}-${two(d.getHours())}${two(d.getMinutes())}.json`;
  const text = JSON.stringify({ format: FORMAT, format_version: 1, projects: list().filter(p => !isStarter(p)).map(p => JSON.parse(canon(p))) }, null, 1);
  if (app) return app.saveFile(name, "application/json", text);
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type: "application/json" }));
  a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}

// returns what to tell the user, or "" when the system shows its own share window
export async function sharePlan(p) {
  const text = planMarkdown(p, p.folder) + "\n---\n\n" + DESIGN_MD;
  if (app) { app.shareText(p.name, text); return ""; }
  if (navigator.share && matchMedia("(pointer: coarse)").matches) { try { await navigator.share({ title: p.name, text }); } catch (e) { if (e.name !== "AbortError") throw e; } return ""; }
  await navigator.clipboard.writeText(text);
  return "Suunnitelma kopioitu. Liitä se tekoälylle.";
}

// ---- in ----
const str = (v, max) => typeof v === "string" ? v.slice(0, max) : "";
const num = v => Number.isFinite(v) ? v : 0;
const okId = v => typeof v === "string" && /^[\w-]{1,40}$/.test(v);

// A file can come from anywhere, so only known fields of the right kind are taken from it.
function clean(p) {
  if (!p || !okId(p.id) || !Array.isArray(p.parts) || !Array.isArray(p.wires)) throw new Error("Tiedosto on vioittunut.");
  const parts = p.parts.filter(x => x && okId(x.id)).map(x => {
    const custom = x.type === "custom";
    if (!custom && !Object.prototype.hasOwnProperty.call(LIBRARY, x.type)) throw new Error("Tiedostossa on osa, jota tämä versio ei tunne. Päivitä sovellus.");
    return { id: x.id, type: x.type, x: num(x.x), y: num(x.y), label: str(x.label, 60) || (custom ? "Oma komponentti" : LIBRARY[x.type].name), value: str(x.value, 80), note: str(x.note, 1000),
      ...(custom ? { pins: (Array.isArray(x.pins) ? x.pins : []).map(s => str(s, 12)).filter(Boolean).slice(0, 60) } : {}) };
  });
  const byId = new Map(parts.map(x => [x.id, x])), end = e => e && byId.has(e.p) && pinOf(byId.get(e.p), e.pin) ? { p: e.p, pin: e.pin } : null;
  const wires = p.wires.filter(w => w && okId(w.id) && end(w.a) && end(w.b)).map(w => ({ id: w.id, a: end(w.a), b: end(w.b), color: /^#[0-9a-f]{6}$/i.test(w.color) ? w.color : "#1c7ed6" }));
  const name = str(p.name, 60).trim() || "Tuotu projekti";
  return { id: p.id, name, folder: slug(str(p.folder, 40) || name), goal: str(p.goal, 20000), created: num(p.created), m: num(p.m), parts, wires, code: str(p.code, 60000) };
}

export function readFile(text) {
  let d;
  try { d = JSON.parse(text); } catch (e) { throw new Error("Tämä ei ole Kytkentäpöydän projektitiedosto."); }
  if (d?.format !== FORMAT || !Array.isArray(d.projects)) throw new Error("Tämä ei ole Kytkentäpöydän projektitiedosto.");
  if (d.format_version > 1) throw new Error("Tiedosto on tehty uudemmalla versiolla. Päivitä sovellus.");
  return d.projects.map(clean);
}

// base = the version last taken from a file. With it, changes made here after that are kept and combined.
// Without it nobody knows which side is right, so replace(mine, theirs) asks the user.
export function importProjects(incoming, replace) {
  let base = {};
  try { base = JSON.parse(localStorage.getItem(BASE)) || {}; } catch (e) { /* first import */ }
  const done = { added: 0, updated: 0, same: 0, kept: 0 };
  let open = null;
  for (const theirs of incoming) {
    const mine = store.projects[theirs.id], t = canon(theirs), b = base[theirs.id];
    let next = null;
    if (!mine) { next = theirs; done.added++; }
    else if (canon(mine) === t) done.same++;
    else if (b) { next = canon(mine) === b ? theirs : merge(JSON.parse(b), mine, theirs); if (canon(next) === canon(mine)) { next = null; done.same++; } else done.updated++; }
    else if (replace(mine, theirs)) { next = theirs; done.updated++; }
    else { done.kept++; continue; }
    base[theirs.id] = t;
    if (next) { store.projects[theirs.id] = next; delete store.deleted[theirs.id]; open = open || theirs.id; }
  }
  localStorage.setItem(BASE, JSON.stringify(base));
  if (open) {
    const starter = list().find(isStarter);
    if (starter) delete store.projects[starter.id];
    setCurrent(open);
    save("import");
  }
  return done;
}

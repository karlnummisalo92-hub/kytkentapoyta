// folder.js - writes every project into a folder on the computer, where Claude or another AI model reads it.
// Works in Chrome and Edge on a computer. Only plan.md, plan.json and DESIGN.md are ever overwritten.
// The other way round, an AI puts a plan for the app into the subfolder to-app.
import { list, canon, isStarter } from "./store.js";
import { planMarkdown, planJson, AGENTS_MD, CLAUDE_MD } from "./plan.js";
import { DESIGN_MD } from "./design.js";

export const supported = "showDirectoryPicker" in window && !window.AndroidApp && matchMedia("(any-pointer: fine)").matches;

let root = null, timer = null, busy = false, again = false, written = {};
let status = { state: supported ? "none" : "unsupported", name: "", at: null, msg: "" }, notify = () => {};
export const folderStatus = () => status;
export const onFolder = f => { notify = f; };
function set(state, msg = "") { status = { ...status, state, msg, name: root ? root.name : "" }; notify(); }

// The browser lets a page keep the chosen folder only in IndexedDB.
function idb(mode, run) {
  return new Promise((res, rej) => {
    const o = indexedDB.open("kp-folder", 1);
    o.onupgradeneeded = () => o.result.createObjectStore("h");
    o.onerror = () => rej(o.error);
    o.onsuccess = () => {
      const t = o.result.transaction("h", mode), q = run(t.objectStore("h"));
      t.oncomplete = () => { o.result.close(); res(q.result); };
      t.onerror = () => { o.result.close(); rej(t.error); };
    };
  });
}

export async function initFolder() {
  if (!supported) return;
  root = await idb("readonly", s => s.get("root")).catch(() => null) || null;
  if (!root) return set("none");
  if (await root.queryPermission({ mode: "readwrite" }) === "granted") { set("ok"); writeAll(); }
  else set("ask"); // the browser wants a click before it lets us write again
}

export async function chooseFolder() {
  let h;
  try { h = await window.showDirectoryPicker({ id: "kytkentapoyta", mode: "readwrite", startIn: "documents" }); }
  catch (e) { if (e.name !== "AbortError") set(root ? status.state : "none", e.message); return; }
  root = h; written = {};
  await idb("readwrite", s => s.put(h, "root")).catch(() => {});
  set("ok");
  await writeAll();
}

export async function resumeFolder() {
  if (await root.requestPermission({ mode: "readwrite" }) === "granted") { set("ok"); await writeAll(); }
}

export function folderChanged() {
  if (!root || status.state === "ask" || status.state === "none") return;
  clearTimeout(timer);
  timer = setTimeout(writeAll, 600);
}

async function readText(dir, name) {
  try { return await (await (await dir.getFileHandle(name)).getFile()).text(); }
  catch (e) { if (e.name === "NotFoundError") return null; throw e; }
}
async function writeText(dir, name, text) {
  const w = await (await dir.getFileHandle(name, { create: true })).createWritable();
  await w.write(text);
  await w.close();
}

// Two devices can each start a project with the same name. The second one gets its own folder.
async function projectDir(p) {
  const dir = await root.getDirectoryHandle(p.folder, { create: true });
  const old = await readText(dir, "plan.json");
  if (old === null) return dir;
  let id = null;
  try { id = JSON.parse(old).id; } catch (e) { /* a half-written file: ours, write it again */ }
  return id && id !== p.id ? root.getDirectoryHandle(p.folder + "-" + p.id.slice(0, 4), { create: true }) : dir;
}

// AGENTS.md is written again only when nobody has changed the version that an older app wrote
const OLD_AGENTS = [1515135335];
const sum = s => { let h = 5381; for (const c of s) h = (h * 33 ^ c.charCodeAt(0)) >>> 0; return h; };

async function writeAll() {
  if (busy) { again = true; return; }
  busy = true;
  try {
    do {
      again = false;
      // the user may have changed these, so an existing file is left alone
      for (const [name, text] of [["AGENTS.md", AGENTS_MD], ["CLAUDE.md", CLAUDE_MD]]) { const old = await readText(root, name); if (old === null || OLD_AGENTS.includes(sum(old))) await writeText(root, name, text); }
      if (await readText(root, "DESIGN.md") !== DESIGN_MD) await writeText(root, "DESIGN.md", DESIGN_MD);
      for (const p of list()) {
        const json = canon(p);
        if (written[p.id] === json || (isStarter(p) && !written[p.id])) continue;
        const dir = await projectDir(p);
        await writeText(dir, "plan.md", planMarkdown(p, dir.name));
        await writeText(dir, "plan.json", planJson(p, dir.name));
        written[p.id] = json;
      }
    } while (again);
    status.at = Date.now();
    set("ok");
  } catch (e) {
    written = {};
    if (e.name === "NotAllowedError") set("ask");
    else if (e.name === "NotFoundError") set("error", "Kansiota ei löydy. Onko se siirretty tai poistettu? Valitse kansio uudelleen.");
    else set("error", "Kansioon tallennus epäonnistui: " + e.message);
  } finally { busy = false; }
}

// ---- plans from an AI ----
let offer = null, looking = false;
const SEEN = "kp-to-app-seen";
const seen = () => { try { return JSON.parse(localStorage.getItem(SEEN)) || {}; } catch (e) { return {}; } };

// f(text) shows the plan to the user and returns false when it cannot do it right now
export function onDesign(f) { offer = f; if (supported) setInterval(look, 3000); }

async function look() {
  if (looking || !offer || !root || status.state !== "ok" || document.hidden) return;
  looking = true;
  try {
    const dir = await root.getDirectoryHandle("to-app"), done = seen();
    for await (const [name, h] of dir.entries()) {
      if (h.kind !== "file" || !/\.json$/i.test(name)) continue;
      const f = await h.getFile();
      if (done[name] === f.lastModified || f.size > 2e6 || Date.now() - f.lastModified < 1500) continue; // seen already, or still being written
      if (offer(await f.text()) === false) break;
      done[name] = f.lastModified;
      localStorage.setItem(SEEN, JSON.stringify(done));
      break; // one at a time
    }
  } catch (e) { /* no such folder yet, or the folder is not available now; writing tells about that */ }
  finally { looking = false; }
}

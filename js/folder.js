// folder.js - writes every project into a folder on the computer, where Claude or another AI model reads it.
// Works in Chrome and Edge on a computer. Only plan.md and plan.json are ever overwritten.
import { list, canon, isStarter } from "./store.js";
import { planMarkdown, planJson, AGENTS_MD, CLAUDE_MD } from "./plan.js";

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

async function writeAll() {
  if (busy) { again = true; return; }
  busy = true;
  try {
    do {
      again = false;
      // the user may have changed these, so an existing file is left alone
      for (const [name, text] of [["AGENTS.md", AGENTS_MD], ["CLAUDE.md", CLAUDE_MD]]) if (await readText(root, name) === null) await writeText(root, name, text);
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

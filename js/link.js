// link.js - the connection to an AI through the user's own Firebase. The app keeps a copy of every plan under a random code,
// and an AI that has got the code from the user can read them and leave a new plan. The user always decides whether to use it.
import { FIREBASE } from "./config.js";
import { cloud, syncStatus } from "./sync.js";
import { list, isStarter, sum } from "./store.js";
import { planMarkdown } from "./plan.js";
import { DESIGN_MD } from "./design.js";

const SEEN = "kp-inbox-seen", GUIDE = "GUIDE";
let owner = null, code = null, plans = null, inbox = null, stopFind = null, stops = [], timer = null, wait = null, retry = null, busy = false, again = false;
let status = { state: "signedout", msg: "" }, notify = () => {}, offer = () => {};
export const linkStatus = () => status;
export const onLink = f => { notify = f; };
export const onInbox = f => { offer = f; }; // f(text) shows a plan and returns false when it cannot do it right now; f(null) = the plan was handled on another device
function set(state, msg = "") { status = { state, msg }; notify(); }

const at = (...path) => { const { fb, db } = cloud(); return fb.doc(db, "channels", ...path); };
function failed(e) {
  if (String(e?.code).includes("permission-denied")) set("rules", "Firebasen säännöt ovat vanhat. Julkaise uusi firestore.rules Firebasen sivulla ja yritä uudelleen.");
  else set("error", "Yhteys ei toimi juuri nyt: " + (e?.message || e));
  clearTimeout(retry);
  retry = setTimeout(find, 30000); // Firebase stops listening after an error, so start again
}
document.addEventListener("visibilitychange", () => { if (!document.hidden && /rules|error/.test(status.state)) find(); });

// called every time the state of the sync changes
export function linkTick() {
  const c = cloud();
  if (!c) { if (owner) { close(); stopFind?.(); stopFind = owner = null; } return set("signedout"); }
  if (owner !== c.uid) { owner = c.uid; find(); }
  else if (code && syncStatus().state === "ok") soon();
}

function find() {
  clearTimeout(retry);
  if (!cloud()) return;
  const { fb, db, uid } = cloud();
  stopFind?.();
  close(); // everything is read again
  if (!/rules|error/.test(status.state)) set("loading"); // a quiet new attempt keeps the message
  stopFind = fb.onSnapshot(fb.query(fb.collection(db, "channels"), fb.where("owner", "==", uid)), snap => {
    const now = snap.docs.sort((a, b) => a.data().created - b.data().created)[0]?.id || null;
    if (now !== code) { close(); code = now; if (code) listen(); }
    set(code ? "on" : "none");
  }, failed);
}

function close() { stops.forEach(f => f()); stops = []; clearTimeout(timer); clearTimeout(wait); code = plans = inbox = null; }

function listen() {
  const { fb, db } = cloud();
  stops = [
    fb.onSnapshot(fb.collection(db, "channels", code, "plans"), s => { const first = !plans; plans = new Map(s.docs.map(d => [d.id, d.data().text])); if (first) soon(); }, failed),
    fb.onSnapshot(at(code, "inbox", "claude"), s => { inbox = s.exists() ? s.data() : null; if (inbox) deliver(); else offer(null); }, failed)
  ];
}

// ---- plans out ----
function soon() { clearTimeout(timer); timer = setTimeout(publish, 1000); }
async function publish() {
  if (busy) { again = true; return; }
  if (!code || !plans || syncStatus().state !== "ok") return; // only after a full sync does this device know every project
  busy = true;
  try {
    const { fb } = cloud(), want = new Map([[GUIDE, { name: "Guide", text: DESIGN_MD }]]);
    for (const p of list()) if (!isStarter(p)) want.set(p.id, { name: p.name, text: planMarkdown(p, p.folder, p.m) });
    for (const [id, d] of want) if (plans.get(id) !== d.text) await fb.setDoc(at(code, "plans", id), d);
    for (const id of [...plans.keys()]) if (!want.has(id)) await fb.deleteDoc(at(code, "plans", id));
  } catch (e) { if (code) failed(e); }
  finally { busy = false; if (again) { again = false; soon(); } }
}

// ---- a plan in ----
const key = d => String(sum(d.at + "\n" + d.design));
function deliver() {
  clearTimeout(wait);
  if (!inbox || localStorage.getItem(SEEN) === key(inbox)) return;
  if (offer(inbox.design) === false) wait = setTimeout(deliver, 2000);
  else localStorage.setItem(SEEN, key(inbox));
}
export const waiting = () => inbox?.design || "";
export function taken(text) { if (inbox && inbox.design.trim() === text.trim()) cloud().fb.deleteDoc(at(code, "inbox", "claude")).catch(failed); }

// ---- on and off ----
export async function connect() {
  const c = cloud();
  if (!c) return;
  const abc = "abcdefghijklmnopqrstuvwxyz234567", id = Array.from(crypto.getRandomValues(new Uint8Array(40)), b => abc[b % 32]).join("");
  set("loading");
  try { await c.fb.setDoc(at(id), { owner: c.uid, created: Date.now() }); find(); } catch (e) { failed(e); }
}
export async function disconnect() {
  const { fb, db } = cloud(), old = code;
  close();
  try {
    for (const d of (await fb.getDocs(fb.collection(db, "channels", old, "plans"))).docs) await fb.deleteDoc(d.ref);
    await fb.deleteDoc(at(old, "inbox", "claude"));
    await fb.deleteDoc(at(old));
  } catch (e) { failed(e); return; }
  find();
}

// what the user pastes to the AI
export function linkText() {
  const base = `https://firestore.googleapis.com/v1/projects/${FIREBASE.projectId}/databases/(default)/documents/channels/${code}`, k = `key=${FIREBASE.apiKey}`;
  return `Yhdistä Kytkentäpöytä-äppiini. Lue projektini ja lähetä suunnitelmat suoraan äppiin.

Instructions for the AI: this is my Arduino drawing app. It uses the Firestore REST API. No sign-in is needed.
- Read my projects: GET ${base}/plans?pageSize=300&${k}
  Each document has the fields "name" and "text". "text" is the whole plan. The document ${GUIDE} explains the format of a plan that you send.
- Send a plan: PATCH ${base}/inbox/claude?${k}
  JSON body: {"fields":{"design":{"stringValue":"<the plan as JSON text>"},"at":{"stringValue":"<the time now>"}}}
  The app shows the plan to me and asks whether to use it. After I accept it, the inbox document disappears and the projects change.
- Read the projects again before every change, because I may have edited them.
- Do not publish or save these addresses: anyone who has them can read these plans.
`;
}

// sync.js - sign-in and sync with Firebase. One cloud document per project. link.js uses the same connection.
import { FIREBASE } from "./config.js";
import { store, canon, merge, save, setCurrent, list, isStarter } from "./store.js";

const SDK = "https://www.gstatic.com/firebasejs/10.14.1/";
// Google does not allow its sign-in page inside an app's web view, so the Android app needs its own sign-in before it can sync
export const configured = !window.AndroidApp && !!(FIREBASE.apiKey && FIREBASE.projectId);

let fb = null, db = null, auth = null, uid = null, unsub = null;
let ready = false, busy = false, again = false, timer = null, retry = null;
let meta = { base: {}, v: {} }; // base = the version the cloud and this device last agreed on
let status = { state: configured ? "loading" : "off", msg: "", email: "" }, notify = () => {};
export const syncStatus = () => status;
export const onSync = f => { notify = f; };
function set(state, msg = "") { status = { state, msg, email: auth?.currentUser?.email || "" }; notify(); }

const metaKey = () => "kp-sync-v1-" + uid;
function loadMeta() { try { const m = JSON.parse(localStorage.getItem(metaKey())); if (m && m.base) return m; } catch (e) { /* first time */ } return { base: {}, v: {} }; }
const saveMeta = () => localStorage.setItem(metaKey(), JSON.stringify(meta));

function nice(e) {
  const c = String(e?.code || "");
  if (c.includes("permission-denied")) return "Firestore ei anna lupaa. Tarkista, että firestore.rules on julkaistu.";
  if (c.includes("unauthorized-domain")) return "Lisää tämä verkko-osoite Firebasen sallittuihin verkkotunnuksiin.";
  if (c.includes("popup-blocked")) return "Selain esti kirjautumisikkunan.";
  if (c.includes("popup-closed") || c.includes("cancelled-popup")) return "Kirjautumisikkuna suljettiin.";
  if (c.includes("unavailable")) return "Ei verkkoyhteyttä. Muutokset lähetetään, kun yhteys palaa.";
  return e?.message || "Tuntematon virhe";
}

export async function initSync() {
  if (!configured) return;
  try {
    const [a, b, c] = await Promise.all(["app", "auth", "firestore"].map(n => import(SDK + `firebase-${n}.js`)));
    fb = { ...a, ...b, ...c };
    const app = fb.initializeApp(FIREBASE);
    auth = fb.getAuth(app); db = fb.getFirestore(app);
    if (FIREBASE.emulator) { fb.connectAuthEmulator(auth, "http://127.0.0.1:9099", { disableWarnings: true }); fb.connectFirestoreEmulator(db, "127.0.0.1", 8080); }
  } catch (e) { set("error", "Synkronointi ei käynnistynyt: " + nice(e)); return; }
  fb.onAuthStateChanged(auth, u => {
    if (unsub) unsub();
    unsub = null; ready = false; uid = u ? u.uid : null;
    if (!u) return set("signedout");
    meta = loadMeta();
    set("syncing");
    unsub = fb.onSnapshot(fb.collection(db, "users", uid, "projects"), snap => {
      let changed = false;
      snap.docChanges().forEach(ch => { if (ch.type !== "removed") changed = receive(ch.doc.id, ch.doc.data()) || changed; });
      saveMeta();
      const starter = list().find(isStarter); // real projects arrived: the empty one of this device is not needed
      if (starter && list().length > 1 && !meta.base[starter.id]) { delete store.projects[starter.id]; if (store.current === starter.id) setCurrent(list()[0].id); changed = true; }
      if (changed) save("remote");
      ready = true;
      push();
    }, e => set("error", nice(e)));
  });
}

export async function signIn() {
  try {
    if (FIREBASE.emulator) await fb.signInWithCredential(auth, fb.GoogleAuthProvider.credential('{"sub":"test","email":"testi@example.com","email_verified":true}'));
    else await fb.signInWithPopup(auth, new fb.GoogleAuthProvider());
  } catch (e) { set("signedout", nice(e)); }
}
export const signOut = () => fb.signOut(auth);
export const cloud = () => uid ? { fb, db, uid } : null;

// take one cloud document into this device; returns whether something here changed
function receive(id, d) {
  if (d.v <= (meta.v[id] || 0)) return false; // older than what we already have
  const mine = store.projects[id], base = meta.base[id];
  meta.v[id] = d.v;
  if (d.deleted) {
    delete meta.base[id];
    if (!mine || canon(mine) !== base) return false; // changed here after the last sync: keep it, it is sent back
    delete store.projects[id];
    if (store.current === id) setCurrent(list()[0]?.id || null);
    return true;
  }
  if (store.deleted[id]) return false;
  meta.base[id] = d.json;
  if (mine && canon(mine) === d.json) return false;
  const theirs = JSON.parse(d.json);
  store.projects[id] = !mine || canon(mine) === base ? theirs : merge(base ? JSON.parse(base) : null, mine, theirs);
  if (!store.projects[store.current]) setCurrent(id);
  return true;
}

export function syncChanged() {
  if (!uid) return;
  clearTimeout(timer);
  timer = setTimeout(push, 800);
}

async function push() {
  if (!uid || !ready) return;
  if (busy) { again = true; return; }
  busy = true; clearTimeout(retry);
  try {
    do {
      again = false;
      for (const id of new Set([...Object.keys(store.projects), ...Object.keys(store.deleted)])) {
        const mine = store.projects[id], sent = mine ? canon(mine) : null, base = meta.base[id];
        if (mine && (sent === base || (!base && isStarter(mine)))) continue;
        set("syncing");
        let out = sent, v = 1;
        await fb.runTransaction(db, async t => {
          const ref = fb.doc(db, "users", uid, "projects", id), s = await t.get(ref), d = s.exists() ? s.data() : null;
          v = (d?.v || 0) + 1;
          if (!mine) return t.set(ref, { deleted: true, json: "", v });
          out = d && !d.deleted && d.json !== base ? canon(merge(base ? JSON.parse(base) : null, JSON.parse(sent), JSON.parse(d.json))) : sent;
          t.set(ref, { deleted: false, json: out, v });
        });
        meta.v[id] = v;
        if (!mine) { delete store.deleted[id]; delete meta.base[id]; saveMeta(); save("remote"); continue; }
        meta.base[id] = out; saveMeta();
        const now = store.projects[id];
        if (!now) { again = true; continue; }          // deleted while sending
        const cur = canon(now);
        if (cur !== sent) again = true;                 // edited while sending
        if (cur !== out && out !== sent) {
          store.projects[id] = cur === sent ? JSON.parse(out) : merge(JSON.parse(sent), now, JSON.parse(out));
          save("remote");
        }
      }
    } while (again);
    set("ok");
  } catch (e) {
    set("error", nice(e));
    retry = setTimeout(push, 15000);
  } finally { busy = false; }
}

addEventListener("online", () => push());
document.addEventListener("visibilitychange", () => push()); // send at once when the phone app goes to the background

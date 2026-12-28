// app.js - everything around the drawing surface: part list, project panel, project menu, folder and sync status.
import { store, current, list, create, createStarter, isStarter, remove, setCurrent, touch, save, onChange } from "./store.js";
import { LIBRARY, CATEGORIES, defOf, pinOf } from "./parts.js";
import { ohms } from "./circuit.js";
import { esc, partSvg, render, fit, commit, autoColor, addPart, select, sel, onSelect, removeSelected, setWireColor, undoStep, redoStep, canUndo, canRedo, zoomMiddle, COLORS } from "./editor.js";
import { initFolder, chooseFolder, resumeFolder, folderChanged, folderStatus, onFolder, onDesign } from "./folder.js";
import { readDesign, build, DESIGN_MD } from "./design.js";
import { linkTick, linkStatus, onLink, onInbox, connect, disconnect, linkText, waiting, taken } from "./link.js";
import { app, saveFile, sharePlan, readFile, importProjects } from "./transfer.js";
import { partNames, retag } from "./tags.js";
import { drawChips, isWriting, onWrite, stopWriting } from "./write.js";
import { startSim, stopSim, isSimulating, onSimEnd } from "./simview.js";
import { initSync, signIn, signOut, syncChanged, syncStatus, onSync, configured } from "./sync.js";

const $ = id => document.getElementById(id);
const clock = t => new Date(t).toLocaleTimeString("fi-FI", { hour: "2-digit", minute: "2-digit" });

// ---- part list ----
function thumb(d) { return `<svg viewBox="-16 -10 ${d.w + 32} ${d.h + 20}" aria-hidden="true">${partSvg(d)}</svg>`; }
// places where a long name may be cut
const JOINTS = /(moottori|jännite|jännitteen|kosketus|kytkentä|kosteus|dioksidi|laatu|virta|liikenne|säädin|ääni|infrapuna|vaihteisto|seuranta)(?=[a-zäö]{4})/gi;
const soft = name => name.replace(JOINTS, "$1&shy;").replace(/\//g, "/<wbr>");
function drawPalette() {
  const q = $("search").value.trim().toLowerCase();
  const html = CATEGORIES.map(c => {
    const items = Object.entries(LIBRARY).filter(([, d]) => d.cat === c && !d.hidden && (!q || (d.name + " " + c).toLowerCase().includes(q)));
    return items.length ? `<h3>${esc(c)}</h3><div class="grid">${items.map(([k, d]) => `<button class="tile" data-type="${k}">${thumb(d)}<span>${soft(esc(d.name))}</span></button>`).join("")}</div>` : "";
  }).join("");
  $("parts").innerHTML = html || `<p class="muted">Ei osumia. Voit lisätä osan itse alla olevasta painikkeesta.</p>`;
}
$("search").addEventListener("input", drawPalette);

// click adds to the middle; the part can also be dragged to its place when the list is beside the drawing surface
const docked = matchMedia("(min-width: 801px)");
let ghost = null, dropped = false;
$("parts").addEventListener("pointerdown", e => {
  const b = e.target.closest(".tile");
  dropped = false;
  if (!b || e.button || !e.isPrimary || !docked.matches) return;
  const mouse = e.pointerType === "mouse", start = { x: e.clientX, y: e.clientY };
  if (mouse) e.preventDefault(); // a finger moving up or down still scrolls the list (touch-action: pan-y)
  const move = m => {
    const dx = m.clientX - start.x, dy = m.clientY - start.y;
    if (!ghost && Math.hypot(dx, dy) > (mouse ? 6 : 10)) { ghost = document.createElement("div"); ghost.className = "ghost"; ghost.innerHTML = thumb(LIBRARY[b.dataset.type]); document.body.append(ghost); }
    if (ghost) ghost.style.translate = `${m.clientX}px ${m.clientY}px`;
  };
  const end = m => {
    removeEventListener("pointermove", move); removeEventListener("pointerup", end); removeEventListener("pointercancel", end);
    if (!ghost) return;
    ghost.remove(); ghost = null; dropped = true;
    if (m.type === "pointerup" && document.elementFromPoint(m.clientX, m.clientY)?.closest("#cv")) addPart(b.dataset.type, { x: m.clientX, y: m.clientY });
  };
  addEventListener("pointermove", move); addEventListener("pointerup", end); addEventListener("pointercancel", end);
});
$("parts").addEventListener("click", e => {
  const b = e.target.closest(".tile");
  if (dropped) { dropped = false; return; }
  if (b) { addPart(b.dataset.type); sheet(null); }
});

$("customOpen").onclick = () => { $("customName").value = ""; $("customPins").value = ""; $("customDlg").showModal(); };
$("customForm").addEventListener("submit", e => {
  const name = $("customName").value.trim(), pins = $("customPins").value.split(/[,;\n]+/).map(s => s.trim().slice(0, 12)).filter(Boolean).slice(0, 60);
  if (!name || !pins.length) { e.preventDefault(); return; }
  addPart("custom", null, { name, pins });
  sheet(null);
});

// ---- phone: panels open as sheets from below ----
function sheet(name) {
  document.body.dataset.sheet = name || "";
  document.querySelectorAll("[data-open]").forEach(b => b.setAttribute("aria-expanded", b.dataset.open === name));
}
document.querySelectorAll("[data-open]").forEach(b => { b.onclick = () => sheet(document.body.dataset.sheet === b.dataset.open ? null : b.dataset.open); });
document.querySelectorAll("[data-close]").forEach(b => { b.onclick = () => sheet(null); });

// ---- project panel ----
const pinName = (p, e) => { const x = p.parts.find(q => q.id === e.p); return x ? `${x.label} · ${pinOf(x, e.pin)?.label || e.pin}` : ""; };

const OTHER = "…", valueField = x => `<input data-f="value" value="${esc(x.value)}" maxlength="80" placeholder="esim. ${esc(defOf(x).value || "piirin merkinnät")}">`;
// the values that the user has; another value stays as the first choice
function valueMenu(value, { values: groups, asks = "arvo" }) {
  const now = ohms(value, 0), all = groups.flatMap(g => g[1]), kit = value && (all.find(v => v === value) || (/Ω/.test(all[0]) ? !/W/i.test(value) && all.find(v => ohms(v, 0) === now) : all.find(v => v.toLowerCase() === value.trim().toLowerCase())));
  return `${asks[0].toUpperCase() + asks.slice(1)}<select data-f="value">${kit ? "" : `<option value="${esc(value)}" selected>${esc(value || "Valitse " + asks)}</option>`}${groups.map(([name, list]) => `<optgroup label="${name}">${list.map(v => `<option${v === kit ? " selected" : ""}>${v}</option>`).join("")}</optgroup>`).join("")}<option value="${OTHER}">Muu ${asks}…</option></select>`;
}
function drawSelection() {
  const p = current(), box = $("selected");
  if (!p || !sel.kind) { box.innerHTML = ""; $("selbar").hidden = true; return; }
  $("selbar").hidden = false;
  if (sel.kind === "part") {
    const x = p.parts.find(q => q.id === sel.id);
    $("selname").textContent = x.label;
    box.innerHTML = `<h2>Valittu osa</h2><p class="muted">${esc(x.type === "custom" ? "Oma komponentti" : defOf(x).name)}</p>
      <label>Nimi<input data-f="label" value="${esc(x.label)}" maxlength="60"></label>
      <label>${defOf(x).values ? valueMenu(x.value, defOf(x)) : "Arvo tai malli" + valueField(x)}</label>
      <label>Mitä tämä osa tekee<textarea data-f="note" rows="3" maxlength="1000" placeholder="esim. syttyy, kun ovi on auki">${esc(x.note)}</textarea></label>`;
    const edit = i => i.addEventListener("input", () => {
      if (i.value === OTHER) { // the value is not in the menu: write it
        i.insertAdjacentHTML("afterend", valueField({ ...x, value: "" }));
        const field = i.nextElementSibling;
        i.remove(); edit(field); field.focus();
        return;
      }
      const live = current()?.parts.find(q => q.id === x.id);
      if (!live) return;
      const names = partNames(current());
      live[i.dataset.f] = i.dataset.f === "label" ? i.value.trim() || defOf(live).name : i.value;
      retag(current(), names); // the text uses the same name
      touch(current());
    });
    box.querySelectorAll("[data-f]").forEach(edit);
  } else {
    const w = p.wires.find(q => q.id === sel.id);
    $("selname").textContent = "Johto";
    box.innerHTML = `<h2>Valittu johto</h2><p>${esc(pinName(p, w.a))}<br>${esc(pinName(p, w.b))}</p><div class="colors">${COLORS.map(c => `<button style="--c:${c}" data-c="${c}" aria-label="Väri ${c}" aria-pressed="${c === w.color}"></button>`).join("")}</div>`;
    box.querySelectorAll("[data-c]").forEach(b => { b.onclick = () => { setWireColor(w.id, b.dataset.c); drawSelection(); }; });
  }
}
onSelect(drawSelection);
$("del").onclick = $("selDel").onclick = removeSelected;
$("selEdit").onclick = () => sheet("side");

$("goal").addEventListener("input", () => { const p = current(); if (p) { p.goal = $("goal").value; touch(p); } });
onWrite(() => sheet(null));

function drawWires(p) {
  $("wireCount").textContent = p?.wires.length || "";
  $("wires").innerHTML = p?.wires.length
    ? p.wires.map(w => `<li><button data-w="${w.id}"><i style="background:${esc(w.color)}"></i><span>${esc(pinName(p, w.a))}<br>${esc(pinName(p, w.b))}</span></button></li>`).join("")
    : `<li class="muted">Vedä pinnistä toiseen tai napauta pinnejä vuorotellen.</li>`;
}
$("wires").addEventListener("click", e => { const b = e.target.closest("[data-w]"); if (b) { select("wire", b.dataset.w); sheet(null); } });

function drawAll(why) {
  const p = current();
  $("projName").textContent = p?.name || "";
  $("undo").disabled = !canUndo(); $("redo").disabled = !canRedo();
  const g = $("goal"), text = p?.goal || "";
  if (g.value !== text) { const at = g.selectionStart, live = g === document.activeElement; g.value = text; if (live) g.setSelectionRange(at, at); }
  drawChips();
  drawWires(p); drawCode(p);
  if (!$("selected").contains(document.activeElement) || why !== "edit") drawSelection();
  else if (sel.kind === "part") $("selname").textContent = p.parts.find(x => x.id === sel.id)?.label || "";
}
onChange(why => { drawAll(why); folderChanged(); if (why === "edit" || why === "import") syncChanged(); });

$("undo").onclick = undoStep; $("redo").onclick = redoStep;
$("zin").onclick = () => zoomMiddle(1.25); $("zout").onclick = () => zoomMiddle(0.8); $("zfit").onclick = fit;

// ---- code ----
const hasBoard = p => p.parts.some(x => defOf(x).board);
function drawCode(p) {
  const code = p?.code || "", box = $("codeText"), n = code.trim() ? code.trimEnd().split("\n").length : 0;
  $("codeState").textContent = n ? `${n} riviä.` : p?.parts.length && !hasBoard(p) ? "Kytkentä ilman kehityslevyä ei tarvitse koodia. Voit simuloida sen heti." : "Projektissa ei ole vielä koodia. Pyydä Claudea kirjoittamaan se tai liitä se itse.";
  $("codeOpen").textContent = n ? "Avaa koodi" : "Lisää koodi";
  if (box.value !== code && box !== document.activeElement) box.value = code;
}
function openCode(text = "", line = 0, bad = false) {
  $("codeInfo").textContent = text; $("codeInfo").classList.toggle("bad", bad);
  if (!$("codeDlg").open) $("codeDlg").showModal();
  const box = $("codeText"), rows = box.value.split("\n");
  if (!line || line > rows.length) return;
  const from = rows.slice(0, line - 1).join("\n").length + (line > 1 ? 1 : 0);
  box.focus(); box.setSelectionRange(from, from + rows[line - 1].length);
  box.scrollTop = (line - 4) * parseFloat(getComputedStyle(box).lineHeight); box.scrollLeft = 0;
}
$("codeText").addEventListener("input", () => { const p = current(); if (p) { p.code = $("codeText").value; touch(p); } });
$("codeOpen").onclick = () => openCode();
$("codeCopy").onclick = async () => { try { await navigator.clipboard.writeText($("codeText").value); $("codeInfo").textContent = "Koodi kopioitu."; } catch (e) { $("codeInfo").textContent = "Kopiointi ei onnistunut: " + e.message; } $("codeInfo").classList.remove("bad"); };
function simulate() {
  const p = current(), code = p?.code?.trim();
  if (!code && !p?.parts.length) return toast("Lisää ensin osia.");
  if (!code && hasBoard(p)) return openCode("Projektissa ei ole vielä koodia. Pyydä Claudea kirjoittamaan se tai liitä se tähän.");
  sheet(null); stopWriting(); toast("");
  try { startSim(); $("codeDlg").close(); } catch (e) { openCode(e.message, e.line, true); }
}
$("simStart").onclick = $("codeRun").onclick = simulate;
$("simEdit").onclick = () => { const line = stopSim(); openCode("", line); };
onSimEnd(toast);

// ---- projects ----
function drawProjects() {
  $("projList").innerHTML = list().map(p => `<li><button data-p="${p.id}" aria-current="${p.id === store.current}"><b>${esc(p.name)}</b><small>${p.parts.length} osaa, ${p.wires.length} johtoa</small></button><button data-rm="${p.id}" aria-label="Poista ${esc(p.name)}">Poista</button></li>`).join("");
  $("rename").value = current()?.name || "";
}
// the user is in the middle of something that a new window or a reload would interrupt
const busy = () => isWriting() || isSimulating() || !!document.querySelector("dialog[open]") || /^(INPUT|TEXTAREA)$/.test(document.activeElement?.tagName);
$("proj").onclick = () => { drawVersion(); drawProjects(); $("projDlg").showModal(); };
$("projList").addEventListener("click", e => {
  const b = e.target.closest("button");
  if (b?.dataset.p) { setCurrent(b.dataset.p); save("open"); $("projDlg").close(); }
  if (b?.dataset.rm) {
    const p = store.projects[b.dataset.rm];
    if (!confirm(`Poistetaanko "${p.name}" kaikilta laitteilta? Tietokoneen kansioon tallennetut tiedostot ja koodi jäävät.`)) return;
    remove(p.id);
    if (!current()) createStarter();
    drawProjects();
  }
});
$("rename").addEventListener("change", () => { const p = current(), n = $("rename").value.trim(); if (p && n && n !== p.name) { p.name = n; touch(p); drawProjects(); } });
$("newForm").addEventListener("submit", e => { e.preventDefault(); const n = $("newName").value.trim(); if (!n) return; create(n); $("newName").value = ""; $("projDlg").close(); });

// ---- file and share ----
let toastTimer = null;
function toast(text) { $("toast").textContent = text; $("toast").hidden = !text; clearTimeout(toastTimer); toastTimer = setTimeout(() => { $("toast").hidden = true; }, 5000); }
$("export").onclick = () => { $("projDlg").close(); saveFile(); };
$("import").onclick = () => $("importFile").click();
$("importFile").addEventListener("change", async () => {
  const f = $("importFile").files[0];
  $("importFile").value = "";
  if (!f) return;
  $("projDlg").close();
  const when = t => new Date(t).toLocaleString("fi-FI", { dateStyle: "short", timeStyle: "short" });
  try {
    const r = importProjects(readFile(await f.text()), (mine, theirs) => confirm(`Projekti "${mine.name}" on jo tällä laitteella (muokattu ${when(mine.m)}). Korvataanko se tiedoston versiolla (muokattu ${when(theirs.m)})?`));
    toast([r.added && `${r.added} lisätty`, r.updated && `${r.updated} päivitetty`, r.same && `${r.same} ennallaan`, r.kept && `${r.kept} ohitettu`].filter(Boolean).join(", ") || "Tiedostossa ei ollut projekteja.");
  } catch (e) { toast(e.message); }
});
$("share").onclick = async () => { try { toast(await sharePlan(current())); } catch (e) { toast("Jakaminen ei onnistunut: " + e.message); } };

// ---- a plan written by an AI ----
let design = null;
const sameName = d => list().find(p => p.name.trim().toLowerCase() === d.name.toLowerCase());
function checkDesign() {
  const raw = $("designText").value.trim();
  let old = null, info = "", bad = false;
  design = null;
  if (raw) try {
    design = readDesign(raw); old = sameName(design);
    info = `${design.name}: ${design.parts.length} osaa, ${design.wires} johtoa${design.code ? " ja koodi" : ""}.` + (old ? ` Samanniminen projekti on jo olemassa. Päivitys korvaa sen osat, johdot${design.code ? ", kuvauksen ja koodin" : " ja kuvauksen"}. Osien paikat säilyvät.` : "");
  } catch (e) { info = e.message; bad = true; }
  $("designInfo").textContent = info; $("designInfo").classList.toggle("bad", bad);
  $("designNew").hidden = !design; $("designUpdate").hidden = !old;
  $("designNew").classList.toggle("main", !old);
}
let sent = false; // the plan came by itself, not by pasting
function openDesign(raw, own) {
  sent = own;
  $("designTitle").textContent = own ? "Claude lähetti suunnitelman" : "Liitä Clauden suunnitelma";
  $("designHelp").hidden = own; $("designPaste").parentElement.hidden = own;
  $("designText").value = raw; checkDesign(); $("projDlg").close(); $("designDlg").showModal();
}
function useDesign(into) {
  if (into) { if (into.id !== store.current) { setCurrent(into.id); save("open"); } }
  else {
    const starter = list().find(isStarter), taken = new Set(list().map(p => p.name));
    let name = design.name, n = 2;
    while (taken.has(name)) name = `${design.name} ${n++}`;
    create(name);
    if (starter) delete store.projects[starter.id];
  }
  const rest = () => JSON.stringify([current().goal, current().code]), before = rest();
  commit(p => build(p, design, autoColor)); // one step, so that undo takes the parts and wires back
  if (rest() !== before) touch(current());
  $("designDlg").close();
  select(null); fit();
  taken($("designText").value);
  toast(into ? "Projekti päivitetty." : "Projekti lisätty.");
}
$("designOpen").onclick = () => openDesign(waiting(), !!waiting());
$("designText").addEventListener("input", checkDesign);
$("designPaste").onclick = async () => { try { $("designText").value = await navigator.clipboard.readText(); checkDesign(); } catch (e) { $("designText").focus(); $("designInfo").textContent = "Selain ei antanut lukea leikepöytää. Paina tekstikenttää pitkään ja valitse Liitä."; } };
$("designGuide").onclick = async () => { try { await navigator.clipboard.writeText(DESIGN_MD); $("designInfo").textContent = "Ohje kopioitu. Liitä se tekoälylle ja kerro, millaisen laitteen haluat."; } catch (e) { $("designInfo").textContent = "Kopiointi ei onnistunut: " + e.message; } };
$("designNew").onclick = () => useDesign(null);
$("designUpdate").onclick = () => useDesign(sameName(design));
const arrived = raw => { if (busy()) return false; openDesign(raw, true); };
onDesign(arrived);
onInbox(raw => { if (raw !== null) return arrived(raw); if (sent && $("designDlg").open) $("designDlg").close(); });

// ---- the connection to an AI through the cloud ----
function drawLink() {
  const s = linkStatus(), on = s.state === "on";
  $("linkInfo").textContent = s.msg || { signedout: "Kirjaudu ensin Google-tilillä, niin voit yhdistää äpin Claudeen.", loading: "Yhdistetään", none: "Ei yhteyttä.", on: "Yhteys on päällä." }[s.state];
  $("linkOpen").textContent = on ? "Yhteys Claudeen on päällä" : "Yhdistä Claudeen";
  $("linkCopy").textContent = on ? "Kopioi yhteysteksti" : s.state === "signedout" ? "Kirjaudu" : "Yhdistä";
  $("linkCopy").disabled = s.state === "loading";
  $("linkWarn").hidden = $("linkOff").hidden = !on;
}
onLink(drawLink);
drawLink();
$("linkOpen").onclick = () => { $("projDlg").close(); $("linkDlg").showModal(); };
$("linkCopy").onclick = async () => {
  const state = linkStatus().state;
  if (state === "signedout") { $("linkDlg").close(); return $("syncDlg").showModal(); }
  if (state !== "on") return connect();
  try { await navigator.clipboard.writeText(linkText()); $("linkInfo").textContent = "Yhteysteksti kopioitu. Liitä se keskusteluun Clauden kanssa."; }
  catch (e) { $("linkInfo").textContent = "Kopiointi ei onnistunut: " + e.message; }
};
$("linkOff").onclick = () => { if (confirm("Katkaistaanko yhteys? Vanha yhteysteksti lakkaa toimimasta. Projektisi eivät muutu.")) disconnect(); };

// ---- folder and sync status ----
function drawFolder() {
  const s = folderStatus(), b = $("folder");
  b.hidden = s.state === "unsupported";
  b.dataset.state = s.state;
  b.textContent = { none: "Valitse tallennuskansio", ask: "Jatka kansioon tallennusta", ok: `Kansio ${s.name}${s.at ? ", " + clock(s.at) : ""}`, error: "Kansio ei toimi" }[s.state] || "";
  b.title = s.msg || (s.state === "ok" ? "Suunnitelmat tallentuvat tähän kansioon. Vaihda kansio napsauttamalla." : "");
  $("folderMsg").textContent = s.msg; $("folderMsg").hidden = !s.msg;
}
onFolder(drawFolder);
$("folder").onclick = () => folderStatus().state === "ask" ? resumeFolder() : chooseFolder();

function drawSync() {
  const s = syncStatus(), b = $("sync");
  b.dataset.state = s.state;
  b.textContent = { off: "Vain tällä laitteella", loading: "Yhdistetään", signedout: "Kirjaudu", syncing: "Synkronoidaan", ok: "Synkronoitu", error: "Synkronointi odottaa" }[s.state];
  b.title = s.msg || s.email;
  $("syncText").textContent = app ? "Tässä sovelluksessa ei ole vielä synkronointia. Projektit tallentuvat tälle laitteelle. Siirrä ne toiselle laitteelle tiedostona: avaa projektivalikko ja valitse Vie tiedostoon."
    : !configured ? "Synkronointia ei ole vielä otettu käyttöön. Lisää Firebase-asetukset tiedostoon js/config.js, niin puhelin ja tietokone näkevät samat projektit. Ohje on README.md-tiedostossa."
    : s.msg || (s.email ? `Kirjautunut: ${s.email}` : "Kirjaudu samalla Google-tilillä puhelimella ja tietokoneella.");
  $("signin").hidden = s.state !== "signedout"; $("signout").hidden = !s.email;
}
onSync(() => { drawSync(); linkTick(); });
$("sync").onclick = () => $("syncDlg").showModal();
$("signin").onclick = signIn;
$("signout").onclick = signOut;

document.querySelectorAll("dialog").forEach(d => d.addEventListener("click", e => { if (e.target === d) d.close(); }));

// ---- start ----
if (!current()) { const first = list()[0]; if (first) setCurrent(first.id); else createStarter(); }
drawPalette();
save("open");
render();
drawFolder(); drawSync();
initFolder(); initSync();
let width = innerWidth;
addEventListener("resize", () => { if (innerWidth !== width) { width = innerWidth; fit(); } });
// Android's back button: closes what is open; false = nothing to close
window.appBack = () => {
  const d = document.querySelector("dialog[open]");
  if (d) d.close(); else if (isSimulating()) stopSim(); else if (isWriting()) stopWriting(); else if (document.body.dataset.sheet) sheet(null); else if (sel.kind) select(null); else return false;
  return true;
};

// ---- newest version ----
// Opening the app always loads the newest files (sw.js). But a phone often keeps a closed app in memory and shows the old page again,
// so the app also looks for a new version whenever it comes back into view, and reloads itself. Everything is already saved then.
async function drawVersion() {
  const n = (window.caches ? await caches.keys().catch(() => []) : []).map(k => Number(k.match(/^kytkentapoyta-v(\d+)$/)?.[1] || 0));
  $("version").textContent = n.length ? `Versio ${Math.max(...n)}` : "";
}
if (!app && "serviceWorker" in navigator) {
  let back = false, stale = false;
  const refresh = () => { if (stale && !document.querySelector("dialog[open]") && (document.hidden || !busy())) location.reload(); };
  navigator.serviceWorker.addEventListener("controllerchange", () => { if (back) { stale = true; refresh(); } });
  navigator.serviceWorker.register("sw.js").then(reg => {
    document.addEventListener("visibilitychange", () => {
      refresh(); // a new version may have come while the user was writing
      if (document.hidden) return;
      back = true;
      reg?.update().catch(() => {}); // no connection: the saved version is fine
    });
  }).catch(() => {});
}

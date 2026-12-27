// write.js - writing what the device must do. While the text is open, tapping a part or a pin on the drawing
// adds its name to the text, and buttons add board pins, pin settings and common words.
import { current } from "./store.js";
import { defOf, pinOf } from "./parts.js";
import { infoOf, codeOf } from "./describe.js";
import { describe } from "./plan.js";
import { partNames, tag } from "./tags.js";
import { esc, setPicker, say } from "./editor.js";

const $ = id => document.getElementById(id);
const goal = $("goal"), box = $("compose"), chips = $("chips");

const WORDS = ["sytytä", "sammuta", "vilkuta", "käynnistä", "pysäytä", "käännä", "lue", "näytä", "soita", "kun", "jos", "muuten", "ja", "tai", "painetaan", "vapautetaan", "yli", "alle", "odota", "sekuntia", "toista"];
// what the button says, and the Arduino word that goes to the text
const SETTINGS = [["Lähtö", "OUTPUT"], ["Tulo", "INPUT"], ["Tulo ja ylösveto", "INPUT_PULLUP"], ["Päällä", "HIGH"], ["Pois", "LOW"], ["Teho 0–255", "PWM"], ["Lue jännite", "analogRead"], ["Kun nousee", "RISING"], ["Kun laskee", "FALLING"]];

let writing = false, tab = "words", drawn = "", opened = () => {};
export const isWriting = () => writing;
export const onWrite = f => { opened = f; };

function start() {
  if (writing) return;
  writing = true;
  document.body.classList.add("writing");
  setPicker(pick);
  opened();
  setTimeout(() => box.scrollIntoView({ block: "nearest" }), 200); // after the mouse button is up, or the text would move under it
}
export function stopWriting() {
  if (!writing) return;
  writing = false;
  goal.blur();
  document.body.classList.remove("writing");
  setPicker(null);
}

// ---- into the text ----
// A phone keyboard keeps the last word open and would write it again over the added name. Leaving the text for a moment closes the word.
let composing = false;
goal.addEventListener("compositionstart", () => { composing = true; });
goal.addEventListener("compositionend", () => { composing = false; });
function ready() {
  if (composing) { const at = goal.selectionEnd; goal.blur(); goal.focus({ preventScroll: true }); goal.setSelectionRange(at, at); composing = false; }
  goal.focus({ preventScroll: true });
}

// execCommand keeps the browser's own undo (Ctrl+Z) working, and it sends the input event that saves the text
function type(text) {
  if (document.execCommand("insertText", false, text)) return;
  goal.setRangeText(text, goal.selectionStart, goal.selectionEnd, "end");
  goal.dispatchEvent(new Event("input"));
}

function insert(text, isWord) {
  ready();
  const before = goal.value.slice(0, goal.selectionStart), after = goal.value.slice(goal.selectionEnd);
  if (isWord && /(^|[.!?]\s+|\n\s*)$/.test(before)) text = text[0].toUpperCase() + text.slice(1);
  const spaced = /^ /.test(after);
  type((before && !/[\s(]$/.test(before) ? " " : "") + text + (spaced || /^[.,!?)\n]/.test(after) ? "" : " "));
  if (spaced) goal.setSelectionRange(goal.selectionEnd + 1, goal.selectionEnd + 1);
}

// removes the selected text, or the last word or the whole name before the cursor
function erase() {
  ready();
  const a = goal.selectionStart, b = goal.selectionEnd;
  if (a === b) {
    const last = goal.value.slice(0, a).match(/(\[[^[\]\n]*\]|[^\s[\]]+|\n|[[\]])?[^\S\n]*$/)[0].length;
    if (!last) return;
    goal.setSelectionRange(a - last, a);
  }
  if (!document.execCommand("delete")) type("");
}

function pick(at) {
  const p = current(), x = p?.parts.find(q => q.id === at.p);
  if (!x) return;
  if (defOf(x).bus) return say("Jakokisko vain yhdistää johtoja, joten sitä ei lisätä tekstiin.");
  insert(tag(partNames(p).get(x.id), at.pin));
}

// ---- buttons ----
function pinChips(p) {
  const boards = p ? p.parts.filter(x => infoOf(x).fqbn) : [];
  if (!boards.length) return `<p class="muted">Lisää ensin kehityslevy, niin sen pinnit tulevat tähän.</p>`;
  const names = partNames(p), all = describe(p).parts;
  return boards.map(x => {
    const known = all.find(q => q.name === names.get(x.id)).pins;
    const pins = defOf(x).pins.filter(q => codeOf(x, q.label) !== undefined).sort((a, b) => a.label.localeCompare(b.label, "en", { numeric: true }));
    return (boards.length > 1 ? `<h3>${esc(names.get(x.id))}</h3>` : "") + pins.map(q => {
      const to = [...new Set(known.find(k => k.pin === q.id).connected_to.map(e => e.part))].join(", ");
      return `<button data-part-id="${x.id}" data-pin="${esc(q.id)}">${esc(pinOf(x, q.id).label)}${to ? `<small>${esc(to)}</small>` : ""}</button>`;
    }).join("");
  }).join("");
}

export function drawChips() {
  const html = tab === "pins" ? pinChips(current())
    : tab === "settings" ? SETTINGS.map(([fi, code]) => `<button data-word="${code}">${fi}<small>${code}</small></button>`).join("")
    : WORDS.map(w => `<button data-word="${w}" data-fi>${w}</button>`).join("") + `<button data-line>uusi rivi</button>`;
  if (html !== drawn) chips.innerHTML = drawn = html; // unchanged buttons stay as they are, also under a finger
}

box.addEventListener("click", e => {
  const b = e.target.closest("button");
  if (!b) return;
  if (b.dataset.tab) {
    tab = b.dataset.tab;
    box.querySelectorAll("[data-tab]").forEach(t => t.setAttribute("aria-pressed", t === b));
    drawChips(); chips.scrollLeft = 0;
  }
  else if (b.dataset.partId) pick({ p: b.dataset.partId, pin: b.dataset.pin });
  else if (b.dataset.word) insert(b.dataset.word, "fi" in b.dataset);
  else if ("line" in b.dataset) { ready(); type("\n"); }
  else if (b.id === "erase") erase();
  else if (b.id === "writeDone") stopWriting();
});

// pressing a button must not take the cursor away from the text
addEventListener("mousedown", e => { if (e.target.closest?.("#compose button, .writing #tools button")) e.preventDefault(); });
goal.addEventListener("focus", start);
goal.addEventListener("keydown", e => { if (e.key === "Escape") stopWriting(); });
document.addEventListener("focusin", e => { if (writing && !box.contains(e.target)) stopWriting(); });

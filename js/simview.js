// simview.js - the simulation on the screen: runs the program in real time, draws what the parts do, and moves the timeline.
import { Sim } from "./sim.js";
import { CONTROLS, ledColor, isStrip, ledCount } from "./circuit.js";
import { current, onChange } from "./store.js";
import { defOf } from "./parts.js";
import { esc, render, setPlay } from "./editor.js";

const $ = id => document.getElementById(id);
const SPAN = 20; // seconds that the timeline shows and remembers
const DARK = "#20262a";
let run = null, ended = () => {};
export const isSimulating = () => !!run;
export const onSimEnd = f => { ended = f; }; // f(text) when the simulation stops by itself

const wiring = p => JSON.stringify([p.parts, p.wires, p.code]);

// throws an error with .line when the code can not be run
export function startSim() {
  const p = current(), sim = new Sim(p, print);
  if (run) finish();
  const lines = p.code.trimEnd().split("\n");
  run = { p, sim, lines, wiring: wiring(p), playing: true, dead: false, clock: 0, last: performance.now(), speed: Number($("simSpeed").value), view: 0, segs: [], looks: [], text: "", hues: new Map(), draw: new Map(), warned: -1, mark: "", grips: new Map() };
  document.body.classList.add("simulating");
  $("simCode").innerHTML = lines.map(l => `<span>${esc(l) || " "}</span>`).join("");
  $("simOut").textContent = ""; $("simSerial").hidden = $("simSend").hidden = true;
  drawControls();
  setPlay(touchPart, sim.c.parts.some(o => o.x.type === "button") ? "Paina painiketta napauttamalla sitä." : "");
  mount();
  run.raf = requestAnimationFrame(frame);
}

function finish() {
  cancelAnimationFrame(run.raf);
  run = null;
  document.body.classList.remove("simulating");
  setPlay(null);
}
// returns the line where the program was
export function stopSim() { const line = run?.segs.at(-1)?.lo || 0; if (run) finish(); return line; }

onChange(() => {
  if (!run) return;
  if (current() !== run.p || wiring(run.p) !== run.wiring) { finish(); ended("Projekti muuttui, joten simulointi pysähtyi."); }
  else mount(); // the drawing was made again
});

// ---- time ----
function frame(now) {
  if (!run) return;
  run.raf = requestAnimationFrame(frame);
  const ms = Math.min(100, now - run.last), { sim } = run;
  run.last = now;
  if (!run.playing) return;
  run.clock += ms * 1000 * run.speed;
  try { if (!sim.advance(run.clock, 14)) run.clock = sim.t; } // a slow device: the simulated time goes slower
  catch (e) { run.playing = false; run.dead = true; sim.warnings.set("stop", e.message); }
  const t = run.view = sim.t / 1e6, show = sim.look(), text = JSON.stringify(show), [lo, hi] = sim.place(), old = run.segs.at(-1);
  if (text !== run.text) { run.text = text; run.looks.push({ t, show }); drawParts(show); }
  if (old && old.hi > old.lo && hi > lo && lo <= old.hi && hi >= old.lo) { old.lo = Math.min(lo, old.lo); old.hi = Math.max(hi, old.hi); } // a program that goes round without waiting
  else if (!old || old.lo !== lo || old.hi !== hi) run.segs.push({ t: old ? run.seen : 0, lo, hi });
  run.seen = t;
  for (const a of [run.segs, run.looks]) while (a.length > 1 && a[1].t < t - SPAN) a.shift();
  if (sim.warnings.size !== run.warned) { run.warned = sim.warnings.size; $("simWarn").innerHTML = [...sim.warnings].reverse().map(([k, s]) => `<li${k === "stop" ? ' class="bad"' : ""}>${esc(k === "stop" ? "Ohjelma pysähtyi. " + s : s)}</li>`).join(""); }
  if (sim.listens && $("simSend").hidden) $("simSerial").hidden = $("simSend").hidden = false;
  drawTime();
}
const at = (list, t) => list.findLast(q => q.t <= t) || list[0];

function toggle() {
  if (run.dead) return startSim();
  run.playing = !run.playing;
  if (run.playing && run.looks.length) drawParts(run.looks.at(-1).show);
  drawTime();
}
// the user looks back: the picture and the code line of that moment
function look(t) {
  run.playing = false; run.view = Math.min(t, run.sim.t / 1e6);
  if (run.looks.length) drawParts(at(run.looks, run.view).show);
  drawTime();
}

// ---- timeline ----
const seconds = t => t.toLocaleString("fi-FI", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const place = s => s.lo === s.hi ? run.lines[s.lo - 1]?.trim().replace(/\s*\/\/.*$/, "") || "" : `Rivit ${s.lo}–${s.hi}`;

function drawTime() {
  const slide = $("simSlide"), end = run.sim.t / 1e6, from = Math.max(0, end - SPAN), seg = at(run.segs, run.view);
  slide.min = from; slide.max = from + SPAN; slide.value = run.view;
  $("simPlay").setAttribute("aria-label", run.playing ? "Tauko" : "Jatka");
  $("simPlay").querySelector("path").setAttribute("d", run.playing ? "M8 5v14M16 5v14" : "M7 4.5v15l12-7.5z");
  $("simTime").textContent = seconds(run.view) + " s";
  if (seg) {
    const text = seg.lo === seg.hi ? `Rivi ${seg.lo}: ${place(seg)}` : place(seg);
    if ($("simLine").textContent !== text) $("simLine").textContent = text;
    slide.setAttribute("aria-valuetext", `${seconds(run.view)} s, ${text}`);
    drawCode(seg);
  }
  drawTrack(from, end);
}

function drawCode({ lo, hi }) {
  if (run.mark === lo + "-" + hi) return;
  run.mark = lo + "-" + hi;
  const box = $("simCode"), rows = box.children;
  box.querySelectorAll(".now, .around").forEach(e => { e.className = ""; });
  for (let i = lo; i <= hi; i++) if (rows[i - 1]) rows[i - 1].className = lo === hi ? "now" : "around";
  const r = rows[lo - 1];
  if (r && (r.offsetTop < box.scrollTop || r.offsetTop + r.offsetHeight > box.scrollTop + box.clientHeight)) box.scrollTop = r.offsetTop - box.clientHeight / 3;
}

const HUES = [186, 38, 268, 96, 338, 215, 14, 150];
const night = matchMedia("(prefers-color-scheme: dark)");
function drawTrack(from, end) {
  const c = $("simTrack"), dpr = devicePixelRatio || 1, w = c.clientWidth, h = c.clientHeight, g = c.getContext("2d"), css = getComputedStyle(c);
  if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); }
  g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, h);
  const x = t => 9 + (t - from) / SPAN * (w - 18), bar = h - 18, ink = css.color; // 9 = half of the slider's handle
  g.font = `12px ${css.fontFamily}`; g.textBaseline = "middle";
  run.segs.forEach((s, i) => {
    const a = Math.max(9, x(s.t)), b = x(run.segs[i + 1]?.t ?? end), key = s.lo + "-" + (s.hi > s.lo);
    if (b <= 9) return;
    if (!run.hues.has(key)) run.hues.set(key, HUES[run.hues.size % HUES.length]);
    g.fillStyle = `hsl(${run.hues.get(key)} ${night.matches ? "40% 27%" : "52% 82%"})`;
    g.fillRect(a, 0, Math.max(1, b - a - (b - a > 4 ? 1 : 0)), bar);
    if (b - a < 24) return;
    g.save(); g.beginPath(); g.rect(a, 0, b - a - 4, bar); g.clip();
    g.fillStyle = ink; g.fillText(s.lo === s.hi ? `${s.lo}  ${place(s)}` : place(s), a + 6, bar / 2 + 1);
    g.restore();
  });
  g.fillStyle = css.getPropertyValue("--soft"); g.strokeStyle = css.getPropertyValue("--line"); g.textAlign = "center";
  for (let t = Math.ceil(from / 5) * 5; t <= from + SPAN; t += 5) { g.fillRect(x(t), bar, 1, 4); g.fillText(`${t} s`, Math.min(w - 16, Math.max(12, x(t))), h - 6); }
  g.textAlign = "left";
}

$("simSlide").addEventListener("input", () => { if (run) look(Number($("simSlide").value)); });
$("simPlay").onclick = toggle;
$("simAgain").onclick = () => startSim();
$("simStop").onclick = stopSim;
$("simSpeed").onchange = () => { if (run) run.speed = Number($("simSpeed").value); };
addEventListener("keydown", e => {
  if (!run || document.querySelector("dialog[open]") || document.activeElement?.closest("input, select, button")) return;
  if (e.key === " ") { e.preventDefault(); toggle(); } else if (e.key === "Escape") stopSim();
});
addEventListener("resize", () => { if (run && !run.playing) drawTime(); });

// ---- what the user does to the parts ----
const live = id => run.sim.c.parts.find(o => o.x.id === id);
function press(id, down) {
  const o = live(id), { sim, grips } = run;
  if (down) { grips.set(id, { from: sim.t }); o.s.down = 1; sim.dirty = true; return; }
  const grip = grips.get(id);
  if (!grip) return;
  // even the quickest tap lasts long enough for the program to notice it
  sim.at(Math.max(sim.t, grip.from + 8e4), () => { if (grips.get(id) === grip) { grips.delete(id); o.s.down = 0; sim.dirty = true; } });
}
const pressable = x => x.type === "button" || x.type === "joystick";
function touchPart(x, what) {
  if (what !== "tap") { if (!pressable(x)) return false; press(x.id, what === "down"); return true; }
  const row = $("simCtl").querySelector(`[data-ctl="${x.id}"]`); // a tap on a sensor shows its slider
  if (row) { row.scrollIntoView({ block: "nearest", behavior: "smooth" }); row.querySelector("input, button")?.focus({ preventScroll: true }); }
}

function drawControls() {
  const { sim } = run, number = v => v.toLocaleString("fi-FI");
  $("simCtl").innerHTML = sim.c.parts.filter(o => CONTROLS[o.x.type] || pressable(o.x)).map(({ x, s }) => {
    const name = esc(sim.names.get(x.id));
    const rows = (CONTROLS[x.type] || []).map(([k, label, min, max, , unit]) => max === 1
      ? `<button data-k="${k}" aria-pressed="false">${label}</button>`
      : `<label>${label} <output>${number(s[k])} ${unit}</output><input type="range" data-k="${k}" data-unit="${unit}" min="${min}" max="${max}" value="${s[k]}"></label>`);
    return `<div data-ctl="${x.id}"${rows.length + pressable(x) === 1 && !rows[0]?.startsWith("<label") ? ' class="line"' : ""}><b>${name}</b>${rows.join("")}${pressable(x) ? `<button data-hold>Paina</button>` : ""}</div>`;
  }).join("");
}
const owner = e => e.target.closest("[data-ctl]")?.dataset.ctl;
$("simCtl").addEventListener("input", e => {
  const o = run && live(owner(e)), k = e.target.dataset.k;
  if (!o || !k) return;
  o.s[k] = Number(e.target.value); run.sim.dirty = true;
  e.target.parentNode.querySelector("output").textContent = `${o.s[k].toLocaleString("fi-FI")} ${e.target.dataset.unit}`;
  drawInfo(o);
});
$("simCtl").addEventListener("click", e => {
  const o = run && live(owner(e)), k = e.target.closest("button")?.dataset.k;
  if (!o || !k) return;
  o.s[k] = o.s[k] ? 0 : 1; run.sim.dirty = true;
  e.target.setAttribute("aria-pressed", !!o.s[k]); drawInfo(o);
});
for (const [type, down] of [["pointerdown", true], ["pointerup", false], ["pointercancel", false], ["keydown", true], ["keyup", false]]) $("simCtl").addEventListener(type, e => {
  if (!run || !e.target.closest("[data-hold]") || e.repeat || (e.key && e.key !== " " && e.key !== "Enter")) return;
  if (type === "pointerdown") e.target.setPointerCapture(e.pointerId);
  press(owner(e), down);
});
$("simCtl").addEventListener("contextmenu", e => { if (e.target.closest("[data-hold]")) e.preventDefault(); }); // a long press on a phone

// ---- Serial ----
function print(text) {
  const box = $("simOut"), end = box.scrollTop + box.clientHeight >= box.scrollHeight - 8;
  $("simSerial").hidden = false;
  const all = box.textContent + text.replace(/\r/g, "");
  box.textContent = all.length > 6000 ? all.slice(-4000) : all;
  if (end) box.scrollTop = box.scrollHeight;
}
$("simSend").addEventListener("submit", e => { e.preventDefault(); if (run) run.sim.obj.Serial.inn += $("simIn").value + "\n"; $("simIn").value = ""; });

// ---- what the parts show ----
const rgb = c => `rgb(${c.map(v => Math.round(255 * (Math.min(255, v) / 255) ** 0.55)).join(" ")})`; // the eye sees a dim light brighter than its number
const set = (e, o) => { for (const k in o) if (e.getAttribute(k) !== String(o[k])) e.setAttribute(k, o[k]); };
const lamp = (id, x, y, r) => `<radialGradient id="glow-${id}"><stop offset=".25" stop-opacity=".9"/><stop offset="1" stop-opacity="0"/></radialGradient><circle cx="${x}" cy="${y}" r="${r * 3.4}" fill="url(#glow-${id})"/><circle cx="${x}" cy="${y}" r="${r}" fill="${DARK}"/><circle cx="${x}" cy="${y}" r="${r}"/><circle cx="${x}" cy="${y}" r="${r * 0.5}" fill="#fff"/>`;
const light = (g, color, glow) => {
  const [halo, , bulb, core] = g.querySelectorAll("circle");
  g.querySelectorAll("stop").forEach(s => set(s, { "stop-color": color }));
  set(halo, { opacity: glow }); set(bulb, { fill: color, opacity: 0.22 + 0.78 * glow }); set(core, { opacity: glow * 0.85 });
};
const BOARD_LED = { uno: [112, 112], nano: [60, 108], esp32: [70, 130], d1mini: [65, 112] };

// what is drawn over a part, and the function that changes it: [svg, (group, value) => {}]
function face(x) {
  const d = defOf(x), id = x.id;
  if (d.board) { const [cx, cy] = BOARD_LED[x.type]; return [lamp(id, cx, cy, 5) + `<text x="${cx + 10}" y="${cy}" dominant-baseline="central" fill="#fff">L</text>`, (g, v) => light(g, "#ffd21f", v.board)]; }
  if (x.type === "led") return [lamp(id, 25, 22, 15), (g, v) => light(g, ledColor(x)[1], v.glow)];
  if (x.type === "rgbled") return [lamp(id, 45, 20, 14), (g, v) => { const top = Math.max(...v.rgb); light(g, top ? `rgb(${v.rgb.map(c => Math.round(c / top * 255)).join(" ")})` : "#888", top / 255); }];
  if (isStrip(x)) {
    const n = ledCount(x.value), row = Math.min(40, n), size = Math.min(10, d.w / row), rows = Math.ceil(n / row), top = -10 - rows * size, mid = d.h / 2;
    return [`<rect x="-3" y="${top - 3}" width="${row * size + 6}" height="${rows * size + 6}" rx="3" fill="#111517"/>` + Array.from({ length: n }, (_, i) => `<rect data-n="${i}" x="${(i % row * size + 0.5).toFixed(1)}" y="${(top + Math.floor(i / row) * size + 0.5).toFixed(1)}" width="${size - 1}" height="${size - 1}" rx="1"/>`).join("") + [75, 100, 125].map((cx, i) => `<circle data-n="${i}" cx="${cx}" cy="${mid}" r="7"/>`).join(""),
      (g, v) => g.querySelectorAll("[data-n]").forEach(e => { const c = v.colors[e.dataset.n]; set(e, { fill: c && c[0] + c[1] + c[2] > 0.5 ? rgb(c) : DARK }); })];
  }
  if (x.type === "button") return [`<circle cx="30" cy="21" r="11" fill="#8f4613"/><circle cx="30" cy="21" r="16" fill="none" stroke="var(--accent)" stroke-width="4"/>`, (g, v) => set(g, { opacity: v.down ? 1 : 0 })];
  if (x.type === "servo") return [`<rect x="49" y="34" width="62" height="12" fill="${d.color}"/><circle cx="84" cy="40" r="18" fill="#174a85"/><rect x="78" y="8" width="12" height="38" rx="6" fill="#f4f4f4"/>`, (g, v) => set(g.lastElementChild, { transform: `rotate(${v.angle - 90} 84 40)` })];
  if (x.type === "relay") return [`<circle cx="69" cy="32" r="6"/><text x="69" y="50" text-anchor="middle" fill="#fff"></text>`, (g, v) => { set(g.firstElementChild, { fill: v.on ? "#3ddc68" : DARK }); g.lastElementChild.textContent = v.on ? "vetää" : "lepää"; }];
  if (x.type === "dcmotor") return [`<circle cx="41" cy="26" r="15" fill="#6e777d"/><path class="spin" d="M41 13v26M28 26h26" stroke="#f4f4f4" stroke-width="4"/>`, (g, v) => { const s = g.lastElementChild.style, on = Math.abs(v.speed) > 0.05; s.animationName = on ? "spin" : "none"; s.animationDuration = `${on ? (0.5 / Math.abs(v.speed)).toFixed(2) : 1}s`; s.animationDirection = v.speed < 0 ? "reverse" : "normal"; }];
  if (x.type === "lcd") return [`<rect x="56" y="26" width="168" height="58" rx="3" stroke="#1d5232"/>` + [48, 70].map(y => `<text class="lcd" x="62" y="${y}" textLength="156" lengthAdjust="spacingAndGlyphs"></text>`).join(""), (g, v) => { const t = g.querySelectorAll("text"); set(g.firstElementChild, { fill: !v.on ? "#5b6b40" : v.light ? "#c6ee5a" : "#8fa651" }); t.forEach((e, i) => { const s = v.on ? (v.lines[i] || "").padEnd(16).slice(0, 16) : ""; if (e.textContent !== s) e.textContent = s; }); }];
  if (x.type === "buzzer") return [`<path d="M53 12a20 20 0 0 1 0 28M60 5a30 30 0 0 1 0 42M7 12a20 20 0 0 0 0 28M0 5a30 30 0 0 0 0 42" fill="none" stroke="var(--accent)" stroke-width="4" stroke-linecap="round"/>`, (g, v) => set(g, { opacity: v.hz ? 1 : 0 })];
  if (x.type === "pot") return [`<circle cx="40" cy="28" r="22" fill="#2b6cb0"/><path d="M40 28V11" stroke="#fff" stroke-width="4" stroke-linecap="round"/>`, null];
  return CONTROLS[x.type] ? ["", null] : null;
}

function mount() { // one layer above the parts and the wires
  const names = new Map([...document.querySelectorAll("#world [data-name]")].map(e => [e.dataset.name, e])), layer = document.createElementNS("http://www.w3.org/2000/svg", "g");
  layer.id = "simLayer"; run.draw.clear();
  layer.innerHTML = run.p.parts.map(x => face(x) && `<g transform="translate(${x.x} ${x.y})"><g data-face="${x.id}">${face(x)[0]}</g><text class="name info" x="${defOf(x).w / 2}" y="${Number(names.get(x.id)?.getAttribute("y")) < 0 ? -30 : defOf(x).h + 38}" text-anchor="middle"></text></g>`).filter(Boolean).join("");
  document.getElementById("world").insertBefore(layer, names.values().next().value || null);
  for (const x of run.p.parts) { const g = layer.querySelector(`[data-face="${x.id}"]`); if (g) run.draw.set(x.id, { g, info: g.nextElementSibling, change: face(x)[1] }); }
  run.sim.c.parts.forEach(drawInfo);
  if (run.looks.length) drawParts(at(run.looks, run.view).show);
}

function drawParts(show) {
  for (const [id, v] of Object.entries(show)) {
    const d = run.draw.get(id);
    d?.change?.(d.g, v);
    if (d && (v.angle !== undefined || v.hz !== undefined)) d.info.textContent = v.hz ? `${v.hz} Hz` : v.angle !== undefined ? `${Math.round(v.angle)}°` : "";
  }
}
// the value that the user has set, beside the part
function drawInfo(o) {
  const d = run.draw.get(o.x.id), list = CONTROLS[o.x.type];
  if (!d || !list) return;
  if (o.x.type === "pot") set(d.g.lastElementChild, { transform: `rotate(${(o.s.turn - 50) * 2.7} 40 28)` });
  d.info.textContent = list.map(([k, label, , max, , unit]) => max === 1 ? (o.s[k] ? "liikettä" : "ei liikettä") : `${o.s[k].toLocaleString("fi-FI")} ${unit}`).join(", ");
}

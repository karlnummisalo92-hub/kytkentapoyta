// simview.js - the simulation on the screen: runs the program in real time, draws what the parts do, and moves the timeline.
import { Sim } from "./sim.js";
import { CONTROLS, PRESS, ledColor, isStrip, isSwitch, countOf } from "./circuit.js";
import { current, onChange } from "./store.js";
import { defOf, KEYS, DIGITS, digit, discAt } from "./parts.js";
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
  const lines = (p.code || "").trimEnd().split("\n");
  run = { p, sim, lines, wiring: wiring(p), playing: true, dead: false, clock: 0, last: performance.now(), speed: Number($("simSpeed").value), view: 0, segs: [], looks: [], text: "", hues: new Map(), draw: new Map(), warned: -1, mark: "", grips: new Map() };
  document.body.classList.add("simulating");
  $("simCode").innerHTML = lines.map(l => `<span>${esc(l) || " "}</span>`).join("");
  $("simCode").hidden = $("simEdit").parentNode.hidden = !sim.c.board; // a circuit without a board has no code
  $("simOut").textContent = ""; $("simSerial").hidden = $("simSend").hidden = true;
  drawControls();
  setPlay(touchPart, sim.c.parts.some(o => ["button", "ky004"].includes(o.x.type) || KEYS[o.x.type]?.[0].length > 1) ? "Paina painiketta napauttamalla sitä." : "");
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
const place = s => !run.sim.c.board ? "Kytkentä ilman Arduinoa" : s.lo === s.hi ? run.lines[s.lo - 1]?.trim().replace(/\s*\/\/.*$/, "") || "" : `Rivit ${s.lo}–${s.hi}`;

function drawTime() {
  const slide = $("simSlide"), end = run.sim.t / 1e6, from = Math.max(0, end - SPAN), seg = at(run.segs, run.view);
  slide.min = from; slide.max = from + SPAN; slide.value = run.view;
  $("simPlay").setAttribute("aria-label", run.playing ? "Tauko" : "Jatka");
  $("simPlay").querySelector("path").setAttribute("d", run.playing ? "M8 5v14M16 5v14" : "M7 4.5v15l12-7.5z");
  $("simTime").textContent = seconds(run.view) + " s";
  if (seg) {
    const text = seg.lo === seg.hi && seg.lo ? `Rivi ${seg.lo}: ${place(seg)}` : place(seg);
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
    g.fillStyle = ink; g.fillText(s.lo === s.hi && s.lo ? `${s.lo}  ${place(s)}` : place(s), a + 6, bar / 2 + 1);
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
function press(id, down, key) {
  const o = live(id), { sim, grips } = run;
  if (down) { grips.set(id, { from: sim.t }); return sim.hold(o, key); }
  const grip = grips.get(id);
  if (!grip) return;
  // even the quickest tap lasts long enough for the program to notice it
  sim.at(Math.max(sim.t, grip.from + 8e4), () => { if (grips.get(id) === grip) { grips.delete(id); sim.release(o); } });
}
const pressable = x => x.type in PRESS;
function flip(o, k) {
  o.s[k] = o.s[k] ? 0 : 1; run.sim.dirty = true;
  $("simCtl").querySelector(`[data-ctl="${o.x.id}"] [data-k="${k}"]`)?.setAttribute("aria-pressed", !!o.s[k]);
  drawInfo(o);
}
function touchPart(x, what, at) {
  if (what === "up") { press(x.id, false); return true; }
  if (what === "down") {
    const key = at && KEYS[x.type]?.find(([, kx, ky, w, h]) => at.x >= kx - 2 && at.y >= ky - 2 && at.x <= kx + w + 2 && at.y <= ky + h + 2)?.[0];
    if (!pressable(x) && !key) return false;
    press(x.id, true, key);
    return true;
  }
  if (isSwitch(x)) return flip(live(x.id), CONTROLS[x.type][0][0]);
  const row = $("simCtl").querySelector(`[data-ctl="${x.id}"]`); // a tap on a sensor shows its slider
  if (row) { row.scrollIntoView({ block: "nearest", behavior: "smooth" }); row.querySelector("input, button")?.focus({ preventScroll: true }); }
}

function drawControls() {
  const { sim } = run, number = v => v.toLocaleString("fi-FI");
  $("simCtl").innerHTML = sim.c.parts.filter(o => CONTROLS[o.x.type] || KEYS[o.x.type] || pressable(o.x)).map(({ x, s }) => {
    const name = esc(sim.names.get(x.id));
    const rows = (CONTROLS[x.type] || []).map(([k, label, min, max, , unit]) => max === 1
      ? `<button data-k="${k}" aria-pressed="false">${label}</button>`
      : `<label>${label} <output>${number(s[k])} ${unit}</output><input type="range" data-k="${k}" data-unit="${unit}" min="${min}" max="${max}" value="${s[k]}"></label>`);
    return `<div data-ctl="${x.id}"${rows.length + pressable(x) === 1 && !KEYS[x.type] && !rows[0]?.startsWith("<label") ? ' class="line"' : ""}><b>${name}</b>${rows.join("")}${pressable(x) ? `<button data-hold>${PRESS[x.type]}</button>` : ""}${KEYS[x.type] ? `<div class="keys"${KEYS[x.type].length !== 16 ? ` style="--cols:${KEYS[x.type].length === 17 ? 5 : KEYS[x.type].length}"` : ""}>${KEYS[x.type].map(([k]) => `<button data-hold data-key="${k}">${k}</button>`).join("")}</div>` : ""}</div>`;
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
  flip(o, k);
});
for (const [type, down] of [["pointerdown", true], ["pointerup", false], ["pointercancel", false], ["keydown", true], ["keyup", false]]) $("simCtl").addEventListener(type, e => {
  if (!run || !e.target.closest("[data-hold]") || e.repeat || (e.key && e.key !== " " && e.key !== "Enter")) return;
  if (type === "pointerdown") e.target.setPointerCapture(e.pointerId);
  press(owner(e), down, e.target.closest("[data-hold]").dataset.key);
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
const BOARD_LED = { uno: [112, 112], nano: [60, 108], nanoterm: [110, 108], esp32: [70, 130], esp32term: [110, 130], d1mini: [65, 112] };

const pixels = (g, v) => g.querySelectorAll("[data-n]").forEach(e => { const c = v.colors[e.dataset.n]; set(e, { fill: c && c[0] + c[1] + c[2] > 0.5 ? rgb(c) : DARK }); });
const all = (g, colors) => g.querySelectorAll("[data-n]").forEach((e, i) => set(e, { fill: colors[i] || DARK }));
const lines = (type, color) => [DIGITS[type].map(d => digit(...d).map(p => `<path data-n d="${p}" stroke-width="4" stroke-linecap="round"/>`).join("")).join(""), (g, bytes) => g.querySelectorAll("[data-n]").forEach((e, i) => set(e, { stroke: (bytes[i >> 3] || 0) >> (i & 7) & 1 ? color : "#1d2226" }))];
const mixed = on => [0, 1, 2].map(i => Math.round(on.reduce((s, [c, k]) => s + c[i] * k, 0) / Math.max(1, on.reduce((s, q) => s + q[1], 0))));
const SEG_COLORS = [[/vihre|green/i, "#2fd65a"], [/sini|blue/i, "#3d7bff"], [/valko|white/i, "#ffffff"], [/kelta|yellow/i, "#ffd21f"]];
const LAMPS = { rgb5050: [55, 38, 14], ky009: [42, 50, 12], ky016: [42, 50, 19], ky011: [28, 40, 18], ky029: [28, 40, 12], ky034: [40, 40, 18], ky005: [29, 40, 11, "#b04dff"], ky008: [8, 40, 7, "#ff2a1f"], ky027: [54, 62, 15, "#ff3b30"], irtx: [50, 18, 12, "#b04dff"] };
const KNOB = { pot: "40 28", trimmer: "40 28", pwmmotor: "80 45", servotester: "90 80" }; // the centre of each knob

// what is drawn over a part, and the function that changes it: [svg, (group, value) => {}]
function face(x) {
  const d = defOf(x), id = x.id;
  if (d.board) { if (!BOARD_LED[x.type]) return null; const [cx, cy] = BOARD_LED[x.type]; return [lamp(id, cx, cy, 5) + `<text x="${cx + 10}" y="${cy}" dominant-baseline="central" fill="#fff">L</text>`, (g, v) => light(g, "#ffd21f", v.board)]; }
  if (x.type === "seg1" || x.type === "seg4") {
    const color = SEG_COLORS.find(c => c[0].test(x.value))?.[1] || "#ff4a3d";
    return [DIGITS[x.type].map(q => digit(...q).map(p => `<path data-n d="${p}" stroke-width="4" stroke-linecap="round"/>`).join("")).join(""), (g, v) => g.querySelectorAll("[data-n]").forEach((e, i) => set(e, { stroke: v.glow[i] > 0.04 ? color : "#3a4046", opacity: v.glow[i] > 0.04 ? 0.4 + 0.6 * v.glow[i] : 1 }))];
  }
  if (x.type === "matrix8") return [Array.from({ length: 64 }, (_, i) => `<circle data-n cx="${30 + i % 8 * 20}" cy="${60 + (i >> 3) * 20}" r="7.5"/>`).join(""), (g, v) => g.querySelectorAll("[data-n]").forEach((e, i) => set(e, { fill: v.glow[i] > 0.04 ? "#ff4a3d" : "#4a5156", opacity: v.glow[i] > 0.04 ? 0.4 + 0.6 * v.glow[i] : 1 }))];
  if (LAMPS[x.type]) { const [cx, cy, r, color] = LAMPS[x.type]; return [lamp(id, cx, cy, r), (g, v) => { if (!v.rgb) return light(g, v.phase === undefined ? color : `hsl(${v.phase * 51} 95% 58%)`, v.glow); const top = Math.max(...v.rgb); light(g, top ? `rgb(${v.rgb.map(c => Math.round(c / top * 255)).join(" ")})` : "#888", top / 255); }]; }
  if (x.type === "uln2003") return [[0, 1, 2, 3].map(i => `<circle data-n cx="${76 + i * 16}" cy="44" r="6"/>`).join(""), (g, v) => all(g, v.on.map(k => k ? "#ff3b30" : ""))];
  if (x.type === "stepper28") return [`<g><circle cx="104" cy="65" r="17" fill="#c9a24b"/><path d="M104 65V40" stroke="#174a85" stroke-width="6" stroke-linecap="round"/></g>`, (g, v) => set(g.lastElementChild, { transform: `rotate(${v.angle} 104 65)` })];
  if (x.type === "mb102") return [`<circle cx="96" cy="92" r="8"/>`, (g, v) => set(g.firstElementChild, { fill: v.on ? "#3ddc68" : DARK })];
  if (x.type === "rc522") return [`<rect x="48" y="20" width="104" height="72" rx="8" fill="#f4f4f4" stroke="var(--accent)" stroke-width="4"/><text x="100" y="58" text-anchor="middle" fill="#23272b"></text>`, (g, v) => { set(g, { opacity: v.key === null ? 0 : 0.92 }); if (v.key) g.lastElementChild.textContent = v.key; }];
  if (x.type === "ky006" || x.type === "ky012") return [`<path d="M77 26a20 20 0 0 1 0 28M84 18a30 30 0 0 1 0 44M7 26a20 20 0 0 0 0 28M0 18a30 30 0 0 0 0 44" fill="none" stroke="var(--accent)" stroke-width="4" stroke-linecap="round"/>`, (g, v) => set(g, { opacity: v.hz ? 1 : 0 })];
  if (["ky002", "ky004", "ky031", "ky036"].includes(x.type)) return [`<rect x="2" y="2" width="${d.w - 36}" height="${d.h - 4}" rx="8" fill="none" stroke="var(--accent)" stroke-width="4"/>`, (g, v) => set(g, { opacity: v.down ? 1 : 0 })];
  if (x.type === "led") return [lamp(id, 25, 22, 15), (g, v) => light(g, ledColor(x)[1], v.glow)];
  if (x.type === "rgbled") return [lamp(id, 45, 20, 14), (g, v) => { const top = Math.max(...v.rgb); light(g, top ? `rgb(${v.rgb.map(c => Math.round(c / top * 255)).join(" ")})` : "#888", top / 255); }];
  if (x.type === "ws2812panel" || x.type === "ws2812disc") { // the LEDs are where they are on the real part
    const at = x.type === "ws2812disc" ? discAt : Array.from({ length: 256 }, (_, i) => { const c = i >> 3, r = i & 7; return [38.5 + c * 10, 54 + (c % 2 ? 7 - r : r) * 10]; }), w = x.type === "ws2812disc" ? 18 : 8;
    return [at.map(([cx, cy], i) => `<rect data-n="${i}" x="${cx - w / 2}" y="${cy - w / 2}" width="${w}" height="${w}" rx="2"/>`).join(""), pixels];
  }
  if (isStrip(x)) {
    const n = countOf(x), row = Math.min(40, n), size = Math.min(10, d.w / row), rows = Math.ceil(n / row), top = -10 - rows * size, mid = d.h / 2;
    return [`<rect x="-3" y="${top - 3}" width="${row * size + 6}" height="${rows * size + 6}" rx="3" fill="#111517"/>` + Array.from({ length: n }, (_, i) => `<rect data-n="${i}" x="${(i % row * size + 0.5).toFixed(1)}" y="${(top + Math.floor(i / row) * size + 0.5).toFixed(1)}" width="${size - 1}" height="${size - 1}" rx="1"/>`).join("") + [75, 100, 125].map((cx, i) => `<circle data-n="${i}" cx="${cx}" cy="${mid}" r="7"/>`).join(""), pixels];
  }
  if (x.type === "button") return [`<circle cx="30" cy="21" r="11" fill="#8f4613"/><circle cx="30" cy="21" r="16" fill="none" stroke="var(--accent)" stroke-width="4"/>`, (g, v) => set(g, { opacity: v.down ? 1 : 0 })];
  if (x.type === "ledwired") return [lamp(id, 40, 18, 9), (g, v) => light(g, ledColor(x)[1], v.glow)];
  if (x.type === "streetlamp") return [lamp(id, 59, 14, 7), (g, v) => light(g, "#ffd98a", v.glow)];
  if (x.type === "ledflash") return [lamp(id, 25, 22, 15), (g, v) => light(g, v.phase ? "#2b7fff" : "#ff3b30", v.glow)];
  if (x.type === "rgbslow") return [lamp(id, 40, 20, 15), (g, v) => light(g, `hsl(${v.phase * 15} 95% 58%)`, v.glow)];
  if (x.type === "filament") return [lamp(id, 70, 17, 8) + `<rect data-n x="24" y="10" width="92" height="14" rx="7"/>`, (g, v) => { light(g, "#ffb84d", v.glow); set(g.lastElementChild, { fill: v.glow ? "#fff0c9" : "#f0b33c", opacity: v.glow || 1 }); }];
  if (x.type === "strip12") return [[44, 72, 100, 128].map(cx => `<rect data-n x="${cx}" y="25" width="20" height="20" rx="2"/>`).join(""), (g, v) => all(g, [0, 1, 2, 3].map(() => v.glow ? `rgb(${mixed([[[255, 206, 110], v.glow], [[60, 60, 60], 1 - v.glow]]).join(" ")})` : DARK))];
  if (x.type === "cctstrip") return [[44, 72, 100, 128].map(cx => `<rect data-n x="${cx}" y="30" width="20" height="20" rx="2"/>`).join(""), (g, v) => all(g, [0, 1, 0, 1].map(k => v.on[k] ? `rgb(${mixed([[k ? [214, 232, 255] : [255, 196, 92], v.on[k]], [[60, 60, 60], 1 - v.on[k]]]).join(" ")})` : DARK))];
  if (x.type === "trafficlight" || x.type === "railsignal") {
    const [cx, ys, r, colors] = x.type === "railsignal" ? [45, [20, 48], 9, ["#2fd65a", "#ff3b30"]] : [50, [22, 50, 78], 10, ["#ff3b30", "#ffd21f", "#2fd65a"]];
    return [ys.map((y, i) => `<g>${lamp(id + i, cx, y, r)}</g>`).join(""), (g, v) => [...g.children].forEach((e, i) => light(e, colors[i], v.on[i]))];
  }
  if (x.type === "tm1637" || x.type === "tm1637x6") {
    const [art, draw] = lines(x.type, "#ff4a3d"), dots = x.type === "tm1637"; // four digits: the point of the second digit is the colon
    return [art + (dots ? `<circle cx="76" cy="34" r="3"/><circle cx="76" cy="48" r="3"/>` : ""), (g, v) => { draw(g, dots ? v.segs.map(b => b & 127) : v.segs); g.querySelectorAll("circle").forEach(e => set(e, { fill: v.segs[1] & 128 ? "#ff4a3d" : "#1d2226" })); }];
  }
  if (x.type === "max7219") { const [art, draw] = lines(x.type, "#ff4a3d"), turn = b => b & 128 | [6, 5, 4, 3, 2, 1, 0].reduce((s, k, i) => s | (b >> k & 1) << i, 0); return [art, (g, v) => draw(g, (v.chips[0] || []).map(turn).reverse())]; } // digit 0 is on the right
  if (x.type === "max7219matrix") return [Array.from({ length: 256 }, (_, i) => `<circle data-n cx="${55 + i % 32 * 10}" cy="${25 + (i >> 5) * 10}" r="3.6"/>`).join(""), (g, v) => all(g, Array.from({ length: 256 }, (_, i) => (v.chips[3 - (i % 32 >> 3)]?.[i >> 5] || 0) >> 7 - i % 8 & 1 ? "#ff4a3d" : ""))];
  if (x.type === "voltmeter") return [`<rect x="20" y="8" width="80" height="34" rx="3" fill="#0d1117"/><text x="60" y="25" text-anchor="middle" dominant-baseline="central" style="fill:#ffe14d;font-size:22px"></text>`, (g, v) => { g.lastElementChild.textContent = v.text; }];
  if (x.type === "lm2596d") return [`<rect x="82" y="24" width="66" height="34" rx="3" fill="#0d1117"/><text x="115" y="41" text-anchor="middle" dominant-baseline="central" style="fill:#ff4a3d;font-size:22px"></text>`, (g, v) => { g.lastElementChild.textContent = v.volts ? v.volts.toFixed(1) : ""; }];
  if (x.type === "vameter") return [`<rect x="72" y="12" width="104" height="76" rx="3" fill="#0a0c0e"/>` + [["#4d8dff", 34], ["#3ddc68", 66]].map(([c, y]) => `<text x="124" y="${y}" text-anchor="middle" dominant-baseline="central" style="fill:${c};font-size:26px"></text>`).join(""), (g, v) => { const t = g.querySelectorAll("text"); t[0].textContent = v.text; t[1].textContent = v.amps; }];
  if (/^nema/.test(x.type)) return [`<circle cx="60" cy="50" r="22" fill="#4a5156"/><g><path d="M60 50V31" stroke="#ffd21f" stroke-width="5" stroke-linecap="round"/><circle cx="60" cy="50" r="8" fill="#dfe4e6"/></g>`, (g, v) => set(g.lastElementChild, { transform: `rotate(${v.angle} 60 50)` })];
  if (x.type === "pump") return [`<path class="spin" d="M45 60v28M31 74h28" stroke="#f4f4f4" stroke-width="4"/>`, (g, v) => { g.firstElementChild.style.animationName = v.on ? "spin" : "none"; }];
  if (x.type === "subpump") return [`<path class="spin" d="M65 42v26M52 55h26" stroke="#f4f4f4" stroke-width="4"/>`, (g, v) => { g.firstElementChild.style.animationName = v.on ? "spin" : "none"; }];
  if (x.type === "mist") return [`<path d="M118 32q-10-10 0-20t0-20M130 28q-10-10 0-20t0-20M142 32q-10-10 0-20t0-20" fill="none" stroke="var(--accent)" stroke-width="4" stroke-linecap="round"/>`, (g, v) => set(g, { opacity: v.on ? 1 : 0 })];
  if (x.type === "magnet") return [`<circle cx="56" cy="50" r="40" fill="none" stroke="var(--accent)" stroke-width="5"/>`, (g, v) => set(g, { opacity: v.on ? 1 : 0 })];
  if (x.type === "rfrelay") return [`<circle cx="40" cy="98" r="8"/>`, (g, v) => set(g.firstElementChild, { fill: v.on ? "#ff3b30" : DARK })];
  if (x.type === "latch") return [`<rect x="34" y="48" width="32" height="24" rx="3" fill="#c9cfcc" stroke="var(--accent)" stroke-width="4"/>`, (g, v) => set(g, { opacity: v.on ? 1 : 0 })];
  if (x.type === "rocker") return [`<rect x="36" y="18" width="40" height="32" rx="3" fill="var(--accent)" opacity=".55"/>`, (g, v) => set(g.firstElementChild, { y: v.on ? 50 : 18 })];
  if (x.type === "ttp223") return [`<circle cx="45" cy="34" r="29" fill="none" stroke="var(--accent)" stroke-width="5"/>`, (g, v) => set(g, { opacity: v.down ? 1 : 0 })];
  if (KEYS[x.type]) return KEYS[x.type][0].length === 1 ? [`<circle cx="${x.type === "irrx" ? 50 : 40}" cy="${x.type === "ir1838" ? 24 : x.type === "irrx" ? 26 : 28}" r="16" fill="none" stroke="var(--accent)" stroke-width="4"/>`, (g, v) => set(g, { opacity: v.key === null ? 0 : 1 })] : [KEYS[x.type].map(([k, kx, ky, w, h]) => `<rect data-n="${k}" x="${kx}" y="${ky}" width="${w}" height="${h}" rx="5" fill="none" stroke="var(--accent)" stroke-width="4"/>`).join(""), (g, v) => g.querySelectorAll("[data-n]").forEach(e => set(e, { opacity: e.dataset.n === v.key ? 1 : 0 }))];
  if (x.type === "slidepot") return [`<rect x="112" y="16" width="28" height="48" fill="${d.color}"/><rect x="44" y="24" width="164" height="32" fill="#c4cacd"/><rect x="52" y="37" width="148" height="6" rx="3" fill="#23272b"/><rect x="114" y="18" width="24" height="44" rx="3" fill="#ffd21f"/>`, null];
  if (x.type === "pwmmotor") return [`<circle cx="80" cy="45" r="26" fill="#23272b"/><path d="M80 45V26" stroke="#fff" stroke-width="4" stroke-linecap="round"/>`, null];
  if (x.type === "servo") return [`<rect x="49" y="34" width="62" height="12" fill="${d.color}"/><circle cx="84" cy="40" r="18" fill="#174a85"/><rect x="78" y="8" width="12" height="38" rx="6" fill="#f4f4f4"/>`, (g, v) => set(g.lastElementChild, { transform: `rotate(${v.angle - 90} 84 40)` })];
  if (x.type === "relay") return [`<circle cx="69" cy="32" r="6"/><text x="69" y="50" text-anchor="middle" fill="#fff"></text>`, (g, v) => { set(g.firstElementChild, { fill: v.on ? "#3ddc68" : DARK }); g.lastElementChild.textContent = v.on ? "vetää" : "lepää"; }];
  if (x.type === "servotester") return [`<circle cx="90" cy="80" r="34" fill="#23272b"/><circle cx="90" cy="80" r="20" fill="#ffd21f"/><path d="M90 80V50" stroke="#fff" stroke-width="4" stroke-linecap="round"/>`, null];
  if (x.type === "dcmotor" || x.type === "ttmotor") return [x.type === "ttmotor" ? `<path class="spin" d="M58 27v56M30 55h56" stroke="#23272b" stroke-width="6"/>` : `<circle cx="41" cy="26" r="15" fill="#6e777d"/><path class="spin" d="M41 13v26M28 26h26" stroke="#f4f4f4" stroke-width="4"/>`, (g, v) => { const s = g.lastElementChild.style, on = Math.abs(v.speed) > 0.05; s.animationName = on ? "spin" : "none"; s.animationDuration = `${on ? (0.5 / Math.abs(v.speed)).toFixed(2) : 1}s`; s.animationDirection = v.speed < 0 ? "reverse" : "normal"; }];
  if (x.type === "lcd2004") return [`<rect x="56" y="22" width="228" height="106" rx="3" stroke="#142c6b"/>` + [40, 64, 88, 112].map(y => `<text class="lcd" x="62" y="${y}" textLength="216" lengthAdjust="spacingAndGlyphs" style="fill:#fff"></text>`).join(""), (g, v) => { set(g.firstElementChild, { fill: !v.on ? "#1a2a55" : v.light ? "#2456d6" : "#1b3a8c" }); g.querySelectorAll("text").forEach((e, i) => { const s = v.on ? (v.lines[i] || "").padEnd(20).slice(0, 20) : ""; if (e.textContent !== s) e.textContent = s; }); }];
  if (x.type === "lcd1602") return [`<rect x="56" y="60" width="268" height="70" rx="3" stroke="#142c6b"/>` + [84, 112].map(y => `<text class="lcd" x="64" y="${y}" textLength="252" lengthAdjust="spacingAndGlyphs" style="fill:#fff"></text>`).join(""), (g, v) => { set(g.firstElementChild, { fill: v.light ? "#2456d6" : "#16306e" }); g.querySelectorAll("text").forEach((e, i) => { const s = v.on ? (v.lines[i] || "").padEnd(16).slice(0, 16) : ""; if (e.textContent !== s) e.textContent = s; }); }];
  if (x.type === "lcd") return [`<rect x="56" y="26" width="168" height="58" rx="3" stroke="#1d5232"/>` + [48, 70].map(y => `<text class="lcd" x="62" y="${y}" textLength="156" lengthAdjust="spacingAndGlyphs"></text>`).join(""), (g, v) => { const t = g.querySelectorAll("text"); set(g.firstElementChild, { fill: !v.on ? "#5b6b40" : v.light ? "#c6ee5a" : "#8fa651" }); t.forEach((e, i) => { const s = v.on ? (v.lines[i] || "").padEnd(16).slice(0, 16) : ""; if (e.textContent !== s) e.textContent = s; }); }];
  if (x.type === "buzzer") return [`<path d="M53 12a20 20 0 0 1 0 28M60 5a30 30 0 0 1 0 42M7 12a20 20 0 0 0 0 28M0 5a30 30 0 0 0 0 42" fill="none" stroke="var(--accent)" stroke-width="4" stroke-linecap="round"/>`, (g, v) => set(g, { opacity: v.hz ? 1 : 0 })];
  if (x.type === "trimmer") return [`<circle cx="40" cy="28" r="17" fill="#f4f4f4"/><path d="M40 40V16" stroke="#23272b" stroke-width="5" stroke-linecap="round"/><path d="M40 28V13" stroke="#c8332b" stroke-width="5" stroke-linecap="round"/>`, null];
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
    if (d && (v.angle !== undefined || v.hz !== undefined)) d.info.textContent = v.hz ? `${v.hz} Hz` : v.angle !== undefined ? `${Math.round(v.angle).toLocaleString("fi-FI")}°` : "";
    else if (d && v.volts !== undefined && !d.change) d.info.textContent = `${v.volts.toLocaleString("fi-FI", { maximumFractionDigits: 1 })} V`;
  }
}
// the value that the user has set, beside the part
function drawInfo(o) {
  const d = run.draw.get(o.x.id), list = CONTROLS[o.x.type];
  if (!d || !list) return;
  if (KNOB[o.x.type]) set(d.g.lastElementChild, { transform: `rotate(${(o.s.turn - 50) * 2.7} ${KNOB[o.x.type]})` });
  if (o.x.type === "slidepot") set(d.g.lastElementChild, { x: 52 + o.s.turn / 100 * 124 });
  d.info.textContent = list.map(([k, , , max, , unit, off]) => max === 1 ? (o.s[k] ? unit : off) : `${o.s[k].toLocaleString("fi-FI")} ${unit}`).join(", ");
}

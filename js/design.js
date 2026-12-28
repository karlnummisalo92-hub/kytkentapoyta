// design.js - a plan that an AI model wrote as text: reads it, checks it and places its parts.
// The text format is explained to the AI in DESIGN_MD at the end of this file.
import { LIBRARY, RESISTORS, TRANSISTORS, defOf, pinOf, pinKind } from "./parts.js";
import { infoOf, meaningOf } from "./describe.js";
import { flat, partNames } from "./tags.js";
import { newId } from "./store.js";
import { SOURCES, isStrip } from "./circuit.js";

const FORMAT = "kytkentapoyta-design";
const text = (v, max) => typeof v === "string" || typeof v === "number" ? String(v).trim().slice(0, max) : "";

// ---- reading ----
function parse(raw) {
  const s = raw.slice(raw.indexOf("{"), raw.lastIndexOf("}") + 1); // the text around it does not matter
  // some programs change quotation marks and spaces when text is copied
  for (const t of [s, s.replace(/[\u201c\u201d\u201e]/g, '"').replace(/\u00a0/g, " ")]) try { return JSON.parse(t); } catch (e) { /* try the next one */ }
  throw new Error("Teksti ei ole kokonainen suunnitelma. Kopioi koko lohko alusta loppuun, aaltosulkeet mukaan lukien.");
}

// "13", "d13", "3v3" ... -> the pin's own name in the app
function findPin(x, name) {
  const pins = defOf(x).pins, same = (a, b) => a.toLowerCase() === b.toLowerCase();
  const tries = [name, name.replace(/^D(?=\d+$)/i, ""), "D" + name, { "3V3": "3.3V", "3.3V": "3V3" }[name.toUpperCase()] || name];
  for (const t of tries) { const q = pins.find(k => k.id === t) || pins.find(k => same(k.id, t)); if (q) return q.id; }
  return null;
}

// Returns { name, goal, code, parts, nets, wires } or throws an Error that lists everything that is wrong.
export function readDesign(raw) {
  const d = parse(String(raw)), wrong = [];
  if (d.format !== FORMAT || !Array.isArray(d.parts)) throw new Error("Tämä ei ole Kytkentäpöydän suunnitelma.");
  if (d.parts.length > 200 || (d.connections || []).length > 1000) throw new Error("Suunnitelma on liian suuri.");
  const byName = new Map(), parts = [];
  for (const q of d.parts) {
    const name = flat(text(q?.name, 60)), known = Object.prototype.hasOwnProperty.call(LIBRARY, q?.type);
    const pins = Array.isArray(q?.pins) ? q.pins.map(s => text(s, 12)).filter(Boolean).slice(0, 60) : [];
    if (!name) { wrong.push("Yhdeltä osalta puuttuu nimi."); continue; }
    if (byName.has(name)) { wrong.push(`Kahdella osalla on sama nimi "${name}".`); continue; }
    if (!known && !pins.length) wrong.push(`Osan "${name}" tyyppiä "${text(q.type, 40)}" ei ole, eikä sille ole annettu pinnejä.`);
    const x = { name, type: known ? q.type : "custom", value: text(q.value, 80), note: text(q.task, 1000), ...(known ? {} : { pins: pins.length ? pins : ["1"] }) };
    byName.set(name, x); parts.push(x);
  }
  const names = [...byName.keys()].sort((a, b) => b.length - a.length);
  let nets = []; // each net is a Map "part\npin" -> { part, pin }; lists that share a pin are the same net
  for (const group of d.connections || []) {
    const ends = [];
    for (const e of Array.isArray(group) ? group : []) {
      const s = flat(text(e, 100)), part = names.find(n => s.startsWith(n + ":")), pin = part && findPin(byName.get(part), s.slice(part.length + 1).trim());
      if (!part) wrong.push(`Johdon pää "${s}" ei ole minkään osan pinni.`);
      else if (!pin) wrong.push(`Osassa "${part}" ei ole pinniä "${s.slice(part.length + 1).trim()}". Pinnit: ${defOf(byName.get(part)).pins.map(q => q.id).join(", ")}.`);
      else ends.push({ part, pin });
    }
    if (ends.length < 2 && !wrong.length) wrong.push("Yhdessä kytkennässä on vain yksi pinni.");
    let net = new Map(ends.map(e => [e.part + "\n" + e.pin, e]));
    nets = nets.filter(o => { const joined = [...net.keys()].some(k => o.has(k)); if (joined) net = new Map([...o, ...net]); return !joined; });
    nets.push(net);
  }
  if (wrong.length) throw new Error(wrong.slice(0, 12).join("\n"));
  nets = nets.map(n => [...n.values()]).filter(n => n.length > 1);
  return { name: flat(text(d.name, 60)) || "Clauden suunnitelma", goal: typeof d.goal === "string" ? d.goal.slice(0, 20000) : "", code: typeof d.code === "string" ? d.code.slice(0, 60000).trim() : "", parts, nets, wires: nets.reduce((s, n) => s + n.length - 1, 0) };
}

// Puts the design into project p. Parts that keep their name and type keep their place, and also what the design does not mention.
export function build(p, d, colorOf) {
  const names = partNames(p), old = new Map(p.parts.map(x => [names.get(x.id), x])), oldWires = p.wires, ids = new Map();
  p.parts = d.parts.map(q => {
    const o = old.get(q.name)?.type === q.type ? old.get(q.name) : null, id = o?.id || newId();
    ids.set(q.name, id);
    return { id, type: q.type, label: q.name, value: q.value || o?.value || "", note: q.note || o?.note || "", x: o ? o.x : null, y: o ? o.y : null, ...(q.pins ? { pins: q.pins } : {}) };
  });
  const nets = d.nets.map(n => n.map(e => ({ p: ids.get(e.part), pin: e.pin })));
  p.wires = nets.flatMap(([a, ...rest]) => rest.map(b => ({ a, b }))); // only for placing the parts
  place(p);
  p.wires = [];
  for (const net of nets) join(p, net, oldWires, colorOf);
  p.goal = d.goal || p.goal;
  if (d.code) p.code = d.code + "\n";
}

const isHeavy = x => isStrip(x) || ["strip12", "cctstrip", "transistor"].includes(x.type) || ["Moottorit ja ohjaus", "Virransyöttö ja mittarit"].includes(defOf(x).cat);
// Joins the pins of one net with the shortest wires. The user's own wires stay when they are inside the net.
// What takes much current is joined straight to the power source, so that the current does not go through the pins of a board or a small module.
function join(p, net, oldWires, colorOf) {
  const index = e => net.findIndex(n => n.p === e.p && n.pin === e.pin), group = net.map((e, i) => i);
  const merge = (i, j) => { const from = group[j], to = group[i]; group.forEach((g, k) => { if (g === from) group[k] = to; }); };
  net.forEach((e, j) => { const x = p.parts.find(q => q.id === e.p); if (defOf(x).joined) merge(net.findIndex(n => n.p === e.p && pinOf(x, n.pin).label === pinOf(x, e.pin).label), j); }); // no wire where the part itself joins the pins
  for (const w of oldWires) { const i = index(w.a), j = index(w.b); if (i >= 0 && j >= 0) { p.wires.push(w); merge(i, j); } }
  const at = net.map(e => { const x = p.parts.find(q => q.id === e.p), q = pinOf(x, e.pin); return [x.x + q.x, x.y + q.y]; });
  const kind = net.map(e => { const x = p.parts.find(q => q.id === e.p); return SOURCES.has(x.type) ? 1 : isHeavy(x) ? 2 : 0; }), straight = (i, j) => kind[i] + kind[j] === 3 ? -1e6 : 0;
  const pairs = net.flatMap((_, i) => net.slice(i + 1).map((_, k) => [i, i + 1 + k])).map(([i, j]) => [Math.hypot(at[i][0] - at[j][0], at[i][1] - at[j][1]) + straight(i, j), i, j]).sort((a, b) => a[0] - b[0]);
  for (const [, i, j] of pairs) if (group[i] !== group[j]) { p.wires.push({ id: newId(), a: net[i], b: net[j], color: colorOf(p, net[i], net[j]) }); merge(i, j); }
}

// ---- placing ----
// The board is in the middle. Every other part goes to the side of the board where its signal pin is, in the order of the pins,
// and a part that is joined through another part (an LED behind its resistor) goes one row further out.
// Without a board, the parts go around an empty middle so that their pins point to it.
const ROW = 70, GAP = 45, WIDEST = 1100;
const snap = v => Math.round(v / 10) * 10;

function place(p) {
  const todo = p.parts.filter(x => x.x === null);
  if (!todo.length) return;
  const byId = new Map(p.parts.map(x => [x.id, x])), used = x => p.wires.filter(w => w.a.p === x.id || w.b.p === x.id).length;
  const boards = p.parts.filter(x => infoOf(x).fqbn), around = !boards.length && todo.length === p.parts.length && todo.length > 1;
  const hub = around ? { id: "", x: 0, y: 0 } : (boards.length ? boards : p.parts).reduce((a, b) => used(b) > used(a) ? b : a);
  if (hub.x === null) hub.x = hub.y = 0;
  const H = around ? { w: 160, h: 140 } : defOf(hub), signal = e => pinKind(pinOf(byId.get(e.p), e.pin).label) === "signal";
  const at = new Map([[hub.id, null]]); // id -> { side, along, level }

  const walk = onlySignals => {
    for (const queue = [...at.keys()]; queue.length;) {
      const id = queue.shift(), me = at.get(id), found = new Map();
      for (const w of p.wires) {
        const [mine, other] = w.a.p === id ? [w.a, w.b] : w.b.p === id ? [w.b, w.a] : [];
        if (!mine || at.has(other.p) || (onlySignals && !(signal(mine) && signal(other)))) continue;
        if (!found.has(other.p)) found.set(other.p, []);
        found.get(other.p).push(pinOf(byId.get(id), mine.pin));
      }
      for (const [other, pins] of found) {
        if (me) at.set(other, { side: me.side, along: me.along + pins[0].x / 100, level: me.level + 1 });
        else {
          const count = s => pins.filter(q => q.side === s).length, side = pins.map(q => q.side).reduce((a, b) => count(b) > count(a) ? b : a);
          const on = pins.filter(q => q.side === side).map(q => side === "t" || side === "b" ? q.x : q.y);
          at.set(other, { side, along: on.reduce((a, b) => a + b, 0) / on.length, level: 0 });
        }
        queue.push(other);
      }
    }
  };
  if (around) for (const x of p.parts) {
    const used = new Set(p.wires.flatMap(w => [w.a, w.b]).filter(e => e.p === x.id).map(e => pinOf(x, e.pin).side)), sides = used.size ? used : new Set(defOf(x).pins.map(q => q.side));
    const side = sides.has("l") ? "r" : sides.has("r") ? "l" : sides.has("t") ? "b" : "t";
    at.set(x.id, { side, along: (side === "l" || side === "r" ? H.h : H.w) / 2, level: 0 });
  }
  walk(true); walk(false);
  for (const x of p.parts) if (!at.has(x.id)) at.set(x.id, { side: "b", along: H.w / 2, level: 3 });

  const placed = p.parts.filter(x => x.x !== null);
  for (const side of ["t", "b", "l", "r"]) {
    const flatRow = side === "t" || side === "b", out = side === "t" || side === "l" ? -1 : 1;
    const long = x => flatRow ? defOf(x).w : defOf(x).h + 30, deep = x => flatRow ? defOf(x).h + 20 : defOf(x).w;
    const mine = todo.filter(x => at.get(x.id)?.side === side), rows = [];
    for (const level of [...new Set(mine.map(x => at.get(x.id).level))].sort((a, b) => a - b)) {
      const all = mine.filter(x => at.get(x.id).level === level).sort((a, b) => at.get(a.id).along - at.get(b.id).along);
      const n = Math.ceil(all.reduce((s, x) => s + long(x) + GAP, 0) / (flatRow ? WIDEST : 700));
      for (let i = 0; i < n; i++) rows.push(all.filter((x, k) => k % n === i));
    }
    let edge = out < 0 ? 0 : flatRow ? H.h : H.w;
    for (const row of rows) {
      let end = -Infinity;
      const start = row.map(x => { const s = Math.max(at.get(x.id).along - long(x) / 2, end + GAP); end = s + long(x); return s; });
      const shift = row.reduce((s, x, i) => s + at.get(x.id).along - long(x) / 2 - start[i], 0) / row.length;
      edge += out * ROW;
      row.forEach((x, i) => {
        const d = defOf(x), along = start[i] + shift, away = out < 0 ? edge - (flatRow ? d.h : d.w) : edge;
        x.x = snap(hub.x + (flatRow ? along : away)); x.y = snap(hub.y + (flatRow ? away : along));
        // rows of two sides can meet at a corner of the board, and an old part can be in the way
        const hits = () => placed.some(o => { const e = defOf(o); return x.x < o.x + e.w + 30 && x.x + d.w + 30 > o.x && x.y < o.y + e.h + 40 && x.y + d.h + 40 > o.y; });
        for (let k = 0; hits() && k < 300; k++) if (flatRow) x.y += out * 20; else x.x += out * 20;
        placed.push(x);
      });
      edge += out * Math.max(...row.map(deep));
    }
  }
}

// ---- what the AI is told ----
const row = ([type, d]) => {
  const pins = d.pins.map(q => `\`${q.id}\``), n = d.pins.filter(q => /^\d+a$/.test(q.id)).length;
  return `| \`${type}\` | ${infoOf({ type }).en} | ${d.grid ? `\`1a\` to \`${n}a\`, \`1f\` to \`${n}f\`${n > 20 ? ", rails `+a` `-a` `+f` `-f`" : ""}` : pins.join(" ")} |`;
};

export const DESIGN_MD = `# How to send a plan to the drawing app

You can design a project, or change one, and give it to the user as text. The user pastes the text into the app "Kytkentäpöytä" (Projects menu → "Liitä Clauden suunnitelma"). The app draws the parts and the wires. The user can then change them.

Give the text as one JSON code block:

\`\`\`json
{
  "format": "${FORMAT}",
  "name": "Ovivalo",
  "goal": "Sytytä [LED 1], kun painetaan [Painike]. Käytä pinnissä [Arduino Uno: 2] asetusta INPUT_PULLUP.",
  "parts": [
    { "name": "Arduino Uno", "type": "uno" },
    { "name": "Vastus 1", "type": "resistor", "value": "220 Ω" },
    { "name": "LED 1", "type": "led", "value": "punainen", "task": "Palaa, kun painiketta painetaan." },
    { "name": "Painike", "type": "button" }
  ],
  "connections": [
    ["Arduino Uno: 8", "Vastus 1: 1"],
    ["Vastus 1: 2", "LED 1: A"],
    ["Arduino Uno: 2", "Painike: 1"],
    ["Arduino Uno: GND", "LED 1: K", "Painike: 2"]
  ],
  "code": "const byte LED_1 = 8;\\nconst byte PAINIKE = 2;\\n\\nvoid setup() {\\n  pinMode(LED_1, OUTPUT);\\n  pinMode(PAINIKE, INPUT_PULLUP);\\n}\\n\\nvoid loop() {\\n  digitalWrite(LED_1, digitalRead(PAINIKE) == LOW);\\n}\\n"
}
\`\`\`

## Rules

- Always write the whole project: every part and every connection. What is missing from the text is removed from the drawing.
- "name" of the project: to change an existing project, use exactly the same name. The app then offers to update it, and parts that keep their name and type also keep their place.
- "goal": what the device must do, in plain words and in the user's language. Write a part as \`[part name]\` and a pin as \`[part name: pin name]\`.
- "parts": every name is unique. "type" is one from the table below. "value" (size, colour, model, number of LEDs) and "task" (what the part does) are optional.
- A part that is not in the table: \`"type": "custom"\` and \`"pins": ["VCC", "GND", "OUT"]\` with the texts printed on the part, at most 12 characters each. Use the exact model as the name.
- "connections": each inner list is one electrical point. All pins in it are joined to each other. Write a pin as \`part name: pin name\`, with a pin name from the table. \`GND_2\` is the second pin marked GND.
- Always consider a solution without a board too, for example a switch, a magnetic (reed) switch with a MOSFET, or a sensor module that switches the load by itself. If it does the job, tell the user, and leave out the board and "code". Suggest a board when the device needs timing, logic or something else that simple parts cannot do.
- Use a breadboard or an I2C hub only when the user asks for one or when it makes the real wiring clearly easier. They join their pins of the same name inside: do not write that as a connection.
- Include everything that the real circuit needs, for example series resistors, a common ground and a separate power supply for motors and LED strips.
- Resistors: use the values that the user has when they fit: ${RESISTORS.flatMap(g => g[1]).join("; ")}. Write the value in this form. A value without a power is 1/4 W.
- Transistors: use the models that the user has when they fit: ${TRANSISTORS.flatMap(g => g[1]).join("; ")}.
- "code": the Arduino code of the project as one JSON string, with \`\\n\` for a line break. Optional: without it, the code that is in the app stays as it is. Send new code whenever a changed plan needs it.
- Do not give positions. The app places the parts.

## Code that the app can simulate

The app runs the code on the screen with the wiring of the plan: LEDs light up, the user presses the buttons, and a timeline shows which line is running. The simulator understands:

- one board of the table below, but not a "custom" one; a circuit without a board also works when the plan has no code and has a power source
- functions, arrays, \`struct\`, \`enum\`, \`String\`, char arrays, references, \`#define\` and \`#if\`
- Arduino's functions for pins, time, random numbers, mathematics, \`Serial\`, \`tone\`, \`pulseIn\` and \`attachInterrupt\`
- the libraries Servo, ESP32Servo, Adafruit_NeoPixel, FastLED (common functions), LiquidCrystal, LiquidCrystal_I2C, DHT, OneWire with DallasTemperature, NewPing, TM1637Display, TM1637TinyDisplay and TM1637TinyDisplay6, LedControl (MAX7219), SevSeg, Keypad, IRremote (receiver, and IrSender.sendNEC), Stepper and AccelStepper (28BYJ-48 with a ULN2003; AccelStepper also with a STEP and DIR driver), RTClib (DS3231), Ds1302 (by Rafa Couto), MFRC522 (reads only the UID) and SD (the files disappear when the simulation ends)
- not OLED and TFT displays, radios and I2C sensors: with them the simulator can run the rest of the circuit only if the code does not use their library

It does not understand \`class\`, templates, \`new\`, processor registers such as \`PORTB\`, Wi-Fi, Bluetooth, EEPROM or other libraries. When the project needs one of them, write the code normally and tell the user that the simulator cannot run it.

## Part types

| Type | What it is | Pins |
|---|---|---|
${Object.entries(LIBRARY).filter(([, d]) => !d.bus && !d.hidden).map(row).join("\n")}
`;

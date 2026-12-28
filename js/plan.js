// plan.js - turns a project into files that any AI model (or person) can read without knowing this app.
// The fixed text is in English, one meaning per word. What the user wrote is copied as it is, in blockquotes.
import { defOf, pinOf } from "./parts.js";
import { infoOf, meaningOf, codeOf } from "./describe.js";
import { flat, partNames, findTags } from "./tags.js";

const cell = s => flat(s).replace(/\|/g, "\\|");
const quote = s => String(s).trim().split("\n").map(l => "> " + l).join("\n");

// local time with its offset, for example 2026-12-26T21:50:00+02:00
function iso(t) {
  const d = new Date(t), off = -d.getTimezoneOffset(), two = n => String(Math.floor(Math.abs(n))).padStart(2, "0");
  return new Date(t + off * 60000).toISOString().slice(0, 19) + (off < 0 ? "-" : "+") + two(off / 60) + ":" + two(off % 60);
}

// Everything the files say, worked out once. Both plan.md and plan.json are written from this.
export function describe(p) {
  // a rail only helps drawing: its pins are one point, and it is not listed as a part
  const real = p.parts.filter(x => !defOf(x).bus), names = partNames(p);

  const parent = new Map(), key = (a, b) => a + "\n" + b;
  const find = k => { if (!parent.has(k)) parent.set(k, k); while (parent.get(k) !== k) k = parent.get(k); return k; };
  const join = (a, b) => parent.set(find(a), find(b));
  for (const x of p.parts) if (defOf(x).bus) defOf(x).pins.forEach(q => join(key(x.id, q.id), key(x.id, defOf(x).pins[0].id)));
  for (const w of p.wires) join(key(w.a.p, w.a.pin), key(w.b.p, w.b.pin));
  // some parts, such as an I2C hub, join their pins of the same name: tell it of the pins that have a wire
  for (const x of real) if (defOf(x).joined) {
    const first = new Map();
    for (const q of defOf(x).pins) if (parent.has(key(x.id, q.id))) first.has(q.label) ? join(key(x.id, q.id), key(x.id, first.get(q.label))) : first.set(q.label, q.id);
  }
  const groups = new Map();
  for (const x of real) for (const q of defOf(x).pins) {
    const k = key(x.id, q.id);
    if (!parent.has(k)) continue;
    const g = find(k);
    if (!groups.has(g)) groups.set(g, []);
    groups.get(g).push({ part: names.get(x.id), pin: q.id });
  }
  const connections = [...groups.values()].filter(g => g.length > 1);

  const parts = real.map(x => {
    const name = names.get(x.id), info = infoOf(x);
    const pins = defOf(x).pins.map(q => {
      const net = connections.find(g => g.some(e => e.part === name && e.pin === q.id));
      return { pin: q.id, meaning: meaningOf(x, pinOf(x, q.id).label), code: codeOf(x, q.label) ?? null, connected_to: net ? net.filter(e => !(e.part === name && e.pin === q.id)) : [] };
    });
    return { name, type: info.en, ask: info.ask, board: !!info.fqbn, fqbn: info.fqbn || null, logic_level: info.logic || null, reserved: info.busy || null, grid: !!defOf(x).grid, value: flat(x.value), task: String(x.note || "").trim(), pins };
  });

  const missing = [], boards = parts.filter(x => x.board);
  if (!flat(p.goal)) missing.push("The goal is empty: what the device must do is not known.");
  if (!boards.length) missing.push("There is no microcontroller board in the plan. If the circuit does what the goal says without one, this is not a gap: no code is needed.");
  if (boards.length > 1) missing.push(`There are ${boards.length} microcontroller boards. The plan does not say which code runs on which board, unless the goal or a task says so.`);
  for (const x of parts) {
    if (!x.grid && !x.pins.some(q => q.connected_to.length)) missing.push(`"${x.name}" has no connections.`);
    if (x.ask && !x.value) missing.push(`"${x.name}" has no value or model. Needed: ${x.ask}.`);
  }
  const { known, unknown } = findTags(p.goal, names.values()), told = new Set();
  for (const t of known) {
    const q = t.pin && parts.find(x => x.name === t.part).pins.find(k => k.pin === t.pin), id = t.part + "\n" + t.pin;
    if (!t.pin || told.has(id)) continue;
    told.add(id);
    if (!q) missing.push(`The goal mentions pin \`${t.pin}\` of \`${t.part}\`, but that part has no such pin.`);
    else if (!q.connected_to.length) missing.push(`The goal mentions pin \`${t.pin}\` of \`${t.part}\`${q.code ? ` (in code \`${q.code}\`)` : ""}, but nothing is connected to that pin.`);
  }
  for (const t of unknown) missing.push(`The goal mentions "[${flat(t)}]", but no part in this plan has that name. The part may have been removed.`);
  return { parts, connections, missing };
}

export const sketchPath = folder => `code/${folder}/${folder}.ino`;
const at = e => `\`${e.part}\` pin \`${e.pin}\``;

export function planMarkdown(p, folder, now = Date.now()) {
  const { parts, connections, missing } = describe(p), out = [];
  const add = (...l) => out.push(...l);
  add(`# Arduino project plan: ${flat(p.name)}`, "",
    `- Plan last changed: ${iso(p.m)}`,
    `- This file written: ${iso(now)}`,
    `- Code for this project belongs in: \`${sketchPath(folder)}\` (relative to the folder of this file)`, "",
    "## How to read this file", "",
    "This file describes one electronics project: what the device must do, its parts, and how the parts are wired. It is complete on its own. An app generates it and overwrites it every time the user changes the plan, so do not edit it.", "",
    "- The user wrote the text in blockquotes (lines starting with `>`), the column \"Value or model\" and the column \"Task\", usually in Finnish. The app generated everything else.",
    "- A part name is only a label, usually in Finnish, and it is unique in this file. The column \"Type\" says what the part is. Only for a part added by the user is the name also its description.",
    "- A pin is always written as part name + pin name. The pin name is the text printed on the part. It is not always the number used in code; for boards, the column \"In code\" gives that.",
    "- In the goal, a name in square brackets points to one part or pin of this plan: `[part name]` is a part, `[part name: pin name]` is a pin. The app adds these when the user taps a part. Words such as OUTPUT, INPUT, INPUT_PULLUP, HIGH, LOW, PWM, analogRead, RISING and FALLING in the goal have their Arduino meaning.",
    "- A pin name ending in `_2`, `_3` and so on is the second, third and so on pin with the same printed name on that part. Example: `GND_2` is the second pin marked GND.",
    "- \"Connections\" lists every electrical connection. Each line is one electrical point: all pins on the line are joined directly to each other by wire (or inside a part, see the next point). Two pins that are not on the same line are not joined.",
    "- A part does not join its own pins. Example: the two ends of a resistor are always on different lines. The exceptions are LED strips and panels, displays with MAX7219 chips, stepper driver modules, voltage converters with two ground pins, I2C hubs and breadboards: they join their pins that have the same printed name, for example `GND` and `GND_2`, and those pins are then on the same line.",
    "- \"none\" means that the user left the field empty. Do not guess its content.", "",
    "## Goal", "", "What the device must do, in the user's words:", "", flat(p.goal) ? quote(p.goal) : "none", "",
    "## Parts", "");
  if (parts.length) {
    add("| Part name | Type | Value or model | Task |", "|---|---|---|---|");
    parts.forEach(x => add(`| ${cell(x.name)} | ${cell(x.type)} | ${cell(x.value) || "none"} | ${cell(x.task.replace(/\n+/g, "; ")) || "none"} |`));
  } else add("none");
  for (const b of parts.filter(x => x.board)) {
    const used = b.pins.filter(q => q.connected_to.length);
    add("", `## Board: ${b.name}`, "", `- Type: ${b.type}`, `- Logic level of the pins: ${b.logic_level}`, `- Board identifier (FQBN) for arduino-cli: \`${b.fqbn}\``, "");
    if (used.length) {
      add(b.reserved ? `Pins in use by the wires. ${b.reserved} All other pins of this board are free.` : "Pins in use. All other pins of this board are free.", "", "| Pin | In code | Meaning | Joined to |", "|---|---|---|---|");
      used.forEach(q => add(`| \`${q.pin}\` | ${q.code ? `\`${q.code}\`` : "not a code pin"} | ${cell(q.meaning) || "-"} | ${q.connected_to.map(e => at(e).replace(/\|/g, "\\|")).join(", ")} |`));
    } else add("No pins are in use by the wires." + (b.reserved ? " " + b.reserved : ""));
  }
  const others = parts.filter(x => !x.board);
  if (others.length) {
    add("", "## Pins of the other parts", "", "| Part name | Pin | Meaning | Connected |", "|---|---|---|---|");
    others.forEach(x => x.pins.filter(q => !x.grid || q.connected_to.length).forEach(q => add(`| ${cell(x.name)} | \`${cell(q.pin)}\` | ${cell(q.meaning) || "known only from the pin name"} | ${q.connected_to.length ? "yes" : "no"} |`)));
  }
  add("", "## Connections", "");
  if (connections.length) connections.forEach(g => add("- " + g.map(at).join(" = "))); else add("none");
  add("", "## Code", "");
  if (p.code) { const fence = "`".repeat(Math.max(3, ...(p.code.match(/`+/g) || []).map(s => s.length + 1))); add("The Arduino code that is now in the app. It can be older than the plan above.", "", fence + "cpp", p.code.trimEnd(), fence); } else add("none");
  add("", "## Missing information", "");
  if (missing.length) add("The app found these gaps. Ask the user about them before writing code.", "", ...missing.map(m => "- " + m));
  else add("The app found no gaps. It checks only whether information is present, not whether the wiring is electrically correct.");
  return out.join("\n") + "\n";
}

export function planJson(p, folder) {
  const { parts, connections, missing } = describe(p);
  return JSON.stringify({
    format: "arduino-project-plan", format_version: 1,
    about: "Same content as plan.md, for programs. 'connections' lists electrical points: all pins in one inner list are joined to each other. 'code' is what to write in Arduino code for a board pin, or null. In 'goal', [part name] points to a part and [part name: pin name] to a pin.",
    id: p.id, name: p.name, last_changed: iso(p.m), sketch: sketchPath(folder), goal: p.goal || "", code: p.code || "",
    parts: parts.map(({ ask, board, grid, ...x }) => grid ? { ...x, pins: x.pins.filter(q => q.connected_to.length) } : x), connections, missing_information: missing
  }, null, 2) + "\n";
}

// AGENTS.md is the file name that many AI coding tools read by themselves. CLAUDE.md points Claude Code to it.
export const AGENTS_MD = `# Instructions for AI assistants

These instructions are for any AI model or coding tool that works in this folder.

## What this folder is

The user designs Arduino projects in a drawing app. The app saves each project here as text. Your job is to read a project's plan and then either write its Arduino code or tell the user what is still unclear.

## Files

Each subfolder that contains a \`plan.md\` is one project.

| Path | Content | Who writes it |
|---|---|---|
| \`<project>/plan.md\` | Goal, parts, pins, connections and the code that is in the app. Explains its own notation. | The app. Never edit it: the app overwrites it. |
| \`<project>/plan.json\` | The same content for programs. | The app. Never edit it. |
| \`DESIGN.md\` | How to give the app a new plan or a changed plan. | The app. Never edit it. |
| \`to-app/<project>.json\` | A plan that you made for the app. | You. The app reads it and asks the user whether to use it. |
| \`<project>/code/<project>/<project>.ino\` | The Arduino code. \`<project>\` is the exact name of the project's folder, all three times. | You. The app never touches \`code/\`. |

If \`plan.md\` and \`plan.json\` differ, follow \`plan.md\`. If the user has not said which project they mean and there is more than one, ask.

## Steps

1. Read \`plan.md\` again at the start of every task, even if you have read it before. The user may have changed it.
2. Check the wiring. Look at least for these problems:
   - parts that need a common ground but do not share one
   - a signal voltage higher than the receiving pin allows, for example a 5 V output wired to a 3.3 V board
   - an LED without a series resistor
   - a motor, servo, relay or LED strip that draws more current than its supply pin can give
   - a pin that cannot do its job, for example analog reading, PWM, I2C or interrupts
3. If something is missing, contradictory or unsafe, stop and tell the user before you write code. Name the part and the pin, say what is wrong, and say what to change in the app or what to answer. The section "Missing information" in \`plan.md\` lists the gaps that the app found.
4. When the plan is clear, write the code to the path given in \`plan.md\`. A circuit that works without a board needs no code: check it, tell the user that it works alone, and skip the next steps.
5. Compile it with \`arduino-cli\`, if that is installed, using the board identifier (FQBN) from \`plan.md\`. Fix the errors. If you could not compile it, say so.
6. Ask for permission before you upload code to a board.
7. Offer to send the code to the app as well (see \`DESIGN.md\`, "code"). The user can then simulate it on the screen before building anything.

## Designing in the app for the user

When the user asks you to design a device, or to change the parts or the wiring, read \`DESIGN.md\` and write the plan to \`to-app/<project>.json\`. If the app is open on this computer, it shows the plan to the user within a few seconds. To change a plan again, write the same file again. The new \`plan.md\` appears only after the user has accepted the plan in the app.

## Rules

- Use only the parts, pins and connections in \`plan.md\`. If the code needs a different wiring, tell the user what to change, or offer to send the change to the app (see \`DESIGN.md\`). Do not silently assume it.
- Take pin numbers from the column "In code". Define each one once, as a named constant at the top of the code.
- Do not guess the exact model of a part when it affects the code. Ask the user, who can send you a photo of it.
- Name the libraries that the code needs.
- Write your answers and the code comments in the language that the user writes in.
`;

export const CLAUDE_MD = `The instructions for this folder are in AGENTS.md. Read that file before you do anything here.

@AGENTS.md
`;

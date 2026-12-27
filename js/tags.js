// tags.js - names of parts inside the text "what the device must do": [LED 2] is a part, [Arduino Uno: 13] is a pin.
import { defOf } from "./parts.js";

export const flat = s => String(s || "").replace(/`/g, "'").replace(/\s+/g, " ").trim();

// id -> name. Two parts can have the same name in the app, but not in the text or in the files.
// A rail only helps drawing, so it has no name here.
export function partNames(p) {
  const names = new Map(), taken = new Set();
  for (const x of p.parts) {
    if (defOf(x).bus) continue;
    const base = flat(x.label) || defOf(x).name;
    let name = base, n = 2;
    while (taken.has(name)) name = `${base} (${n++})`;
    taken.add(name); names.set(x.id, name);
  }
  return names;
}

export const tag = (name, pin) => pin ? `[${name}: ${pin}]` : `[${name}]`;

// matches the tags of the given names; the longest name first, so that "LED: A" is not read as pin A of "LED"
function matcher(names) {
  const any = [...names].sort((a, b) => b.length - a.length).map(s => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|");
  return any ? new RegExp(`\\[(${any})(?:: ([^\\n]{1,16}?))?\\]`, "g") : null;
}

// After a part got a new name: the same change in the text. before = partNames(p) from before the change.
export function retag(p, before) {
  const now = partNames(p), to = new Map();
  for (const [id, old] of before) if (now.has(id) && now.get(id) !== old) to.set(old, now.get(id));
  const m = p.goal && matcher(to.keys());
  if (m) p.goal = p.goal.replace(m, (all, name, pin) => tag(to.get(name), pin)); // all at once, so two names can also change places
}

// known = parts and pins that the text mentions, unknown = other text in square brackets
export function findTags(goal, names) {
  const known = [], m = matcher(names);
  const rest = m ? String(goal || "").replace(m, (all, part, pin) => { known.push({ part, pin: pin || null }); return ""; }) : String(goal || "");
  return { known, unknown: [...new Set([...rest.matchAll(/\[([^[\]\n]{1,80})\]/g)].map(x => x[1]))] };
}

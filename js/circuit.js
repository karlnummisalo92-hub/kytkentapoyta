// circuit.js - the electric side of the simulator. Works out the voltage of every point and the current of every part from the
// drawn wires. Parts are simple models: good for seeing whether a circuit works, not for exact measuring.
import { defOf, KEYS } from "./parts.js";
import { infoOf, gpioOf } from "./describe.js";

// ---- reading the user's values ----
const number = s => Number(String(s).replace(",", "."));
export function ohms(text, other) {
  const m = String(text || "").replace(/\s/g, "").match(/(\d+(?:[.,]\d+)?)([kKM]?)(\d*)/);
  return m ? Math.max(0.1, number(m[2] && m[3] ? `${m[1]}.${m[3]}` : m[1]) * ({ k: 1e3, K: 1e3, M: 1e6 }[m[2]] || 1)) : other;
}
export function volts(text, other) { const m = String(text || "").match(/(\d+(?:[.,]\d+)?)\s*V/i) || String(text || "").match(/(\d+(?:[.,]\d+)?)/); return m ? number(m[1]) : other; }
export function ledCount(text, other = 10) {
  const s = String(text || ""), dense = s.match(/(\d+)\s*led\w*\s*\/\s*m/i), long = s.match(/(\d+(?:[.,]\d+)?)\s*m\b/i);
  const m = dense && long ? number(long[1]) * dense[1] : (s.match(/(\d+)\s*(?:led|kpl|pikse|kolme)/i) || s.match(/(\d+)/))?.[1];
  return Math.min(600, Math.max(1, Math.round(Number(m) || other)));
}
export function stripAmps(text) { // "24 W", or "14,4 W/m, 2 m"
  const s = String(text || ""), w = s.match(/(\d+(?:[.,]\d+)?)\s*W/i), m = /W\s*\/\s*m/i.test(s) && s.match(/(\d+(?:[.,]\d+)?)\s*m\b/i);
  return Math.max(0.02, (w ? number(w[1]) : 12) * (m ? number(m[1]) : 1) / 12);
}
const FIXED = { ws2812panel: 256, ws2812disc: 7 };
export const countOf = x => FIXED[x.type] || ledCount(x.value); // how many LEDs a strip or a panel has
const COLORS = [[/vihre|green/i, "#2fd65a", 2.1], [/sini|blue/i, "#3d7bff", 3], [/kelta|yellow/i, "#ffd21f", 2], [/valko|white/i, "#ffffff", 3], [/orans|orange/i, "#ff8a1f", 2], [/viole|purple|uv/i, "#a64dff", 3.1]];
export const ledColor = x => COLORS.find(c => c[0].test(x.value)) || [null, "#ff3b30", 1.9];
const MOSFET = /MOSFET|IRL|IRF|2N7000|BS170|AO3|FQP|N-?FET/i;

// ---- elements: resistor, diode, voltage source ----
const R = (a, b, r, tag) => ({ k: "r", a, b, r, tag });
const D = (a, b, vf, r, tag) => ({ k: "d", a, b, vf, r, tag, on: false });
const S = (a, b, v, r, tag) => ({ k: "s", a, b, v, r, tag }); // a is the positive end

const anode = x => /anodi|anode/i.test(x.value);
const lamps = (list, r = 12, com = "COM") => ({ els: ({ n, x }) => list.map(([pin, vf]) => anode(x) ? D(n(com), n(pin), vf, r, pin) : D(n(pin), n(com), vf, r, pin)) });
const RGB = [["R", 1.9], ["G", 3], ["B", 3]], TWO = [["S", 1.9], ["M", 2.1]];
const slider = (a, w, b) => ({ els: ({ n, x, s }) => { const r = ohms(x.value, 10000), at = s.turn / 100; return [R(n(a), n(w), Math.max(1, r * (1 - at))), R(n(w), n(b), Math.max(1, r * at))]; } });
// a voltage converter: gives the voltage it is set to, when the input is high enough
const converter = (minus, set) => ({
  think: ({ v, x, m }) => { const u = v("IN+") - v(minus), to = set || volts(x.value, 5); m.out = u < 3.5 ? 0 : Math.round(Math.min(to, u - 0.8) * 20) / 20; },
  els: ({ n, m }) => [...(minus === "GND" ? [] : [R(n("IN-"), n("OUT-"), 0.01)]), ...(m.out ? [S(n("OUT+"), n(minus === "GND" ? "GND" : "OUT-"), m.out, 0.05, "supply")] : [])]
});
// a speed or brightness controller with a knob: here the load gets the average voltage
const chopper = {
  think: ({ v, m }) => { const u = v("IN+") - v("IN-"); m.u = u > 2.7 ? Math.round(u * 10) / 10 : 0; },
  els: ({ n, s, m }) => [R(n("IN+"), n("OUT+"), 0.02), ...(m.u ? [S(n("OUT+"), n("OUT-"), m.u * s.turn / 100, 0.1)] : [])]
};
// a stepper driver: only the logic side is a circuit. sim.js turns the motor.
const stepstick = (supply, logic, ups, downs) => ({ els: ({ n }) => [...ups.map(p => R(n(p), n(logic), 1e5)), ...downs.map(p => R(n(p), n("GND"), 1e5)), R(n(supply), n("GND"), 1e5)] });
const TMC = stepstick("VM", "VIO", [], ["EN", "MS1", "MS2", "STEP", "DIR"]);
const display = { on: ["VCC", "GND"], els: ({ n, m }) => m.on ? [R(n("VCC"), n("GND"), 200)] : [] };
// an analog or digital output: f(s) = share of the supply voltage
const level = (pin, f, r = 1000, a = "VCC", b = "GND") => o => S(o.n(pin), o.n(b), o.m.on ? (o.v(a) - o.v(b)) * f(o.s) : 0, r);
// the modules of the sensor kit: black = one output S, contact = a switch to ground with a resistor to +, red = a comparator with a trimmer (DO and AO)
const black = (f, r) => ({ on: ["+", "-"], els: o => [level("S", f, r, "+", "-")(o)] });
const contact = (shut, minus = "-") => ({ on: ["+", minus], els: o => [R(o.n("S"), o.n("+"), 1e4), ...(shut(o) ? [R(o.n("S"), o.n(minus), 1)] : [])] });
const red = (ao, high) => ({ on: ["+", "GND"], els: o => [level("AO", ao, 1000, "+")(o), level("DO", s => +!!high(s), 1000, "+")(o)] });
// 10 kilo-ohm NTC thermistor, the same formula as in the kit's example code
const ntc = t => { const x = (0.001129148 - 1 / (t + 273.15)) / 8.76741e-8, y = Math.sqrt((0.000234125 / 3 / 8.76741e-8) ** 3 + x * x / 4); return Math.exp(Math.cbrt(y - x / 2) - Math.cbrt(y + x / 2)); };
const SEGMENTS = ["A", "B", "C", "D", "E", "F", "G", "DP"];
const digitLeds = coms => ({ els: ({ n, x }) => coms.flatMap(c => SEGMENTS.map(q => anode(x) ? D(n(c), n(q), 1.9, 12, c + q) : D(n(q), n(c), 1.9, 12, c + q))) });
const out = (pin, high, r = 100) => o => S(o.n(pin), o.n("GND"), o.m.on && high(o) ? o.v("VCC") - o.v("GND") : 0, r);

// What each part does. n(pin) = the point where the pin is, v(pin) = its voltage, s = what the user has set, m = what the part itself has decided.
// els: the elements now. think: called after the voltages are known; changes m, and the circuit is worked out again.
const PARTS = {
  resistor: { els: ({ n, x }) => [R(n("1"), n("2"), ohms(x.value, 1000), "i")] },
  led: { els: ({ n, x }) => [D(n("A"), n("K"), ledColor(x)[2], 12, "led")] },
  rgbled: { els: ({ n, x }) => ["R", "G", "B"].map(c => /anodi|anode/i.test(x.value) ? D(n("COM"), n(c), c === "R" ? 1.9 : 3, 12, c) : D(n(c), n("COM"), c === "R" ? 1.9 : 3, 12, c)) },
  diode: { els: ({ n }) => [D(n("A"), n("K"), 0.7, 0.5, "i")] },
  button: { els: ({ n, s }) => s.down ? [R(n("1"), n("2"), 0.1)] : [] },
  pot: { els: ({ n, x, s }) => { const r = ohms(x.value, 10000), at = s.turn / 100; return [R(n("1"), n("W"), Math.max(1, r * at)), R(n("W"), n("2"), Math.max(1, r * (1 - at)))]; } },
  ldr: { els: ({ n, s }) => [R(n("1"), n("2"), 200000 * (300 / 200000) ** (s.light / 100))] },
  soil: { on: ["VCC", "GND"], els: ({ n, v, s, m }) => m.on ? [S(n("AOUT"), n("GND"), Math.min(3, v("VCC") - v("GND")) * (1 - 0.6 * s.wet / 100), 1000)] : [] },
  pir: { on: ["VCC", "GND"], els: ({ n, s, m }) => [S(n("OUT"), n("GND"), m.on && s.move ? 3.3 : 0, 1000)] },
  hcsr04: { on: ["VCC", "GND"], els: ({ n, s, m }) => [S(n("ECHO"), n("GND"), m.on && s.echo ? 5 : 0, 100), R(n("TRIG"), n("GND"), 1e5)] },
  dht: { on: ["VCC", "GND"], els: ({ n }) => [R(n("DATA"), n("VCC"), 1e4)] },
  ds18b20: { on: ["VDD", "GND"], els: () => [] },
  lcd: { on: ["VCC", "GND"], els: ({ n, m }) => m.on ? [R(n("VCC"), n("GND"), 200)] : [] },
  joystick: { els: ({ n, s }) => [["VRX", s.x], ["VRY", s.y]].flatMap(([q, at]) => [R(n("GND"), n(q), Math.max(1, 100 * at)), R(n(q), n("5V"), Math.max(1, 100 * (100 - at)))]).concat(s.down ? [R(n("SW"), n("GND"), 0.1)] : []) },
  buzzer: { els: ({ n }) => [R(n("+"), n("-"), 170, "i")] },
  servo: { on: ["VCC", "GND"], els: ({ n, m }) => [R(n("SIG"), n("GND"), 1e5), ...(m.on ? [R(n("VCC"), n("GND"), 100)] : [])] },
  dcmotor: { els: ({ n }) => [R(n("1"), n("2"), 25, "i")] },
  capacitor: { els: () => [] },
  battery: { els: ({ n, x }) => [S(n("+"), n("-"), volts(x.value, 9), 0.1, "supply")] },
  relay: {
    think: ({ v, x, m }) => { const u = v("VCC") - v("GND"), i = v("IN") - v("GND"); m.on = u > 3.5 && (/low|matala/i.test(x.value) ? i < u * 0.4 : i > 2); },
    els: ({ n, x, m }) => [R(n("IN"), /low|matala/i.test(x.value) ? n("VCC") : n("GND"), 4700), R(n("COM"), n(m.on ? "NO" : "NC"), 0.1), ...(m.on ? [R(n("VCC"), n("GND"), 70)] : [])]
  },
  transistor: {
    think: ({ v, x, m }) => { m.on = v("B/G") - v("E/S") > (MOSFET.test(x.value) ? 2.2 : 0.65); },
    els: ({ n, x, m }) => [...(MOSFET.test(x.value) ? [] : [D(n("B/G"), n("E/S"), 0.7, 5, "base")]), ...(m.on ? [R(n("C/D"), n("E/S"), MOSFET.test(x.value) ? 0.1 : 1)] : [])]
  },
  l298n: {
    think: ({ v, wired, m }) => { const g = v("GND"), u = v("12V") - g, hi = p => v(p) - g > 2; m.u = u > 4 ? Math.round((u - 1.5) * 10) / 10 : 0; m.out = [["ENA", "IN1"], ["ENA", "IN2"], ["ENB", "IN3"], ["ENB", "IN4"]].map(([e, i]) => !m.u || (wired(e) && !hi(e)) ? -1 : +hi(i)); },
    els: ({ n, m }) => [...["ENA", "ENB", "IN1", "IN2", "IN3", "IN4"].map(p => R(n(p), n("GND"), 1e4)), ...(m.out || []).flatMap((o, k) => o < 0 ? [] : [S(n("OUT" + (k + 1)), n("GND"), o ? m.u : 0, 1)])]
  },

  l9110: {
    think: ({ v, m }) => { const g = v("GND"), hi = p => v(p) - g > 2; m.u = Math.max(0, v("VCC") - g); if (m.u < 2.3) m.u = 0; m.out = ["A", "B"].flatMap(c => { const a = hi(c + "-IA"), b = hi(c + "-IB"); return [["M" + c + "1", +(a && !b)], ["M" + c + "2", +(b && !a)]]; }); },
    els: ({ n, m }) => [...["A-IA", "A-IB", "B-IA", "B-IB"].map(p => R(n(p), n("GND"), 1e5)), ...(m.u ? m.out.map(([p, o]) => S(n(p), n("GND"), o ? m.u : 0, 1)) : [])]
  },
  tb6612: { // a low PWM or two high inputs brake the motor; two low inputs leave it free
    think: ({ v, m }) => { const g = v("GND"), hi = p => v(p) - g > 2; m.u = v("VM") - g; m.out = m.u > 2.4 && v("VCC") - g > 2.6 && hi("STBY") ? ["A", "B"].flatMap(c => { const a = hi(c + "IN1"), b = hi(c + "IN2"), go = a !== b && hi("PWM" + c); return !a && !b ? [] : [[c + "O1", +(go && a)], [c + "O2", +(go && b)]]; }) : []; },
    els: ({ n, m }) => [...["PWMA", "AIN1", "AIN2", "STBY", "BIN1", "BIN2", "PWMB"].map(p => R(n(p), n("GND"), 2e5)), ...(m.out || []).map(([p, o]) => S(n(p), n("GND"), o ? m.u : 0, 0.3))]
  },
  ledwired: { els: ({ n, x }) => [D(n("+"), n("-"), ledColor(x)[2], 12, "led")] },
  streetlamp: { els: ({ n, x }) => [D(n("+"), n("-"), 2.9, /12\s*V/i.test(x.value) ? 600 : 12, "led")] },
  ledflash: { els: ({ n }) => [D(n("A"), n("K"), 2.2, 12, "led")] },
  rgbslow: { els: ({ n }) => [D(n("+"), n("-"), 2.5, 600, "led")] },
  filament: { els: ({ n }) => [D(n("+"), n("-"), 2.7, 3, "led")] },
  strip12: { els: ({ n, x }) => [D(n("+"), n("-"), 8, 4 / stripAmps(x.value), "led")] },
  cctstrip: { els: ({ n }) => ["WW", "CW"].map(p => D(n("12V"), n(p), 8, 2, p)) },
  trafficlight: lamps([["R", 1.9], ["Y", 2], ["G", 2.1]]), railsignal: lamps([["G", 2.1], ["R", 1.9]]),
  lcd2004: display,
  pcf8574: { on: ["VCC", "GND"], els: ({ n, s, m }) => m.on ? [R(n("VCC"), n("GND"), 200), R(n("VCC"), n("VDD"), 0.1), R(n("GND"), n("VSS"), 0.1), R(n("V0"), n("GND"), 500), R(n("RW"), n("GND"), 100), ...(s.light === false ? [] : [R(n("VCC"), n("A"), 50), R(n("K"), n("GND"), 5)])] : [] }, tm1637: display, tm1637x6: display, max7219: display, max7219matrix: display, ds3231: { on: ["VCC", "GND"], els: () => [] },
  mq9: { on: ["VCC", "GND"], els: o => [S(o.n("AO"), o.n("GND"), o.m.on ? (o.v("VCC") - o.v("GND")) * (0.06 + 0.0084 * o.s.gas) : 0, 1000), out("DO", q => q.s.gas < 50, 1000)(o), ...(o.m.on ? [R(o.n("VCC"), o.n("GND"), 33)] : [])] },
  slidepot: slider("VCC", "SIG", "GND"),
  latch: { els: ({ n, s }) => ["", "_2"].map(k => R(n("COM" + k), n((s.on ? "NO" : "NC") + k), 0.1)) },
  rocker: { on: ["VCC", "GND"], els: o => [out("SIG", q => q.s.on)(o)] },
  ttp223: { on: ["VCC", "GND"], els: o => [out("SIG", q => q.s.down)(o)] },
  ttp226: { on: ["VCC", "GND"], els: o => [1, 2, 3, 4, 5, 6, 7, 8].map(k => out("OUT" + k, q => q.s.key === String(k))(o)) },
  keypad: { els: ({ n, s }) => { const at = KEYS.keypad.findIndex(k => k[0] === s.key); return at < 0 ? [] : [R(n("R" + (1 + (at >> 2))), n("C" + (1 + at % 4)), 1)]; } },
  ky022: { on: ["+", "-"], els: ({ n }) => [R(n("S"), n("+"), 1e4)] },
  pump: { els: ({ n }) => [R(n("+"), n("-"), 8, "i")] },
  subpump: { els: ({ n }) => [R(n("5V"), n("GND"), 28, "i")] },
  aa6: { els: ({ n, x }) => [S(n("+"), n("-"), volts(x.value, 9), 1, "supply")] },
  makita: { els: ({ n, s }) => s.on ? [S(n("+"), n("-"), 18, 0.1, "supply")] : [] },
  mist: { els: ({ n }) => [R(n("5V"), n("GND"), 15, "i")] },
  magnet: { on: ["VCC", "GND"], think: ({ v, m }) => { m.pull = m.on && v("SIG") - v("GND") > 2; }, els: ({ n, m }) => [R(n("SIG"), n("GND"), 1e4), ...(m.pull ? [R(n("VCC"), n("GND"), 15)] : [])] },
  pwmmotor: chopper, pwmdimmer: chopper,
  a4988: stepstick("VMOT", "VDD", ["SLP"], ["EN", "MS1", "MS2", "MS3", "STEP", "DIR"]), drv8825: stepstick("VMOT", "GND", [], ["EN", "M0", "M1", "M2", "RST", "SLP", "STEP", "DIR"]), tmc2208: TMC, tmc2209: TMC,
  nema17: { els: ({ n }) => [R(n("A+"), n("A-"), 3), R(n("B+"), n("B-"), 3)] },
  rfrelay: { on: ["+", "-"], min: 8, els: ({ n, s, m }) => [R(n("COM"), n(m.on && s.on ? "NO" : "NC"), 0.1), ...(m.on ? [R(n("+"), n("-"), 400)] : [])] },
  mp1584: converter("IN-"), lm2596: converter("IN-"), lm2596d: converter("IN-"), xl4016: converter("IN-"), xhm401: converter("IN-"), buck24: converter("GND", 12),
  voltmeter: { els: ({ n }) => [R(n("+"), n("-"), 2000)] },
  vameter: { els: ({ n }) => [R(n("ohut-pun"), n("ohut-mus"), 2000), R(n("ohut-mus"), n("paksu-mus"), 0.01), R(n("ohut-kel"), n("paksu-mus"), 1e6), R(n("paksu-pun"), n("paksu-mus"), 0.02, "i")] },
  i2chub: { els: () => [] },

  // the starter kit
  tilt: { els: ({ n, s }) => s.on ? [R(n("1"), n("2"), 0.1)] : [] },
  irphoto: { els: ({ n, s }) => [R(n("A"), n("K"), 1e6 * 0.002 ** (s.ir / 100))] },
  lm35: { on: ["+VS", "GND"], min: 3.9, els: ({ n, s, m }) => [S(n("VOUT"), n("GND"), m.on ? Math.max(0, s.temp / 100) : 0, 10)] },
  irrx: { on: ["VCC", "GND"], els: ({ n }) => [R(n("DAT"), n("VCC"), 1e4)] },
  irtx: { on: ["VCC", "GND"], think: o => { o.m.lit = o.m.on && o.v("DAT") - o.v("GND") > 2; }, els: ({ n, m }) => [R(n("DAT"), n("GND"), 1e5), ...(m.lit ? [R(n("VCC"), n("GND"), 250, "led")] : [])] },
  track5000: { on: ["VCC", "GND"], els: o => [level("AO", s => 0.05 + 0.009 * s.dark)(o), level("DO", s => +(s.dark > 50))(o)] },
  servotester: { on: ["+", "-"], els: o => [level("S", () => 0.08, 1000, "+", "-")(o)] },
  ir1838: { on: ["VCC", "GND"], els: ({ n }) => [R(n("OUT"), n("VCC"), 3e4)] },
  waterlevel: black(s => 0.7 * Math.sqrt(s.wet / 100)),
  rgb5050: lamps(RGB, 150),
  seg1: digitLeds(["COM"]), seg4: digitLeds(["D1", "D2", "D3", "D4"]),
  matrix8: { els: ({ n, x }) => Array.from({ length: 64 }, (_, i) => { const r = n("R" + (1 + (i >> 3))), c = n("C" + (1 + i % 8)); return /BS|rivi\S* anod/i.test(x.value) ? D(r, c, 1.9, 12, "L" + i) : D(c, r, 1.9, 12, "L" + i); }) },
  lcd1602: { on: ["VDD", "VSS"], think: ({ v, m }) => { m.v0 = Math.round((v("V0") - v("VSS")) * 10) / 10; m.rw = v("RW") - v("VSS") > 2; }, els: ({ n }) => [R(n("VDD"), n("VSS"), 2000), R(n("VDD"), n("V0"), 1e4), R(n("VDD"), n("RW"), 1e5), D(n("A"), n("K"), 3, 100, "led")] },
  uln2003: {
    on: ["+", "-"], think: ({ v, m }) => { m.k = [1, 2, 3, 4].map(k => v("IN" + k) - v("-") > 2); },
    els: ({ n, m }) => [1, 2, 3, 4].flatMap(k => [R(n("IN" + k), n("-"), 2700), ...(m.k?.[k - 1] ? [R(n("ABCD"[k - 1]), n("-"), 8)] : [])])
  },
  stepper28: { els: ({ n }) => ["A", "B", "C", "D"].map(k => R(n("+"), n(k), 50)) },
  hc595: {
    on: ["VCC", "GND"], think: ({ v, m }) => { m.off = v("OE") - v("GND") > 2; m.clear = v("MR") - v("GND") < 2; },
    els: ({ n, v, s, m }) => { const u = v("VCC") - v("GND"), bit = (pin, on) => S(n(pin), n("GND"), on ? u : 0, 50); return m.on ? [bit("Q7S", s.sh >> 7 & 1), ...(m.off ? [] : [0, 1, 2, 3, 4, 5, 6, 7].map(k => bit("Q" + k, s.q >> k & 1)))] : []; }
  },
  max7219ic: { on: ["V+", "GND"], min: 3.9, els: ({ n, m }) => m.on ? [R(n("V+"), n("GND"), 300)] : [] },
  rc522: { on: ["3.3V", "GND"], els: ({ n, m }) => m.on ? [R(n("3.3V"), n("GND"), 130)] : [] },
  sdcard: { think: ({ v, m }) => { m.on = v("5V") - v("GND") > 4.4 || v("3V3") - v("GND") > 3; }, els: () => [] },
  ds1302: { on: ["VCC", "GND"], els: () => [] },
  soilcmp: { on: ["VCC", "GND"], els: o => [level("AO", s => 1 - 0.007 * s.wet)(o), level("DO", s => +(s.wet < 50))(o)] },
  mb102: { // its own adapter gives the power, when nothing is wired to DC+
    think: ({ v, wired, m }) => { m.on = !wired("DC+") || v("DC+") - v("DC-") > 6.4; },
    els: ({ n, x, m }) => { const [a, b = a] = (String(x.value).match(/3[.,]3|5|0/g) || ["5"]).map(number); return [...["-a", "-f", "DC-"].map(p => R(n(p), n("GND"), 0.01)), ...(m.on ? [["+a", a], ["+f", b], ["3.3V", 3.3], ["5V", 5]].filter(q => q[1]).map(([p, u]) => S(n(p), n("GND"), u, 0.2, p + ":supply")) : [])]; }
  },

  // the 45-in-1 sensor kit
  ky001: contact(() => false), ky002: contact(o => o.s.down), ky003: contact(o => o.m.on && o.s.on), ky004: contact(o => o.s.down), ky020: contact(o => o.s.on), ky021: contact(o => o.s.on), ky031: contact(o => o.s.down),
  ky027: { on: ["+", "GND"], els: o => [...contact(q => q.s.on, "GND").els(o), D(o.n("L"), o.n("GND"), 2, 150, "led")] },
  ky010: black(s => +!!s.on), ky035: black(s => 0.5 + 0.004 * s.mag, 100), ky039: black(() => 0.5),
  ky013: { els: ({ n, s }) => [R(n("+"), n("S"), ntc(s.temp)), R(n("S"), n("-"), 1e4)] },
  ky018: { els: ({ n, s }) => [R(n("+"), n("S"), 1e4), R(n("S"), n("-"), 200000 * 0.0015 ** (s.light / 100))] },
  ky024: red(s => 0.5 - 0.004 * s.mag, s => s.mag >= 50), ky025: red(s => s.on ? 0.02 : 0.95, s => s.on), ky026: red(s => 0.95 - 0.009 * s.fire, s => s.fire >= 50),
  ky028: red(s => { const r = ntc(s.temp); return r / (r + 1e4); }, s => s.temp >= 30), ky036: red(s => s.down ? 0.2 : 0.9, s => s.down),
  ky037: red(() => 0.5, s => s.sound >= 50), ky038: red(() => 0.5, s => s.sound >= 50),
  ky032: { on: ["+", "GND"], els: o => [level("OUT", s => +!s.on, 100, "+")(o)] },
  ky033: { on: ["VCC", "GND"], els: o => [level("OUT", s => +!!s.on, 100)(o)] },
  ky005: { els: ({ n }) => [D(n("S"), n("-"), 1.2, 12, "led")] }, ky008: { els: ({ n }) => [D(n("S"), n("-"), 2.1, 100, "led")] }, ky034: { els: ({ n }) => [D(n("S"), n("-"), 2.2, 100, "led")] },
  ky006: { els: ({ n }) => [R(n("S"), n("-"), 170, "i")] },
  ky009: lamps(RGB, 12, "-"), ky016: lamps(RGB, 150, "-"), ky011: lamps(TWO, 12, "-"), ky029: lamps(TWO, 12, "-")
};
PARTS.ky012 = PARTS.ky006;
PARTS.irremote = PARTS.ky022; PARTS.ttmotor = PARTS.dcmotor; PARTS.nema17b = PARTS.nema17; PARTS.trimmer = PARTS.pot;
const STRIP = { ws2812: "5V", ws2812panel: "5V", ws2812disc: "5V", ws2811: "12V", ws2813: "5V", ws2815: "12V", sk6812: "5V" };
for (const [t, p] of Object.entries(STRIP)) PARTS[t] = { strip: p, on: [p, "GND"], min: p === "12V" ? 8 : 0, els: ({ n, v, s }) => s.amps ? [R(n(p), n("GND"), Math.max(1, (p === "5V" ? 5 : 12) / s.amps))] : [] };
export const isStrip = x => x.type in STRIP;

// what the user can change while the simulation runs: [name in s, label, smallest, largest, start, unit]. When the largest is 1, it is a switch: [..., text when on, text when off]
export const CONTROLS = {
  pot: [["turn", "Asento", 0, 100, 50, "%"]], trimmer: [["turn", "Asento", 0, 100, 50, "%"]], ldr: [["light", "Valoisuus", 0, 100, 60, "%"]], soil: [["wet", "Kosteus", 0, 100, 40, "%"]],
  hcsr04: [["cm", "Etäisyys", 2, 400, 50, "cm"]], dht: [["temp", "Lämpötila", -20, 60, 21, "°C"], ["hum", "Ilmankosteus", 0, 100, 45, "%"]], ds18b20: [["temp", "Lämpötila", -40, 100, 21, "°C"]],
  joystick: [["x", "Vaaka", 0, 100, 50, "%"], ["y", "Pysty", 0, 100, 50, "%"]], pir: [["move", "Liikettä", 0, 1, 0, "liikettä", "ei liikettä"]],
  slidepot: [["turn", "Asento", 0, 100, 50, "%"]], mq9: [["gas", "Kaasua", 0, 100, 5, "%"]], pwmmotor: [["turn", "Nopeus", 0, 100, 50, "%"]], pwmdimmer: [["turn", "Kirkkaus", 0, 100, 50, "%"]],
  latch: [["on", "Painettu pohjaan", 0, 1, 0, "pohjassa", "ylhäällä"]], makita: [["on", "Kytkin", 0, 1, 1, "päällä", "pois"]], rocker: [["on", "Päällä", 0, 1, 0, "päällä", "pois"]], rfrelay: [["on", "Kaukosäädin", 0, 1, 0, "vetää", "lepää"]],
  track5000: [["dark", "Pinnan tummuus", 0, 100, 10, "%"]], servotester: [["turn", "Nuppi", 0, 100, 50, "%"], ["auto", "Edestakaisin", 0, 1, 0, "automaatti", "käsisäätö"]],
  tilt: [["on", "Kallistettu", 0, 1, 0, "johtaa", "ei johda"]], irphoto: [["ir", "Infrapunavaloa", 0, 100, 10, "%"]], lm35: [["temp", "Lämpötila", 0, 100, 21, "°C"]], waterlevel: [["wet", "Vettä", 0, 100, 0, "%"]], soilcmp: [["wet", "Kosteus", 0, 100, 30, "%"]],
  ky001: [["temp", "Lämpötila", -40, 100, 21, "°C"]], ky013: [["temp", "Lämpötila", -20, 100, 21, "°C"]], ky028: [["temp", "Lämpötila", -20, 100, 21, "°C"]], ky018: [["light", "Valoisuus", 0, 100, 60, "%"]],
  ky035: [["mag", "Magneetti", -100, 100, 0, "%"]], ky024: [["mag", "Magneetti", -100, 100, 0, "%"]], ky026: [["fire", "Liekki", 0, 100, 0, "%"]], ky037: [["sound", "Ääni", 0, 100, 0, "%"]], ky038: [["sound", "Ääni", 0, 100, 0, "%"]], ky039: [["bpm", "Syke", 40, 180, 70, "/min"]],
  ...Object.fromEntries(["ky003", "ky021", "ky025"].map(t => [t, [["on", "Magneetti lähellä", 0, 1, 0, "magneetti", "ei magneettia"]]])), ...Object.fromEntries(["ky020", "ky027"].map(t => [t, [["on", "Kallistettu", 0, 1, 0, "kallellaan", "suorassa"]]])),
  ky010: [["on", "Este raossa", 0, 1, 0, "este", "ei estettä"]], ky032: [["on", "Este edessä", 0, 1, 0, "este", "ei estettä"]], ky033: [["on", "Musta viiva", 0, 1, 0, "viiva", "vaalea pinta"]]
};
// parts that do something as long as the user holds them: the text of the button
export const PRESS = { button: "Paina", joystick: "Paina", ttp223: "Paina", ky004: "Paina", ky002: "Täräytä", ky031: "Koputa", ky036: "Kosketa" };
export const isSwitch = x => CONTROLS[x.type]?.[0][3] === 1 && x.type !== "pir"; // a tap on the drawing turns it

export const SOURCES = new Set(["battery", "aa6", "makita"]);

export class Circuit {
  constructor(p) {
    const up = new Map(), key = (x, pin) => x + "\n" + pin, find = k => { if (!up.has(k)) up.set(k, k); while (up.get(k) !== k) k = up.get(k); return k; }, join = (a, b) => up.set(find(a), find(b));
    const wired = new Set();
    for (const w of p.wires) { join(key(w.a.p, w.a.pin), key(w.b.p, w.b.pin)); wired.add(key(w.a.p, w.a.pin)); wired.add(key(w.b.p, w.b.pin)); }
    for (const x of p.parts) {
      const pins = defOf(x).pins, same = (a, b) => { const q = pins.filter(k => k.label === a || k.label === b); q.slice(1).forEach(k => join(key(x.id, q[0].id), key(x.id, k.id))); };
      if (defOf(x).bus) pins.forEach(q => join(key(x.id, q.id), key(x.id, pins[0].id)));
      if (defOf(x).board || defOf(x).joined) for (const l of new Set(pins.map(q => q.label))) same(l, l);
      if (x.type === "uno") { same("SDA", "A4"); same("SCL", "A5"); same("5V", "IOREF"); }
      if (x.type === "cncshield") { same("GND", "-"); for (const a of "XYZ") same(a + "-", a + "+"); if (pins.some(q => /^A[12][AB]$/.test(q.label) && wired.has(key(x.id, q.id)))) { same("SpnEn", "A.STEP"); same("SpnDir", "A.DIR"); } } // the jumpers are in place when there is a motor
    }
    this.boards = p.parts.filter(x => defOf(x).board);
    this.board = this.boards[0];
    const index = new Map(), node = (x, pin) => { const k = find(key(x.id, pin)); if (!index.has(k)) index.set(k, index.size); return index.get(k); };
    this.node = node;
    const source = p.parts.find(x => SOURCES.has(x.type));
    this.powered = !!(this.board || source);
    this.ground = this.board ? node(this.board, "GND") : source ? node(source, "-") : 0; // without a board, voltages are counted from the minus of a power source
    this.parts = p.parts.filter(x => !defOf(x).bus && !defOf(x).grid && !defOf(x).board).map(x => {
      const kind = PARTS[x.type], s = Object.fromEntries((CONTROLS[x.type] || []).map(c => [c[0], c[4]]));
      const o = { x, kind, s, m: {}, n: pin => node(x, pin), v: pin => this.volt[node(x, pin)] || 0, wired: pin => wired.has(key(x.id, pin)) };
      defOf(x).pins.forEach(q => o.n(q.id));
      return o;
    });
    this.unknown = this.parts.filter(o => !o.kind);
    this.gpio = new Map(); // number of a board pin -> its point
    this.fixed = [];
    if (this.board) {
      const b = this.board, n = l => node(b, l), has = l => defOf(b).pins.some(q => q.id === l);
      for (const q of defOf(b).pins) { const g = gpioOf(b, q.label); if (g !== undefined && !this.gpio.has(g)) this.gpio.set(g, node(b, q.id)); }
      defOf(b).pins.forEach(q => node(b, q.id));
      const five = has("5V") ? "5V" : "VIN";
      this.five = n(five);
      this.fixed.push(S(n(five), this.ground, 5, 0.2, "board:5V"));
      for (const l of ["3.3V", "3V3"]) if (has(l)) this.fixed.push(S(n(l), this.ground, 3.3, 0.5, "board:3,3V"));
    }
    this.logic = infoOf(this.board || {}).logic === "3.3 V" ? 3.3 : 5;
    this.size = index.size;
    this.volt = new Float64Array(this.size);
    this.amps = new Map();
    this.driven = () => false;
  }

  // pins: [{ node, v, r, tag }] = what the program does with the board's pins now
  solve(pins) {
    let els;
    for (let round = 0; round < 8; round++) {
      els = [...this.fixed, ...pins.map(q => S(q.node, this.ground, q.v, q.r, q.tag))];
      for (const o of this.parts) if (o.kind) for (const e of o.kind.els(o)) { e.tag = e.tag && `${o.x.id}:${e.tag}`; els.push(e); }
      this.linear(els);
      let changed = false;
      for (const o of this.parts) {
        if (!o.kind) continue;
        const before = JSON.stringify(o.m);
        if (o.kind.on) o.m.on = o.v(o.kind.on[0]) - o.v(o.kind.on[1]) > (o.kind.min || 2.7);
        o.kind.think?.(o);
        if (JSON.stringify(o.m) !== before) changed = true;
      }
      if (!changed) break;
    }
    // points that are joined to some voltage; the others float, and reading them gives anything
    const up = Array.from({ length: this.size }, (_, i) => i), find = i => { while (up[i] !== i) i = up[i]; return i; };
    for (const e of els) up[find(e.a)] = find(e.b);
    this.driven = i => find(i) === find(this.ground);
  }

  linear(els) {
    const n = this.size, ds = els.filter(e => e.k === "d");
    ds.forEach(d => { d.on = this.lit?.get(d.tag) ?? false; }); // start from the previous answer
    for (let turn = 0; turn < 60; turn++) {
      const g = Array.from({ length: n }, () => new Float64Array(n + 1));
      const add = (a, b, c, i) => { g[a][a] += c; g[b][b] += c; g[a][b] -= c; g[b][a] -= c; g[a][n] += i; g[b][n] -= i; };
      for (let i = 0; i < n; i++) g[i][i] += 1e-9;
      for (const e of els) if (e.a !== e.b) { if (e.k === "r") add(e.a, e.b, 1 / e.r, 0); else if (e.k === "s") add(e.a, e.b, 1 / e.r, e.v / e.r); else if (e.on) add(e.a, e.b, 1 / e.r, e.vf / e.r); }
      g[this.ground].fill(0); g[this.ground][this.ground] = 1;
      for (let c = 0; c < n; c++) for (let r = c + 1; r < n; r++) { const f = g[r][c] / g[c][c]; if (f) for (let k = c; k <= n; k++) g[r][k] -= f * g[c][k]; }
      for (let r = n - 1; r >= 0; r--) { let s = g[r][n]; for (let k = r + 1; k < n; k++) s -= g[r][k] * this.volt[k]; this.volt[r] = s / g[r][r]; }
      const wrong = ds.filter(d => { const u = this.volt[d.a] - this.volt[d.b] - d.vf; return d.on ? u < -1e-9 : u > 1e-6; });
      if (!wrong.length) break;
      (turn < 15 ? wrong : wrong.slice(0, 1)).forEach(d => { d.on = !d.on; });
    }
    this.lit = new Map(ds.map(d => [d.tag, d.on]));
    this.amps = new Map();
    for (const e of els) if (e.tag) { const u = e.a === e.b ? 0 : this.volt[e.a] - this.volt[e.b]; this.amps.set(e.tag, e.k === "s" ? (e.v - u) / e.r : e.k === "r" ? u / e.r : e.on ? (u - e.vf) / e.r : 0); }
  }

  // the parts whose pin is on the same wire as a point, also behind a small resistor
  reach(node) {
    const seen = new Set([node]), queue = [node];
    while (queue.length) { const at = queue.shift(); for (const o of this.parts) if (o.x.type === "resistor" && ohms(o.x.value, 1000) <= 1000) for (const [a, b] of [["1", "2"], ["2", "1"]]) if (o.n(a) === at && !seen.has(o.n(b)) && o.n(b) !== this.ground) { seen.add(o.n(b)); queue.push(o.n(b)); } }
    return seen;
  }
  on(node, type, pin) { const r = this.reach(node); return this.parts.filter(o => (typeof type === "function" ? type(o.x) : [].concat(type).includes(o.x.type)) && [].concat(pin).some(q => r.has(o.n(q)))); }
}

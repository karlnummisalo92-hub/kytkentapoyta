// parts.js - the component library: what each part looks like and which pins it has.
// To add a part, add one entry to LIBRARY here and its meaning to describe.js. "value" is only an example shown in the empty field.
// values: the values that the user has, for a menu; asks: what the menu asks for, "arvo" if it is not given. bus: all pins are one point. joined: pins with the same name are one point. hidden: not in the part list, but old projects can have it.

export const STEP = 20; // distance between two pins

const pinId = (label, used) => {
  let id = label, n = 2;
  while (used.has(id)) id = label + "_" + n++;
  used.add(id);
  return id;
};

// Turns { t: "VCC GND", b: ..., l: ..., r: ... } into pins with positions.
// "." leaves an empty place. offset = where the first pin of that side sits.
function layout(w, h, sides) {
  const used = new Set(), pins = [];
  for (const side of ["l", "r", "t", "b"]) {
    if (!sides[side]) continue;
    const labels = sides[side].split(" ");
    const len = (labels.length - 1) * STEP, room = side === "l" || side === "r" ? h : w;
    const start = sides[side + "0"] ?? (room - len) / 2;
    labels.forEach((label, i) => {
      if (label === ".") return;
      const at = start + i * STEP;
      const [x, y] = side === "l" ? [0, at] : side === "r" ? [w, at] : side === "t" ? [at, 0] : [at, h];
      pins.push({ id: pinId(label, used), label, side, x, y });
    });
  }
  return pins;
}

const part = (name, cat, w, h, color, sides, art = "", extra = {}) => ({ name, cat, w, h, color, art, pins: layout(w, h, sides), ...extra });

const chip = (x, y, w, h) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="3" fill="#23272b"/>`;
const metal = (x, y, w, h) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="3" fill="#b9c0c4" stroke="#8b9398"/>`;

const box = (x, y, w, h, fill, rx = 3) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${fill}"/>`;
const dot = (x, y, r, fill, stroke = "none") => `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}" stroke="${stroke}"/>`;
const screen = (x, y, w, h, fill = "#0d1117") => box(x, y, w, h, fill);
const knob = (x, y, r, fill = "#23272b") => dot(x, y, r, fill) + `<path d="M${x} ${y}l${r * 0.55} ${-r * 0.55}" stroke="#fff" stroke-width="4" stroke-linecap="round"/>`;
const coil = (x, y, r) => dot(x, y, r, "#23272b") + dot(x, y, r * 0.55, "#c07a3a");
const can = (x, y, r) => dot(x, y, r, "#c4cacd", "#5c656b") + `<path d="M${x - r * 0.8} ${y + r * 0.55}h${r * 1.6}" stroke="#23272b" stroke-width="4"/>`;

// A seven-segment digit: the eight lines a b c d e f g and the point, in the order of the bits that the display chips use.
export const digit = (x, y, w, h) => { const m = y + h / 2, r = x + w, b = y + h; return [`M${x + 2} ${y}h${w - 4}`, `M${r} ${y + 2}V${m - 2}`, `M${r} ${m + 2}V${b - 2}`, `M${x + 2} ${b}h${w - 4}`, `M${x} ${m + 2}V${b - 2}`, `M${x} ${y + 2}V${m - 2}`, `M${x + 2} ${m}h${w - 4}`, `M${r + 6} ${b}h.1`]; };
const row = (n, x, step, y, w, h) => Array.from({ length: n }, (_, i) => [x + i * step, y, w, h]);
// where the digits of each display are, from left to right; simview.js lights them
export const DIGITS = { seg1: [[38, 44, 40, 72]], seg4: row(4, 26, 50, 38, 28, 54), tm1637: row(4, 24, 29, 24, 17, 34), tm1637x6: row(6, 24, 33, 24, 19, 34), max7219: row(8, 50, 31, 36, 18, 36) };
const digits = type => `<path d="${DIGITS[type].flatMap(d => digit(...d).slice(0, 7)).join("")}" stroke="#3a4046" stroke-width="4" stroke-linecap="round" fill="none"/>`;
// The keys of a part, in its own coordinates: [name, x, y, width, height]. circuit.js tells what they do.
const keys = (names, cols, x, y, dx, dy, w, h) => names.split(" ").map((n, i) => [n, x + i % cols * dx, y + Math.floor(i / cols) * dy, w, h]);
export const KEYS = {
  keypad: keys("1 2 3 A 4 5 6 B 7 8 9 C * 0 # D", 4, 18, 14, 38, 34, 30, 26),
  ttp226: keys("1 2 3 4 5 6 7 8", 4, 14, 14, 50, 44, 42, 36),
  irremote: [["▲", 62, 14, 26, 20], ["◀", 32, 38, 26, 20], ["OK", 62, 38, 26, 20], ["▶", 92, 38, 26, 20], ["▼", 62, 62, 26, 20], ...keys("1 2 3 4 5 6 7 8 9 * 0 #", 3, 32, 90, 30, 24, 26, 20)]
};
KEYS.ky022 = KEYS.ir1838 = KEYS.irrx = KEYS.irremote.map(([n]) => [n]); // the same remote control, but it is not in the drawing
KEYS.rc522 = [["Kortti"], ["Avain"]]; // the two tags of the kit
const drawKeys = (type, fill, ink) => KEYS[type].map(([n, x, y, w, h]) => `${box(x, y, w, h, fill, 5)}<text x="${x + w / 2}" y="${y + h / 2}" text-anchor="middle" dominant-baseline="central" style="fill:${ink}">${n}</text>`).join("");

const TEAL = "#00878f", BLUE = "#1f5fa8", DARK = "#2f353a", GREEN = "#2c7a4b", PURPLE = "#5b3f8c", RED = "#a8323a", PALE = "#d9dedb", BLACK = "#1b1f22", GRASS = "#2e8b4d";

const BOARD = "Kehityslevyt", SENSE = "Anturit", SCREEN = "Näytöt", LIGHT = "Valot", INPUT = "Painikkeet ja säätimet", MOVE = "Moottorit ja ohjaus", RADIO = "Radio, ääni ja muut moduulit", POWER = "Virransyöttö ja mittarit", BASIC = "Peruskomponentit", KIT = "Anturisarja (KY-moduulit)";

// addressable LED strips: the data goes in at the left end and out at the right end
const strip = (name, power, inn, out, led, value) => part("LED-nauha " + name, LIGHT, 200, inn.length > 1 ? 100 : 80, DARK, { l: [power, ...inn, "GND"].join(" "), r: [power, ...out, "GND"].join(" ") },
  [64, 89, 114].map(x => `<rect x="${x}" y="${inn.length > 1 ? 39 : 29}" width="22" height="22" rx="2" fill="#f4f4f4"/><circle cx="${x + 11}" cy="${inn.length > 1 ? 50 : 40}" r="7" fill="${led}"/>`).join(""), { value, joined: true });
const HIDDEN = { hidden: true };

const NANO = { l: "D13 3V3 AREF A0 A1 A2 A3 A4 A5 A6 A7 5V RST GND VIN", r: "D12 D11 D10 D9 D8 D7 D6 D5 D4 D3 D2 GND RST RX0 TX1" };
const ESP30 = { l: "EN VP VN D34 D35 D32 D33 D25 D26 D27 D14 D12 D13 GND VIN", r: "D23 D22 TX0 RX0 D21 D19 D18 D5 TX2 RX2 D4 D2 D15 GND 3V3" };
// a board that sits on an adapter with screw terminals
const terminals = art => box(0, 12, 46, 316, GRASS) + box(174, 12, 46, 316, GRASS) + art;
// a stepper motor driver module on two rows of eight pins
const stepstick = (name, color, l, r, value) => part("Askelmoottoriajuri " + name, MOVE, 150, 180, color, { l, r }, chip(56, 54, 38, 38) + dot(75, 120, 9, "#b9c0c4") + `<path d="M75 113v14" stroke="#23272b" stroke-width="3"/>`, { value, joined: true });
const NEMA = metal(24, 14, 72, 72) + dot(60, 50, 22, "#4a5156") + dot(60, 50, 8, "#dfe4e6");
const nema = (name, model) => part(`${name} (${model})`, MOVE, 120, 120, "#2b2f33", { b: "A+ A- B+ B-" }, NEMA);
// a voltage converter: a coil and two capacitors between the terminals
const converter = (name, w, color, art = "") => part(name, POWER, w, 80, color, { l: "IN+ IN-", r: "OUT+ OUT-" }, art, { value: "5 V ulos" });
const breadboard = (n, all) => {
  const w = n * STEP + (n > 20 ? 100 : 20), x0 = n > 20 ? 60 : 20, big = n > 20, h = big ? 240 : 190, a = Array.from({ length: n }, (_, i) => i + 1);
  const holes = y => `M${x0} ${y}h${(n - 1) * STEP + 1}`, rows = (big ? [76, 88, 100] : [50, 64, 78]).flatMap(y => [y, h - y]);
  const rails = big ? [40, 60, 180, 200].map((y, i) => `<path d="M46 ${y}H${w - 46}" stroke="${i % 2 ? "#1c7ed6" : "#d62828"}" stroke-width="2"/>`).join("") : "";
  return part(`Koekytkentälevy, ${all} reikää`, BASIC, w, h, "#eef0ee", { t: a.map(i => i + "a").join(" "), t0: x0, b: a.map(i => i + "f").join(" "), b0: x0, ...(big ? { l: "+a -a . . . . . +f -f", r: "+a -a . . . . . +f -f" } : {}) },
    rails + `<path d="${rows.map(holes).join("")}" stroke="#9aa5a0" stroke-width="5" stroke-linecap="round" stroke-dasharray="0 20" fill="none"/>` + box(8, h / 2 - 5, w - 16, 10, "#d3d9d5"), { joined: true, grid: true });
};

// the modules of the 45-in-1 sensor kit: the pins are on the right side, from top to bottom in the order of the real board. NC = not connected.
const ky = (name, no, pins, art, extra) => part(`${name} KY-${no}`, KIT, 120, pins.split(" ").length > 3 ? 100 : 80, BLACK, { r: pins }, art, extra);
const kyRed = (name, no, art) => part(`${name} KY-${no}`, KIT, 160, 100, RED, { r: "DO + GND AO" }, box(58, 14, 40, 26, "#1c6fd6") + dot(90, 27, 5, "#c9a24b") + chip(64, 54, 26, 28) + art);
const legs = (y, w = 26) => `<path d="M40 ${y - 8}h${w}M40 ${y}h${w}M40 ${y + 8}h${w}" stroke="#b9c0c4" stroke-width="2.5"/>`;
const to92 = legs(40) + box(12, 26, 30, 28, "#3a4046", 5); // a small transistor package that lies on the edge of the board
const glass = (x, y, w, h) => box(x, y, w, h, "#dfe9ee", 8);
const clear = (x, y, r) => dot(x, y, r, "#e8eef1", "#8b9398") + dot(x, y, r * 0.45, "#b9c0c4");
const twoLed = r => `<path d="M42 32h26M42 40h26M42 48h26" stroke="#b9c0c4" stroke-width="2.5"/>` + dot(28, 40, r, "#eceff0", "#8b9398");
const mic = r => dot(28, 50, r, "#23272b", "#c4cacd");
// a chip on two rows of pins: pin 1 is at the lower left corner
const dip = (name, cat, b, t, text) => { const w = b.split(" ").length * STEP + 40; return part(name, cat, w, 120, BLACK, { b, t }, `<path d="M0 52a8 8 0 0 1 0 16z" fill="#8b9398"/><text x="${w / 2}" y="60" text-anchor="middle" dominant-baseline="central">${text}</text>`, { joined: true }); };
const CATHODE = { value: "yhteinen katodi" };

export const discAt = [[65, 56], ...[0, 1, 2, 3, 4, 5].map(i => [65 + 32 * Math.sin(i * Math.PI / 3), 56 - 32 * Math.cos(i * Math.PI / 3)].map(Math.round))]; // the LEDs of the disc: the middle one is number 0

// the resistors that the user has, for the menu of a resistor: a kit of 75 values (1/4 W), and some values of 1 W
export const RESISTORS = [
  ["1–82 Ω", "Ω", "1 2,2 4,7 5,6 7,5 8,2 10 15 22 27 33 39 47 56 68 75 82"],
  ["100–820 Ω", "Ω", "100 120 150 180 200 220 270 330 390 470 510 680 820"],
  ["1–8,2 kΩ", "kΩ", "1 1,5 2 2,2 3 3,3 3,9 4,7 5,1 5,6 6,8 7,5 8,2"],
  ["10–82 kΩ", "kΩ", "10 15 20 22 33 39 47 51 56 68 75 82"],
  ["100–750 kΩ", "kΩ", "100 120 150 180 200 220 300 330 470 510 560 680 750"],
  ["1–10 MΩ", "MΩ", "1 1,5 2 3,3 4,7 5,6 10"],
  ["Tehoa kestävät, 1 W", "kΩ 1 W", "1 1,5 2 2,7 5,1 7,5"]
].map(([name, unit, list]) => [name, list.split(" ").map(v => `${v} ${unit}`)]);

// the transistors that the user has
export const TRANSISTORS = [["Omat transistorit", ["IRLZ44N"]]];

export const LIBRARY = {
  uno: part("Arduino Uno", BOARD, 420, 240, TEAL, {
    t: "SCL SDA AREF GND 13 12 11 10 9 8 . 7 6 5 4 3 2 1 0", t0: 40,
    b: "IOREF RESET 3.3V 5V GND GND VIN . A0 A1 A2 A3 A4 A5", b0: 140
  }, metal(-14, 60, 62, 52) + chip(200, 128, 150, 34) + `<rect x="-6" y="168" width="58" height="40" rx="3" fill="#23272b"/>`, { board: true, nameAt: [230, 92] }),
  nano: part("Arduino Nano", BOARD, 120, 340, TEAL, NANO, metal(42, -8, 36, 34) + chip(46, 140, 28, 60), { board: true }),
  esp32: part("ESP32 DevKit (30 pinniä)", BOARD, 140, 340, DARK, ESP30, metal(46, 14, 48, 84) + metal(54, 312, 32, 36), { board: true }),
  d1mini: part("Wemos D1 mini (ESP8266)", BOARD, 130, 200, BLUE, {
    l: "RST A0 D0 D5 D6 D7 D8 3V3", r: "TX RX D1 D2 D3 D4 GND 5V"
  }, metal(42, 14, 46, 70) + metal(48, 174, 34, 34), { board: true }),
  nanoterm: part("Arduino Nano ruuviliittimillä", BOARD, 220, 340, BLUE, NANO, terminals(box(66, 10, 88, 320, TEAL) + metal(92, 0, 36, 34) + chip(96, 140, 28, 60)), { board: true }),
  esp32term: part("ESP32 ruuviliittimillä (30 pinniä)", BOARD, 220, 340, BLACK, ESP30, terminals(box(62, 10, 96, 320, DARK) + metal(86, 22, 48, 84) + metal(94, 306, 32, 30)), { board: true }),
  esp32dev: part("ESP32 DevKitC (38 pinniä)", BOARD, 150, 420, DARK, {
    l: "3V3 EN VP VN 34 35 32 33 25 26 27 14 12 GND 13 SD2 SD3 CMD 5V", r: "GND 23 22 TX RX 21 GND 19 18 5 17 16 4 0 2 15 SD1 SD0 CLK"
  }, metal(51, 14, 48, 84) + metal(59, 392, 32, 34), { board: true }),
  cncshield: part("Arduino Uno + CNC Shield V3", BOARD, 460, 300, RED, {
    t: "X.STEP X.DIR Y.STEP Y.DIR Z.STEP Z.DIR A.STEP A.DIR EN", b: "X2B X2A X1A X1B . Y2B Y2A Y1A Y1B . Z2B Z2A Z1A Z1B . A2B A2A A1A A1B", b0: 50,
    l: "+ - . 5V 3V3 GND GND RST SDA SCL RX TX", r: "X- X+ Y- Y+ Z- Z+ SpnEn SpnDir CoolEn Abort Hold Resume GND"
  }, [["X", 80], ["Y", 180], ["Z", 280], ["A", 380]].map(([a, x]) => box(x - 32, 128, 12, 84, "#e3b505", 2) + box(x + 20, 128, 12, 84, "#e3b505", 2) + chip(x - 12, 146, 24, 48) + `<text x="${x}" y="116" text-anchor="middle">${a}</text>`).join(""), { board: true, nameAt: [230, 88], value: "A4988-ajurit, 1/16 askel" }),

  led: part("LED", LIGHT, 50, 56, PALE, { b: "A K" }, `<circle cx="25" cy="22" r="15" fill="#e5383b" stroke="#a3161a"/><circle cx="20" cy="17" r="4" fill="#fff" opacity=".55"/>`, { value: "punainen" }),
  rgbled: part("RGB-LED", LIGHT, 90, 60, PALE, { b: "R COM G B" }, `<circle cx="45" cy="20" r="14" fill="#fff" stroke="#888"/><circle cx="39" cy="23" r="5" fill="#e5383b"/><circle cx="51" cy="23" r="5" fill="#2b7fff"/><circle cx="45" cy="14" r="5" fill="#27a844"/>`, { value: "yhteinen katodi" }),
  ws2812: strip("WS2812B (5 V)", "5V", ["DIN"], ["DOUT"], "#ffd166", "30 lediä"),
  ws2811: { ...strip("WS2811 (12 V)", "12V", ["DIN"], ["DOUT"], "#7cc4ff", "20 kolmen ledin ryhmää"), ...HIDDEN },
  ws2813: { ...strip("WS2813 (5 V)", "5V", ["DIN", "BIN"], ["DOUT", "BOUT"], "#9be08a", "30 lediä"), ...HIDDEN },
  ws2815: { ...strip("WS2815 (12 V)", "12V", ["DIN", "BIN"], ["DOUT", "BOUT"], "#ff9d7a", "60 lediä"), ...HIDDEN },
  sk6812: { ...strip("SK6812 RGBW (5 V)", "5V", ["DIN"], ["DOUT"], "#fff3d6", "30 lediä"), ...HIDDEN },
  ws2812panel: part("LED-paneeli WS2812B 8x32", LIGHT, 380, 140, BLACK, { t: "DIN GND 5V . . . . . GND 5V . . . . . 5V GND DOUT" }, `<path d="${Array.from({ length: 8 }, (_, i) => `M35 ${54 + i * 10}h311`).join("")}" stroke="#4a5156" stroke-width="7" stroke-dasharray="7 3" fill="none"/>`, { joined: true }),
  ws2812disc: part("LED-kiekko WS2812, 7 lediä", LIGHT, 130, 140, BLACK, { b: "5V GND DIN DOUT" }, dot(65, 56, 50, "#2b2f33") + discAt.map(([x, y]) => box(x - 9, y - 9, 18, 18, "#f4f4f4", 2)).join(""), { joined: true }),
  strip12: part("LED-lista 12 V (yksivärinen)", LIGHT, 200, 70, "#eef0ee", { l: "+ -", r: "+ -" }, [44, 72, 100, 128].map(x => box(x, 25, 20, 20, "#ffe2a6", 2)).join(""), { value: "2 m, 24 W", joined: true }),
  cctstrip: part("LED-nauha 12 V, lämmin ja kylmä valkoinen", LIGHT, 200, 80, "#eef0ee", { l: "12V WW CW", r: "12V WW CW" }, [44, 72, 100, 128].map((x, i) => box(x, 30, 20, 20, i % 2 ? "#dcebff" : "#ffd58a", 2)).join(""), { value: "5 m, 180 lediä/m", joined: true }),
  ledwired: part("Mini-LED johdoilla (0402/0603)", LIGHT, 80, 60, PALE, { b: "+ -" }, `<path d="M30 60C30 30 38 40 38 22M50 60C50 30 42 40 42 22" stroke="#8b9398" stroke-width="2" fill="none"/>` + dot(40, 18, 9, "#ffe9b0", "#b98a2b"), { value: "lämmin valkoinen" }),
  ledflash: part("Vilkkuva LED 3 mm (punainen–sininen)", LIGHT, 50, 56, PALE, { b: "A K" }, `<path d="M25 7a15 15 0 0 0 0 30z" fill="#e5383b"/><path d="M25 7a15 15 0 0 1 0 30z" fill="#2b7fff"/>`),
  rgbslow: part("RGB-LED johdoilla 12 V (vaihtaa väriä)", LIGHT, 80, 60, PALE, { b: "+ -" }, dot(40, 20, 15, "#fff", "#888") + dot(34, 23, 5, "#e5383b") + dot(46, 23, 5, "#2b7fff") + dot(40, 14, 5, "#27a844")),
  filament: part("Hehkulanka-LED 3 V, 100 mA", LIGHT, 140, 34, PALE, { l: "+", r: "-" }, `<path d="M0 17h140" stroke="#8b9398" stroke-width="3"/>` + box(24, 10, 92, 14, "#f0b33c", 7), { bare: true }),
  streetlamp: part("Pienoiskatuvalo", LIGHT, 80, 100, PALE, { b: "+ -" }, `<path d="M40 74V20q0-8 14-8" stroke="#4a5156" stroke-width="4" fill="none"/>` + box(50, 8, 18, 9, "#ffe9b0")),
  trafficlight: part("Pienoisliikennevalo", LIGHT, 100, 130, PALE, { b: "R Y G COM" }, box(34, 6, 32, 88, "#23272b", 6) + dot(50, 22, 10, "#7d2023") + dot(50, 50, 10, "#7d6a1c") + dot(50, 78, 10, "#1e6b35"), { value: "yhteinen katodi" }),
  railsignal: part("Pienoisopastin (vihreä ja punainen)", LIGHT, 90, 100, PALE, { b: "G R COM" }, box(29, 4, 32, 62, "#23272b", 10) + dot(45, 20, 9, "#1e6b35") + dot(45, 48, 9, "#7d2023"), { value: "yhteinen katodi" }),
  rgb5050: part("RGB-LED-moduuli 5050 (pyöreä, punainen)", LIGHT, 110, 110, PALE, { b: "COM R G B" }, dot(55, 38, 34, RED) + box(43, 26, 24, 24, "#f4f4f4") + dot(55, 38, 8, "#dfe4e6", "#8b9398"), CATHODE),
  lcd1602: part("LCD 16x2 (16 pinniä, ilman I2C:tä)", SCREEN, 380, 150, GREEN, { t: "VSS VDD V0 RS RW E D0 D1 D2 D3 D4 D5 D6 D7 A K", t0: 40 }, box(56, 60, 268, 70, "#2456d6"), { value: "sininen" }),
  seg1: part("Numeronäyttö, 1 numero (10 pinniä)", SCREEN, 120, 160, BLACK, { t: "G F COM A B", b: "E D COM C DP" }, digits("seg1"), { ...CATHODE, joined: true }),
  seg4: part("Numeronäyttö, 4 numeroa (12 pinniä)", SCREEN, 240, 150, BLACK, { t: "D1 A F D2 D3 B", b: "E D DP C G D4" }, digits("seg4"), CATHODE),
  matrix8: part("LED-matriisi 8x8 (16 pinniä)", SCREEN, 200, 260, BLACK, { t: "C8 C7 R2 C1 R4 C6 C4 R1", b: "R5 R7 C2 C3 R8 C5 R6 R3" }, `<path d="${Array.from({ length: 8 }, (_, i) => `M30 ${60 + i * 20}h141`).join("")}" stroke="#4a5156" stroke-width="15" stroke-linecap="round" stroke-dasharray="0 20" fill="none"/>`, { value: "rivit katodeja (1088AS)" }),
  lcd: part("LCD 16x2 (I2C)", SCREEN, 240, 110, GREEN, { l: "GND VCC SDA SCL" }, `<rect x="56" y="26" width="168" height="58" rx="3" fill="#b6d957" stroke="#1d5232"/>`),
  oled: part("OLED 0,96\" (I2C)", SCREEN, 120, 110, BLUE, { t: "GND VCC SCL SDA" }, `<rect x="12" y="46" width="96" height="52" rx="3" fill="#0d1117"/>`, { value: "128x64" }),
  oled091: part("OLED 0,91\" (I2C)", SCREEN, 170, 90, BLUE, { l: "GND VCC SCL SDA" }, screen(42, 22, 116, 46), { value: "128x32" }),
  lcd2004: part("LCD 20x4 (I2C)", SCREEN, 300, 150, GREEN, { l: "GND VCC SDA SCL" }, `<rect x="56" y="22" width="228" height="106" rx="3" fill="#2456d6" stroke="#142c6b"/>`),
  pcf8574: part("I2C-sovitin LCD-näytölle (HW-061)", SCREEN, 370, 90, BLACK, { l: "GND VCC SDA SCL", t: "VSS VDD V0 RS RW E D0 D1 D2 D3 D4 D5 D6 D7 A K", t0: 55 }, chip(150, 46, 60, 26) + box(240, 44, 30, 30, "#1c6fd6")),
  lcd12864: part("LCD 12864 ST7567S (I2C)", SCREEN, 160, 140, GREEN, { t: "GND VCC SCL SDA" }, screen(14, 46, 132, 78, "#20303a"), { value: "128x64" }),
  tft28: part("Värinäyttö TFT 2,8\" (SPI)", SCREEN, 300, 300, RED, { l: "VCC GND CS RESET DC SDI SCK LED SDO T_CLK T_CS T_DIN T_DO T_IRQ", r: "SD_CS SD_MOSI SD_MISO SD_SCK" }, screen(58, 24, 172, 252), { value: "ILI9341, 240x320" }),
  tft24: part("Värinäyttö TFT 2,4\" (SPI, 8 pinniä)", SCREEN, 200, 260, BLUE, { t: "GND VCC SCL SDA RST DC CS BL" }, screen(16, 44, 168, 200), { value: "240x320" }),
  tft19: part("Värinäyttö TFT 1,9\" (SPI)", SCREEN, 300, 180, BLUE, { r: "GND VCC SCL SDA RES DC CS BLK" }, screen(24, 26, 212, 128), { value: "ST7789, 170x320" }),
  tft144: part("Värinäyttö TFT 1,44\" (SPI)", SCREEN, 220, 180, RED, { l: "VCC GND CS RESET A0 SDA SCK LED" }, screen(54, 16, 150, 148), { value: "ST7735, 128x128" }),
  tm1637: part("Numeronäyttö TM1637, 4 numeroa", SCREEN, 190, 90, BLUE, { r: "CLK DIO VCC GND" }, screen(12, 12, 136, 58) + digits("tm1637")),
  tm1637x6: part("Numeronäyttö TM1637, 6 numeroa", SCREEN, 270, 90, BLACK, { r: "VCC GND DIO CLK" }, screen(12, 12, 214, 58, "#0a0c0e") + digits("tm1637x6")),
  max7219: part("Numeronäyttö MAX7219, 8 numeroa", SCREEN, 340, 110, BLUE, { l: "VCC GND DIN CS CLK", r: "VCC GND DOUT CS CLK" }, screen(40, 24, 260, 62) + digits("max7219"), { joined: true }),
  max7219matrix: part("LED-matriisi MAX7219 8x32", SCREEN, 420, 120, BLUE, { r: "VCC GND DIN CS CLK", l: "VCC GND DOUT CS CLK" }, [50, 130, 210, 290].map(x => screen(x + 1, 20, 78, 80)).join("") + `<path d="${Array.from({ length: 8 }, (_, i) => `M55 ${25 + i * 10}h311`).join("")}" stroke="#4a5156" stroke-width="7" stroke-linecap="round" stroke-dasharray="0 10" fill="none"/>`, { joined: true }),

  hcsr04: part("Etäisyysanturi HC-SR04", SENSE, 170, 90, BLUE, { b: "VCC TRIG ECHO GND" }, [42, 128].map(x => `<circle cx="${x}" cy="32" r="24" fill="#c4cacd" stroke="#8b9398"/><circle cx="${x}" cy="32" r="15" fill="#4a5156"/>`).join("")),
  dht: part("Lämpö ja kosteus DHT11/DHT22", SENSE, 80, 110, BLUE, { b: "VCC DATA GND" }, `<rect x="16" y="10" width="48" height="50" rx="4" fill="#eef3f7"/>` + [20, 30, 40, 50].map(y => `<path d="M24 ${y}h32" stroke="#8fa3b3" stroke-width="3"/>`).join(""), { value: "DHT22" }),
  bme280: part("BME280/BMP280 (I2C)", SENSE, 100, 80, PURPLE, { b: "VIN GND SCL SDA" }, metal(38, 12, 24, 20)),
  ds18b20: part("Lämpöanturi DS18B20", SENSE, 70, 76, PALE, { b: "GND DATA VDD" }, `<path d="M15 34V24a20 16 0 0 1 40 0v10z" fill="#23272b"/>`),
  pir: part("Liikeanturi PIR HC-SR501", SENSE, 100, 100, GREEN, { b: "VCC OUT GND" }, `<circle cx="50" cy="38" r="28" fill="#f6f7f4" stroke="#c4cac4"/><path d="M50 10v56M22 38h56" stroke="#d6dbd6"/>`),
  soil: part("Maankosteusanturi", SENSE, 80, 120, DARK, { t: "VCC GND AOUT" }, `<path d="M16 112V62h48v50l-8 6V74H24v44z" fill="#c9a24b"/>`),
  ldr: part("Valovastus (LDR)", SENSE, 50, 56, PALE, { b: "1 2" }, `<circle cx="25" cy="22" r="15" fill="#e9b872" stroke="#a87530"/><path d="M16 16h18l-18 6h18l-18 6h18" fill="none" stroke="#a83a1f" stroke-width="2"/>`),
  scd41: part("Hiilidioksidianturi SCD41 (I2C)", SENSE, 100, 90, BLUE, { b: "GND VDD SCL SDA" }, metal(34, 8, 32, 32) + box(41, 14, 18, 18, "#fff")),
  ccs811: part("Ilmanlaatuanturi CCS811 (I2C)", SENSE, 180, 80, PURPLE, { b: "VCC GND SCL SDA WAK INT RST ADD" }, metal(80, 12, 20, 20)),
  sgp30: part("Ilmanlaatuanturi SGP30 (I2C)", SENSE, 100, 80, BLACK, { b: "VCC GND SDA SCL" }, metal(40, 12, 20, 20)),
  sgp41: part("Ilmanlaatuanturi SGP41 (I2C)", SENSE, 100, 80, PURPLE, { b: "VIN GND SCL SDA" }, metal(40, 12, 20, 20)),
  mq9: part("Kaasuanturi MQ-9 (häkä ja palavat kaasut)", SENSE, 110, 110, BLUE, { b: "VCC GND DO AO" }, dot(55, 42, 32, "#b9c0c4", "#8b9398") + dot(55, 42, 22, "#8b9398") + `<path d="M39 34h32M36 42h38M39 50h32M47 26v32M55 22v40M63 26v32" stroke="#6e777d"/>`),
  veml7700: part("Valoanturi VEML7700 (I2C)", SENSE, 120, 90, BLUE, { b: "VIN 3Vo GND SCL SDA" }, box(48, 14, 24, 24, "#f4f4f4") + dot(60, 26, 6, "#23272b")),
  mpu6050: part("Kiihtyvyysanturi MPU-6050", SENSE, 180, 80, BLUE, { b: "VCC GND SCL SDA XDA XCL AD0 INT" }, chip(78, 14, 24, 24)),

  waterlevel: part("Vedenpinnan anturi", SENSE, 200, 80, RED, { r: "S + -" }, `<path d="M8 12h120M8 26h120M8 40h120M8 54h120M8 68h120" stroke="#dfe4e6" stroke-width="4"/>`),
  track5000: part("Viivanseuranta-anturi TCRT5000", SENSE, 100, 170, BLUE, { b: "VCC GND DO AO" }, box(26, -8, 48, 38, BLACK) + dot(39, 11, 9, "#6b8fc9") + dot(61, 11, 9, "#2b2f33", "#5c656b") + chip(36, 72, 28, 24) + dot(50, 52, 8, PALE, "#8b9398")),
  soilcmp: part("Maankosteusanturi, haarukka ja vertailukortti", SENSE, 230, 100, BLUE, { r: "VCC GND DO AO" }, box(-4, 8, 104, 84, PALE) + `<path d="M96 20H8l-8 9 8 9h64v24H8l-8 9 8 9h88z" fill="#c9a24b"/><path d="M12 29h54M12 71h54" stroke="#eceff0" stroke-width="6"/><path d="M96 42h16M96 58h16" stroke="#d62828" stroke-width="3"/>` + chip(116, 12, 26, 24) + box(116, 48, 36, 36, "#1c6fd6") + dot(134, 66, 9, "#8fc0ff")),
  lm35: part("Lämpöanturi LM35DZ", SENSE, 80, 76, PALE, { b: "+VS VOUT GND" }, `<path d="M20 34V24a20 16 0 0 1 40 0v10z" fill="#23272b"/>`),
  irphoto: part("Infrapunaa vastaanottava LED (musta)", SENSE, 50, 56, PALE, { b: "A K" }, dot(25, 22, 15, "#1b1f22", "#5c656b") + dot(20, 17, 4, "#8b9398")),

  ky001: ky("Lämpöanturi DS18B20", "001", "S + -", to92),
  ky013: ky("Lämpöanturi (analoginen)", "013", "- + S", `<path d="M28 36h34M28 44h34" stroke="#b9c0c4" stroke-width="2.5"/>` + dot(22, 40, 10, "#3a4046", "#8b9398")),
  ky028: kyRed("Lämpöanturi raja-arvolla", "028", `<path d="M22 46h26M22 54h26" stroke="#dfe4e6" stroke-width="2.5"/>` + dot(20, 50, 9, "#23272b", "#8b9398")),
  ky002: ky("Tärinäanturi", "002", "- + S", dot(38, 40, 19, "#23272b", "#5c656b") + `<circle cx="38" cy="40" r="9" fill="none" stroke="#c9a24b" stroke-width="4"/>`),
  ky031: ky("Koputusanturi", "031", "- + S", glass(12, 24, 58, 32) + `<path d="M18 40h10q4-14 8 0t8 0 8 0h12" fill="none" stroke="#5c656b" stroke-width="3"/>`),
  ky020: ky("Kallistusanturi", "020", "- + S", box(10, 28, 8, 24, "#d62828", 1) + box(64, 28, 8, 24, "#d62828", 1) + box(18, 24, 46, 32, "#1c6fd6")),
  ky027: ky("Taikavalokuppi", "027", "L S + GND", glass(10, 8, 22, 48) + dot(21, 46, 7, "#9aa3a8") + clear(54, 62, 15)),
  ky003: ky("Magneettianturi", "003", "S + -", to92),
  ky035: ky("Magneettianturi (analoginen)", "035", "S + -", to92 + dot(27, 40, 5, "#8b9398")),
  ky024: kyRed("Magneettikentän anturi", "024", legs(50, 16) + box(12, 38, 28, 24, "#3a4046", 5)),
  ky021: ky("Reed-kytkin (pieni)", "021", "- + S", `<path d="M40 8v64" stroke="#8b9398" stroke-width="2.5"/>` + glass(33, 16, 14, 48)),
  ky025: kyRed("Reed-kytkin (iso)", "025", `<path d="M30 6v88" stroke="#dfe4e6" stroke-width="3"/>` + glass(22, 18, 16, 64)),
  ky018: ky("Valovastus", "018", "- + S", `<circle cx="36" cy="40" r="17" fill="#e9b872" stroke="#a87530"/><path d="M26 33h20l-20 7h20l-20 7h20" fill="none" stroke="#a83a1f" stroke-width="2"/>`),
  ky010: ky("Valoportti", "010", "S + -", box(16, 14, 16, 52, "#3a4046") + box(48, 14, 16, 52, "#3a4046") + box(32, 34, 16, 12, "#2b2f33", 0)),
  ky026: kyRed("Liekkianturi", "026", dot(28, 50, 13, "#15181b", "#5c656b") + dot(24, 45, 4, "#5c656b")),
  ky032: part("Esteentunnistin KY-032", KIT, 180, 100, BLACK, { r: "GND + OUT EN" }, clear(20, 28, 12) + box(6, 56, 28, 28, "#2b2f33") + chip(58, 34, 26, 36) + box(98, 10, 34, 34, "#1c6fd6") + dot(115, 27, 10, "#dfe4e6") + box(98, 56, 34, 34, "#1c6fd6") + dot(115, 73, 10, "#dfe4e6")),
  ky033: part("Viivanseuranta-anturi KY-033", KIT, 180, 80, BLACK, { r: "VCC OUT GND" }, box(12, 14, 26, 52, "#2b2f33") + dot(25, 28, 8, "#1c6fd6") + dot(25, 52, 8, "#0d0f10", "#5c656b") + box(56, 22, 36, 36, "#1c6fd6") + dot(74, 40, 10, "#dfe4e6") + chip(104, 28, 22, 24)),
  ky037: kyRed("Mikrofoni (herkkä)", "037", mic(23)),
  ky038: kyRed("Mikrofoni", "038", mic(14)),
  ky036: kyRed("Kosketusanturi", "036", legs(50, 16) + box(12, 38, 28, 24, "#23272b", 12)),
  ky039: ky("Sykeanturi", "039", "- + S", clear(40, 28, 17) + box(28, 56, 30, 16, "#cfc8ea")),
  ky004: ky("Painike", "004", "- + S", box(20, 22, 36, 36, "#8b9398") + dot(38, 40, 11, "#23272b")),
  ky005: ky("Infrapunalähetin", "005", "- NC S", `<path d="M40 35h28M40 45h28" stroke="#b9c0c4" stroke-width="2.5"/>` + box(16, 28, 26, 24, "#cfd6e6", 11)),
  ky006: ky("Passiivinen summeri", "006", "S NC -", dot(42, 40, 29, "#2b2f33", "#5c656b") + dot(42, 40, 5, "#6e777d")),
  ky012: ky("Aktiivinen summeri", "012", "S NC -", dot(42, 40, 29, "#f1f3f2", "#8b9398") + `<path d="M34 40h16M42 32v16" stroke="#1c6fd6" stroke-width="4"/>`),
  ky008: ky("Laser", "008", "- NC S", box(4, 28, 42, 24, "#b98a2b") + box(46, 34, 14, 12, "#c9a24b") + dot(8, 40, 5, "#23272b")),
  ky009: ky("RGB-LED (pieni)", "009", "- R G B", box(26, 34, 32, 32, "#f4f4f4") + dot(42, 50, 10, "#dfe4e6", "#8b9398")),
  ky016: ky("RGB-LED (pyöreä)", "016", "- R G B", dot(42, 50, 19, "#f4f4f4", "#8b9398") + dot(35, 54, 6, "#e5383b") + dot(49, 54, 6, "#2b7fff") + dot(42, 43, 6, "#27a844")),
  ky011: ky("Kaksivärinen LED (5 mm)", "011", "S M -", twoLed(18)),
  ky029: ky("Kaksivärinen LED (3 mm)", "029", "S M -", twoLed(12)),
  ky034: ky("Itsestään väriä vaihtava LED", "034", "- NC S", clear(40, 40, 18)),

  button: part("Painike", INPUT, 60, 60, PALE, { b: "1 2" }, `<rect x="12" y="4" width="36" height="34" rx="3" fill="#3a4046"/><circle cx="30" cy="21" r="11" fill="#e07a2f"/>`),
  pot: part("Potentiometri", INPUT, 80, 76, PALE, { b: "1 W 2" }, `<circle cx="40" cy="28" r="22" fill="#2b6cb0"/><path d="M40 28l12-12" stroke="#fff" stroke-width="4" stroke-linecap="round"/>`, { value: "10 kΩ" }),
  trimmer: part("Trimmeri 3362P", INPUT, 80, 80, PALE, { b: "1 W 2" }, box(14, 4, 52, 48, "#2b6cb0") + dot(40, 28, 17, "#f4f4f4") + `<path d="M40 40V16" stroke="#23272b" stroke-width="5" stroke-linecap="round"/>`, { value: "10 kΩ", values: [["Omat trimmerit", ["1 kΩ", "10 kΩ"]]] }),
  joystick: part("Joystick", INPUT, 120, 120, DARK, { b: "GND 5V VRX VRY SW" }, `<circle cx="60" cy="46" r="34" fill="#15181b"/><circle cx="60" cy="46" r="19" fill="#4a5156"/>`),
  encoder: part("Pulssianturi KY-040", INPUT, 120, 100, DARK, { b: "CLK DT SW + GND" }, `<circle cx="60" cy="36" r="24" fill="#b9c0c4"/><circle cx="60" cy="36" r="9" fill="#6e777d"/>`),

  slidepot: part("Liukusäädin", INPUT, 220, 80, BLUE, { l: "GND VCC SIG" }, metal(44, 24, 164, 32) + box(52, 37, 148, 6, "#23272b") + box(114, 18, 24, 44, "#ffd21f")),
  latch: part("Lukittuva painike 8,5 mm", INPUT, 100, 120, PALE, { t: "NC COM NO", b: "NC COM NO" }, box(20, 38, 60, 44, "#3a4046") + box(34, 48, 32, 24, "#f4f4f4")),
  rocker: part("Keinukytkin (moduuli)", INPUT, 130, 100, BLUE, { r: "SIG VCC GND" }, box(28, 10, 56, 80, BLACK) + box(36, 18, 40, 64, "#3a4046") + `<circle cx="56" cy="34" r="7" fill="none" stroke="#fff" stroke-width="3"/><path d="M56 58v16" stroke="#fff" stroke-width="3"/>`),
  keypad: part("Näppäimistö 4x4", INPUT, 180, 190, BLACK, { b: "R1 R2 R3 R4 C1 C2 C3 C4" }, drawKeys("keypad", "#3a4046", "#fff")),
  ttp223: part("Kosketuspainike TTP223", INPUT, 90, 100, BLUE, { b: "SIG VCC GND" }, [24, 17, 10].map(r => `<circle cx="45" cy="34" r="${r}" fill="none" stroke="#fff" stroke-width="2.5"/>`).join("") + dot(45, 34, 4, "#fff")),
  ttp226: part("Kosketuspainikkeet TTP226, 8 kpl", INPUT, 220, 140, BLUE, { b: "VCC GND OUT1 OUT2 OUT3 OUT4 OUT5 OUT6 OUT7 OUT8" }, drawKeys("ttp226", "#174a85", "#fff")),
  ky022: part("Infrapunavastaanotin KY-022", INPUT, 80, 90, BLACK, { b: "S + -" }, box(24, 12, 32, 34, "#4a5156") + dot(40, 28, 11, "#23272b")),
  irremote: part("Kaukosäädin ja infrapunavastaanotin", INPUT, 220, 200, PALE, { r: "S + -" }, box(20, 4, 110, 190, BLACK, 14) + drawKeys("irremote", "#e9ecea", "#24302d") + box(138, 62, 54, 76, BLACK) + box(152, 86, 26, 28, "#4a5156") + dot(165, 100, 8, "#23272b")),

  tilt: part("Kallistuskytkin (lasiputki)", INPUT, 60, 80, PALE, { b: "1 2" }, `<path d="M20 80V48M40 80V48" stroke="#8b9398" stroke-width="2.5"/>` + box(18, 6, 24, 46, "#e3edf2", 11) + dot(30, 42, 8, "#8b9398")),
  irrx: part("Infrapunavastaanotin (DAT VCC GND)", INPUT, 100, 100, BLACK, { b: "DAT VCC GND" }, box(32, 8, 36, 32, "#3a4046") + dot(50, 26, 12, "#14181b") + dot(14, 56, 6, PALE, "#8b9398") + dot(86, 56, 6, PALE, "#8b9398")),
  irtx: part("Infrapunalähetin (DAT VCC GND)", INPUT, 100, 100, BLACK, { b: "DAT VCC GND" }, box(36, -6, 28, 24, "#e6ebee") + box(38, 4, 24, 30, "#cfd6e6", 10) + dot(14, 56, 6, PALE, "#8b9398") + dot(86, 56, 6, PALE, "#8b9398")),
  ir1838: part("Infrapunavastaanotin VS1838B", INPUT, 80, 80, PALE, { b: "OUT GND VCC" }, box(24, 6, 32, 32, BLACK) + dot(40, 24, 12, "#3a4046")),

  servo: part("Servo SG90", MOVE, 120, 80, BLUE, { l: "GND VCC SIG" }, `<circle cx="84" cy="40" r="18" fill="#174a85"/><rect x="50" y="35" width="60" height="10" rx="5" fill="#f4f4f4"/>`),
  dcmotor: part("Tasavirtamoottori", MOVE, 90, 70, PALE, { b: "1 2" }, metal(16, 8, 50, 36) + `<rect x="66" y="22" width="18" height="8" fill="#6e777d"/>`, { value: "6 V" }),
  ttmotor: part("Vaihteistomoottori ja pyörä (keltainen)", MOVE, 190, 130, PALE, { b: "1 2" }, box(48, 40, 96, 30, "#ffd21f", 6) + metal(144, 43, 34, 24) + dot(58, 55, 46, "#23272b") + dot(58, 55, 32, "#ffd21f") + dot(58, 55, 8, "#f4f4f4"), { value: "3–6 V" }),
  servotester: part("Servotesteri (3 paikkaa)", MOVE, 180, 200, BLUE, { l: "+ -", r: "S + - S + - S + -" }, dot(90, 80, 34, "#23272b") + dot(90, 80, 20, "#ffd21f") + `<path d="M90 80V50" stroke="#fff" stroke-width="4" stroke-linecap="round"/>` + box(76, 136, 28, 22, "#5fbf4a"), { joined: true }),
  l298n: part("Moottoriohjain L298N", MOVE, 220, 170, RED, { b: "12V GND 5V . ENA IN1 IN2 IN3 IN4 ENB", b0: 20, l: "OUT1 OUT2", r: "OUT3 OUT4" }, chip(76, 26, 68, 56)),
  l9110: part("Moottoriohjain L9110S", MOVE, 220, 150, BLUE, { b: "B-IA B-IB GND VCC A-IA A-IB", l: "MB1 MB2", r: "MA1 MA2" }, box(48, 14, 34, 40, "#2f9e58") + box(138, 14, 34, 40, "#2f9e58") + chip(62, 72, 34, 22) + chip(124, 72, 34, 22)),
  tb6612: part("Moottoriohjain TB6612FNG", MOVE, 200, 200, BLUE, { l: "PWMA AIN2 AIN1 STBY BIN1 BIN2 PWMB GND", r: "VM VCC GND AO1 AO2 BO2 BO1 GND" }, chip(78, 72, 44, 56), { joined: true }),
  relay: part("Relemoduuli", MOVE, 140, 80, BLUE, { l: "VCC GND IN", r: "NO COM NC" }, `<rect x="44" y="18" width="50" height="44" rx="3" fill="#174a85" stroke="#0e3058"/>`, { value: "5 V" }),
  stepper28: part("Askelmoottori 28BYJ-48 (5 V)", MOVE, 160, 130, PALE, { l: "A B C D +" }, `<path d="M52 25H70M52 45H70M52 65H70M52 85H70M52 105H70" stroke="#8b9398" stroke-width="3"/>` + dot(104, 65, 44, "#c4cacd", "#8b9398") + dot(104, 65, 9, "#c9a24b")),
  uln2003: part("Askelmoottoriajuri ULN2003", MOVE, 200, 160, GREEN, { l: "IN1 IN2 IN3 IN4 . - +", r: "A B C D +", r0: 30 }, chip(64, 84, 72, 30) + ["A", "B", "C", "D"].map((c, i) => dot(76 + i * 16, 44, 6, "#e8c9c9", "#8b9398")).join(""), { joined: true }),
  nema17: nema("Askelmoottori NEMA 17", "17HS4023"),
  nema17b: nema("Askelmoottori NEMA 17", "17HD3003-22B"),
  a4988: stepstick("A4988", RED, "EN MS1 MS2 MS3 RST SLP STEP DIR", "VMOT GND 2B 2A 1A 1B VDD GND"),
  drv8825: stepstick("DRV8825", PURPLE, "EN M0 M1 M2 RST SLP STEP DIR", "VMOT GND B2 B1 A1 A2 FLT GND"),
  tmc2208: stepstick("TMC2208", "#5c656b", "EN MS1 MS2 UART PDN CLK STEP DIR", "VM GND A2 A1 B1 B2 VIO GND"),
  tmc2209: stepstick("TMC2209", BLACK, "EN MS1 MS2 UART PDN CLK STEP DIR", "VM GND A2 A1 B1 B2 VIO GND"),
  pump: part("Kalvopumppu", MOVE, 90, 130, BLACK, { b: "+ -" }, box(24, 52, 42, 52, "#c8332b") + box(28, 8, 34, 40, "#3a4046", 6) + box(6, 16, 18, 12, "#1c6fd6") + box(66, 16, 18, 12, "#1c6fd6"), { value: "12 V" }),
  pwmmotor: part("Moottorin nopeussäädin PWM 10 A", MOVE, 160, 90, BLACK, { l: "IN+ IN-", r: "OUT+ OUT-" }, knob(80, 45, 26), { value: "5–12 V" }),
  magnet: part("Sähkömagneetti (moduuli)", MOVE, 160, 100, BLUE, { r: "SIG VCC GND" }, dot(56, 50, 40, BLACK, "#c4cacd") + dot(56, 50, 17, "#6e777d")),
  subpump: part("Uppopumppu 3–5 V (USB)", MOVE, 130, 120, PALE, { b: "5V GND" }, box(38, 22, 54, 66, "#23272b", 12) + box(92, 34, 28, 14, "#23272b") + dot(65, 55, 18, "#3a4046")),
  mist: part("Ultraäänisumutin (USB)", MOVE, 170, 90, GREEN, { l: "5V GND" }, metal(36, 30, 20, 30) + chip(66, 34, 16, 22) + dot(130, 45, 30, "#dfe4e6") + dot(130, 45, 18, "#4a5156")),
  buzzer: part("Summeri", MOVE, 60, 66, PALE, { b: "+ -" }, `<circle cx="30" cy="26" r="20" fill="#23272b"/><circle cx="30" cy="26" r="4" fill="#6e777d"/>`, { value: "aktiivinen" }),

  rc522: part("RFID-lukija RC522 (kortti ja avaimenperä)", RADIO, 200, 170, BLUE, { b: "SDA SCK MOSI MISO IRQ GND RST 3.3V" }, [0, 8, 16].map(d => `<rect x="${24 + d}" y="${12 + d}" width="${152 - 2 * d}" height="${92 - 2 * d}" rx="10" fill="none" stroke="#c9a24b" stroke-width="3"/>`).join("") + chip(84, 46, 32, 26)),
  sdcard: part("SD-korttimoduuli (SPI)", RADIO, 220, 170, BLUE, { l: "GND 3V3 5V CS MOSI SCK MISO GND" }, `<path d="M84 8h124v154H84z" fill="#c4cacd" stroke="#8b9398"/><path d="M208 40a44 44 0 0 0 0 90z" fill="${BLUE}"/>`, { joined: true }),
  hc595: dip("Siirtorekisteri 74HC595", RADIO, "Q1 Q2 Q3 Q4 Q5 Q6 Q7 GND", "VCC Q0 DS OE STCP SHCP MR Q7S", "74HC595"),
  max7219ic: dip("LED-ohjainpiiri MAX7219 (24 jalkaa)", RADIO, "DIN DIG0 DIG4 GND DIG6 DIG2 DIG3 DIG7 GND DIG5 DIG1 CS", "DOUT SEGD SEGDP SEGE SEGC V+ ISET SEGG SEGB SEGF SEGA CLK", "MAX7219"),
  ds1302: part("Kello DS1302", RADIO, 190, 120, GRASS, { l: "VCC GND CLK DAT RST" }, chip(54, 34, 34, 46) + dot(138, 60, 38, BLACK, "#5c656b") + `<path d="M116 56h40M116 64h40" stroke="#c4cacd" stroke-width="4"/>`),
  ds3231: part("Kello DS3231 (I2C)", RADIO, 140, 100, BLUE, { b: "32K SQW SCL SDA VCC GND" }, chip(30, 14, 34, 42) + dot(100, 36, 22, "#c4cacd", "#8b9398")),
  nrf24: part("Radio NRF24L01", RADIO, 180, 80, BLACK, { b: "GND VCC CE CSN SCK MOSI MISO IRQ" }, chip(50, 12, 24, 24) + `<path d="M110 14h50v8h-44v8h44v8h-44" stroke="#c9a24b" stroke-width="3" fill="none"/>`),
  nrf24pa: part("Radio NRF24L01+PA+LNA (antenni)", RADIO, 240, 80, BLACK, { b: "GND VCC CE CSN SCK MOSI MISO IRQ", b0: 20 }, metal(60, 10, 60, 28) + box(170, 18, 30, 14, "#c9a24b") + box(200, 14, 80, 22, "#2b2f33", 8)),
  cc1101: part("Radio CC1101 433 MHz (antenni)", RADIO, 240, 80, BLUE, { b: "GND VCC GDO0 CSN SCK MOSI MISO GDO2", b0: 20 }, chip(70, 12, 24, 24) + box(170, 18, 30, 14, "#c9a24b") + box(200, 14, 80, 22, "#2b2f33", 8)),
  cc1101hw: part("Radio CC1101 HW-863 (kierreantenni)", RADIO, 240, 80, RED, { b: "VCC GDO0 CSN SCK MOSI MISO GDO2 GND", b0: 20 }, chip(70, 12, 24, 24) + `<path d="M160 24h20${"q5-22 8 0t6 0".repeat(5)}" stroke="#e08a4a" stroke-width="3" fill="none"/>`),
  rfrelay: part("Kaukosäädinrele 433 MHz", RADIO, 160, 120, GREEN, { r: "+ - NO COM NC" }, box(20, 20, 62, 60, "#174a85") + dot(40, 98, 8, "#23272b") + box(60, 90, 30, 16, "#23272b"), { value: "12 V" }),
  btaudio: part("Bluetooth-äänivastaanotin", RADIO, 150, 100, BLACK, { l: "5V GND", r: "L GND R" }, metal(52, -8, 32, 26) + chip(54, 40, 34, 34) + dot(104, 24, 9, "#c4cacd")),
  i2chub: part("I2C-jakaja, 8 paikkaa", RADIO, 440, 130, PURPLE, { l: "GND VCC SDA SCL", t: "GND VCC SDA SCL . GND VCC SDA SCL . GND VCC SDA SCL . GND VCC SDA SCL", t0: 60, b: "GND VCC SDA SCL . GND VCC SDA SCL . GND VCC SDA SCL . GND VCC SDA SCL", b0: 60 }, ["#23272b", "#d62828", "#1c7ed6", "#e3b505"].map((c, i) => `<path d="M60 ${50 + i * 10}h360" stroke="${c}" stroke-width="4"/>`).join(""), { joined: true }),
  picamera: part("Raspberry Pi -kamera", RADIO, 110, 120, GREEN, { b: "CSI" }, chip(35, 18, 40, 40) + dot(55, 38, 13, "#4a5156", "#8b9398") + box(25, 70, 60, 12, "#e9ecea")),

  mb102: part("Koekytkentälevyn virtalähde MB102", POWER, 220, 200, BLACK, { l: "DC+ DC-", r: "+a -a . 3.3V 5V GND . +f -f" }, box(8, 118, 60, 40, "#2b2f33") + metal(20, 6, 44, 62) + box(86, 122, 34, 34, "#8b9398") + box(94, 130, 18, 18, "#f4f4f4") + dot(96, 92, 8, "#2f9e55") + [20, 160].map(y => box(126, y, 34, 14, "#e3b505", 1)).join(""), { value: "5 V / 5 V", joined: true }),
  mp1584: converter("Jännitteenmuunnin MP1584EN", 150, GREEN, chip(48, 22, 18, 24) + box(76, 22, 30, 30, "#9aa3a8")),
  lm2596: converter("Jännitteenmuunnin LM2596", 200, BLUE, can(56, 40, 13) + box(76, 18, 24, 30, "#23272b") + coil(120, 44, 14) + can(148, 40, 12)),
  lm2596d: converter("Jännitteenmuunnin LM2596, näyttö", 230, BLUE, can(58, 44, 12) + coil(170, 44, 14) + screen(82, 24, 66, 34) + `<text x="115" y="41" text-anchor="middle" dominant-baseline="central" style="fill:#5a2226;font-size:22px">8.8.8</text>`),
  xl4016: converter("Jännitteenmuunnin XL4016 200 W", 230, BLUE, box(56, 10, 50, 18, BLACK, 1) + box(112, 10, 50, 18, BLACK, 1) + coil(130, 54, 16) + knob(76, 54, 14)),
  xhm401: converter("Jännitteenmuunnin XH-M401", 230, BLUE, box(110, 8, 60, 20, BLACK, 1) + coil(140, 54, 17) + knob(80, 42, 20, "#8b9398")),
  buck24: part("Muunnin 24 V → 12 V, 5 A", POWER, 180, 80, "#8b9398", { l: "IN+ GND", r: "OUT+ GND" }, `<path d="M50 14v52M62 14v52M74 14v52M86 14v52M98 14v52M110 14v52M122 14v52" stroke="#6e777d" stroke-width="5"/>`, { joined: true }),
  pwmdimmer: part("LED-himmennin PWM 3–24 V, 30 W", POWER, 160, 80, BLUE, { l: "IN+ IN-", r: "OUT+ OUT-" }, chip(58, 24, 44, 32)),
  voltmeter: part("Jännitemittari 2,8–30 V", POWER, 120, 70, "#e9ecea", { b: "+ -" }, screen(20, 8, 80, 34) + `<text x="60" y="25" text-anchor="middle" dominant-baseline="central" style="fill:#6b5a12;font-size:22px">8.88</text>`),
  vameter: part("Jännite- ja virtamittari 100 V, 10 A", POWER, 250, 100, BLACK, { l: "ohut-pun ohut-mus ohut-kel", r: "paksu-pun paksu-mus" }, screen(72, 12, 104, 76, "#0a0c0e") + `<text x="124" y="34" text-anchor="middle" dominant-baseline="central" style="fill:#1b3566;font-size:26px">88.8</text><text x="124" y="66" text-anchor="middle" dominant-baseline="central" style="fill:#1a4d2a;font-size:26px">8.88</text>`),

  resistor: part("Vastus", BASIC, 80, 34, PALE, { l: "1", r: "2" }, `<path d="M0 17h80" stroke="#8b9398" stroke-width="3"/><rect x="18" y="8" width="44" height="18" rx="7" fill="#e3c08d"/><path d="M28 8v18M37 8v18M46 8v18" stroke="#9c3b1b" stroke-width="4"/>`, { value: "220 Ω", values: RESISTORS, bare: true }),
  capacitor: part("Kondensaattori", BASIC, 60, 66, PALE, { b: "+ -" }, `<rect x="14" y="4" width="32" height="38" rx="4" fill="#26466d"/><path d="M39 4v38" stroke="#d9dedb" stroke-width="5"/>`, { value: "100 µF" }),
  diode: part("Diodi", BASIC, 80, 34, PALE, { l: "A", r: "K" }, `<path d="M0 17h80" stroke="#8b9398" stroke-width="3"/><rect x="20" y="8" width="40" height="18" rx="2" fill="#23272b"/><path d="M52 8v18" stroke="#d9dedb" stroke-width="5"/>`, { value: "1N4007", bare: true }),
  transistor: part("Transistori / MOSFET", BASIC, 70, 76, PALE, { b: "B/G C/D E/S" }, `<path d="M15 34V24a20 16 0 0 1 40 0v10z" fill="#23272b"/>`, { value: "2N2222", values: TRANSISTORS, asks: "malli" }),
  battery: part("Virtalähde / akku", POWER, 110, 70, DARK, { r: "+ -" }, `<rect x="12" y="16" width="70" height="38" rx="5" fill="#e07a2f"/><path d="M28 35h12M34 29v12M58 35h12" stroke="#fff" stroke-width="3"/>`, { value: "9 V" }),
  aa6: part("Paristokotelo 6 x AA", POWER, 180, 120, DARK, { r: "+ -" }, [0, 1, 2, 3, 4, 5].map(i => box(14, 9 + i * 17, 112, 14, "#23272b") + box(18, 11 + i * 17, 84, 10, "#c9a24b") + box(102, 11 + i * 17, 18, 10, "#c4cacd")).join(""), { value: "9 V" }),
  makita: part("Makita-akun sovitin 18 V (kytkin ja sulake)", POWER, 200, 120, BLACK, { r: "+ -" }, box(14, 14, 130, 92, "#23272b", 12) + box(28, 28, 62, 64, "#3a4046", 6) + box(104, 30, 26, 40, "#c8332b") + box(104, 80, 26, 12, "#ffd21f")),
  rail: part("Jakokisko", BASIC, 180, 40, PALE, { t: "1 2 3 4 5 6 7 8" }, `<path d="M14 26h152" stroke="#c9a24b" stroke-width="6" stroke-linecap="round"/>`, { bus: true }),
  bread830: breadboard(63, 830),
  bread400: breadboard(30, 400),
  bread170: breadboard(17, 170)
};

export const CATEGORIES = [BOARD, SENSE, KIT, SCREEN, LIGHT, INPUT, MOVE, RADIO, POWER, BASIC];

// A part of the user's own: only a name and a list of pin names.
function customDef(p) {
  const pins = p.pins && p.pins.length ? p.pins : ["1", "2"];
  const half = Math.ceil(pins.length / 2), l = pins.slice(0, half), r = pins.slice(half);
  const longest = Math.max(...pins.map(s => s.length));
  const w = Math.max(100, 50 + longest * 14), h = Math.max(60, half * STEP + 30);
  const clean = a => a.map(s => s.replace(/`/g, "'").replace(/\s+/g, "_").replace(/^\.$/, "·")).join(" ");
  return part("Oma komponentti", "", w, h, "#6b5b4b", { l: clean(l), ...(r.length ? { r: clean(r) } : {}) });
}

const customCache = new Map();
export function defOf(p) {
  if (p.type !== "custom") return LIBRARY[p.type] || LIBRARY.rail;
  const key = (p.pins || []).join(" ");
  if (!customCache.has(key)) customCache.set(key, customDef(p));
  return customCache.get(key);
}

export const pinOf = (p, id) => defOf(p).pins.find(x => x.id === id);

export function pinKind(label) {
  if (/^(GND|-|-[af]|K|VSS|IN-|OUT-|DC-|ohut-mus|paksu-mus)$/i.test(label)) return "gnd";
  if (/^(5V|VIN|VCC|VDD|3V3|3\.3V|3Vo|12V|\+|\+[af]|V\+|\+VS|VMOT|VM|VIO|IN\+|OUT\+|DC\+|ohut-pun)$/i.test(label)) return "power";
  return "signal";
}

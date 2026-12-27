// parts.js - the component library: what each part looks like and which pins it has.
// To add a part, add one entry to LIBRARY here and its meaning to describe.js. "value" is only an example shown in the empty field.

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

const TEAL = "#00878f", BLUE = "#1f5fa8", DARK = "#2f353a", GREEN = "#2c7a4b", PURPLE = "#5b3f8c", RED = "#a8323a", PALE = "#d9dedb";

const BOARD = "Kehityslevyt", LIGHT = "Valot ja näytöt", SENSE = "Anturit", INPUT = "Painikkeet ja säätimet", MOVE = "Moottorit ja ohjaus", BASIC = "Peruskomponentit ja virta";

// addressable LED strips: the data goes in at the left end and out at the right end
const strip = (name, power, inn, out, led, value) => part("LED-nauha " + name, LIGHT, 200, inn.length > 1 ? 100 : 80, DARK, { l: [power, ...inn, "GND"].join(" "), r: [power, ...out, "GND"].join(" ") },
  [64, 89, 114].map(x => `<rect x="${x}" y="${inn.length > 1 ? 39 : 29}" width="22" height="22" rx="2" fill="#f4f4f4"/><circle cx="${x + 11}" cy="${inn.length > 1 ? 50 : 40}" r="7" fill="${led}"/>`).join(""), { value });

export const LIBRARY = {
  uno: part("Arduino Uno", BOARD, 420, 240, TEAL, {
    t: "SCL SDA AREF GND 13 12 11 10 9 8 . 7 6 5 4 3 2 1 0", t0: 40,
    b: "IOREF RESET 3.3V 5V GND GND VIN . A0 A1 A2 A3 A4 A5", b0: 140
  }, metal(-14, 60, 62, 52) + chip(200, 128, 150, 34) + `<rect x="-6" y="168" width="58" height="40" rx="3" fill="#23272b"/>`, { board: true, nameAt: [230, 92] }),
  nano: part("Arduino Nano", BOARD, 120, 340, TEAL, {
    l: "D13 3V3 AREF A0 A1 A2 A3 A4 A5 A6 A7 5V RST GND VIN", r: "D12 D11 D10 D9 D8 D7 D6 D5 D4 D3 D2 GND RST RX0 TX1"
  }, metal(42, -8, 36, 34) + chip(46, 140, 28, 60), { board: true }),
  esp32: part("ESP32 DevKit (30 pinniä)", BOARD, 140, 340, DARK, {
    l: "EN VP VN D34 D35 D32 D33 D25 D26 D27 D14 D12 D13 GND VIN", r: "D23 D22 TX0 RX0 D21 D19 D18 D5 TX2 RX2 D4 D2 D15 GND 3V3"
  }, metal(46, 14, 48, 84) + metal(54, 312, 32, 36), { board: true }),
  d1mini: part("Wemos D1 mini (ESP8266)", BOARD, 130, 200, BLUE, {
    l: "RST A0 D0 D5 D6 D7 D8 3V3", r: "TX RX D1 D2 D3 D4 GND 5V"
  }, metal(42, 14, 46, 70) + metal(48, 174, 34, 34), { board: true }),

  led: part("LED", LIGHT, 50, 56, PALE, { b: "A K" }, `<circle cx="25" cy="22" r="15" fill="#e5383b" stroke="#a3161a"/><circle cx="20" cy="17" r="4" fill="#fff" opacity=".55"/>`, { value: "punainen" }),
  rgbled: part("RGB-LED", LIGHT, 90, 60, PALE, { b: "R COM G B" }, `<circle cx="45" cy="20" r="14" fill="#fff" stroke="#888"/><circle cx="39" cy="23" r="5" fill="#e5383b"/><circle cx="51" cy="23" r="5" fill="#2b7fff"/><circle cx="45" cy="14" r="5" fill="#27a844"/>`, { value: "yhteinen katodi" }),
  ws2812: strip("WS2812B (5 V)", "5V", ["DIN"], ["DOUT"], "#ffd166", "30 lediä"),
  ws2811: strip("WS2811 (12 V)", "12V", ["DIN"], ["DOUT"], "#7cc4ff", "20 kolmen ledin ryhmää"),
  ws2813: strip("WS2813 (5 V)", "5V", ["DIN", "BIN"], ["DOUT", "BOUT"], "#9be08a", "30 lediä"),
  ws2815: strip("WS2815 (12 V)", "12V", ["DIN", "BIN"], ["DOUT", "BOUT"], "#ff9d7a", "60 lediä"),
  sk6812: strip("SK6812 RGBW (5 V)", "5V", ["DIN"], ["DOUT"], "#fff3d6", "30 lediä"),
  lcd: part("LCD 16x2 (I2C)", LIGHT, 240, 110, GREEN, { l: "GND VCC SDA SCL" }, `<rect x="56" y="26" width="168" height="58" rx="3" fill="#b6d957" stroke="#1d5232"/>`),
  oled: part("OLED 0,96\" (I2C)", LIGHT, 120, 110, BLUE, { t: "GND VCC SCL SDA" }, `<rect x="12" y="46" width="96" height="52" rx="3" fill="#0d1117"/>`, { value: "128x64" }),

  hcsr04: part("Etäisyysanturi HC-SR04", SENSE, 170, 90, BLUE, { b: "VCC TRIG ECHO GND" }, [42, 128].map(x => `<circle cx="${x}" cy="32" r="24" fill="#c4cacd" stroke="#8b9398"/><circle cx="${x}" cy="32" r="15" fill="#4a5156"/>`).join("")),
  dht: part("Lämpö ja kosteus DHT11/DHT22", SENSE, 80, 110, BLUE, { b: "VCC DATA GND" }, `<rect x="16" y="10" width="48" height="50" rx="4" fill="#eef3f7"/>` + [20, 30, 40, 50].map(y => `<path d="M24 ${y}h32" stroke="#8fa3b3" stroke-width="3"/>`).join(""), { value: "DHT22" }),
  bme280: part("BME280/BMP280 (I2C)", SENSE, 100, 80, PURPLE, { b: "VIN GND SCL SDA" }, metal(38, 12, 24, 20)),
  ds18b20: part("Lämpöanturi DS18B20", SENSE, 70, 76, PALE, { b: "GND DATA VDD" }, `<path d="M15 34V24a20 16 0 0 1 40 0v10z" fill="#23272b"/>`),
  pir: part("Liikeanturi PIR HC-SR501", SENSE, 100, 100, GREEN, { b: "VCC OUT GND" }, `<circle cx="50" cy="38" r="28" fill="#f6f7f4" stroke="#c4cac4"/><path d="M50 10v56M22 38h56" stroke="#d6dbd6"/>`),
  soil: part("Maankosteusanturi", SENSE, 80, 120, DARK, { t: "VCC GND AOUT" }, `<path d="M16 112V62h48v50l-8 6V74H24v44z" fill="#c9a24b"/>`),
  ldr: part("Valovastus (LDR)", SENSE, 50, 56, PALE, { b: "1 2" }, `<circle cx="25" cy="22" r="15" fill="#e9b872" stroke="#a87530"/><path d="M16 16h18l-18 6h18l-18 6h18" fill="none" stroke="#a83a1f" stroke-width="2"/>`),
  mpu6050: part("Kiihtyvyysanturi MPU-6050", SENSE, 180, 80, BLUE, { b: "VCC GND SCL SDA XDA XCL AD0 INT" }, chip(78, 14, 24, 24)),

  button: part("Painike", INPUT, 60, 60, PALE, { b: "1 2" }, `<rect x="12" y="4" width="36" height="34" rx="3" fill="#3a4046"/><circle cx="30" cy="21" r="11" fill="#e07a2f"/>`),
  pot: part("Potentiometri", INPUT, 80, 76, PALE, { b: "1 W 2" }, `<circle cx="40" cy="28" r="22" fill="#2b6cb0"/><path d="M40 28l12-12" stroke="#fff" stroke-width="4" stroke-linecap="round"/>`, { value: "10 kΩ" }),
  joystick: part("Joystick", INPUT, 120, 120, DARK, { b: "GND 5V VRX VRY SW" }, `<circle cx="60" cy="46" r="34" fill="#15181b"/><circle cx="60" cy="46" r="19" fill="#4a5156"/>`),
  encoder: part("Pulssianturi KY-040", INPUT, 120, 100, DARK, { b: "CLK DT SW + GND" }, `<circle cx="60" cy="36" r="24" fill="#b9c0c4"/><circle cx="60" cy="36" r="9" fill="#6e777d"/>`),

  servo: part("Servo SG90", MOVE, 120, 80, BLUE, { l: "GND VCC SIG" }, `<circle cx="84" cy="40" r="18" fill="#174a85"/><rect x="50" y="35" width="60" height="10" rx="5" fill="#f4f4f4"/>`),
  dcmotor: part("Tasavirtamoottori", MOVE, 90, 70, PALE, { b: "1 2" }, metal(16, 8, 50, 36) + `<rect x="66" y="22" width="18" height="8" fill="#6e777d"/>`, { value: "6 V" }),
  l298n: part("Moottoriohjain L298N", MOVE, 220, 170, RED, { b: "12V GND 5V . ENA IN1 IN2 IN3 IN4 ENB", b0: 20, l: "OUT1 OUT2", r: "OUT3 OUT4" }, chip(76, 26, 68, 56)),
  relay: part("Relemoduuli", MOVE, 140, 80, BLUE, { l: "VCC GND IN", r: "NO COM NC" }, `<rect x="44" y="18" width="50" height="44" rx="3" fill="#174a85" stroke="#0e3058"/>`, { value: "5 V" }),
  buzzer: part("Summeri", MOVE, 60, 66, PALE, { b: "+ -" }, `<circle cx="30" cy="26" r="20" fill="#23272b"/><circle cx="30" cy="26" r="4" fill="#6e777d"/>`, { value: "aktiivinen" }),

  resistor: part("Vastus", BASIC, 80, 34, PALE, { l: "1", r: "2" }, `<path d="M0 17h80" stroke="#8b9398" stroke-width="3"/><rect x="18" y="8" width="44" height="18" rx="7" fill="#e3c08d"/><path d="M28 8v18M37 8v18M46 8v18" stroke="#9c3b1b" stroke-width="4"/>`, { value: "220 Ω", bare: true }),
  capacitor: part("Kondensaattori", BASIC, 60, 66, PALE, { b: "+ -" }, `<rect x="14" y="4" width="32" height="38" rx="4" fill="#26466d"/><path d="M39 4v38" stroke="#d9dedb" stroke-width="5"/>`, { value: "100 µF" }),
  diode: part("Diodi", BASIC, 80, 34, PALE, { l: "A", r: "K" }, `<path d="M0 17h80" stroke="#8b9398" stroke-width="3"/><rect x="20" y="8" width="40" height="18" rx="2" fill="#23272b"/><path d="M52 8v18" stroke="#d9dedb" stroke-width="5"/>`, { value: "1N4007", bare: true }),
  transistor: part("Transistori / MOSFET", BASIC, 70, 76, PALE, { b: "B/G C/D E/S" }, `<path d="M15 34V24a20 16 0 0 1 40 0v10z" fill="#23272b"/>`, { value: "2N2222" }),
  battery: part("Virtalähde / akku", BASIC, 110, 70, DARK, { r: "+ -" }, `<rect x="12" y="16" width="70" height="38" rx="5" fill="#e07a2f"/><path d="M28 35h12M34 29v12M58 35h12" stroke="#fff" stroke-width="3"/>`, { value: "9 V" }),
  rail: part("Jakokisko", BASIC, 180, 40, PALE, { t: "1 2 3 4 5 6 7 8" }, `<path d="M14 26h152" stroke="#c9a24b" stroke-width="6" stroke-linecap="round"/>`, { bus: true })
};

export const CATEGORIES = [BOARD, SENSE, LIGHT, INPUT, MOVE, BASIC];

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
  if (/^(GND|-|K)$/i.test(label)) return "gnd";
  if (/^(5V|VIN|VCC|VDD|3V3|3\.3V|12V|\+)$/i.test(label)) return "power";
  return "signal";
}

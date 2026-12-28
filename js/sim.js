// sim.js - runs a project's code against its circuit. The object is "$" in the code that cpp.js makes: its methods are Arduino's
// functions. Time is counted in microseconds of the simulated board. Nothing here touches the page; simview.js draws the result.
import { compile, CodeError } from "./cpp.js";
import { Circuit, CONTROLS, PRESS, countOf, isStrip, stripAmps } from "./circuit.js";
import { gpioOf } from "./describe.js";
import { partNames } from "./tags.js";
import { KEYS } from "./parts.js";

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const names = (from, count, start = 0) => Object.fromEntries(Array.from({ length: count }, (_, i) => [from + i, start + i]));
const BASIC = {
  HIGH: 1, LOW: 0, INPUT: 0, OUTPUT: 1, INPUT_PULLUP: 2, INPUT_PULLDOWN: 9, CHANGE: 1, FALLING: 2, RISING: 3, PI: Math.PI, HALF_PI: Math.PI / 2, TWO_PI: Math.PI * 2, DEG_TO_RAD: Math.PI / 180, RAD_TO_DEG: 180 / Math.PI,
  LSBFIRST: 0, MSBFIRST: 1, FILE_READ: 1, FILE_WRITE: 23, FILE_APPEND: 8, COMMON_CATHODE: 0, COMMON_ANODE: 1, N_TRANSISTORS: 2, P_TRANSISTORS: 3, NP_COMMON_CATHODE: 1, NP_COMMON_ANODE: 0,
  DEC: 10, HEX: 16, OCT: 8, BIN: 2, DHT11: 11, DHT21: 21, DHT22: 22, AM2302: 22, TypicalLEDStrip: 0, UncorrectedColor: 0, LCD_5x8DOTS: 0,
  NO_KEY: 0, IDLE: 0, PRESSED: 1, HOLD: 2, RELEASED: 3, NEC: 8, IRDATA_FLAGS_IS_REPEAT: 1, ENABLE_LED_FEEDBACK: 1, DISABLE_LED_FEEDBACK: 0,
  SEG_A: 1, SEG_B: 2, SEG_C: 4, SEG_D: 8, SEG_E: 16, SEG_F: 32, SEG_G: 64, SEG_DP: 128,
  NEO_RGB: 6, NEO_GRB: 82, NEO_BRG: 88, NEO_RGBW: 27, NEO_GRBW: 210, NEO_KHZ800: 0, NEO_KHZ400: 256
};
const spi = (MOSI, MISO, SCK, SS) => ({ MOSI, MISO, SCK, SS });
const AVR = { spi: spi(11, 12, 13, 10), int: 2, volts: 5, adc: 1023, pwm: [3, 5, 6, 9, 10, 11], sda: 18, scl: 19, led: 13, constants: { ...BASIC, ...spi(11, 12, 13, 10), ...names("A", 8, 14), LED_BUILTIN: 13, SDA: 18, SCL: 19 }, defines: ["ARDUINO", "__AVR__", "ARDUINO_ARCH_AVR", "__AVR_ATmega328P__"] };
const ESP32 = { spi: spi(23, 19, 18, 5), int: 4, volts: 3.3, adc: 4095, sda: 21, scl: 22, constants: { ...BASIC, ...spi(23, 19, 18, 5), A0: 36, A3: 39, A4: 32, A5: 33, A6: 34, A7: 35, SDA: 21, SCL: 22 }, defines: ["ARDUINO", "ESP32", "ARDUINO_ARCH_ESP32"] };
const DEVKIT = { ...ESP32, led: 2, constants: { ...ESP32.constants, LED_BUILTIN: 2 } };
const NO_BOARD = { volts: 5, adc: 1023, spi: {} };
const BOARDS = {
  uno: AVR, nano: AVR, nanoterm: AVR, cncshield: AVR, esp32: DEVKIT, esp32term: DEVKIT, esp32dev: ESP32,
  d1mini: { spi: spi(13, 12, 14, 15), int: 4, volts: 3.3, adc: 1023, sda: 4, scl: 5, led: 2, constants: { ...BASIC, ...spi(13, 12, 14, 15), A0: 17, D0: 16, D1: 5, D2: 4, D3: 0, D4: 2, D5: 14, D6: 12, D7: 13, D8: 15, LED_BUILTIN: 2, SDA: 4, SCL: 5 }, defines: ["ARDUINO", "ESP8266", "ARDUINO_ARCH_ESP8266"] }
};

// ---- colours ----
function hsv(h, s, v) { // h, s, v = 0..1 -> [r, g, b] 0..255
  const f = n => { const k = (n + h * 6) % 6; return Math.round(255 * (v - v * s * Math.max(0, Math.min(k, 4 - k, 1)))); };
  return [f(5), f(3), f(1)];
}
// FastLED's own rainbow: a hue is 0..255 and 96 is green
const HUES = [[255, 0, 0], [171, 85, 0], [171, 170, 0], [0, 255, 0], [0, 171, 85], [0, 0, 255], [85, 0, 171], [170, 0, 85], [255, 0, 0]];
function rainbow(h, s, v) {
  const k = h >> 5, f = (h & 31) / 32, pale = (255 - s) ** 2 / 255;
  return HUES[k].map((c, i) => Math.round(((c + (HUES[k + 1][i] - c) * f) * (255 - pale) / 255 + pale) * (v / 255) ** 2));
}
class CHSV { constructor($, h = 0, s = 255, v = 255) { this.h = h & 255; this.s = s; this.v = v; } }
class CRGB {
  constructor($, r = 0, g, b) { if (g === undefined) CRGB.set(this, r); else { this.r = r & 255; this.g = g & 255; this.b = b & 255; } }
  static set(c, v) { const [r, g, b] = v instanceof CHSV ? rainbow(v.h, v.s, v.v) : typeof v === "object" ? [v.r, v.g, v.b] : [v >> 16 & 255, v >> 8 & 255, v & 255]; c.r = r; c.g = g; c.b = b; return c; }
  static from(v) { return new CRGB(null, v); }
  each(f) { this.r = clamp(Math.floor(f(this.r, "r")), 0, 255); this.g = clamp(Math.floor(f(this.g, "g")), 0, 255); this.b = clamp(Math.floor(f(this.b, "b")), 0, 255); return this; }
  setRGB(r, g, b) { this.r = r & 255; this.g = g & 255; this.b = b & 255; }
  setHSV(h, s, v) { CRGB.set(this, new CHSV(null, h, s, v)); }
  setHue(h) { this.setHSV(h, 255, 255); }
  nscale8(k) { return this.each(v => v * k / 256); }
  nscale8_video(k) { return this.nscale8(k); }
  fadeToBlackBy(k) { return this.nscale8(255 - k); }
  add(o) { const c = CRGB.from(o); return this.each((v, k) => v + c[k]); }
  sub(o) { const c = CRGB.from(o); return this.each((v, k) => v - c[k]); }
  div(k) { return this.each(v => v / k); }
  mul(k) { return this.each(v => v * k); }
  getLuma() { return Math.round(this.r * 0.21 + this.g * 0.72 + this.b * 0.07); }
}
const NAMED = { Black: 0, White: 0xffffff, Red: 0xff0000, Green: 0x008000, Lime: 0x00ff00, Blue: 0x0000ff, Yellow: 0xffff00, Orange: 0xffa500, Purple: 0x800080, Cyan: 0x00ffff, Aqua: 0x00ffff, Magenta: 0xff00ff, Pink: 0xffc0cb, Violet: 0xee82ee, Gold: 0xffd700, DeepSkyBlue: 0x00bfff, Turquoise: 0x40e0d0, OrangeRed: 0xff4500, DarkOrange: 0xff8c00, DarkRed: 0x8b0000, DarkGreen: 0x006400, DarkBlue: 0x00008b, HotPink: 0xff69b4, Indigo: 0x4b0082, Gray: 0x808080 };

// ---- libraries ----
const hex = s => s.match(/../g).map(b => parseInt(b, 16));
class Adafruit_NeoPixel {
  constructor($, n = 0, pin = -1) { Object.assign(this, { $, n, pin, bright: 255 }); this.clear(); }
  static Color(r, g, b, w = 0) { return (w << 24 | (r & 255) << 16 | (g & 255) << 8 | b & 255) >>> 0; }
  static ColorHSV(h, s = 255, v = 255) { return Adafruit_NeoPixel.Color(...hsv((h & 65535) / 65536, s / 255, v / 255)); }
  static gamma8(v) { return Math.round(255 * (v / 255) ** 2.6); }
  static gamma32(c) { const g = k => Adafruit_NeoPixel.gamma8(c >>> k & 255); return Adafruit_NeoPixel.Color(g(16), g(8), g(0), g(24)); }
  Color(...a) { return Adafruit_NeoPixel.Color(...a); } ColorHSV(...a) { return Adafruit_NeoPixel.ColorHSV(...a); } gamma8(v) { return Adafruit_NeoPixel.gamma8(v); } gamma32(c) { return Adafruit_NeoPixel.gamma32(c); }
  begin() { this.$.pinMode(this.pin, 1); } setPin(p) { this.pin = p; } updateLength(n) { this.n = n; this.clear(); } updateType() {}
  clear() { this.px = new Array(this.n).fill(0); } setBrightness(b) { this.bright = b; } getBrightness() { return this.bright; } numPixels() { return this.n; } canShow() { return 1; }
  setPixelColor(i, c, g, b, w = 0) { if (i >= 0 && i < this.n) this.px[i] = g === undefined ? c >>> 0 : Adafruit_NeoPixel.Color(c, g, b, w); }
  getPixelColor(i) { return this.px[i] || 0; }
  fill(c = 0, at = 0, n = 0) { for (let i = at; i < (n ? Math.min(this.n, at + n) : this.n); i++) this.px[i] = c >>> 0; }
  rainbow(first = 0, reps = 1, s = 255, v = 255) { for (let i = 0; i < this.n; i++) this.px[i] = Adafruit_NeoPixel.ColorHSV(first + i * reps * 65536 / this.n, s, v); }
  show() { this.$.t += 30 * this.n; this.$.pixels(this.pin, this.px.map(c => { const w = c >>> 24; return [c >> 16 & 255, c >> 8 & 255, c & 255].map(v => Math.min(255, v + w) * this.bright / 255); })); }
}
class FastLEDClass {
  constructor($) { Object.assign(this, { $, sets: [], bright: 255 }); }
  addLeds(pin, leds, a, b) { this.sets.push({ pin, leds: b === undefined ? leds : leds.slice(a, a + b), n: b ?? a }); return this; }
  setCorrection() { return this; } setTemperature() { return this; } setDither() {} setMaxPowerInVoltsAndMilliamps() {} setMaxRefreshRate() {}
  setBrightness(b) { this.bright = b; } getBrightness() { return this.bright; }
  clear(now) { for (const s of this.sets) s.leds.slice(0, s.n).forEach(c => c.setRGB(0, 0, 0)); if (now) this.show(); } clearData() { this.clear(); }
  show(b) { if (b !== undefined) this.bright = b; for (const s of this.sets) { this.$.t += 30 * s.n; this.$.pixels(s.pin, s.leds.slice(0, s.n).map(c => [c.r, c.g, c.b].map(v => v * this.bright / 255))); } }
  showColor(c) { for (const s of this.sets) this.$.pixels(s.pin, s.leds.slice(0, s.n).map(() => [c.r, c.g, c.b])); }
  *delay(ms) { this.show(); yield* this.$.delay(ms); }
}
class Servo {
  constructor($) { this.$ = $; this.pin = -1; this.angle = 90; }
  attach(pin) { this.pin = pin; this.$.pinMode(pin, 1); this.move(); return 1; } detach() { this.pin = -1; } attached() { return +(this.pin >= 0); }
  write(a) { if (a >= 544) return this.writeMicroseconds(a); this.angle = clamp(a, 0, 180); this.move(); } writeMicroseconds(us) { this.angle = clamp((us - 544) / (2400 - 544) * 180, 0, 180); this.move(); }
  read() { return Math.round(this.angle); } setPeriodHertz() {}
  move() { if (this.pin < 0) return; const all = this.$.near(this.pin, "servo", "SIG"); if (!all.length) this.$.warn("servo" + this.pin, `Koodi ohjaa servoa pinnissä ${this.$.label(this.pin)}, mutta siihen ei ole kytketty servoa.`); all.forEach(o => { o.s.angle = this.angle; }); }
}
// A character display remembers 40 characters on every row, and shows a part of them.
class TextScreen {
  constructor($, cols, rows) { Object.assign(this, { $, cols, rows, on: true }); this.wipe(); }
  wipe() { this.mem = Array.from({ length: this.rows }, () => " ".repeat(40)); this.x = this.y = this.at = 0; }
  draw(p = this.part) { p.lines = this.mem.map(l => this.on ? (l + l).slice(this.at, this.at + this.cols) : " ".repeat(this.cols)); }
  init() { this.clear(); } begin() { this.clear(); } clear() { this.wipe(); this.draw(); } home() { this.x = this.y = this.at = 0; this.draw(); }
  display() { this.on = true; this.draw(); } noDisplay() { this.on = false; this.draw(); } cursor() {} noCursor() {} blink() {} noBlink() {} createChar() {} leftToRight() {}
  scrollDisplayLeft() { this.at = (this.at + 1) % 40; this.draw(); } scrollDisplayRight() { this.at = (this.at + 39) % 40; this.draw(); }
  setCursor(x, y) { this.x = x; this.y = clamp(y, 0, this.rows - 1); }
  print(s) { for (const c of s.replace(/\n/g, "")) { if (this.x < 40) this.mem[this.y] = this.mem[this.y].slice(0, this.x) + c + this.mem[this.y].slice(this.x + 1); this.x++; } this.draw(); return s.length; }
  write(c) { return this.print(typeof c === "string" ? c : c < 8 ? "▪" : String.fromCharCode(c)); }
}
class LiquidCrystal_I2C extends TextScreen {
  constructor($, address, cols = 16, rows = 2) { super($, cols, rows); }
  get part() { const o = this.$.i2c(["lcd", "lcd2004", "pcf8574"]); if (!o) this.$.warn("lcd", "LCD-näyttö ei ole kytketty levyn I2C-pinneihin SDA ja SCL."); return o?.s || {}; }
  light(v) { this.part.light = v; this.$.dirty = true; } backlight() { this.light(true); } noBacklight() { this.light(false); } setBacklight(v) { this.light(!!v); }
}
class LiquidCrystal extends TextScreen { // the same display without I2C: (rs, en, d4..d7), (rs, rw, en, d4..d7), or with eight data pins
  constructor($, ...p) { super($, 16, 2); const rw = p.length % 2; this.pins = { RS: p[0], ...(rw ? { RW: p[1] } : {}), E: p[1 + rw] }; p.slice(2 + rw).forEach((n, i, d) => { this.pins["D" + (d.length === 4 ? i + 4 : i)] = n; }); }
  get part() {
    const { $ } = this, all = Object.entries(this.pins), o = all.flatMap(([l, n]) => $.near(n, "lcd1602", l))[0], bad = o && all.find(([l, n]) => !$.near(n, "lcd1602", l).includes(o));
    if (!o) $.warn("lcd1602", "LCD-näyttöä ei ole kytketty koodin LiquidCrystal-rivin pinneihin.");
    else if (bad) $.warn("lcd1602", `LCD-näytön ${bad[0]} ei ole kiinni koodin pinnissä ${$.label(bad[1])}.`);
    return o && !bad ? o.s : {};
  }
  begin(cols = 16, rows = 2) { this.cols = cols; this.rows = rows; for (const n of Object.values(this.pins)) { this.$.pinMode(n, 1); this.$.digitalWrite(n, 0); } this.clear(); }
}
class DHT {
  constructor($, pin) { this.$ = $; this.pin = pin; } begin() {}
  get part() { const o = this.$.near(this.pin, "dht", "DATA")[0]; if (!o) this.$.warn("dht", `Lämpöanturia ei ole kytketty pinniin ${this.$.label(this.pin)}.`); this.$.settle(); return o?.m.on ? o.s : null; }
  readTemperature(f) { const t = this.part?.temp ?? NaN; return f ? t * 1.8 + 32 : t; } readHumidity() { return this.part?.hum ?? NaN; } computeHeatIndex(t) { return t; }
}
class OneWire { constructor($, pin) { this.pin = pin; } }
class DallasTemperature {
  constructor($, wire) { this.$ = $; this.wire = wire; } begin() {} setResolution() {} requestTemperatures() { this.$.t += 1000; }
  get all() { this.$.settle(); return this.$.near(this.wire.pin, ["ds18b20", "ky001"], ["DATA", "S"]).filter(o => o.m.on); }
  getDeviceCount() { return this.all.length; } getTempCByIndex(i) { return this.all[i]?.s.temp ?? -127; } getTempFByIndex(i) { return this.getTempCByIndex(i) * 1.8 + 32; }
}
class NewPing {
  constructor($, trig, echo, max = 500) { Object.assign(this, { $, echo, max }); }
  ping_cm() { this.$.settle(); const o = this.$.near(this.echo, "hcsr04", "ECHO")[0], cm = o?.m.on ? o.s.cm : 0; this.$.t += cm * 58; return cm > this.max ? 0 : Math.round(cm); } ping() { return this.ping_cm() * 57; } ping_median() { return this.ping(); } convert_cm(us) { return Math.round(us / 57); }
}
class SerialPort {
  constructor($) { this.$ = $; this.inn = ""; this.open = false; } begin() { this.open = true; } end() { this.open = false; } setTimeout() {} flush() {} setDebugOutput() {}
  print(s) { if (this.open) this.$.say(s); else this.$.warn("serial", "Serial-tulostus ei näy ennen komentoa Serial.begin(9600)."); return s.length; } write(c) { this.print(typeof c === "string" ? c : String.fromCharCode(c)); return 1; } printf(f, ...a) { this.print(this.$.format(f, a)); }
  available() { this.$.listens = true; return this.inn.length; } peek() { return this.inn ? this.inn.charCodeAt(0) : -1; } read() { const c = this.peek(); this.inn = this.inn.slice(1); return c; }
  readString() { const s = this.inn; this.inn = ""; return s; } readStringUntil(c) { const at = this.inn.indexOf(String.fromCharCode(c)), s = at < 0 ? this.inn : this.inn.slice(0, at); this.inn = at < 0 ? "" : this.inn.slice(at + 1); return s; }
  parseInt() { const m = this.inn.match(/^[^\d-]*(-?\d+)/); this.inn = m ? this.inn.slice(m[0].length) : ""; return m ? Number(m[1]) : 0; } parseFloat() { const m = this.inn.match(/^[^\d-]*(-?\d*\.?\d+)/); this.inn = m ? this.inn.slice(m[0].length) : ""; return m ? Number(m[1]) : 0; }
}
class Bus { begin() {} setClock() {} }

// Modules on the SPI pins. chip: the module whose select pin is joined to "pin", or null with a warning about what is wrong.
function spiPart($, type, name, pin, select, rest) {
  const o = $.near(pin, type, select)[0];
  if (!o) { $.warn(type, `${name}: osan ${select} ei ole kiinni koodin pinnissä ${$.label(pin)}.`); return null; }
  for (const q of ["SCK", "MOSI", "MISO"]) if (!$.near($.b.spi[q], type, q).includes(o)) { $.warn(type, `${name}: osan ${q} kuuluu tämän levyn pinniin ${$.b.spi[q]}.`); return null; }
  for (const [end, n] of Object.entries(rest || {})) if (n < 200 && !$.near(n, type, end).includes(o)) { $.warn(type, `${name}: osan ${end} ei ole kiinni koodin pinnissä ${$.label(n)}.`); return null; }
  $.settle();
  if (!o.m.on) { $.warn("power" + o.x.id, `"${$.names.get(o.x.id)}" ei saa virtaa.`); return null; }
  return o;
}
const TAGS = { Kortti: [0xde, 0xad, 0xbe, 0xef], Avain: [0x53, 0x0a, 0x7c, 0x1b] }; // made-up numbers: every real tag has its own
class MFRC522__Uid { constructor() { Object.assign(this, { size: 0, uidByte: Array(10).fill(0), sak: 0 }); } }
class MFRC522__MIFARE_Key { constructor() { this.keyByte = Array(6).fill(0); } }
class MFRC522 {
  constructor($, ss = 10, rst = 255) { Object.assign(this, { $, ss, rst, uid: new MFRC522__Uid(), quiet: null }); }
  get part() { const o = spiPart(this.$, "rc522", "RC522", this.ss, "SDA", { RST: this.rst }); if (o && o.v("3.3V") - o.v("GND") > 3.9) this.$.warn("volts" + o.x.id, `"${this.$.names.get(o.x.id)}" kestää vain 3,3 V. Kytke se levyn 3,3 V:n pinniin, ei 5 V:iin.`); return o; }
  get tag() { const o = this.part, k = o?.s.key ?? null; if (k === null) this.quiet = null; return k; }
  PCD_Init(ss, rst) { if (ss !== undefined) { this.ss = ss; this.rst = rst ?? this.rst; } this.part; } PCD_Reset() {} PCD_StopCrypto1() {} PCD_AntennaOn() {} PCD_AntennaOff() {} PCD_SetAntennaGain() {} PCD_PerformSelfTest() { return +!!this.part; }
  PCD_DumpVersionToSerial() { this.$.obj.Serial.print(this.part ? "Firmware Version: 0x92 = v2.0\n" : "Firmware Version: 0x0 = (unknown)\nWARNING: Communication failure, is the MFRC522 properly connected?\n"); }
  PICC_IsNewCardPresent() { const k = this.tag; this.$.t += k ? 2000 : 25000; return +(!!k && this.quiet !== k); }
  PICC_ReadCardSerial() { const k = this.tag; this.$.t += 3000; if (!k) return 0; this.uid.size = 4; this.uid.sak = 8; TAGS[k].forEach((b, i) => { this.uid.uidByte[i] = b; }); return 1; }
  PICC_HaltA() { this.quiet = this.tag; return 0; } PICC_GetType(sak) { return sak === 8 ? 4 : 0; } PICC_GetTypeName(t) { return t === 4 ? "MIFARE 1KB" : "Unknown type"; }
  PICC_DumpDetailsToSerial(u) { this.$.obj.Serial.print(`Card UID:${u.uidByte.slice(0, u.size).map(b => " " + b.toString(16).padStart(2, "0")).join("")}\nCard SAK: 08\nPICC type: MIFARE 1KB\n`); }
  PICC_DumpToSerial(u) { this.PICC_DumpDetailsToSerial(u); this.$.warn("mifare", "Simulaattori näyttää kortista vain tunnisteen (UID), ei muistin sisältöä."); this.PICC_HaltA(); }
}
class File {
  constructor($, disk, name = "", mode = 0) { Object.assign(this, { $, disk, id: name, mode, at: 0 }); if (mode > 1) this.at = disk.files.get(name).length; }
  get ok() { return +(this.mode > 0); } get text() { return this.mode ? this.disk.files.get(this.id) ?? "" : ""; }
  print(s) { if (this.mode < 2) return 0; this.disk.files.set(this.id, this.text.slice(0, this.at) + s + this.text.slice(this.at + s.length)); this.at += s.length; return s.length; } write(c) { return this.print(typeof c === "string" ? c : String.fromCharCode(c & 255)); } printf(f, ...a) { this.print(this.$.format(f, a)); }
  available() { return this.text.length - this.at; } peek() { return this.at < this.text.length ? this.text.charCodeAt(this.at) : -1; } read() { const c = this.peek(); if (c >= 0) this.at++; return c; }
  readString() { const s = this.text.slice(this.at); this.at = this.text.length; return s; } readStringUntil(c) { const k = this.text.indexOf(String.fromCharCode(c), this.at), s = this.text.slice(this.at, k < 0 ? undefined : k); this.at = k < 0 ? this.text.length : k + 1; return s; }
  size() { return this.text.length; } position() { return this.at; } seek(n) { this.at = clamp(n, 0, this.text.length); return 1; } name() { return this.id; } isDirectory() { return 0; } flush() { this.$.t += 5000; } close() { this.$.t += 5000; this.mode = 0; }
}
class SDClass { // the files are gone when the simulation ends
  constructor($) { Object.assign(this, { $, files: new Map(), up: false }); }
  begin(cs = this.$.b.spi.SS) { this.up = !!spiPart(this.$, "sdcard", "SD-korttimoduuli", cs, "CS"); return +this.up; } path(n) { return n.replace(/^\//, "").toUpperCase(); }
  open(n, mode = 1) {
    const id = this.path(n), esp = this.$.b.int === 4 && this.$.b.adc === 4095;
    if (!esp && !/^([^./]{1,8}\/)*[^./]{1,8}(\.[^./]{0,3})?$/.test(id)) { this.$.warn("sdname", `SD-kortin tiedostonimi "${n}" on liian pitkä: nimessä voi olla enintään 8 merkkiä ja päätteessä 3, esimerkiksi LOKI.TXT.`); return new File(this.$, this); }
    if (!this.up || (mode < 2 && !this.files.has(id))) return new File(this.$, this);
    if (mode > 1 && (!this.files.has(id) || (esp && mode === 23))) this.files.set(id, "");
    return new File(this.$, this, id, mode);
  }
  exists(n) { return +(this.up && this.files.has(this.path(n))); } remove(n) { return +(this.up && this.files.delete(this.path(n))); } mkdir() { return +this.up; }
}

// A bare number display. The class changes the real pins, so the drawing shows what the wiring really lights.
const SEVEN = hex("3f065b4f666d7d077f6f777c395e79713d76300e76380054" + "3f7367506d783e3e00766e5b0040806308");
class SevSeg {
  constructor($) { Object.assign(this, { $, digits: [], segs: [], codes: [], on: 2000, off: 0, dark: false, k: 0, last: 0 }); }
  begin(kind, n, digits, segs, perSeg = 0, waits = 0, zeros = 0, noPoint = 0) {
    [this.dig, this.seg] = [[0, 1], [1, 0], [1, 1], [0, 0]][kind]; this.digits = digits.slice(0, n); this.segs = segs.slice(0, noPoint ? 7 : 8); Object.assign(this, { perSeg, waits, zeros, codes: Array(n).fill(0) });
    for (const p of this.digits) { this.$.pinMode(p, 1); this.$.digitalWrite(p, 1 - this.dig); } for (const p of this.segs) { this.$.pinMode(p, 1); this.$.digitalWrite(p, 1 - this.seg); }
  }
  light(k, on) { // one digit or one segment
    const { $ } = this, D = (i, v) => $.digitalWrite(this.digits[i], v ? this.dig : 1 - this.dig), S = (i, v) => $.digitalWrite(this.segs[i], v ? this.seg : 1 - this.seg);
    if (this.perSeg) { if (on) D(k, 1); this.segs.forEach((_, i) => { if (!on || this.codes[k] >> i & 1) S(i, on); }); if (!on) D(k, 0); }
    else { if (on) S(k, 1); this.digits.forEach((_, i) => { if (!on || this.codes[i] >> k & 1) D(i, on); }); if (!on) S(k, 0); }
  }
  *refreshDisplay() {
    const n = (this.perSeg ? this.digits : this.segs).length, { $ } = this;
    if (!n) return;
    if (this.waits) { for (let k = 0; k < n; k++) { this.light(k, 1); yield* $.until($.t + this.on); this.light(k, 0); yield* $.until($.t + this.off); } return; }
    if ($.t - this.last < (this.dark ? this.off : this.on)) return;
    this.last = $.t;
    if (this.dark) this.dark = false; else { this.light(this.k, 0); if (this.off) { this.dark = true; return; } }
    this.k = (this.k + 1) % n; this.light(this.k, 1);
  }
  setNumber(v, places = -1, base = 0) {
    v = Math.trunc(v); const n = this.digits.length, b = base ? 16 : 10, d = Array(n).fill(37);
    if (v < b ** n && v > -(b ** (n - 1))) {
      let i = 0; if (v < 0) { i = 1; v = -v; }
      for (; i < n; i++) { const f = b ** (n - 1 - i); d[i] = Math.trunc(v / f); v -= d[i] * f; }
      if (!this.zeros) for (i = 0; i < n - 1 - Math.max(0, places); i++) { if (!d[i]) d[i] = 36; else if (d[i] < 10) break; }
    }
    this.codes = d.map((q, i) => SEVEN[q] | (places >= 0 && i === n - 1 - places ? 128 : 0));
  }
  setNumberF(v, places = -1, base = 0) { v *= (base ? 16 : 10) ** Math.max(0, places); this.setNumber(v + (v < 0 ? -0.5 : 0.5), places, base); }
  setChars(s) { const out = []; for (let i = 0; i < s.length && out.length < this.digits.length; i++) { const c = s[i].toUpperCase(); let v = SEVEN[/\d/.test(c) ? Number(c) : /[A-Z]/.test(c) ? c.charCodeAt(0) - 55 : { " ": 36, ".": 38, "*": 39, _: 40 }[c] ?? 37]; if (s[i + 1] === ".") { v |= 128; i++; } out.push(v); } this.codes = this.codes.map((_, i) => out[i] || 0); }
  setSegments(a) { this.codes = this.codes.map((_, i) => a[i] || 0); } setSegmentsDigit(i, v) { if (i < this.codes.length) this.codes[i] = v; } blank() { this.codes.fill(0); this.light(0, 0); }
  setBrightness(v) { v = clamp(v, -200, 200); this.on = v > 0 ? Math.trunc(v * 1999 / 100) + 1 : 0; this.off = v > 0 ? 0 : Math.trunc(-v * 1999 / 100) + 1; if (v > 0) this.dark = false; }
}


// Number displays. The part keeps the bytes of its chip in s.regs; simview.js draws them.
const DIGIT = hex("3f065b4f666d7d077f6f777c395e7971"), MINUS = 64; // lines a..g and the point are bits 0..7
const LETTER = hex("000622416d527c02390f2170084008523f065b4f666d7d077f6f4848614843537b777c395e79713d76061e723833373f7367316d783e3e3c766e5b39640f2308205f7c585e7b716f74040e701827545c7367506d781c1c1e766e5b4630704000");
class TM1637Display {
  constructor($, clk, dio) { Object.assign(this, { $, clk, dio, n: 4, light: true, buf: [0, 0, 0, 0, 0, 0] }); }
  get part() { const { $, clk, dio } = this, is = x => x.type === "tm1637" || x.type === "tm1637x6", o = $.near(clk, is, "CLK").find(q => $.near(dio, is, "DIO").includes(q)); if (!o) $.warn("tm" + clk, `Numeronäyttöä ei ole kytketty pinneihin ${$.label(clk)} (CLK) ja ${$.label(dio)} (DIO).`); return o?.s || {}; }
  begin(clear = 1) { if (clear) this.clear(); } setBrightness(b, on = 1) { this.light = !!on; } setScrolldelay(ms = 200) { this.pause = ms; } encodeDigit(d) { return DIGIT[d & 15]; } encodeASCII(c) { return LETTER[c - 32] || 0; } flipDisplay() {}
  setSegments(a, n = this.n, at = 0) { if (Array.isArray(a)) for (let i = 0; i < n; i++) this.buf[at + i] = a[i] || 0; else this.buf[n === this.n ? 0 : n] = a; this.send(); }
  send() { const p = this.part, r = p.regs ||= [0, 0, 0, 0, 0, 0]; for (let i = 0; i < this.n; i++) r[this.order ? this.order[i] : i] = this.buf[i]; p.light = this.light; this.$.t += 3000; }
  clear() { this.setSegments([0, 0, 0, 0, 0, 0]); }
  base(base, num, dots, zeros, n, at) {
    const d = []; let minus = num < 0; num = Math.abs(num);
    if (!num && !zeros) { d.length = n; d.fill(0); d[n - 1] = DIGIT[0]; }
    else for (let i = n - 1; i >= 0; i--) { const q = num % base; d[i] = q || num || zeros ? DIGIT[q] : 0; if (!num && minus) { d[i] = MINUS; minus = false; } num = Math.floor(num / base); }
    this.setSegments(d.map((v, i) => v | (dots << i & 128)), n, at);
  }
  showNumberDec(num, zeros = 0, n = this.n, at = 0) { this.base(10, num, 0, zeros, n, at); } showNumberDecEx(num, dots = 0, zeros = 0, n = this.n, at = 0) { this.base(10, num, dots, zeros, n, at); } showNumberHexEx(num, dots = 0, zeros = 0, n = this.n, at = 0) { this.base(16, num & 65535, dots, zeros, n, at); }
}
class TM1637TinyDisplay extends TM1637Display {
  showNumberDec(...a) { this.showNumberDecEx(...a); } showNumberHex(...a) { this.showNumberHexEx(...a); }
  showNumber(num, b = 0, n = this.n, at = 0) {
    if (Number.isInteger(num)) return this.base(10, num, 0, b > 1 ? 0 : b, n, at);
    const size = Math.max(1, String(Math.trunc(Math.abs(num))).length) + (num < 0), places = Math.min(n - size, b || n);
    if (size > n) return this.setSegments(Array(n).fill(MINUS), n, at);
    const t = num.toFixed(places).replace(".", "").padStart(n), d = [...t].map(c => c === "-" ? MINUS : c === " " ? 0 : DIGIT[c]);
    if (places) d[n - 1 - places] |= 128;
    this.setSegments(d, n, at);
  }
  *showString(s, n = this.n, at = 0, dots = 0) {
    const a = [...s].map(c => this.encodeASCII(c.charCodeAt(0)));
    if (a.length <= this.n) return this.setSegments(Array.from({ length: n }, (_, i) => (a[i] || 0) | (dots << i & 128)), n, at);
    const long = [...Array(this.n - 1).fill(0), ...a, ...Array(this.n).fill(0)];
    for (let i = 0; i + this.n <= long.length; i++) { this.setSegments(long.slice(i, i + this.n), n, at); yield* this.$.delay(this.pause ?? 200); }
  }
  showLevel(v, flat = 1) {
    v = Math.min(100, v);
    const bars = v && Math.max(1, Math.trunc(v * (flat ? 3 : this.n * 2) / 100));
    this.setSegments(Array.from({ length: this.n }, (_, i) => flat ? [0, 8, 72, 73][bars] : bars - i * 2 > 1 ? 54 : bars - i * 2 === 1 ? 48 : 0));
  }
}
class TM1637TinyDisplay6 extends TM1637TinyDisplay { constructor(...a) { super(...a); this.n = 6; this.order = [2, 1, 0, 5, 4, 3]; } } // the six digits are wired in this order

const MAX = hex("7e306d79335b5f707f7b771f0d3d4f4700000000000000000000000000000000000000000000000000000000800180007e306d79335b5f707f7b00000000000000771f0d3d4f4700370000000e0000006700000000000000000000000000000800771f0d3d4f4700370000000e00151d67000000000000000000000000000000"); // LedControl's characters
class LedControl {
  constructor($, din, clk, cs, count = 1) { Object.assign(this, { $, din, clk, cs, count, rows: Array.from({ length: count }, () => Array(8).fill(0)), off: Array(count).fill(1), power: Array(count).fill(0) }); }
  getDeviceCount() { return this.count; } setScanLimit() {}
  send() {
    const { $ } = this, is = x => /^max7219/.test(x.type), seen = new Set();
    let next = $.near(this.din, is, "DIN").filter(o => $.near(this.clk, is, "CLK").includes(o) && $.near(this.cs, is, "CS").includes(o)), at = 0;
    if (!next.length) $.warn("max" + this.din, `MAX7219-piiriä tai -näyttöä ei ole kytketty pinneihin ${$.label(this.din)} (DIN), ${$.label(this.clk)} (CLK) ja ${$.label(this.cs)} (CS).`);
    while (next.length && !seen.has(next[0])) {
      const o = next[0], n = o.x.type === "max7219matrix" ? 4 : 1;
      seen.add(o);
      o.s.chips = Array.from({ length: n }, (_, i) => this.off[at + i] === 0 ? this.rows[at + i] : Array(8).fill(0));
      if (at + n > this.count) $.warn("chips" + o.x.id, `Näytössä on ${n} MAX7219-piiriä. Koodi käyttää niistä vain ${this.count - at}: muuta LedControl-rivin viimeinen luku.`);
      at += n; next = $.c.on(o.n("DOUT"), is, "DIN");
    }
    $.t += 100;
  }
  ok(d, i = 0, k = 0) { return d >= 0 && d < this.count && i >= 0 && i < 8 && k >= 0 && k < 8; }
  shutdown(d, on) { if (this.ok(d)) { this.off[d] = +!!on; this.send(); } } setIntensity(d, v) { if (this.ok(d)) this.power[d] = v; }
  clearDisplay(d) { if (this.ok(d)) { this.rows[d].fill(0); this.send(); } }
  setRow(d, r, v) { if (this.ok(d, r)) { this.rows[d][r] = v & 255; this.send(); } }
  setLed(d, r, c, on) { if (this.ok(d, r, c)) this.setRow(d, r, on ? this.rows[d][r] | 128 >> c : this.rows[d][r] & ~(128 >> c)); }
  setColumn(d, c, v) { for (let r = 0; r < 8; r++) this.setLed(d, r, c, v >> 7 - r & 1); }
  setDigit(d, at, v, dot = 0) { if (v < 16) this.setRow(d, at, MAX[v] | (dot ? 128 : 0)); }
  setChar(d, at, c, dot = 0) { this.setRow(d, at, MAX[c > 127 || c < 0 ? 32 : c] | (dot ? 128 : 0)); }
}

class Keypad {
  constructor($, map, rows, cols, nr, nc) { Object.assign(this, { $, map, rows: rows.slice(0, nr), cols: cols.slice(0, nc), key: 0, state: 0 }); }
  setDebounceTime() {} setHoldTime(ms) { this.long = ms; }
  scan() { // the key that joins one of the rows and one of the columns now
    const { $ } = this, c = $.c, pads = c.parts.filter(o => o.x.type === "keypad"), nodes = l => l.map(p => c.gpio.get(p)), rows = nodes(this.rows), cols = nodes(this.cols);
    $.t += 60; $.due();
    if (!pads.some(o => [1, 2, 3, 4].every(i => rows.includes(o.n("R" + i)) || cols.includes(o.n("R" + i))) && [1, 2, 3].every(i => rows.includes(o.n("C" + i)) || cols.includes(o.n("C" + i))))) $.warn("keypad", "Näppäimistön kaikki rivit R1–R4 ja sarakkeet C1–C4 eivät ole kiinni koodin rowPins- ja colPins-pinneissä.");
    for (const o of pads) for (const e of o.kind.els(o)) { const r = rows.findIndex(n => n === e.a || n === e.b), k = cols.findIndex(n => n === e.a || n === e.b); if (r >= 0 && k >= 0) return this.map[r][k]; }
    return 0;
  }
  getKeys() { const now = this.scan(), was = this.key; this.changed = now !== was; this.state = now ? (now !== was ? 1 : this.$.t - this.since > (this.long ?? 500) * 1000 ? 2 : 1) : was ? 3 : 0; if (now !== was) this.since = this.$.t; this.key = now; return +this.changed; }
  getKey() { return this.getKeys() && this.key ? this.key : 0; }
  *waitForKey() { for (;;) { const k = this.getKey(); if (k) return k; yield* this.$.until(this.$.t + 1000); } }
  isPressed(c) { return +(this.key === c); } getState() { return this.state; } keyStateChanged() { return +!!this.changed; } numKeys() { return this.key ? 1 : 0; }
}

// Infrared: the remote control sends NEC codes. press() in Sim puts the message in the receiver.
class IRData { constructor() { Object.assign(this, { protocol: 0, address: 0, command: 0, decodedRawData: 0, flags: 0, numberOfBits: 0 }); } }
class decode_results { constructor() { Object.assign(this, { value: 0, decode_type: 0, bits: 0, repeat: 0 }); } }
class IRrecv {
  constructor($, pin = -1) { Object.assign(this, { $, pin, decodedIRData: new IRData() }); }
  get part() { const { $ } = this, o = $.near(this.pin, ["ky022", "irremote", "ir1838", "irrx"], ["S", "OUT", "DAT"])[0]; if (!o) $.warn("ir" + this.pin, `Infrapunavastaanotinta ei ole kytketty pinniin ${this.$.label(this.pin)}.`); $.settle(); if (o && !o.m.on) $.warn("power" + o.x.id, `"${$.names.get(o.x.id)}" ei saa virtaa. Kytke sen ${o.x.type === "ir1838" ? "VCC ja GND" : "+ ja -"}.`); return o?.m.on ? o.s : {}; }
  begin(pin) { this.pin = pin; this.enableIRIn(); } start() { this.enableIRIn(); } stop() {} enableIRIn() { this.part.frame = null; } isIdle() { return 1; } resume() { this.part.frame = null; } blink13() {} printIRResultShort() { this.$.say(this.decodedIRData.command ? `Protocol=NEC Address=0x0 Command=0x${this.decodedIRData.command.toString(16).toUpperCase()}\n` : ""); }
  decode(old) {
    this.$.due();
    const f = this.part.frame;
    if (!f) return 0;
    const c = f.code, turn = v => [0, 1, 2, 3, 4, 5, 6, 7].reduce((s, i) => s | (v >> i & 1) << 7 - i, 0);
    if (old) Object.assign(old, { value: f.repeat ? 0xffffffff : (0xff0000 | turn(c) << 8 | turn(~c & 255)) >>> 0, decode_type: 8, bits: f.repeat ? 0 : 32, repeat: +f.repeat });
    Object.assign(this.decodedIRData, { protocol: 8, address: f.address || 0, command: c, decodedRawData: f.repeat ? 0 : ((~c & 255) << 24 | c << 16 | (~(f.address || 0) & 255) << 8 | f.address || 0) >>> 0, flags: +f.repeat, numberOfBits: f.repeat ? 0 : 32 });
    return 1;
  }
}
class IRsend { // a message also reaches the receivers of the same drawing
  constructor($, pin = 3) { this.$ = $; this.pin = pin; } begin(pin) { if (pin > 1) this.pin = pin; this.$.pinMode(this.pin, 1); } enableIROut() {}
  *sendNEC(address, command, repeats = 0) {
    const { $ } = this;
    if (!$.near(this.pin, ["ky005", "led", "irtx"], ["S", "A", "DAT"]).length) $.warn("irsend", `Infrapunalähetintä ei ole kytketty pinniin ${$.label(this.pin)}.`);
    for (let k = 0; k <= Math.min(repeats, 50); k++) {
      $.set(this.pin, 1, 0.3); yield* $.until($.t + (k ? 11800 : 67500)); $.set(this.pin, 1, 0);
      for (const o of $.c.parts) if (["ky022", "irremote", "ir1838", "irrx"].includes(o.x.type) && o.m.on) o.s.frame ||= { code: command & 255, address: address & 255, repeat: k > 0 };
      if (k < repeats) yield* $.until($.t + 42000);
    }
  }
}
const NEC = { 1: 0x45, 2: 0x46, 3: 0x47, 4: 0x44, 5: 0x40, 6: 0x43, 7: 0x07, 8: 0x15, 9: 0x09, "*": 0x16, 0: 0x19, "#": 0x0d, "▲": 0x18, "◀": 0x08, OK: 0x1c, "▶": 0x5a, "▼": 0x52 };

class Stepper {
  constructor($, steps, ...pins) { Object.assign(this, { $, steps, pins, at: 0, last: 0, wait: 0 }); pins.forEach(p => $.pinMode(p, 1)); }
  setSpeed(rpm) { this.wait = rpm ? Math.trunc(Math.trunc(6e7 / this.steps) / rpm) : 1e9; }
  *step(n) {
    const { $, pins } = this, way = n < 0 ? -1 : 1, plan = { 2: [2, 3, 1, 0], 4: [5, 6, 10, 9], 5: [22, 18, 26, 10, 11, 9, 13, 5, 21, 20] }[pins.length];
    $.coilsOf(pins, "Stepper");
    for (n = Math.abs(Math.trunc(n)); n > 0; n--) {
      yield* $.until(this.last + this.wait); this.last = $.t;
      this.at = (this.at + way + this.steps) % this.steps;
      const on = plan[this.at % plan.length]; pins.forEach((p, i) => $.digitalWrite(p, on >> i & 1));
    }
  }
}
// The acceleration is worked out the same way as in the real library (equations 13, 15 and 16 of D. Austin).
const WAVES = { 4: [5, 6, 10, 9], 8: [1, 5, 4, 6, 2, 10, 8, 9] }; // which of the four pins are on in each step
class AccelStepper {
  constructor($, kind = 4, step = 2, dir = 3, p3 = 4, p4 = 5) {
    Object.assign(this, { $, step, dir, at: 0, to: 0, v: 0, n: 0, wait: 0, last: 0, cw: false, en: -1, flip: [0, 0, 0], top: 1, acc: 0 });
    this.wave = WAVES[kind]; this.pins = [step, dir, p3, p4];
    if (kind !== 1 && !this.wave) $.warn("accel", "Simulaattori tuntee AccelStepper-kirjastosta ajurin, jolla on STEP ja DIR (AccelStepper::DRIVER), ja neljän johdon ohjauksen (FULL4WIRE ja HALF4WIRE).");
    this.off = kind !== 1 && !this.wave;
    if (!this.off) (this.wave ? this.pins : [step, dir]).forEach(p => $.pinMode(p, 1));
    if (this.wave) $.coilsOf(this.pins, "AccelStepper");
    this.setAcceleration(1); this.setMaxSpeed(1);
  }
  plan() {
    const left = this.to - this.at, brake = Math.trunc(this.v * this.v / (2 * this.acc));
    if (!left && brake <= 1) { this.wait = this.v = this.n = 0; return; }
    const cw = left > 0;
    if (left && this.n > 0) { if (brake >= Math.abs(left) || this.cw !== cw) this.n = -brake; }
    else if (left && this.n < 0) { if (brake < Math.abs(left) && this.cw === cw) this.n = -this.n; }
    if (!this.n) { this.cn = this.c0; this.cw = cw; }
    else this.cn = Math.max(this.cn - 2 * this.cn / (4 * this.n + 1), 1e6 / this.top);
    this.n++; this.wait = Math.trunc(this.cn); this.v = (this.cw ? 1 : -1) * 1e6 / this.cn;
  }
  moveTo(p) { if (this.to !== p) { this.to = p; this.plan(); } } move(d) { this.moveTo(this.at + d); }
  runSpeed() {
    const { $ } = this;
    $.t += 20;
    if (!this.wait || $.t - this.last < this.wait) return 0;
    this.last = $.t - this.last < this.wait * 2 ? this.last + this.wait : $.t;
    this.at += this.cw ? 1 : -1;
    if (this.off) return 1;
    if (this.wave) { this.coils(this.wave[((this.at % this.wave.length) + this.wave.length) % this.wave.length]); return 1; }
    $.digitalWrite(this.dir, +this.cw ^ this.flip[0]); $.digitalWrite(this.step, 1 ^ this.flip[1]); $.digitalWrite(this.step, this.flip[1]);
    return 1;
  }
  coils(on) { this.pins.forEach((p, i) => this.$.digitalWrite(p, on >> i & 1)); }
  run() { if (this.runSpeed()) this.plan(); return +(this.v !== 0 || this.to !== this.at); }
  setMaxSpeed(v) { v = Math.abs(v) || 1e-3; if (v === this.top) return; this.top = v; if (this.n > 0) { this.n = Math.trunc(this.v * this.v / (2 * this.acc)); this.plan(); } }
  setAcceleration(a) { a = Math.abs(a); if (!a || a === this.acc) return; this.n *= this.acc / a; this.c0 = 0.676 * Math.sqrt(2 / a) * 1e6; this.acc = a; this.plan(); }
  setSpeed(v) { v = clamp(v, -this.top, this.top); this.wait = v ? Math.trunc(Math.abs(1e6 / v)) : 0; if (v) this.cw = v > 0; this.v = v; }
  speed() { return this.v; } maxSpeed() { return this.top; } acceleration() { return this.acc; } distanceToGo() { return this.to - this.at; } targetPosition() { return this.to; } currentPosition() { return this.at; } isRunning() { return +(this.v !== 0 || this.to !== this.at); }
  setCurrentPosition(p) { this.at = this.to = p; this.n = this.wait = this.v = 0; }
  stop() { if (this.v) { const n = Math.trunc(this.v * this.v / (2 * this.acc)) + 1; this.move(this.v > 0 ? n : -n); } }
  *runToPosition() { while (this.run()) yield* this.$.until(this.$.t + Math.max(1, Math.min(1000, this.last + this.wait - this.$.t))); } *runToNewPosition(p) { this.moveTo(p); yield* this.runToPosition(); }
  runSpeedToPosition() { if (this.to === this.at) return 0; this.cw = this.to > this.at; return this.runSpeed(); }
  setPinsInverted(dir = 0, step = 0, en = 0) { this.flip = [dir, step, en]; if (this.en >= 0) this.enableOutputs(); } setMinPulseWidth() {} setEnablePin(p) { this.en = p; this.$.pinMode(p, 1); this.enableOutputs(); }
  enableOutputs() { if (this.en >= 0) this.$.digitalWrite(this.en, 1 ^ this.flip[2]); } disableOutputs() { if (this.wave) this.coils(0); if (this.en >= 0) this.$.digitalWrite(this.en, this.flip[2]); }
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"], two = n => String(n).padStart(2, "0");
class DateTime { // the clock has no time zone, so the numbers are kept as if they were UTC
  constructor($, y, mo, d, h = 0, mi = 0, s = 0) {
    if (typeof y === "string") { const [m, day, year] = mo ? y.trim().split(/\s+/) : []; this.ms = mo ? Date.UTC(year, MONTHS.indexOf(m), day, ...mo.split(":")) : Date.parse(y + (y.length > 10 ? "Z" : "")); }
    else this.ms = mo === undefined ? (y ?? 946684800) * 1000 : Date.UTC(y < 100 ? y + 2000 : y, mo - 1, d, h, mi, s);
  }
  get q() { return new Date(this.ms); }
  year() { return this.q.getUTCFullYear(); } month() { return this.q.getUTCMonth() + 1; } day() { return this.q.getUTCDate(); } hour() { return this.q.getUTCHours(); } minute() { return this.q.getUTCMinutes(); } second() { return this.q.getUTCSeconds(); }
  dayOfTheWeek() { return this.q.getUTCDay(); } twelveHour() { return this.hour() % 12 || 12; } isPM() { return +(this.hour() > 11); } unixtime() { return Math.floor(this.ms / 1000); } secondstime() { return this.unixtime() - 946684800; } isValid() { return +!Number.isNaN(this.ms); }
  timestamp(o = 0) { const [d, t] = [`${this.year()}-${two(this.month())}-${two(this.day())}`, `${two(this.hour())}:${two(this.minute())}:${two(this.second())}`]; return [d + "T" + t, t, d][o]; }
}
class RTC_DS3231 {
  constructor($) { this.$ = $; }
  get part() { const { $ } = this, o = $.i2c(["ds3231"]); $.settle(); if (!o) $.warn("rtc", "Kelloa DS3231 ei ole kytketty levyn I2C-pinneihin SDA ja SCL."); return o?.m.on ? o.s : null; }
  begin() { return +!!this.part; } lostPower() { return +!this.part?.set; } adjust(d) { const p = this.part; if (p) { p.set = 1; p.ms = d.ms; p.from = this.$.t; } } getTemperature() { return this.part ? 22.5 : 0; } disable32K() {} enable32K() {}
  now() { const p = this.part, d = new DateTime(this.$, 0); if (p) d.ms = (p.set ? p.ms : 946684800000) + Math.floor((this.$.t - (p.from || 0)) / 1000); return d; }
}

class Ds1302__DateTime { constructor($, year = 0, month = 0, day = 0, hour = 0, minute = 0, second = 0, dow = 0) { Object.assign(this, { year, month, day, hour, minute, second, dow }); } }
class Ds1302 {
  constructor($, ena, clk, dat) { Object.assign(this, { $, pins: { RST: ena, CLK: clk, DAT: dat } }); }
  get part() {
    const { $ } = this, all = Object.entries(this.pins), o = all.flatMap(([l, n]) => $.near(n, "ds1302", l))[0], bad = all.find(([l, n]) => !$.near(n, "ds1302", l).includes(o)); $.settle();
    if (bad) $.warn("ds1302", o ? `Kellon DS1302 pinni ${bad[0]} ei ole kiinni koodin pinnissä ${$.label(bad[1])}. Järjestys on Ds1302 rtc(RST, CLK, DAT).` : "Kelloa DS1302 ei ole kytketty koodin pinneihin.");
    else if (!o.m.on) $.warn("power" + o.x.id, `"${$.names.get(o.x.id)}" ei saa virtaa. Kytke VCC ja GND.`);
    return !bad && o.m.on ? o.s : null;
  }
  init() { this.part; } isHalted() { return +!this.part?.go; } halt() { const p = this.part; if (p) { p.ms = this.ms(p); p.go = 0; } } start() { const p = this.part; if (p) { p.ms = this.ms(p); p.from = this.$.t; p.go = 1; } }
  ms(p) { return (p.ms ?? Date.UTC(2000, 0, 1)) + (p.go ? Math.floor((this.$.t - p.from) / 1000) : 0); }
  setDateTime(d) { const p = this.part; if (p) Object.assign(p, { ms: Date.UTC(2000 + d.year % 100, d.month - 1, d.day, d.hour, d.minute, d.second), from: this.$.t, go: 1 }); }
  getDateTime(d) { const p = this.part, q = new Date(p ? this.ms(p) : NaN), v = f => p ? q[f]() : 0; Object.assign(d, { year: v("getUTCFullYear") % 100, month: p ? q.getUTCMonth() + 1 : 0, day: v("getUTCDate"), hour: v("getUTCHours"), minute: v("getUTCMinutes"), second: v("getUTCSeconds"), dow: p ? q.getUTCDay() || 7 : 0 }); }
}

// what each class offers: m = methods and what they return ("*name" waits), k = constants, s = class functions
const each = (s, t) => Object.fromEntries(s.split(" ").map(n => [n, t]));
const LIBS = {
  CRGB: { make: true, f: each("r g b", "uint8"), k: NAMED, op: { "+": "add", "-": "sub", "/": "div", "*": "mul", "%": "nscale8" }, m: { ...each("setRGB setHSV setHue fadeToBlackBy nscale8 nscale8_video", "void"), getLuma: "uint8" } },
  CHSV: { make: true, f: { h: "uint8", s: "uint8", v: "uint8" }, m: {} },
  Adafruit_NeoPixel: { s: each("Color ColorHSV gamma32 gamma8", "uint32"), m: { ...each("begin show clear setBrightness setPixelColor fill rainbow setPin updateLength updateType", "void"), ...each("Color ColorHSV gamma32 gamma8 getPixelColor", "uint32"), numPixels: "uint16", getBrightness: "uint8", canShow: "bool" } },
  FastLEDClass: { m: { addLeds: { l: "FastLEDClass" }, setCorrection: { l: "FastLEDClass" }, setTemperature: { l: "FastLEDClass" }, ...each("setBrightness show clear clearData showColor setDither setMaxPowerInVoltsAndMilliamps setMaxRefreshRate *delay", "void"), getBrightness: "uint8" } },
  Servo: { m: { ...each("write writeMicroseconds detach setPeriodHertz", "void"), attach: "uint8", read: "int", attached: "bool" } },
  LiquidCrystal: { m: { ...each("begin clear home setCursor display noDisplay cursor noCursor blink noBlink createChar scrollDisplayLeft scrollDisplayRight leftToRight", "void"), write: "uint16" } },
  DHT: { m: { begin: "void", ...each("readTemperature readHumidity computeHeatIndex", "float") } },
  OneWire: { m: {} }, DallasTemperature: { m: { ...each("begin requestTemperatures setResolution", "void"), getDeviceCount: "uint8", ...each("getTempCByIndex getTempFByIndex", "float") } },
  NewPing: { m: { ...each("ping_cm ping ping_median convert_cm", "uint32") } },
  SerialPort: { m: { ...each("begin end setTimeout flush printf setDebugOutput", "void"), write: "uint16", ...each("available read peek", "int"), ...each("readString readStringUntil", "String"), parseInt: "int32", parseFloat: "float" } },
  Bus: { m: each("begin setClock", "void") },
  MFRC522: { f: { uid: { l: "MFRC522__Uid" } }, k: { PICC_TYPE_UNKNOWN: 0, PICC_TYPE_ISO_14443_4: 1, PICC_TYPE_ISO_18092: 2, PICC_TYPE_MIFARE_MINI: 3, PICC_TYPE_MIFARE_1K: 4, PICC_TYPE_MIFARE_4K: 5, PICC_TYPE_MIFARE_UL: 6, STATUS_OK: 0 }, m: { ...each("PCD_Init PCD_Reset PCD_StopCrypto1 PCD_AntennaOn PCD_AntennaOff PCD_SetAntennaGain PCD_DumpVersionToSerial PICC_DumpToSerial PICC_DumpDetailsToSerial", "void"), ...each("PICC_IsNewCardPresent PICC_ReadCardSerial PCD_PerformSelfTest", "bool"), ...each("PICC_HaltA PICC_GetType", "uint8"), PICC_GetTypeName: "cstr" } },
  MFRC522__Uid: { f: { size: "uint8", uidByte: { a: "uint8" }, sak: "uint8" }, m: {} }, MFRC522__MIFARE_Key: { f: { keyByte: { a: "uint8" } }, m: {} }, MFRC522__PICC_Type: { is: "uint8" }, MFRC522__StatusCode: { is: "uint8" },
  SDClass: { m: { open: { l: "File" }, ...each("begin exists remove mkdir", "bool") } },
  File: { bool: "ok", m: { ...each("write", "uint16"), ...each("read peek", "int"), ...each("available size position", "uint32"), ...each("readString readStringUntil", "String"), ...each("seek isDirectory", "bool"), name: "cstr", ...each("close flush printf", "void") } },
  SevSeg: { m: each("begin *refreshDisplay setNumber setNumberF setChars setSegments setSegmentsDigit blank setBrightness", "void") },
  Stepper: { m: each("setSpeed *step", "void") }, IRsend: { m: each("begin enableIROut *sendNEC", "void") },
  Ds1302: { k: { ...Object.fromEntries("JAN FEB MAR APR MAY JUN JUL AUG SEP OCT NOV DEC".split(" ").map((q, i) => ["MONTH_" + q, i + 1])), ...Object.fromEntries("MON TUE WED THU FRI SAT SUN".split(" ").map((q, i) => ["DOW_" + q, i + 1])) }, m: { ...each("init halt start getDateTime setDateTime", "void"), isHalted: "bool" } },
  Ds1302__DateTime: { make: true, f: each("year month day hour minute second dow", "uint8"), m: {} },
  TM1637Display: { s: { encodeDigit: "uint8" }, m: { ...each("setBrightness setSegments clear showNumberDec showNumberDecEx showNumberHexEx", "void"), encodeDigit: "uint8" } },
  LedControl: { m: { ...each("shutdown setScanLimit setIntensity clearDisplay setLed setRow setColumn setDigit setChar", "void"), getDeviceCount: "int" } },
  Keypad: { m: { ...each("getKey *waitForKey", "char"), ...each("getKeys isPressed keyStateChanged", "bool"), getState: "int", numKeys: "uint8", ...each("setDebounceTime setHoldTime", "void") } },
  IRData: { f: { protocol: "uint8", address: "uint16", command: "uint16", decodedRawData: "uint32", flags: "uint8", numberOfBits: "uint16" }, m: {} }, decode_results: { f: { value: "uint32", decode_type: "int", bits: "int", repeat: "bool" }, m: {} },
  IRrecv: { f: { decodedIRData: { l: "IRData" } }, m: { ...each("begin start stop enableIRIn resume blink13 printIRResultShort", "void"), ...each("decode isIdle", "bool") } },
  AccelStepper: { k: { FUNCTION: 0, DRIVER: 1, FULL2WIRE: 2, FULL3WIRE: 3, FULL4WIRE: 4, HALF3WIRE: 6, HALF4WIRE: 8 }, m: { ...each("moveTo move setMaxSpeed setAcceleration setSpeed setCurrentPosition stop *runToPosition *runToNewPosition setPinsInverted setMinPulseWidth setEnablePin enableOutputs disableOutputs", "void"), ...each("run runSpeed runSpeedToPosition isRunning", "bool"), ...each("speed maxSpeed acceleration", "float"), ...each("distanceToGo targetPosition currentPosition", "int32") } },
  DateTime: { make: true, k: { TIMESTAMP_FULL: 0, TIMESTAMP_TIME: 1, TIMESTAMP_DATE: 2 }, m: { year: "uint16", ...each("month day hour minute second dayOfTheWeek twelveHour isPM", "uint8"), ...each("unixtime secondstime", "uint32"), isValid: "bool", timestamp: "String" } },
  RTC_DS3231: { m: { ...each("begin lostPower", "bool"), ...each("adjust disable32K enable32K", "void"), now: { l: "DateTime" }, getTemperature: "float" } }
};
LIBS.LiquidCrystal_I2C = { m: { ...LIBS.LiquidCrystal.m, ...each("init backlight noBacklight setBacklight", "void") } };
LIBS.TM1637TinyDisplay = { m: { ...LIBS.TM1637Display.m, ...each("begin setScrolldelay showNumber showNumberHex *showString showLevel flipDisplay", "void"), encodeASCII: "uint8" } };
LIBS.TM1637TinyDisplay6 = LIBS.TM1637TinyDisplay;
const CLASSES = { CRGB, CHSV, Adafruit_NeoPixel, FastLEDClass, Servo, LiquidCrystal, LiquidCrystal_I2C, DHT, OneWire, DallasTemperature, NewPing, SerialPort, Bus, TM1637Display, TM1637TinyDisplay, TM1637TinyDisplay6, LedControl, Keypad, IRData, decode_results, IRrecv, AccelStepper, DateTime, RTC_DS3231, MFRC522, MFRC522__Uid, MFRC522__MIFARE_Key, SDClass, File, SevSeg, Stepper, IRsend, Ds1302, Ds1302__DateTime };
const OBJECTS = new Map([["Serial", "SerialPort"], ["FastLED", "FastLEDClass"], ["Wire", "Bus"], ["SPI", "Bus"], ["IrReceiver", "IRrecv"], ["IrSender", "IRsend"], ["SD", "SDClass"]]);
const HEADERS = new Set("arduino wire spi math stdint stdlib string stdio stdbool avr/pgmspace pgmspace servo esp32servo fastled adafruit_neopixel liquidcrystal_i2c dht dht_u adafruit_sensor onewire dallastemperature newping tm1637display tm1637tinydisplay tm1637tinydisplay6 ledcontrol keypad irremote irremote.hpp accelstepper rtclib liquidcrystal mfrc522 sd fs sevseg stepper ds1302".split(" "));
const FNS = {
  ...each("pinMode digitalWrite analogWrite tone noTone randomSeed attachInterrupt detachInterrupt interrupts noInterrupts yield fill_solid fill_rainbow fadeToBlackBy analogReference analogReadResolution strcpy strcat shiftOut", "void"), shiftIn: "uint8",
  ...each("*delay *delayMicroseconds", "void"), ...each("digitalRead analogRead digitalPinToInterrupt strlen strcmp atoi", "int"), ...each("millis micros *pulseIn", "uint32"), ...each("random map round", "int32"),
  ...each("sin cos tan asin acos atan atan2 sqrt pow exp log log10 floor ceil fabs fmod atof radians degrees", "float"), ...each("isDigit isAlpha isAlphaNumeric isSpace isUpperCase isLowerCase isnan isinf", "bool"), ...each("toupper tolower", "char"),
  ...each("random8 beatsin8 scale8 qadd8 qsub8 sin8 cos8 triwave8 ease8InOutQuad", "uint8"), random16: "uint16"
};

export class Sim {
  constructor(p, onLog) {
    this.c = new Circuit(p);
    this.names = partNames(p);
    this.b = this.c.board ? BOARDS[this.c.board.type] : NO_BOARD;
    if (!this.c.board && p.code?.trim()) throw new CodeError("Koodi tarvitsee kehityslevyn, esimerkiksi Arduino Unon. Lisää levy, tai poista koodi, jos laite toimii ilman Arduinoa.");
    if (this.c.boards.length > 1) throw new CodeError("Simulaattori osaa ajaa vain yhden kehityslevyn koodin. Tässä projektissa levyjä on useampi.");
    this.say = onLog;
    this.t = 0; this.stop = 0; this.wake = 0; this.now = 0; this.lo = Infinity; this.hi = 0;
    this.pins = new Map(); this.events = []; this.irqs = new Map(); this.warnings = new Map(); this.memo = new Map();
    this.waits = new Map(); this.frameStart = 0; this.dirty = true; this.listens = false;
    this.lib = CLASSES; this.obj = Object.fromEntries([...OBJECTS].map(([n, c]) => [n, new CLASSES[c](this)]));
    this.S = STRINGS;
    this.shifters = this.c.parts.filter(o => o.x.type === "hc595");
    this.scan = this.c.parts.some(o => SCANNED.has(o.x.type)); // these are read as a series of states, see phases()
    this.states = new Map(); this.solved = new Map(); this.since = 0;
    this.findSteppers(); this.findCoils();
    this.main = this.c.board ? this.run(compile(p.code || "", this.b, LIBS, FNS, OBJECTS, HEADERS)) : this.rest();
    if (!this.c.powered) this.warn("source", "Kytkennässä ei ole virtalähdettä. Lisää esimerkiksi osa \"Virtalähde / akku\".");
    for (const o of this.c.parts) if (o.x.type === "tb6612" && o.wired("VM") && !o.wired("STBY")) this.warn("stby" + o.x.id, `"${this.names.get(o.x.id)}": kytke STBY-pinni VCC:hen, muuten moottorit eivät pyöri.`);
    for (const o of this.c.unknown) this.warn("part" + o.x.id, `Osaa "${this.names.get(o.x.id)}" ei voi vielä simuloida.`);
    for (const o of this.c.parts) if ("IN+ OUT+".split(" ").every(q => o.x.type !== "buck24" && !/^pwm/.test(o.x.type) && o.wired(q)) && !/\d/.test(o.x.value)) this.warn("set" + o.x.id, `"${this.names.get(o.x.id)}": lähtöjännitettä ei ole kirjoitettu osan arvoon, joten simulaattori käyttää 5 V.`);
  }
  // "dirty" = the voltages must be worked out again. A step pulse does not change what the stepper drivers' other pins say, so "stale" is separate.
  set dirty(v) { this.old = v; if (v) this.stale = true; }
  get dirty() { return this.old; }
  set line(n) { this.now = n; if (n < this.lo) this.lo = n; if (n > this.hi) this.hi = n; }
  get line() { return this.now; }

  *run(program) {
    const f = yield* program(this);
    yield* f.setup();
    for (;;) { const s = this.t; yield* f.loop(); this.idle = true; yield* this.until(Math.max(this.t + 1, s + 250)); this.idle = false; } // an empty loop does not need the phone's whole processor
  }
  *rest() { this.idle = true; for (;;) yield this.t + 1e5; } // a circuit without a board: only the time goes on
  *until(t) { while (this.t < t) yield t; }

  // runs the program until the simulated time is "target"; false = the device is too slow to keep up
  advance(target, ms) {
    const end = performance.now() + ms;
    try {
      while (this.t < target) {
        if (this.wake > this.t) {
          const to = Math.min(this.wake, target, this.events[0]?.at ?? Infinity);
          if (!this.idle) this.waits.set(this.now, (this.waits.get(this.now) || 0) + to - this.t);
          this.t = Math.max(this.t, to); this.due(); this.interrupt();
          if (this.wake > this.t) continue;
        }
        this.stop = Math.min(target, this.t + 500);
        this.wake = this.main.next().value;
        this.due(); this.interrupt();
        if (performance.now() > end) return false;
      }
    } catch (e) {
      if (e instanceof CodeError) throw e;
      if (e instanceof RangeError) throw new CodeError("ohjelma kutsuu itseään loputtomasti tai varaa liikaa muistia.", this.now);
      console.error(e);
      throw new CodeError(`simulaattori ei osannut ajaa tätä riviä (${e.message}).`, this.now);
    }
    return true;
  }
  at(t, f) { this.events.push({ at: t, f }); this.events.sort((a, b) => a.at - b.at); }
  due() { while (this.events.length && this.events[0].at <= this.t) this.events.shift().f(); }
  interrupt() {
    for (const [pin, q] of this.irqs) {
      const v = this.level(pin);
      if (v === q.last) continue;
      q.last = v;
      if (q.mode !== 1 && q.mode !== (v ? 3 : 2)) continue;
      let n = 0;
      for (const _ of q.f()) if (++n > 2000) throw new CodeError("keskeytysfunktio ei lopu. Siinä ei saa odottaa.", this.now);
    }
  }
  // the part of one of these types that is joined to the board's I2C pins
  i2c(types) { const c = this.c, [a, b] = [this.b.sda, this.b.scl].map(n => c.reach(c.gpio.get(n))); return c.parts.find(q => types.includes(q.x.type) && a.has(q.n("SDA")) && b.has(q.n("SCL"))); }

  // ---- stepper motors ----
  findSteppers() {
    const c = this.c, b = c.board, at = pin => c.volt[c.node(b, pin)], high = v => v > this.b.volts / 2;
    const list = [];
    for (const o of c.parts) if (/^(a4988|drv8825|tmc220[89])$/.test(o.x.type)) {
      const t = o.x.type, tmc = t[0] === "t", old = t === "a4988", power = tmc ? "VM" : "VMOT", hi = p => high(o.v(p) - o.v("GND"));
      const pairs = old ? [["1A", "1B"], ["2A", "2B"]] : [["A1", "A2"], ["B1", "B2"]];
      list.push({ name: `"${this.names.get(o.x.id)}"`, id: o.x.id, step: o.n("STEP"), dir: () => hi("DIR"), coils: pairs.map(q => q.map(o.n)), logic: old ? "VDD" : tmc ? "VIO" : "", why: () =>
        o.v(power) - o.v("GND") < (tmc ? 4.7 : 8) ? `ei saa moottorijännitettä: kytke ${power} ja GND virtalähteeseen (${tmc ? 5 : 8}–35 V).`
        : (old || tmc) && o.v(old ? "VDD" : "VIO") - o.v("GND") < 2.7 ? `ei saa logiikkajännitettä: kytke ${old ? "VDD" : "VIO"} levyn 5 V:iin tai 3,3 V:iin.`
        : !tmc && !(hi("RST") && hi("SLP")) ? (old ? "on lepotilassa: yhdistä RST ja SLP toisiinsa." : "on lepotilassa: kytke RST ja SLP levyn 5 V:iin tai 3,3 V:iin.") : "",
        off: () => hi("EN"), micro: () => { const m = (tmc ? ["MS1", "MS2"] : old ? ["MS1", "MS2", "MS3"] : ["M0", "M1", "M2"]).reduce((s, p, i) => s | hi(p) << i, 0); return t === "tmc2208" ? [8, 2, 4, 16][m] : tmc ? [8, 32, 64, 16][m] : old ? { 1: 2, 2: 4, 3: 8, 7: 16 }[m] || 1 : [1, 2, 4, 8, 16, 32, 32, 32][m]; } });
    }
    if (b?.type === "cncshield") for (const a of "XYZA") {
      const micro = Number(String(b.value).match(/1\s*\/\s*(\d+)/)?.[1]) || 1;
      list.push({ name: `CNC Shieldin ajuri ${a}`, id: b.id + a, step: c.node(b, a + ".STEP"), dir: () => high(at(a + ".DIR")), coils: [[a + "1A", a + "1B"], [a + "2A", a + "2B"]].map(q => q.map(p => c.node(b, p))), why: () => at("+") - at("-") < 8 ? "ei saa moottorijännitettä: kytke CNC Shieldin + ja - virtalähteeseen (12–36 V)." : "", off: () => high(at("EN")), micro: () => micro });
    }
    this.steps = new Map();
    for (const d of list) {
      const coil = (o, k) => ["+", "-"].map(q => o.n(k + q));
      d.motors = [];
      for (const o of c.parts) if (/^nema/.test(o.x.type)) {
        const [m1, m2] = [coil(o, "A"), coil(o, "B")], way = (p, q) => p[0] === q[0] && p[1] === q[1] ? 1 : p[0] === q[1] && p[1] === q[0] ? -1 : 0;
        const turn = way(d.coils[0], m1) * way(d.coils[1], m2) || -way(d.coils[0], m2) * way(d.coils[1], m1);
        if (turn) d.motors.push({ o, turn });
        else if (d.coils.flat().some(n => m1.includes(n) || m2.includes(n))) this.warn("coil" + o.x.id, `"${this.names.get(o.x.id)}": kelat on kytketty väärin. Kelan A johdot (A+ ja A-) kuuluvat ajurin samaan lähtöpariin ja kelan B johdot toiseen.`);
      }
      for (const [n, node] of c.gpio) if (c.reach(node).has(d.step)) this.steps.set(n, [...(this.steps.get(n) || []), d]);
    }
  }
  pulse(n) { // STEP goes up
    const list = this.steps.get(n);
    if (this.stale) {
      this.settle();
      for (const l of this.steps.values()) for (const d of l) { d.bad = d.why(); d.ok = !d.bad && !d.off(); d.way = d.dir() ? 1 : -1; d.size = 1.8 / d.micro(); if (d.bad) this.warn("step" + d.id, `${d.name} ${d.bad}`); else if (!d.ok) this.warn("off" + d.id, `${d.name} saa askelia, mutta EN on ylhäällä eli ajuri on pois päältä.`); }
      this.stale = false;
    }
    for (const d of list) {
      if (d.ok) for (const { o, turn } of d.motors) {
        if (this.t - (d.last ?? -1e9) < 300 * d.size / 1.8) { if (++d.fast > 20) this.warn("fast" + d.id, `${d.name}: askeleet tulevat niin nopeasti, ettei oikea moottori ehdi mukaan. Pidennä taukoa askelten välissä.`); } else d.fast = 0;
        o.s.angle = (o.s.angle || 0) + d.way * turn * d.size;
      }
      d.last = this.t;
    }
  }

  // ---- the motor 28BYJ-48 behind the driver ULN2003: it turns when its four coils get current in the right order ----
  findCoils() {
    const c = this.c, all = ["A", "B", "C", "D"], of = t => c.parts.filter(o => o.x.type === t);
    this.motors = []; this.coils = new Map(); // pin -> motors
    for (const u of of("uln2003")) for (const m of of("stepper28")) {
      const from = all.map(k => all.findIndex(q => u.n(q) === m.n(k)));
      if (from.every(i => i < 0)) continue;
      const pins = from.map(i => i < 0 ? [] : [...c.gpio].filter(([, node]) => c.reach(node).has(u.n("IN" + (i + 1)))).map(q => q[0])), d = { u, m, pins, at: null, since: 0, from: 0, fast: 0, ok: undefined };
      if (from.includes(-1)) this.warn("wires" + m.x.id, `"${this.names.get(m.x.id)}": kaikki neljä kelaa A–D pitää kytkeä ajuriin.`);
      this.motors.push(d);
      for (const n of new Set(pins.flat())) this.coils.set(n, [...(this.coils.get(n) || []), d]);
    }
  }
  coilsOf(pins, name) { if (!pins.every(p => this.coils.has(p))) this.warn("coils" + pins, `${name}: pinneihin ${pins.map(p => this.label(p)).join(", ")} ei ole kytketty ajuria ULN2003 ja moottoria 28BYJ-48. Muita neljän johdon moottoreita simulaattori ei pyöritä.`); }
  turn(d) { // the coils have been like this since the last change
    if (this.t - d.since < 200) return;
    const [a, b, c, e] = d.pins.map(l => l.some(n => { const q = this.pins.get(n); return q?.mode === 1 && q.duty > 0.5; })), x = a - c, y = b - e, name = `"${this.names.get(d.m.x.id)}"`;
    if (!x && !y) { if ((a && c) || (b && e)) this.warn("order" + d.m.x.id, `${name} ei pyöri, koska kelat saavat virtaa väärässä järjestyksessä. Kirjoita pinnit järjestyksessä IN1, IN3, IN2, IN4, esimerkiksi Stepper(2048, IN1, IN3, IN2, IN4).`); return; }
    const at = Math.round(Math.atan2(y, x) / (Math.PI / 4)) & 7, by = d.at === null ? 0 : (at - d.at + 12) % 8 - 4, half = (d.since - d.from) / Math.abs(by);
    d.at = at;
    if (!by) return;
    d.from = d.since;
    if (d.ok === undefined) { this.settle(); this.feed(d); }
    if (by === -4) { this.warn("jump" + d.m.x.id, `${name}: kelojen järjestys hyppää askeleen yli. Tarkista johdot IN1–IN4 ja koodin pinnien järjestys.`); return; }
    if (half < 800) { if (++d.fast > 20) this.warn("fast" + d.m.x.id, `${name}: askeleet tulevat niin nopeasti, ettei oikea moottori ehdi mukaan. Hidasta: setSpeed enintään noin 15.`); } else d.fast = 0;
    if (d.ok) d.m.s.angle = (d.m.s.angle || 0) + by * 360 / 4096;
    else this.warn("power" + d.m.x.id, `${name} ei saa virtaa. Kytke ajurin + ja - virtalähteeseen (5 V) ja moottorin punainen johto ajurin +:aan.`);
  }
  feed(d) { d.ok = !!d.u.m.on && d.m.v("+") - d.u.v("-") > 3.8; }

  // ---- shift registers 74HC595 ----
  clock(n) { // SHCP or STCP goes up
    const on = pin => this.shifters.filter(o => this.near(n, "hc595", pin).includes(o)), move = on("SHCP"), show = on("STCP");
    if (!move.length && !show.length) return;
    if (this.fresh !== true) { this.settle(); this.fresh = true; }
    const bits = move.map(o => { // from the pin of the board, or from the chip before this one
      const q = this.shifters.find(p => p !== o && p.n("Q7S") === o.n("DS")), pin = q ? null : [...this.pins].find(([k]) => this.near(k, "hc595", "DS").includes(o));
      if (!q && !pin) this.warn("ds" + o.x.id, `"${this.names.get(o.x.id)}": DS ei ole kiinni missään koodin käyttämässä pinnissä.`);
      return q ? (q.s.sh || 0) >> 7 & 1 : +(pin?.[1].mode === 1 && pin[1].duty > 0.5);
    });
    move.forEach((o, i) => {
      const name = `"${this.names.get(o.x.id)}"`;
      if (!o.m.on) this.warn("power" + o.x.id, `${name} ei saa virtaa. Kytke VCC ja GND.`);
      else if (o.m.clear) this.warn("mr" + o.x.id, `${name}: MR on alhaalla, joten piiri nollaa kaiken. Kytke MR 5 V:iin.`);
      else if (!o.wired("OE")) this.warn("oe" + o.x.id, `${name}: OE ei ole kytketty mihinkään. Kytke se maahan, jotta lähdöt ovat varmasti päällä.`);
      o.s.sh = !o.m.on || o.m.clear ? 0 : ((o.s.sh || 0) << 1 | bits[i]) & 255;
    });
    if (show.some(o => o.s.q !== o.s.sh)) { this.mark(); for (const o of show) o.s.q = o.s.sh || 0; this.dirty = true; }
  }
  shiftOut(data, clock, order, v) { for (let i = 0; i < 8; i++) { this.digitalWrite(data, v >> (order ? 7 - i : i) & 1); this.digitalWrite(clock, 1); this.digitalWrite(clock, 0); } }
  shiftIn(data, clock, order) { let v = 0; for (let i = 0; i < 8; i++) { this.digitalWrite(clock, 1); v |= this.digitalRead(data) << (order ? 7 - i : i); this.digitalWrite(clock, 0); } return v; }

  // ---- what the user presses ----
  hold(o, key) {
    o.s.down = 1; o.s.key = key ?? null; o.s.since = this.t; this.dirty = true;
    if (key in NEC && ["ky022", "irremote", "ir1838", "irrx"].includes(o.x.type)) {
      const id = o.s.held = {}, send = repeat => { if (o.s.held !== id) return; if (o.m.on) o.s.frame ||= { code: NEC[key], repeat }; o.s.blink = this.t; this.at(this.t + 110000, () => send(true)); };
      this.at(this.t + 67500, () => send(false)); // the length of one message
    }
  }
  release(o) { o.s.down = 0; o.s.key = o.s.held = null; this.dirty = true; }
  label(n) { return this.b === AVR && n > 13 && n < 22 ? "A" + (n - 14) : n; } // the name of a pin in a message
  warn(key, text) { if (!this.warnings.has(key)) this.warnings.set(key, text); }
  near(pin, type, end) { const k = pin + "|" + type + "|" + end; if (!this.memo.has(k)) { const n = this.c.gpio.get(pin); this.memo.set(k, n === undefined ? [] : this.c.on(n, type, end)); } return this.memo.get(k); }

  // ---- pins and the circuit ----
  pin(n) {
    if (!this.pins.has(n)) { if (!this.c.gpio.has(n)) this.warn("pin" + n, `Koodi käyttää pinniä ${this.label(n)}, jota tällä levyllä ei ole.`); this.pins.set(n, { mode: 0, duty: 0, hz: 0, since: this.t, high: 0 }); }
    return this.pins.get(n);
  }
  set(n, mode, duty, hz = 0) {
    const p = this.pin(n);
    if (p.mode === mode && p.duty === duty && p.hz === hz) return;
    if (this.scan) this.mark();
    const coils = this.coils?.get(n);
    if (coils) for (const d of coils) { this.turn(d); d.since = this.t; }
    p.high += (this.t - p.since) * (p.mode === 1 ? p.duty : 0); p.since = this.t;
    p.mode = mode; p.duty = duty; p.hz = hz;
    if (this.steps?.has(n) || coils) this.old = true; else this.dirty = true;
  }
  drives(level = q => q.duty, pins = this.pins) {
    const out = [];
    for (const [n, q] of pins) {
      const node = this.c.gpio.get(n);
      if (node === undefined) continue;
      if (q.mode === 1) out.push({ node, v: this.b.volts * level(q), r: 25, tag: "pin:" + n });
      else if (q.mode === 2) out.push({ node, v: this.b.volts, r: 35000 });
      else if (q.mode === 9) out.push({ node, v: 0, r: 45000 });
    }
    return out;
  }
  settle() { if (this.dirty) { this.c.solve(this.drives()); this.dirty = false; } }
  level(n) {
    const node = this.c.gpio.get(n);
    if (node === undefined) { this.pin(n); return 0; }
    this.settle();
    if (!this.c.driven(node)) { this.warn("float" + n, `Pinni ${this.label(n)} ei ole kytketty mihinkään, joten sen lukema on oikealla levyllä satunnainen. Painikkeelle sopii asetus INPUT_PULLUP.`); return 0; }
    return +(this.c.volt[node] > this.b.volts / 2);
  }
  pinMode(n, mode) { const p = this.pin(n); this.set(n, mode, mode === 1 && p.mode === 1 ? p.duty : 0); this.t += 4; }
  digitalWrite(n, v) {
    this.t += 4;
    const p = this.pin(n), was = p.mode === 1 && p.duty === 1;
    if (p.mode !== 1) { if (this.b === AVR && p.mode !== 9) this.set(n, v ? 2 : 0, 0); this.warn("out" + n, `Pinniin ${this.label(n)} kirjoitetaan, mutta sitä ei ole asetettu lähdöksi: pinMode(${this.label(n)}, OUTPUT).`); return; }
    this.set(n, 1, v ? 1 : 0);
    if (!was && v && this.steps.has(n)) this.pulse(n);
    if (!was && v && this.shifters.length) this.clock(n);
    if (was && !v) for (const o of this.near(n, "hcsr04", "TRIG")) { // the distance sensor answers after the trigger pulse
      this.settle();
      if (o.m.on && !o.s.echo) { this.at(this.t + 450, () => { o.s.echo = 1; this.dirty = true; }); this.at(this.t + 450 + o.s.cm * 58.3, () => { o.s.echo = 0; this.dirty = true; }); }
    }
  }
  digitalRead(n) { this.t += 4; this.due(); return this.level(n); }
  analogWrite(n, v) {
    this.t += 8;
    v = clamp(v, 0, 255);
    if (this.b.pwm && !this.b.pwm.includes(n)) { this.warn("pwm" + n, `Pinni ${this.label(n)} ei osaa säätää tehoa (PWM). Käytä pinniä 3, 5, 6, 9, 10 tai 11.`); v = v < 128 ? 0 : 255; }
    this.set(n, 1, v / 255);
  }
  analogRead(n) {
    this.t += 100; this.due();
    if (this.b === AVR && n < 8) n += 14;
    const node = this.c.gpio.get(n);
    if ((this.b === AVR && n < 14) || node === undefined) { this.warn("adc" + n, `Pinnistä ${this.label(n)} ei voi lukea jännitettä analogRead-komennolla.`); return 0; }
    this.settle();
    if (!this.c.driven(node)) { this.warn("float" + n, "Analogituloon ei ole kytketty mitään, joten sen lukema on satunnainen."); return Math.floor(Math.random() * this.b.adc * 0.4); }
    const full = this.b === AVR ? this.c.volt[this.c.five] : this.b.volts; // the Uno compares with its own 5 V, also when a heavy load pulls it down
    return clamp(Math.floor((this.c.volt[node] + this.wave(n)) / full * (this.b.adc + 1) + 0.01), 0, this.b.adc);
  }
  wave(n) { // sound and pulse change all the time
    let u = 0;
    for (const o of this.near(n, ["ky037", "ky038"], "AO")) if (o.m.on) u += (o.v("+") - o.v("GND")) * 0.0045 * o.s.sound * Math.sin(this.t / 361);
    for (const o of this.near(n, "ky039", "S")) if (o.m.on) u += (o.v("+") - o.v("-")) * 0.02 * Math.exp(-(((this.t / 6e7 * o.s.bpm) % 1 - 0.3) ** 2) / 0.008);
    return u;
  }
  analogReference() {} analogReadResolution() {}
  tone(n, hz, ms) { this.set(n, 1, 0.5, hz); const p = this.pin(n), id = p.tune = {}; if (ms) this.at(this.t + ms * 1000, () => { if (p.tune === id) this.noTone(n); }); }
  noTone(n) { const p = this.pin(n); if (p.hz) this.set(n, 1, 0); }
  *pulseIn(n, v, limit = 1e6) {
    const end = this.t + limit, is = () => { this.due(); return this.level(n); };
    const step = function* () { this.t = Math.max(this.t + 1, Math.min(end, this.events[0]?.at ?? Infinity, this.t + 500)); if (this.t >= this.stop) yield this.t; };
    while (is() === +!!v) { if (this.t >= end) return 0; yield* step.call(this); }
    while (is() !== +!!v) { if (this.t >= end) return 0; yield* step.call(this); }
    const from = this.t;
    while (is() === +!!v) { if (this.t >= end) return 0; yield* step.call(this); }
    return Math.round(this.t - from);
  }
  attachInterrupt(n, f, mode) { this.irqs.set(n, { f, mode, last: this.level(n) }); }
  detachInterrupt(n) { this.irqs.delete(n); }
  digitalPinToInterrupt(n) { return n; } interrupts() {} noInterrupts() {} yield() {}
  *delay(ms) { yield* this.until(this.t + Math.max(0, ms) * 1000); }
  *delayMicroseconds(us) { yield* this.until(this.t + Math.max(0, us)); }
  millis() { return Math.floor(this.t / 1000) >>> 0; }
  micros() { return Math.floor(this.t) >>> 0; }

  pixels(pin, colors) {
    let next = this.near(pin, isStrip, ["DIN", "BIN"]);
    if (!next.length) this.warn("strip" + pin, `Koodi ohjaa LED-nauhaa pinnissä ${this.label(pin)}, mutta nauhan DIN ei ole siinä kiinni.`);
    this.settle();
    for (const seen = new Set(); next.length;) {
      let used = 0;
      for (const o of next) {
        if (seen.has(o)) return;
        seen.add(o);
        const n = countOf(o.x);
        if (!o.m.on) this.warn("power" + o.x.id, `"${this.names.get(o.x.id)}" ei saa virtaa. Kytke sen ${o.kind.strip} ja GND virtalähteeseen, jonka jännite on ${o.kind.strip === "12V" ? 12 : 5} V.`);
        o.s.colors = Array.from({ length: n }, (_, i) => colors[i] || o.s.colors?.[i] || [0, 0, 0]);
        o.s.amps = o.s.colors.reduce((s, c) => s + c[0] + c[1] + c[2], 0) / 765 * 0.055 + n * 0.0007;
        used = n;
      }
      colors = colors.slice(used);
      next = this.c.on(next[0].n("DOUT"), isStrip, "DIN").filter(o => !seen.has(o));
    }
    this.dirty = true;
  }

  // ---- what is seen now ----
  mark() { // for the parts in SCANNED: the state of all pins that was on until now, and for how long
    const us = this.t - this.since;
    if (us <= 0) return;
    this.since = this.t;
    const regs = this.shifters.map(o => o.s.q || 0), key = [...this.pins].map(([n, q]) => `${n} ${q.mode} ${q.duty}`).join() + "|" + regs, old = this.states.get(key);
    if (old) old.us += us; else this.states.set(key, { key, us, regs, pins: [...this.pins].map(([n, q]) => [n, { mode: q.mode, duty: q.duty }]) });
  }
  // A display that is scanned shows its digits in turn, and the eye sees them all: the average over the states of the pins.
  phases(add) {
    this.mark();
    const all = [...this.states.values()].sort((a, b) => b.us - a.us).slice(0, 48), sum = all.reduce((s, q) => s + q.us, 0), now = this.shifters.map(o => o.s.q);
    const user = this.c.parts.map(o => [o.s.down, o.s.key, o.s.amps, o.s.echo, o.s.light, ...(CONTROLS[o.x.type] || []).map(k => o.s[k[0]])]).join();
    if (user !== this.user || this.solved.size > 400) { this.user = user; this.solved.clear(); }
    for (const st of all) {
      if (st.us < sum * 0.004) continue;
      if (!this.solved.has(st.key)) {
        this.shifters.forEach((o, i) => { o.s.q = st.regs[i]; });
        const cuts = [0, ...new Set(st.pins.map(q => q[1].duty).filter(v => v > 0 && v < 1)), 1].sort((a, b) => a - b), got = [];
        for (let i = 1; i < cuts.length; i++) { this.c.solve(this.drives(q => +(q.duty > (cuts[i] + cuts[i - 1]) / 2), st.pins)); got.push([cuts[i] - cuts[i - 1], this.c.amps, this.c.volt.slice()]); }
        this.solved.set(st.key, got);
      }
      for (const [w, a, v] of this.solved.get(st.key)) add(w * st.us / sum, a, v);
    }
    this.shifters.forEach((o, i) => { o.s.q = now[i]; });
    this.states.clear();
  }
  // Fast switching (PWM) looks like dimming: every pin's share of time on is known, and the circuit is worked out for each combination.
  look() {
    const span = this.t - this.frameStart, amps = new Map(), peak = new Map(), volt = new Float64Array(this.c.size);
    const add = (w, all, u) => { for (const [k, a] of all) { amps.set(k, (amps.get(k) || 0) + a * w); peak.set(k, Math.max(peak.get(k) || 0, Math.abs(a))); } u.forEach((v, k) => { volt[k] += v * w; }); };
    for (const d of this.motors) this.turn(d);
    for (const q of this.pins.values()) { q.high += (this.t - q.since) * (q.mode === 1 ? q.duty : 0); q.since = this.t; q.share = q.mode !== 1 ? 0 : span > 0 ? Math.round(q.high / span * 64) / 64 : q.duty; q.high = 0; }
    this.frameStart = this.t;
    if (this.scan && (this.t > this.since || this.states.size)) this.phases(add);
    else {
      const cuts = [0, ...new Set([...this.pins.values()].map(q => q.share).filter(s => s > 0 && s < 1)), 1].sort((a, b) => a - b);
      for (let i = 1; i < cuts.length; i++) { const mid = (cuts[i] + cuts[i - 1]) / 2; this.c.solve(this.drives(q => +(q.share > mid))); add(cuts[i] - cuts[i - 1], this.c.amps, this.c.volt); }
    }
    for (const d of this.motors) this.feed(d);
    this.fresh = false;
    this.dirty = true;
    const show = {};
    for (const o of this.c.parts) {
      const id = o.x.id, i = tag => amps.get(`${id}:${tag}`) || 0, glow = a => a < 0.0002 ? 0 : Math.round(Math.min(1, a / 0.013) ** 0.45 * 50) / 50, name = `"${this.names.get(id)}"`;
      const burn = (tag, most = 0.032) => { if ((peak.get(`${id}:${tag}`) || 0) > most) this.warn("amps" + id, `${name}: virta on ${Math.round(peak.get(`${id}:${tag}`) * 1000)} mA, joten ledi voi palaa. Lisää sarjaan vastus${most > 0.05 ? "" : ", esimerkiksi 220 Ω"}.`); };
      const u = (a, b) => volt[o.n(a)] - volt[o.n(b)], near2 = v => Math.round(v * 100) / 100, type = o.x.type;
      if (["led", "ledwired", "streetlamp", "ky005", "irtx", "ky008", "ky027"].includes(type)) { burn("led"); show[id] = { glow: glow(i("led")) }; }
      else if (["rgbled", "rgb5050", "ky009", "ky016"].includes(type)) { ["R", "G", "B"].forEach(c => burn(c)); show[id] = { rgb: ["R", "G", "B"].map(c => Math.round(glow(i(c)) * 255)) }; }
      else if (type === "ky011" || type === "ky029") { ["S", "M"].forEach(c => burn(c)); show[id] = { rgb: [...["S", "M"].map(c => Math.round(glow(i(c)) * 255)), 0] }; }
      else if (type === "seg1" || type === "seg4" || type === "matrix8") { const l = o.kind.els(o); l.forEach(e => burn(e.tag)); show[id] = { glow: l.map(e => this.byChip(e.a, e.b) ? 1 : glow(i(e.tag))) }; }
      else if (type === "max7219ic") { if (o.s.chips && !o.m.on) this.warn("power" + id, `${name} ei saa virtaa. Kytke V+ 5 V:iin ja GND.`); else if (o.s.chips && !o.wired("ISET")) this.warn("iset" + id, `${name}: ISET pitää kytkeä vastuksen (noin 10 kΩ) kautta 5 V:iin. Se määrää ledien virran.`); }
      else if (type === "lcd1602") {
        const from = o.s.lines ? o : this.c.parts.find(q => q.x.type === "pcf8574" && ["RS", "E", "D4", "D5", "D6", "D7"].every(k => q.n(k) === o.n(k))), text = from?.s.lines;
        if (text && !o.m.on) this.warn("power" + id, `${name} ei saa virtaa. Kytke VDD 5 V:iin ja VSS maahan.`);
        else if (text && o.m.v0 >= 1.6) this.warn("v0" + id, `${name}: teksti ei näy, koska kontrastipinnin V0 jännite on liian suuri. Kytke V0 säätövastuksen keskijalkaan ja käännä, kunnes jännite on alle 1,5 V.`); else this.warnings.delete("v0" + id);
        if (text && o.m.rw) this.warn("rw" + id, `${name}: kytke RW maahan, muuten näyttö ei ota tekstiä vastaan.`);
        show[id] = { on: !!o.m.on && o.m.v0 < 1.6 && !o.m.rw, lines: text || [], light: i("led") > 0.0005 };
      }
      else if (type === "stepper28") show[id] = { angle: Math.round((o.s.angle || 0) * 10) / 10 };
      else if (type === "uln2003") show[id] = { on: [1, 2, 3, 4].map(k => +(o.m.on && volt[o.n("IN" + k)] - volt[o.n("-")] > 1)) };
      else if (type === "rc522") show[id] = { key: o.s.key ?? null };
      else if (type === "mb102") show[id] = { on: !!o.m.on };
      else if (isStrip(o.x)) show[id] = { colors: o.m.on ? o.s.colors || [] : [], count: countOf(o.x) };
      else if (o.x.type === "servo") {
        const by = this.c.on(o.n("SIG"), "servotester", "S")[0]; // 800 to 2200 microseconds, and by itself there and back in four seconds
        if (by?.m.on) { const at = by.s.auto ? Math.abs((this.t / 2e6 + 0.5) % 2 - 1) : by.s.turn / 100; o.s.angle = Math.round((800 + 1400 * at - 544) / 1856 * 180); }
        if (o.s.angle !== undefined && !o.m.on) this.warn("power" + id, `${name} ei saa virtaa. Kytke VCC ja GND.`); show[id] = { angle: o.m.on ? o.s.angle ?? 90 : 90 };
      }
      else if (type === "filament") { burn("led", 0.15); show[id] = { glow: Math.round(Math.min(1, i("led") / 0.1) ** 0.45 * 50) / 50 }; }
      else if (type === "ky034") show[id] = { glow: glow(i("led")), phase: i("led") > 0.0002 ? Math.floor(this.t / 6e5) % 7 : 0 };
      else if (type === "ledflash") { burn("led"); show[id] = { glow: glow(i("led")), phase: i("led") > 0.0002 ? Math.floor(this.t / 4e5) % 2 : 0 }; }
      else if (type === "rgbslow") show[id] = { glow: glow(i("led")), phase: i("led") > 0.0002 ? Math.floor(this.t / 2.5e5) % 24 : 0 };
      else if (type === "strip12") show[id] = { glow: Math.round(Math.min(1, i("led") / stripAmps(o.x.value)) ** 0.45 * 50) / 50 };
      else if (type === "cctstrip") show[id] = { on: ["WW", "CW"].map(c => Math.round(Math.min(1, i(c) / 1.8) ** 0.45 * 50) / 50) };
      else if (type === "trafficlight" || type === "railsignal") { const l = type === "railsignal" ? ["G", "R"] : ["R", "Y", "G"]; l.forEach(c => burn(c)); show[id] = { on: l.map(c => glow(i(c))) }; }
      else if (type === "tm1637" || type === "tm1637x6") { if (o.s.regs && !o.m.on) this.warn("power" + id, `${name} ei saa virtaa. Kytke VCC ja GND.`); show[id] = { segs: o.m.on && o.s.light ? (type === "tm1637" ? o.s.regs.slice(0, 4) : [2, 1, 0, 5, 4, 3].map(k => o.s.regs[k])) : [] }; }
      else if (type === "max7219" || type === "max7219matrix") { if (o.s.chips && !o.m.on) this.warn("power" + id, `${name} ei saa virtaa. Kytke VCC ja GND.`); show[id] = { chips: o.m.on ? (o.s.chips || []).map(q => [...q]) : [] }; }
      else if (/^nema/.test(type)) show[id] = { angle: Math.round((o.s.angle || 0) * 10) / 10 };
      else if (type === "pump") show[id] = { on: Math.abs(u("+", "-")) > 5 };
      else if (type === "subpump") show[id] = { on: u("5V", "GND") > 2.5 };
      else if (type === "mist") show[id] = { on: u("5V", "GND") > 4 };
      else if (type === "magnet") show[id] = { on: !!o.m.pull };
      else if (type === "rfrelay") show[id] = { on: !!(o.m.on && o.s.on) };
      else if (type === "voltmeter") show[id] = { text: u("+", "-") > 2.7 ? u("+", "-").toFixed(u("+", "-") < 9.995 ? 2 : 1) : "" };
      else if (type === "vameter") show[id] = u("ohut-pun", "ohut-mus") > 3.8 ? { text: Math.max(0, u("ohut-kel", "paksu-mus")).toFixed(1), amps: Math.max(0, i("i")).toFixed(2) } : { text: "", amps: "" };
      else if (o.m.out !== undefined) show[id] = { volts: near2(o.m.out) };
      else if (type === "latch" || type === "rocker") show[id] = { on: !!o.s.on };
      else if (type === "ttp223") show[id] = { down: !!(o.m.on && o.s.down) };
      else if (KEYS[type]) show[id] = { key: o.s.key ?? null };
      else if (o.x.type === "relay") show[id] = { on: !!o.m.on };
      else if (type === "dcmotor" || type === "ttmotor") show[id] = { speed: Math.round(clamp((volt[o.n("1")] - volt[o.n("2")]) / 6, -2, 2) * 50) / 50 };
      else if (type === "lcd" || type === "lcd2004") show[id] = { on: !!o.m.on, lines: o.s.lines || [], light: o.s.light !== false };
      else if (type in PRESS && type !== "joystick") show[id] = { down: !!o.s.down };
      else if (type === "buzzer" || type === "ky006" || type === "ky012") {
        const on = (peak.get(`${id}:i`) || 0) > 0.005, hz = [...this.pins].find(([n, q]) => q.hz && this.near(n, type, ["+", "S", "-"].slice(type === "buzzer" ? 0 : 1)).includes(o))?.[1].hz;
        show[id] = { hz: !on ? 0 : type === "ky012" ? 2300 : hz || (type === "ky006" || /passi/i.test(o.x.value) ? 0 : 2300) };
      }
    }
    const led = this.pins.get(this.b.led);
    if (this.c.board) show[this.c.board.id] = { board: led?.mode === 1 ? glowOf(this.c.board.type === "d1mini" ? 1 - led.share : led.share) : 0 };
    for (const [k, a] of peak) {
      if (k.startsWith("pin:") && a > 0.042) this.warn(k, `Pinnistä ${this.label(Number(k.slice(4)))} kulkee ${Math.round(a * 1000)} mA. Levyn pinni kestää enintään 40 mA.`);
      if (/^board:|:supply$/.test(k) && a > 8) this.warn("short", "Kytkennässä on oikosulku: plus ja maa ovat suoraan yhteydessä.");
      else if (k === "board:5V" && a > 0.5) this.warn(k, `Levyn 5 V:n pinnistä otetaan ${Math.round(a * 1000)} mA. Se on liikaa USB-virralle. Käytä erillistä virtalähdettä ja yhdistä maat.`);
    }
    return show;
  }

  // does a MAX7219 chip light the LED whose anode is at a and cathode at b?
  byChip(a, b) {
    return this.c.parts.some(o => { if (o.x.type !== "max7219ic" || !o.m.on || !o.wired("ISET") || !o.s.chips) return false; const s = ["G", "F", "E", "D", "C", "B", "A", "DP"].findIndex(q => o.n("SEG" + q) === a), d = [0, 1, 2, 3, 4, 5, 6, 7].findIndex(q => o.n("DIG" + q) === b); return s >= 0 && d >= 0 && o.s.chips[0][d] >> s & 1; });
  }

  // where the program has been since the last call: one line when it waited there, otherwise the lines it went through
  place() {
    let line = 0, most = 0, all = 0;
    for (const [l, us] of this.waits) { all += us; if (us > most) { most = us; line = l; } }
    const r = most && most >= all * 0.8 && (this.lo === Infinity || most > 8000) ? [line, line] : this.lo === Infinity ? [this.now, this.now] : [this.lo, this.hi];
    this.waits.clear(); this.lo = Infinity; this.hi = 0;
    return r;
  }

  // ---- helpers of the translated code ----
  ix(a, i) { if (!a) throw new CodeError("osoitin ei osoita mihinkään.", this.now); if (i < 0 || i >= a.length) throw new CodeError(`taulukon paikkaa ${i} ei ole. Paikkoja on ${a.length}, ja ensimmäinen on 0.`, this.now); return i; }
  div(a, b) { if (!b) { this.warn("zero", `Rivillä ${this.now} jaetaan nollalla.`); return 0; } return Math.trunc(a / b); }
  mod(a, b) { return b ? a % b : 0; }
  size(a) { return a.length; }
  fill(a, n, make) { if (n > 20000) throw new CodeError("taulukko on liian suuri.", this.now); while (a.length < n) a.push(make()); return a; }
  copy(o) { return Array.isArray(o) ? o.map(q => this.copy(q)) : o && typeof o === "object" ? Object.assign(Object.create(Object.getPrototypeOf(o)), Object.fromEntries(Object.entries(o).map(([k, v]) => [k, this.copy(v)]))) : o; }
  chars(s, n = s.length + 1) { return Array.from({ length: n }, (_, i) => i < s.length ? s.charCodeAt(i) << 24 >> 24 : 0); }
  str(a) { if (typeof a === "string") return a; const end = a.indexOf(0); return String.fromCharCode(...(end < 0 ? a : a.slice(0, end)).map(c => c & 255)); }
  char(s, i) { return typeof s === "string" ? s.charCodeAt(i) || 0 : s[i] || 0; }
  fmt(v, t, base) {
    if (typeof v === "string") return v;
    if (t === "char" && base === undefined) return String.fromCharCode(v & 255);
    if (t === "float") return Number.isNaN(v) ? "nan" : Number.isFinite(v) ? v.toFixed(clamp(base ?? 2, 0, 20)) : "inf";
    return (base && base !== 10 ? v >>> 0 : Number(v)).toString(base || 10).toUpperCase();
  }
  format(f, a) {
    let k = 0;
    return this.str(f).replace(/%([-0+ ]*)(\d*)(?:\.(\d+))?(?:hh|h|ll|l|z)?([diuxXcsfeg%])/g, (_, flag, width, dec, type) => {
      if (type === "%") return "%";
      const v = a[k++];
      let s = type === "s" ? this.str(v ?? "") : type === "c" ? String.fromCharCode(v) : /[xX]/.test(type) ? (v >>> 0).toString(16) : /[feg]/.test(type) ? (this.b === AVR ? "?" : Number(v).toFixed(dec ?? 6)) : String(Math.trunc(v));
      if (type === "X") s = s.toUpperCase();
      if (flag.includes("+") && v >= 0) s = "+" + s;
      return flag.includes("-") ? s.padEnd(width) : flag.includes("0") && type !== "s" ? (s[0] === "-" ? "-" + s.slice(1).padStart(width - 1, "0") : s.padStart(width, "0")) : s.padStart(width);
    });
  }
  sprintf(to, max, f, ...a) { const s = this.format(f, a), n = Math.min(s.length, max - 1, to.length - 1); if (s.length > to.length - 1 && max > to.length) throw new CodeError(`teksti on ${s.length} merkkiä pitkä, mutta taulukkoon mahtuu ${to.length - 1}.`, this.now); for (let i = 0; i < n; i++) to[i] = s.charCodeAt(i) << 24 >> 24; to[n] = 0; return s.length; }
  strcpy(to, s) { this.sprintf(to, 1e9, "%s", s); } strcat(to, s) { this.sprintf(to, 1e9, "%s", this.str(to) + s); }
  strlen(s) { return s.length; } strcmp(a, b) { return a < b ? -1 : +(a > b); } atoi(s) { return parseInt(s, 10) || 0; } atof(s) { return parseFloat(s) || 0; }
  random(a, b) { return b === undefined ? Math.floor(Math.random() * a) : b > a ? a + Math.floor(Math.random() * (b - a)) : a; } randomSeed() {}
  map(x, a, b, c, d) { return b === a ? c : Math.trunc((x - a) * (d - c) / (b - a)) + c; }
  round(v) { return Math.sign(v) * Math.round(Math.abs(v)); } fabs(v) { return Math.abs(v); } fmod(a, b) { return a % b; } radians(d) { return d * Math.PI / 180; } degrees(r) { return r * 180 / Math.PI; }
  isDigit(c) { return +(c > 47 && c < 58); } isAlpha(c) { return +/[a-z]/i.test(String.fromCharCode(c)); } isAlphaNumeric(c) { return this.isDigit(c) | this.isAlpha(c); } isSpace(c) { return +/\s/.test(String.fromCharCode(c)); } isUpperCase(c) { return +(c > 64 && c < 91); } isLowerCase(c) { return +(c > 96 && c < 123); }
  isnan(v) { return +Number.isNaN(v); } isinf(v) { return +(Math.abs(v) === Infinity); } toupper(c) { return this.isLowerCase(c) ? c - 32 : c; } tolower(c) { return this.isUpperCase(c) ? c + 32 : c; }
  random8(a = 256, b) { return this.random(a, b); } random16(a = 65536, b) { return this.random(a, b); } scale8(v, k) { return v * k >> 8; } qadd8(a, b) { return Math.min(255, a + b); } qsub8(a, b) { return Math.max(0, a - b); }
  sin8(v) { return Math.round(128 + 127 * Math.sin((v & 255) / 128 * Math.PI)); } cos8(v) { return this.sin8(v + 64); } triwave8(v) { v &= 255; return v < 128 ? v * 2 : (255 - v) * 2; } ease8InOutQuad(v) { return v < 128 ? v * v >> 6 : 255 - ((255 - v) ** 2 >> 6); }
  beatsin8(bpm, lo = 0, hi = 255) { return Math.round(lo + (hi - lo) * (Math.sin(this.t / 1e6 * bpm / 60 * 2 * Math.PI) + 1) / 2); }
  fill_solid(a, n, c) { for (let i = 0; i < n && i < a.length; i++) CRGB.set(a[i], c); } fill_rainbow(a, n, hue, step = 5) { for (let i = 0; i < n && i < a.length; i++) a[i].setHSV(hue + i * step, 240, 255); } fadeToBlackBy(a, n, k) { for (let i = 0; i < n && i < a.length; i++) a[i].fadeToBlackBy(k); }
}
const SCANNED = new Set(["seg1", "seg4", "matrix8", "hc595"]);
const glowOf = s => s ? Math.max(0.15, s) : 0;
for (const f of ["sin", "cos", "tan", "asin", "acos", "atan", "atan2", "sqrt", "pow", "exp", "log", "log10", "floor", "ceil"]) Sim.prototype[f] = (...a) => Math[f](...a);

const STRINGS = {
  length: s => s.length, charAt: (s, i) => s.charCodeAt(i) || 0, indexOf: (s, q, at) => s.indexOf(q, at), lastIndexOf: (s, q) => s.lastIndexOf(q), substring: (s, a, b) => s.substring(a, b), toInt: s => parseInt(s, 10) || 0, toFloat: s => parseFloat(s) || 0,
  equals: (s, q) => +(s === q), equalsIgnoreCase: (s, q) => +(s.toLowerCase() === q.toLowerCase()), startsWith: (s, q) => +s.startsWith(q), endsWith: (s, q) => +s.endsWith(q), isEmpty: s => +!s, c_str: s => s, reserve: () => 0,
  trim: s => s.trim(), toUpperCase: s => s.toUpperCase(), toLowerCase: s => s.toLowerCase(), replace: (s, a, b) => s.split(a).join(b), remove: (s, i, n = s.length) => s.slice(0, i) + s.slice(i + n), concat: (s, q) => s + q, setCharAt: (s, i, c) => s.slice(0, i) + c + s.slice(i + 1)
};

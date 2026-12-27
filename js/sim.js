// sim.js - runs a project's code against its circuit. The object is "$" in the code that cpp.js makes: its methods are Arduino's
// functions. Time is counted in microseconds of the simulated board. Nothing here touches the page; simview.js draws the result.
import { compile, CodeError } from "./cpp.js";
import { Circuit, ledCount, isStrip } from "./circuit.js";
import { gpioOf } from "./describe.js";
import { partNames } from "./tags.js";

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const names = (from, count, start = 0) => Object.fromEntries(Array.from({ length: count }, (_, i) => [from + i, start + i]));
const BASIC = {
  HIGH: 1, LOW: 0, INPUT: 0, OUTPUT: 1, INPUT_PULLUP: 2, INPUT_PULLDOWN: 9, CHANGE: 1, FALLING: 2, RISING: 3, PI: Math.PI, HALF_PI: Math.PI / 2, TWO_PI: Math.PI * 2, DEG_TO_RAD: Math.PI / 180, RAD_TO_DEG: 180 / Math.PI,
  DEC: 10, HEX: 16, OCT: 8, BIN: 2, DHT11: 11, DHT21: 21, DHT22: 22, AM2302: 22, TypicalLEDStrip: 0, UncorrectedColor: 0, LCD_5x8DOTS: 0,
  NEO_RGB: 6, NEO_GRB: 82, NEO_BRG: 88, NEO_RGBW: 27, NEO_GRBW: 210, NEO_KHZ800: 0, NEO_KHZ400: 256
};
const AVR = { int: 2, volts: 5, adc: 1023, pwm: [3, 5, 6, 9, 10, 11], sda: 18, scl: 19, led: 13, constants: { ...BASIC, ...names("A", 8, 14), LED_BUILTIN: 13, SDA: 18, SCL: 19 }, defines: ["ARDUINO", "__AVR__", "ARDUINO_ARCH_AVR", "__AVR_ATmega328P__"] };
const BOARDS = {
  uno: AVR, nano: AVR,
  esp32: { int: 4, volts: 3.3, adc: 4095, sda: 21, scl: 22, led: 2, constants: { ...BASIC, A0: 36, A3: 39, A4: 32, A5: 33, A6: 34, A7: 35, LED_BUILTIN: 2, SDA: 21, SCL: 22 }, defines: ["ARDUINO", "ESP32", "ARDUINO_ARCH_ESP32"] },
  d1mini: { int: 4, volts: 3.3, adc: 1023, sda: 4, scl: 5, led: 2, constants: { ...BASIC, A0: 17, D0: 16, D1: 5, D2: 4, D3: 0, D4: 2, D5: 14, D6: 12, D7: 13, D8: 15, LED_BUILTIN: 2, SDA: 4, SCL: 5 }, defines: ["ARDUINO", "ESP8266", "ARDUINO_ARCH_ESP8266"] }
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
  move() { if (this.pin < 0) return; const all = this.$.near(this.pin, "servo", "SIG"); if (!all.length) this.$.warn("servo" + this.pin, `Koodi ohjaa servoa pinnissä ${this.pin}, mutta siihen ei ole kytketty servoa.`); all.forEach(o => { o.s.angle = this.angle; }); }
}
class LiquidCrystal_I2C {
  constructor($, address, cols = 16, rows = 2) { Object.assign(this, { $, cols, rows, x: 0, y: 0 }); }
  get part() { const { $ } = this, c = $.c, o = c.parts.find(q => q.x.type === "lcd" && c.reach(c.gpio.get($.b.sda)).has(q.n("SDA")) && c.reach(c.gpio.get($.b.scl)).has(q.n("SCL"))); if (!o) $.warn("lcd", "LCD-näyttö ei ole kytketty levyn I2C-pinneihin SDA ja SCL."); return o?.s || {}; }
  init() { this.clear(); } begin() { this.clear(); } clear() { this.part.lines = Array.from({ length: this.rows }, () => " ".repeat(this.cols)); this.x = this.y = 0; } home() { this.x = this.y = 0; }
  backlight() { this.part.light = true; } noBacklight() { this.part.light = false; } setBacklight(v) { this.part.light = !!v; } display() {} noDisplay() {} cursor() {} noCursor() {} blink() {} noBlink() {} createChar() {}
  setCursor(x, y) { this.x = x; this.y = clamp(y, 0, this.rows - 1); }
  print(s) { const p = this.part, l = p.lines ||= Array.from({ length: this.rows }, () => " ".repeat(this.cols)); for (const c of s.replace(/\n/g, "")) { if (this.x < this.cols) l[this.y] = l[this.y].slice(0, this.x) + c + l[this.y].slice(this.x + 1); this.x++; } return s.length; }
  write(c) { return this.print(typeof c === "string" ? c : c < 8 ? "▪" : String.fromCharCode(c)); }
}
class DHT {
  constructor($, pin) { this.$ = $; this.pin = pin; } begin() {}
  get part() { const o = this.$.near(this.pin, "dht", "DATA")[0]; if (!o) this.$.warn("dht", `Lämpöanturia ei ole kytketty pinniin ${this.pin}.`); this.$.settle(); return o?.m.on ? o.s : null; }
  readTemperature(f) { const t = this.part?.temp ?? NaN; return f ? t * 1.8 + 32 : t; } readHumidity() { return this.part?.hum ?? NaN; } computeHeatIndex(t) { return t; }
}
class OneWire { constructor($, pin) { this.pin = pin; } }
class DallasTemperature {
  constructor($, wire) { this.$ = $; this.wire = wire; } begin() {} setResolution() {} requestTemperatures() { this.$.t += 1000; }
  get all() { this.$.settle(); return this.$.near(this.wire.pin, "ds18b20", "DATA").filter(o => o.m.on); }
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

// what each class offers: m = methods and what they return ("*name" waits), k = constants, s = class functions
const each = (s, t) => Object.fromEntries(s.split(" ").map(n => [n, t]));
const LIBS = {
  CRGB: { make: true, f: each("r g b", "uint8"), k: NAMED, op: { "+": "add", "-": "sub", "/": "div", "*": "mul", "%": "nscale8" }, m: { ...each("setRGB setHSV setHue fadeToBlackBy nscale8 nscale8_video", "void"), getLuma: "uint8" } },
  CHSV: { make: true, f: { h: "uint8", s: "uint8", v: "uint8" }, m: {} },
  Adafruit_NeoPixel: { s: each("Color ColorHSV gamma32 gamma8", "uint32"), m: { ...each("begin show clear setBrightness setPixelColor fill rainbow setPin updateLength updateType", "void"), ...each("Color ColorHSV gamma32 gamma8 getPixelColor", "uint32"), numPixels: "uint16", getBrightness: "uint8", canShow: "bool" } },
  FastLEDClass: { m: { addLeds: { l: "FastLEDClass" }, setCorrection: { l: "FastLEDClass" }, setTemperature: { l: "FastLEDClass" }, ...each("setBrightness show clear clearData showColor setDither setMaxPowerInVoltsAndMilliamps setMaxRefreshRate *delay", "void"), getBrightness: "uint8" } },
  Servo: { m: { ...each("write writeMicroseconds detach setPeriodHertz", "void"), attach: "uint8", read: "int", attached: "bool" } },
  LiquidCrystal_I2C: { m: { ...each("init begin clear home backlight noBacklight setBacklight setCursor display noDisplay cursor noCursor blink noBlink createChar", "void"), write: "uint16" } },
  DHT: { m: { begin: "void", ...each("readTemperature readHumidity computeHeatIndex", "float") } },
  OneWire: { m: {} }, DallasTemperature: { m: { ...each("begin requestTemperatures setResolution", "void"), getDeviceCount: "uint8", ...each("getTempCByIndex getTempFByIndex", "float") } },
  NewPing: { m: { ...each("ping_cm ping ping_median convert_cm", "uint32") } },
  SerialPort: { m: { ...each("begin end setTimeout flush printf setDebugOutput", "void"), write: "uint16", ...each("available read peek", "int"), ...each("readString readStringUntil", "String"), parseInt: "int32", parseFloat: "float" } },
  Bus: { m: each("begin setClock", "void") }
};
const CLASSES = { CRGB, CHSV, Adafruit_NeoPixel, FastLEDClass, Servo, LiquidCrystal_I2C, DHT, OneWire, DallasTemperature, NewPing, SerialPort, Bus };
const OBJECTS = new Map([["Serial", "SerialPort"], ["FastLED", "FastLEDClass"], ["Wire", "Bus"], ["SPI", "Bus"]]);
const HEADERS = new Set("arduino wire spi math stdint stdlib string stdio stdbool avr/pgmspace pgmspace servo esp32servo fastled adafruit_neopixel liquidcrystal_i2c dht dht_u adafruit_sensor onewire dallastemperature newping".split(" "));
const FNS = {
  ...each("pinMode digitalWrite analogWrite tone noTone randomSeed attachInterrupt detachInterrupt interrupts noInterrupts yield fill_solid fill_rainbow fadeToBlackBy analogReference analogReadResolution strcpy strcat", "void"),
  ...each("*delay *delayMicroseconds", "void"), ...each("digitalRead analogRead digitalPinToInterrupt strlen strcmp atoi", "int"), ...each("millis micros *pulseIn", "uint32"), ...each("random map round", "int32"),
  ...each("sin cos tan asin acos atan atan2 sqrt pow exp log log10 floor ceil fabs fmod atof radians degrees", "float"), ...each("isDigit isAlpha isAlphaNumeric isSpace isUpperCase isLowerCase isnan isinf", "bool"), ...each("toupper tolower", "char"),
  ...each("random8 beatsin8 scale8 qadd8 qsub8 sin8 cos8 triwave8 ease8InOutQuad", "uint8"), random16: "uint16"
};

export class Sim {
  constructor(p, onLog) {
    this.c = new Circuit(p);
    this.names = partNames(p);
    this.b = BOARDS[this.c.board?.type];
    if (!this.b) throw new CodeError("Lisää ensin kehityslevy, esimerkiksi Arduino Uno.");
    if (this.c.boards.length > 1) throw new CodeError("Simulaattori osaa ajaa vain yhden kehityslevyn koodin. Tässä projektissa levyjä on useampi.");
    this.say = onLog;
    this.t = 0; this.stop = 0; this.wake = 0; this.now = 0; this.lo = Infinity; this.hi = 0;
    this.pins = new Map(); this.events = []; this.irqs = new Map(); this.warnings = new Map(); this.memo = new Map();
    this.waits = new Map(); this.frameStart = 0; this.dirty = true; this.listens = false;
    this.lib = CLASSES; this.obj = Object.fromEntries([...OBJECTS].map(([n, c]) => [n, new CLASSES[c](this)]));
    this.S = STRINGS;
    this.main = this.run(compile(p.code || "", this.b, LIBS, FNS, OBJECTS, HEADERS));
    for (const o of this.c.unknown) this.warn("part" + o.x.id, `Osaa "${this.names.get(o.x.id)}" ei voi vielä simuloida.`);
  }
  set line(n) { this.now = n; if (n < this.lo) this.lo = n; if (n > this.hi) this.hi = n; }
  get line() { return this.now; }

  *run(program) {
    const f = yield* program(this);
    yield* f.setup();
    for (;;) { const s = this.t; yield* f.loop(); this.idle = true; yield* this.until(Math.max(this.t + 1, s + 250)); this.idle = false; } // an empty loop does not need the phone's whole processor
  }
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
  warn(key, text) { if (!this.warnings.has(key)) this.warnings.set(key, text); }
  near(pin, type, end) { const k = pin + "|" + type + "|" + end; if (!this.memo.has(k)) { const n = this.c.gpio.get(pin); this.memo.set(k, n === undefined ? [] : this.c.on(n, type, end)); } return this.memo.get(k); }

  // ---- pins and the circuit ----
  pin(n) {
    if (!this.pins.has(n)) { if (!this.c.gpio.has(n)) this.warn("pin" + n, `Koodi käyttää pinniä ${n}, jota tällä levyllä ei ole.`); this.pins.set(n, { mode: 0, duty: 0, hz: 0, since: this.t, high: 0 }); }
    return this.pins.get(n);
  }
  set(n, mode, duty, hz = 0) {
    const p = this.pin(n);
    if (p.mode === mode && p.duty === duty && p.hz === hz) return;
    p.high += (this.t - p.since) * (p.mode === 1 ? p.duty : 0); p.since = this.t;
    p.mode = mode; p.duty = duty; p.hz = hz; this.dirty = true;
  }
  drives(level = q => q.duty) {
    const out = [];
    for (const [n, q] of this.pins) {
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
    if (!this.c.driven(node)) { this.warn("float" + n, `Pinni ${n} ei ole kytketty mihinkään, joten sen lukema on oikealla levyllä satunnainen. Painikkeelle sopii asetus INPUT_PULLUP.`); return 0; }
    return +(this.c.volt[node] > this.b.volts / 2);
  }
  pinMode(n, mode) { const p = this.pin(n); this.set(n, mode, mode === 1 && p.mode === 1 ? p.duty : 0); this.t += 4; }
  digitalWrite(n, v) {
    this.t += 4;
    const p = this.pin(n), was = p.mode === 1 && p.duty === 1;
    if (p.mode !== 1) { if (this.b === AVR && p.mode !== 9) this.set(n, v ? 2 : 0, 0); this.warn("out" + n, `Pinniin ${n} kirjoitetaan, mutta sitä ei ole asetettu lähdöksi: pinMode(${n}, OUTPUT).`); return; }
    this.set(n, 1, v ? 1 : 0);
    if (was && !v) for (const o of this.near(n, "hcsr04", "TRIG")) { // the distance sensor answers after the trigger pulse
      this.settle();
      if (o.m.on && !o.s.echo) { this.at(this.t + 450, () => { o.s.echo = 1; this.dirty = true; }); this.at(this.t + 450 + o.s.cm * 58.3, () => { o.s.echo = 0; this.dirty = true; }); }
    }
  }
  digitalRead(n) { this.t += 4; this.due(); return this.level(n); }
  analogWrite(n, v) {
    this.t += 8;
    v = clamp(v, 0, 255);
    if (this.b.pwm && !this.b.pwm.includes(n)) { this.warn("pwm" + n, `Pinni ${n} ei osaa säätää tehoa (PWM). Käytä pinniä 3, 5, 6, 9, 10 tai 11.`); v = v < 128 ? 0 : 255; }
    this.set(n, 1, v / 255);
  }
  analogRead(n) {
    this.t += 100; this.due();
    if (this.b === AVR && n < 8) n += 14;
    const node = this.c.gpio.get(n);
    if ((this.b === AVR && n < 14) || node === undefined) { this.warn("adc" + n, `Pinnistä ${n} ei voi lukea jännitettä analogRead-komennolla.`); return 0; }
    this.settle();
    if (!this.c.driven(node)) { this.warn("float" + n, "Analogituloon ei ole kytketty mitään, joten sen lukema on satunnainen."); return Math.floor(Math.random() * this.b.adc * 0.4); }
    const full = this.b === AVR ? this.c.volt[this.c.five] : this.b.volts; // the Uno compares with its own 5 V, also when a heavy load pulls it down
    return clamp(Math.floor(this.c.volt[node] / full * (this.b.adc + 1) + 0.01), 0, this.b.adc);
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
    if (!next.length) this.warn("strip" + pin, `Koodi ohjaa LED-nauhaa pinnissä ${pin}, mutta nauhan DIN ei ole siinä kiinni.`);
    this.settle();
    for (const seen = new Set(); next.length;) {
      let used = 0;
      for (const o of next) {
        if (seen.has(o)) return;
        seen.add(o);
        const n = ledCount(o.x.value);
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
  // Fast switching (PWM) looks like dimming: every pin's share of time on is known, and the circuit is worked out for each combination.
  look() {
    const span = this.t - this.frameStart, amps = new Map(), peak = new Map(), volt = new Float64Array(this.c.size);
    for (const q of this.pins.values()) { q.high += (this.t - q.since) * (q.mode === 1 ? q.duty : 0); q.since = this.t; q.share = q.mode !== 1 ? 0 : span > 0 ? Math.round(q.high / span * 64) / 64 : q.duty; q.high = 0; }
    this.frameStart = this.t;
    const cuts = [0, ...new Set([...this.pins.values()].map(q => q.share).filter(s => s > 0 && s < 1)), 1].sort((a, b) => a - b);
    for (let i = 1; i < cuts.length; i++) {
      const w = cuts[i] - cuts[i - 1], mid = (cuts[i] + cuts[i - 1]) / 2;
      this.c.solve(this.drives(q => +(q.share > mid)));
      for (const [k, a] of this.c.amps) { amps.set(k, (amps.get(k) || 0) + a * w); peak.set(k, Math.max(peak.get(k) || 0, Math.abs(a))); }
      this.c.volt.forEach((v, k) => { volt[k] += v * w; });
    }
    this.dirty = true;
    const show = {};
    for (const o of this.c.parts) {
      const id = o.x.id, i = tag => amps.get(`${id}:${tag}`) || 0, glow = a => a < 0.0002 ? 0 : Math.round(Math.min(1, a / 0.013) ** 0.45 * 50) / 50, name = `"${this.names.get(id)}"`;
      const burn = tag => { if ((peak.get(`${id}:${tag}`) || 0) > 0.032) this.warn("amps" + id, `${name}: virta on ${Math.round(peak.get(`${id}:${tag}`) * 1000)} mA, joten ledi voi palaa. Lisää sarjaan vastus, esimerkiksi 220 Ω.`); };
      if (o.x.type === "led") { burn("led"); show[id] = { glow: glow(i("led")) }; }
      else if (o.x.type === "rgbled") { ["R", "G", "B"].forEach(burn); show[id] = { rgb: ["R", "G", "B"].map(c => Math.round(glow(i(c)) * 255)) }; }
      else if (isStrip(o.x)) show[id] = { colors: o.m.on ? o.s.colors || [] : [], count: ledCount(o.x.value) };
      else if (o.x.type === "servo") { if (o.s.angle !== undefined && !o.m.on) this.warn("power" + id, `${name} ei saa virtaa. Kytke VCC ja GND.`); show[id] = { angle: o.m.on ? o.s.angle ?? 90 : 90 }; }
      else if (o.x.type === "relay") show[id] = { on: !!o.m.on };
      else if (o.x.type === "dcmotor") show[id] = { speed: Math.round(clamp((volt[o.n("1")] - volt[o.n("2")]) / 6, -2, 2) * 50) / 50 };
      else if (o.x.type === "lcd") show[id] = { on: !!o.m.on, lines: o.s.lines || [], light: o.s.light !== false };
      else if (o.x.type === "button") show[id] = { down: !!o.s.down };
      else if (o.x.type === "buzzer") {
        const on = (peak.get(`${id}:i`) || 0) > 0.005, hz = [...this.pins].find(([n, q]) => q.hz && this.near(n, "buzzer", "+").concat(this.near(n, "buzzer", "-")).includes(o))?.[1].hz;
        show[id] = { hz: !on ? 0 : hz || (/passi/i.test(o.x.value) ? 0 : 2300) };
      }
    }
    const led = this.pins.get(this.b.led);
    show[this.c.board.id] = { board: led?.mode === 1 ? glowOf(this.c.board.type === "d1mini" ? 1 - led.share : led.share) : 0 };
    for (const [k, a] of peak) {
      if (k.startsWith("pin:") && a > 0.042) this.warn(k, `Pinnistä ${k.slice(4)} kulkee ${Math.round(a * 1000)} mA. Levyn pinni kestää enintään 40 mA.`);
      if (/^board:|:supply$/.test(k) && a > 8) this.warn("short", "Kytkennässä on oikosulku: plus ja maa ovat suoraan yhteydessä.");
      else if (k === "board:5V" && a > 0.5) this.warn(k, `Levyn 5 V:n pinnistä otetaan ${Math.round(a * 1000)} mA. Se on liikaa USB-virralle. Käytä erillistä virtalähdettä ja yhdistä maat.`);
    }
    return show;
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
const glowOf = s => s ? Math.max(0.15, s) : 0;
for (const f of ["sin", "cos", "tan", "asin", "acos", "atan", "atan2", "sqrt", "pow", "exp", "log", "log10", "floor", "ceil"]) Sim.prototype[f] = (...a) => Math[f](...a);

const STRINGS = {
  length: s => s.length, charAt: (s, i) => s.charCodeAt(i) || 0, indexOf: (s, q, at) => s.indexOf(q, at), lastIndexOf: (s, q) => s.lastIndexOf(q), substring: (s, a, b) => s.substring(a, b), toInt: s => parseInt(s, 10) || 0, toFloat: s => parseFloat(s) || 0,
  equals: (s, q) => +(s === q), equalsIgnoreCase: (s, q) => +(s.toLowerCase() === q.toLowerCase()), startsWith: (s, q) => +s.startsWith(q), endsWith: (s, q) => +s.endsWith(q), isEmpty: s => +!s, c_str: s => s, reserve: () => 0,
  trim: s => s.trim(), toUpperCase: s => s.toUpperCase(), toLowerCase: s => s.toLowerCase(), replace: (s, a, b) => s.split(a).join(b), remove: (s, i, n = s.length) => s.slice(0, i) + s.slice(i + n), concat: (s, q) => s + q, setCharAt: (s, i, c) => s.slice(0, i) + c + s.slice(i + 1)
};

// describe.js - what each part and pin means, in English, for whichever AI model reads the folder.
// Board pin numbers were checked against the board makers' own pins_arduino.h and boards.txt files.

const COMMON = {
  GND: "ground, 0 V", VCC: "supply voltage input", VDD: "supply voltage input", "5V": "5 V supply", "3V3": "3.3 V supply", "3.3V": "3.3 V supply",
  SDA: "I2C data", SCL: "I2C clock"
};
const STRIP = {
  "5V": "5 V supply; the same conductor at both ends of the strip", "12V": "12 V supply; the same conductor at both ends of the strip", GND: "ground; the same conductor at both ends of the strip",
  DIN: "data input, at the start of the strip", DOUT: "data output, at the end of the strip, for the next strip", BIN: "backup data input, at the start of the strip", BOUT: "backup data output, at the end of the strip"
};
const TWO_WAY = { 1: "terminal 1 (no polarity)", 2: "terminal 2 (no polarity)" };
const SUPPLY_OUT = { "5V": "5 V supply output", "3V3": "3.3 V supply output", "3.3V": "3.3 V supply output", RST: "reset, active low", RESET: "reset, active low" };

// ask = what the code or the check of the wiring needs to know, and only the user can tell
// code = what to write in Arduino code for this pin; undefined = not usable as a GPIO in code
const nanoCode = l => /^D\d+$/.test(l) ? l.slice(1) : /^A[0-7]$/.test(l) ? l : { RX0: "0", TX1: "1" }[l];
const espCode = l => /^D\d+$/.test(l) ? l.slice(1) : { VP: "36", VN: "39", TX0: "1", RX0: "3", TX2: "17", RX2: "16" }[l];
const D1_GPIO = { D0: 16, D1: 5, D2: 4, D3: 0, D4: 2, D5: 14, D6: 12, D7: 13, D8: 15, TX: 1, RX: 3 };

const INFO = {
  uno: { en: "Arduino Uno R3 microcontroller board", fqbn: "arduino:avr:uno", logic: "5 V", pins: { ...SUPPLY_OUT, VIN: "unregulated supply input", IOREF: "logic voltage reference output", AREF: "analog reference input", SDA: "I2C data, same pin as A4", SCL: "I2C clock, same pin as A5" }, code: l => /^(\d+|A[0-5]|SDA|SCL)$/.test(l) ? l : undefined },
  nano: { en: "Arduino Nano (ATmega328P) microcontroller board", fqbn: "arduino:avr:nano", logic: "5 V", pins: { ...SUPPLY_OUT, VIN: "unregulated supply input", AREF: "analog reference input", A6: "analog input only", A7: "analog input only" }, code: nanoCode },
  esp32: { en: "ESP32 DevKit V1 microcontroller board, 30 pins", fqbn: "esp32:esp32:esp32doit-devkit-v1", logic: "3.3 V", pins: { ...SUPPLY_OUT, VIN: "5 V supply, connected to USB 5 V", EN: "chip enable, active high", VP: "GPIO36, input only", VN: "GPIO39, input only", D34: "GPIO34, input only", D35: "GPIO35, input only" }, code: espCode },
  d1mini: { en: "Wemos/LOLIN D1 mini (ESP8266) microcontroller board", fqbn: "esp8266:esp8266:d1_mini", logic: "3.3 V", pins: { ...SUPPLY_OUT, A0: "analog input", ...Object.fromEntries(Object.entries(D1_GPIO).map(([l, n]) => [l, `GPIO${n}`])) }, code: l => l === "A0" || /^D\d$/.test(l) ? l : D1_GPIO[l]?.toString() },

  led: { en: "single LED", pins: { A: "anode (+)", K: "cathode (-)" } },
  rgbled: { en: "RGB LED with a common pin", ask: "common cathode or common anode", pins: { R: "red", G: "green", B: "blue", COM: "common pin; the value column says whether it is common cathode or common anode" } },
  ws2812: { en: "WS2812B addressable RGB LED strip, 5 V supply", ask: "number of LEDs", pins: STRIP },
  ws2811: { en: "WS2811 addressable RGB LED strip, 12 V supply; usually one chip controls 3 LEDs together", ask: "number of LEDs, and how many LEDs one chip controls", pins: STRIP },
  ws2813: { en: "WS2813 addressable RGB LED strip with a backup data line, 5 V supply", ask: "number of LEDs", pins: STRIP },
  ws2815: { en: "WS2815 addressable RGB LED strip with a backup data line, 12 V supply", ask: "number of LEDs", pins: STRIP },
  sk6812: { en: "SK6812 addressable RGBW LED strip (four color channels), 5 V supply", ask: "number of LEDs", pins: STRIP },
  lcd: { en: "16x2 character LCD with an I2C backpack" },
  oled: { en: "0.96 inch OLED display, I2C" },
  hcsr04: { en: "HC-SR04 ultrasonic distance sensor", pins: { TRIG: "trigger input of the sensor", ECHO: "echo output of the sensor, at the sensor's supply voltage" } },
  dht: { en: "DHT11 or DHT22 temperature and humidity sensor", ask: "model: DHT11 or DHT22", pins: { DATA: "single-wire data" } },
  bme280: { en: "BME280 or BMP280 pressure and temperature sensor module, I2C", ask: "model: BME280 or BMP280", pins: { VIN: "supply voltage input" } },
  ds18b20: { en: "DS18B20 temperature sensor, 1-Wire", pins: { DATA: "1-Wire data" } },
  pir: { en: "HC-SR501 PIR motion sensor", pins: { OUT: "digital output of the sensor, high when motion is detected" } },
  soil: { en: "analog soil moisture sensor", pins: { AOUT: "analog output of the sensor" } },
  ldr: { en: "light-dependent resistor (LDR)", pins: TWO_WAY },
  mpu6050: { en: "MPU-6050 accelerometer and gyroscope module, I2C", pins: { AD0: "I2C address select", INT: "interrupt output", XDA: "auxiliary I2C data", XCL: "auxiliary I2C clock" } },
  button: { en: "momentary push button", pins: { 1: "contact 1", 2: "contact 2; joined to contact 1 only while the button is pressed" } },
  pot: { en: "potentiometer", pins: { 1: "end terminal 1", W: "wiper (middle terminal)", 2: "end terminal 2" } },
  joystick: { en: "two-axis analog joystick module", pins: { VRX: "analog output, X axis", VRY: "analog output, Y axis", SW: "push switch, joined to GND while pressed" } },
  encoder: { en: "KY-040 rotary encoder module", pins: { CLK: "encoder output A", DT: "encoder output B", SW: "push switch, joined to GND while pressed", "+": "supply voltage input" } },
  servo: { en: "SG90 hobby servo", pins: { SIG: "PWM control input of the servo" } },
  dcmotor: { en: "DC motor", pins: { 1: "motor terminal 1", 2: "motor terminal 2" } },
  l298n: { en: "L298N dual H-bridge motor driver module", pins: { "12V": "motor supply input", "5V": "5 V logic supply; input or output depending on the module's jumper", ENA: "enable or PWM input for OUT1 and OUT2", ENB: "enable or PWM input for OUT3 and OUT4", IN1: "control input for OUT1", IN2: "control input for OUT2", IN3: "control input for OUT3", IN4: "control input for OUT4", OUT1: "motor A output", OUT2: "motor A output", OUT3: "motor B output", OUT4: "motor B output" } },
  relay: { en: "single-channel relay module", pins: { IN: "control input of the relay module", COM: "switch common contact", NO: "switch contact, normally open", NC: "switch contact, normally closed" } },
  buzzer: { en: "buzzer", ask: "active or passive", pins: { "+": "positive terminal", "-": "negative terminal" } },
  resistor: { en: "resistor", ask: "resistance", pins: TWO_WAY },
  capacitor: { en: "capacitor", ask: "capacitance", pins: { "+": "positive terminal", "-": "negative terminal" } },
  diode: { en: "diode", pins: { A: "anode", K: "cathode (the striped end)" } },
  transistor: { en: "transistor, bipolar or MOSFET depending on its model", ask: "model", pins: { "B/G": "base (bipolar) or gate (MOSFET)", "C/D": "collector (bipolar) or drain (MOSFET)", "E/S": "emitter (bipolar) or source (MOSFET)" } },
  battery: { en: "external power supply or battery", ask: "voltage", pins: { "+": "positive output", "-": "negative output, 0 V" } }
};

const CUSTOM = { en: "part added by the user; its name, value and task say what it is", ask: "exact model" };
export const infoOf = p => INFO[p.type] || CUSTOM;
// meaning of a pin, or "" when only the name is known
export const meaningOf = (p, label) => infoOf(p).pins?.[label] || (p.type === "custom" ? "" : COMMON[label] || (infoOf(p).code?.(label) !== undefined ? "input/output" : ""));
export const codeOf = (p, label) => infoOf(p).code?.(label);
// the number of a board pin in the running program; analog inputs of the Uno and the Nano come after the digital pins
export function gpioOf(p, label) {
  const c = codeOf(p, label);
  if (c === undefined) return undefined;
  if (/^\d+$/.test(c)) return Number(c);
  if (p.type === "d1mini") return c === "A0" ? 17 : D1_GPIO[c];
  return c === "SDA" ? 18 : c === "SCL" ? 19 : 14 + Number(c.slice(1));
}

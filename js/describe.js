// describe.js - what each part and pin means, in English, for whichever AI model reads the folder.
// Board pin numbers were checked against the board makers' own pins_arduino.h and boards.txt files.

const COMMON = {
  GND: "ground, 0 V", VCC: "supply voltage input", VDD: "supply voltage input", VIN: "supply voltage input", "5V": "5 V supply", "3V3": "3.3 V supply", "3.3V": "3.3 V supply",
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
const pinCode = l => /^\d+$/.test(l) ? l : { VP: "36", VN: "39", TX: "1", RX: "3" }[l];
const CNC = { "X.STEP": "2", "Y.STEP": "3", "Z.STEP": "4", "X.DIR": "5", "Y.DIR": "6", "Z.DIR": "7", "A.STEP": "12", "A.DIR": "13", EN: "8", "X-": "9", "X+": "9", "Y-": "10", "Y+": "10", "Z-": "11", "Z+": "11", SpnEn: "12", SpnDir: "13", Abort: "A0", Hold: "A1", Resume: "A2", CoolEn: "A3", SDA: "A4", SCL: "A5", RX: "0", TX: "1" };
const D1_GPIO = { D0: 16, D1: 5, D2: 4, D3: 0, D4: 2, D5: 14, D6: 12, D7: 13, D8: 15, TX: 1, RX: 3 };

// parts that share their pins
const FLASH = "connected to the flash memory of the board; do not use";
const LED2 = { "+": "positive wire (anode side)", "-": "negative wire (cathode side)" };
const SUPPLY2 = { "+": "supply +", "-": "supply -, 0 V" };
const CONVERTER = { "IN+": "input voltage +", "IN-": "input ground; the same point as OUT-", "OUT+": "output voltage +", "OUT-": "output ground; the same point as IN-" };
const PWMOUT = { "IN+": "supply +", "IN-": "supply -, 0 V", "OUT+": "load +", "OUT-": "load -; switched by the module, not a ground" };
const SPI = { SCK: "SPI clock", MOSI: "SPI data into the module", MISO: "SPI data out of the module", CSN: "SPI chip select, active low" };
const NRF = { ...SPI, VCC: "supply 3.3 V only; 5 V destroys the module", CE: "radio enable (transmit or receive)", IRQ: "interrupt output, active low, optional" };
const CC1101 = { ...SPI, VCC: "supply 3.3 V only (1.8 to 3.6 V); the signals are 3.3 V too", GDO0: "configurable digital output, usually the interrupt", GDO2: "configurable digital output, optional" };
const TFT = { SCK: "SPI clock", SCL: "SPI clock (not I2C)", SDA: "SPI data into the display, MOSI (not I2C)", SDI: "SPI data into the display, MOSI", SDO: "SPI data out of the display, MISO; optional", CS: "display chip select, active low", DC: "data or command select", A0: "data or command select, DC", RESET: "display reset, active low", RST: "display reset, active low", LED: "backlight supply", BL: "backlight control" };
const MAX = { VCC: "5 V supply; the same conductor at both ends", GND: "ground; the same conductor at both ends", DIN: "SPI data input", DOUT: "SPI data output, for the next module", CS: "chip select (LOAD); the same conductor at both ends", CLK: "SPI clock; the same conductor at both ends" };
const NEMA = { "A+": "coil A, one end", "A-": "coil A, other end", "B+": "coil B, one end", "B-": "coil B, other end" };
const STEPPER = { EN: "enable input, active low", STEP: "step input: one microstep on each rising edge", DIR: "direction input", GND: "ground; both GND pins are joined" };
const TMC = {
  ...STEPPER, MS1: "microstep select, or bit 0 of the UART address", MS2: "microstep select, or bit 1 of the UART address", UART: "PDN_UART, single-wire UART; usually joined to the chip from the factory", PDN: "second place for PDN_UART; on many boards not joined to the chip", CLK: "clock input, or SPREAD on some boards; normally left open",
  VM: "motor supply; put a 100 uF capacitor close to it", A1: "motor coil A", A2: "motor coil A", B1: "motor coil B", B2: "motor coil B", VIO: "logic supply, 3.3 V or 5 V"
};
const KEYPAD = Object.fromEntries(["1 2 3 A", "4 5 6 B", "7 8 9 C", "* 0 # D"].map((k, i) => ["R" + (i + 1), `row ${i + 1}: keys ${k}`]).concat(["1 4 7 *", "2 5 8 0", "3 6 9 #", "A B C D"].map((k, i) => ["C" + (i + 1), `column ${i + 1}: keys ${k}`])));
const IR = { S: "signal output of the receiver, high when idle, low during a pulse", "+": "supply voltage input", "-": "ground, 0 V" };
const NEC = "The remote has 17 keys and sends NEC codes; address 0x00, commands: 1=0x45 2=0x46 3=0x47 4=0x44 5=0x40 6=0x43 7=0x07 8=0x15 9=0x09 *=0x16 0=0x19 #=0x0D up=0x18 left=0x08 OK=0x1C right=0x5A down=0x52";
const board400 = { "+a": "upper supply rail, red line", "-a": "upper supply rail, blue line", "+f": "lower supply rail, red line", "-f": "lower supply rail, blue line" };
const holes = n => Object.fromEntries(Array.from({ length: n }, (_, i) => [[`${i + 1}a`, `column ${i + 1}, holes a to e; these five holes are one point`], [`${i + 1}f`, `column ${i + 1}, holes f to j; these five holes are one point`]]).flat());

const INFO = {
  uno: { en: "Arduino Uno R3 microcontroller board", fqbn: "arduino:avr:uno", logic: "5 V", pins: { ...SUPPLY_OUT, VIN: "unregulated supply input", IOREF: "logic voltage reference output", AREF: "analog reference input", SDA: "I2C data, same pin as A4", SCL: "I2C clock, same pin as A5" }, code: l => /^(\d+|A[0-5]|SDA|SCL)$/.test(l) ? l : undefined },
  nano: { en: "Arduino Nano (ATmega328P) microcontroller board", fqbn: "arduino:avr:nano", logic: "5 V", pins: { ...SUPPLY_OUT, VIN: "unregulated supply input", AREF: "analog reference input", A6: "analog input only", A7: "analog input only" }, code: nanoCode },
  esp32: { en: "ESP32 DevKit V1 microcontroller board, 30 pins", fqbn: "esp32:esp32:esp32doit-devkit-v1", logic: "3.3 V", pins: { ...SUPPLY_OUT, VIN: "5 V supply, connected to USB 5 V", EN: "chip enable, active high", VP: "GPIO36, input only", VN: "GPIO39, input only", D34: "GPIO34, input only", D35: "GPIO35, input only" }, code: espCode },
  d1mini: { en: "Wemos/LOLIN D1 mini (ESP8266) microcontroller board", fqbn: "esp8266:esp8266:d1_mini", logic: "3.3 V", pins: { ...SUPPLY_OUT, A0: "analog input", ...Object.fromEntries(Object.entries(D1_GPIO).map(([l, n]) => [l, `GPIO${n}`])) }, code: l => l === "A0" || /^D\d$/.test(l) ? l : D1_GPIO[l]?.toString() },

  esp32dev: { busy: "The pins SD0, SD1, SD2, SD3, CMD and CLK belong to the flash memory of the board: never use them.", en: "ESP32-DevKitC (ESP32-WROOM-32D) microcontroller board, 38 pins; it has no LED that the code can control", fqbn: "esp32:esp32:esp32", logic: "3.3 V", pins: { ...SUPPLY_OUT, "5V": "5 V supply, connected to USB 5 V", EN: "chip enable, active high", VP: "GPIO36, input only", VN: "GPIO39, input only", 34: "GPIO34, input only", 35: "GPIO35, input only", 0: "GPIO0, joined to the BOOT button", 12: "GPIO12, must not be high when the board starts", 2: "GPIO2, must not be high when code is uploaded", SD0: FLASH, SD1: FLASH, SD2: FLASH, SD3: FLASH, CMD: FLASH, CLK: FLASH }, code: pinCode },
  cncshield: {
    en: "Arduino Uno R3 with a CNC Shield V3 on top. Stepper driver modules (A4988, DRV8825, TMC2208 or TMC2209) sit in the sockets X, Y, Z and A of the shield, and the shield joins them to the Uno: STEP X=2 Y=3 Z=4, DIR X=5 Y=6 Z=7, enable of all drivers=8 (low = on)", ask: "the driver modules in the sockets, and their microstep setting", busy: "The shield itself uses pins 2 to 8 for the drivers in the sockets X, Y and Z, and pins 12 and 13 for the driver in the socket A, if its jumpers are in place.", fqbn: "arduino:avr:uno", logic: "5 V", code: l => CNC[l],
    pins: {
      ...SUPPLY_OUT, "+": "motor supply +, 12 to 36 V, only for the drivers", "-": "motor supply -, joined to GND", EN: "enable of all drivers, active low", SDA: "I2C data, same pin as A4", SCL: "I2C clock, same pin as A5",
      ...Object.fromEntries(["X", "Y", "Z"].flatMap(a => [[a + ".STEP", `step input of driver ${a}`], [a + ".DIR", `direction input of driver ${a}`], [a + "-", `limit switch input ${a}, joined to ${a}+`], [a + "+", `limit switch input ${a}, joined to ${a}-`]])),
      ...Object.fromEntries(["X", "Y", "Z", "A"].flatMap(a => [["1A", 1], ["1B", 1], ["2A", 2], ["2B", 2]].map(([q, c]) => [a + q, `output of driver ${a}, motor coil ${c}`]))),
      "A.STEP": "step input of driver A; joined to pin 12 only with a jumper on the shield", "A.DIR": "direction input of driver A; joined to pin 13 only with a jumper on the shield",
      SpnEn: "spindle enable", SpnDir: "spindle direction", CoolEn: "coolant enable", Abort: "abort button input", Hold: "feed hold button input", Resume: "resume button input", TX: "serial output", RX: "serial input"
    }
  },

  led: { en: "single LED", pins: { A: "anode (+)", K: "cathode (-)" } },
  rgbled: { en: "RGB LED with a common pin", ask: "common cathode or common anode", pins: { R: "red", G: "green", B: "blue", COM: "common pin; the value column says whether it is common cathode or common anode" } },
  ws2812: { en: "WS2812B addressable RGB LED strip, 5 V supply", ask: "number of LEDs", pins: STRIP },
  ws2811: { en: "WS2811 addressable RGB LED strip, 12 V supply; usually one chip controls 3 LEDs together", ask: "number of LEDs, and how many LEDs one chip controls", pins: STRIP },
  ws2813: { en: "WS2813 addressable RGB LED strip with a backup data line, 5 V supply", ask: "number of LEDs", pins: STRIP },
  ws2815: { en: "WS2815 addressable RGB LED strip with a backup data line, 12 V supply", ask: "number of LEDs", pins: STRIP },
  sk6812: { en: "SK6812 addressable RGBW LED strip (four color channels), 5 V supply", ask: "number of LEDs", pins: STRIP },
  ws2812panel: { en: "WS2812B addressable RGB LED panel, 8 rows x 32 columns = 256 LEDs, 5 V supply. The LEDs are in a zigzag: number 0 to 7 go down the first column, 8 to 15 go up the second column, and so on. All LEDs white at full brightness take about 15 A: limit the brightness in code", pins: { ...STRIP, "5V": "5 V supply; all 5V wires are the same conductor", GND: "ground; all GND wires are the same conductor", DIN: "data input", DOUT: "data output, for the next panel" } },
  ws2812disc: { en: "round WS2812 module with 7 addressable RGB LEDs, 5 V supply; LED 0 is in the middle", pins: { "5V": "5 V supply", GND: "ground", DIN: "data input", DOUT: "data output, for the next module" } },
  cctstrip: { en: "12 V LED strip with warm white and cold white LEDs, common plus; about 2 A per colour for 5 m, so each colour needs a MOSFET", pins: { "12V": "12 V supply +, common for both colours; the same conductor at both ends", WW: "warm white LEDs, minus side; the same conductor at both ends", CW: "cold white LEDs, minus side; the same conductor at both ends" } },
  ledwired: { en: "small SMD LED (size 0402 or 0603) with thin wires, no resistor inside: about 3 V, at most 20 mA", ask: "colour", pins: LED2 },
  ledflash: { en: "3 mm LED that flashes red and blue by itself when it gets current; needs a series resistor", pins: { A: "anode (+)", K: "cathode (-)" } },
  rgbslow: { en: "LED with wires for a 12 V supply, resistor included; changes its colour slowly by itself, the code can only turn it on and off", pins: LED2 },
  filament: { en: "LED filament, 3 V, 100 mA; too much current for a board pin, needs a transistor and a series resistor", pins: LED2 },
  streetlamp: { en: "model street lamp (LED, scale 1:87 to 1:100)", ask: "supply voltage: 3 V without a resistor, or 12 V with one", pins: LED2 },
  trafficlight: { en: "model traffic light with a red, a yellow and a green LED. The set also has a small controller board that runs the lights by itself; here the lamp is wired without that board", ask: "common cathode or common anode", pins: { R: "red LED", Y: "yellow LED", G: "green LED", COM: "common wire; the value column says whether it is common cathode or common anode" } },
  railsignal: { en: "model railway signal with a green and a red LED; needs a series resistor", ask: "common cathode or common anode", pins: { G: "green LED", R: "red LED", COM: "common wire; the value column says whether it is common cathode or common anode" } },
  lcd: { en: "16x2 character LCD with an I2C backpack" },
  oled: { en: "0.96 inch OLED display, I2C" },
  oled091: { en: "0.91 inch OLED display, 128x32, I2C (usually SSD1306)" },
  lcd2004: { en: "20x4 character LCD, blue, with an I2C backpack; 5 V" },
  pcf8574: { en: "HW-061 I2C backpack (PCF8574) for a 16x2 or 20x4 character LCD; its 16 pins go to the same pins of the LCD", pins: { VSS: "LCD ground", VDD: "LCD supply", V0: "LCD contrast", RS: "LCD register select", RW: "LCD read or write", E: "LCD enable", ...Object.fromEntries([0, 1, 2, 3, 4, 5, 6, 7].map(i => ["D" + i, `LCD data ${i}` + (i < 4 ? ", not used in 4-bit mode" : "")])), A: "LCD backlight +", K: "LCD backlight -" } },
  lcd12864: { en: "graphic LCD 128x64 with an ST7567S controller, I2C" },
  tft28: { en: "2.8 inch colour TFT display 240x320, SPI (usually ILI9341), with a touch panel (XPT2046) and an SD card slot; signals 3.3 V", pins: { ...TFT, ...Object.fromEntries(["CS", "DIN", "DO", "CLK", "IRQ"].map((q, i) => ["T_" + q, "touch panel: " + ["chip select", "SPI data in", "SPI data out", "SPI clock", "interrupt output"][i]])), SD_CS: "SD card: chip select", SD_MOSI: "SD card: SPI data in", SD_MISO: "SD card: SPI data out", SD_SCK: "SD card: SPI clock" } },
  tft24: { en: "2.4 inch colour TFT display 240x320, SPI, 8 pins (board GMT024-08-SPI8P); signals 3.3 V", ask: "display controller: ST7789 or ILI9341", pins: TFT },
  tft144: { en: "1.44 inch colour TFT display 128x128, SPI (usually ST7735); signals 3.3 V", pins: TFT },
  tm1637: { en: "4-digit 7-segment display with a TM1637 chip, colon in the middle", pins: { CLK: "clock input", DIO: "data input and output" } },
  tm1637x6: { en: "6-digit 7-segment display with a TM1637 chip. The digits are wired in the order 2 1 0 5 4 3: use a library for 6 digits, for example TM1637TinyDisplay6", pins: { CLK: "clock input", DIO: "data input and output" } },
  max7219: { en: "8-digit 7-segment display with a MAX7219 chip, 5 V", pins: MAX },
  max7219matrix: { en: "red LED matrix 8x32 with four MAX7219 chips (FC-16 module), 5 V; device 0 is at the DIN end, on the right", pins: MAX },
  hcsr04: { en: "HC-SR04 ultrasonic distance sensor", pins: { TRIG: "trigger input of the sensor", ECHO: "echo output of the sensor, at the sensor's supply voltage" } },
  dht: { en: "DHT11 or DHT22 temperature and humidity sensor", ask: "model: DHT11 or DHT22", pins: { DATA: "single-wire data" } },
  bme280: { en: "BME280 or BMP280 pressure and temperature sensor module, I2C", ask: "model: BME280 or BMP280", pins: { VIN: "supply voltage input" } },
  ds18b20: { en: "DS18B20 temperature sensor, 1-Wire", pins: { DATA: "1-Wire data" } },
  pir: { en: "HC-SR501 PIR motion sensor", pins: { OUT: "digital output of the sensor, high when motion is detected" } },
  soil: { en: "analog soil moisture sensor", pins: { AOUT: "analog output of the sensor" } },
  ldr: { en: "light-dependent resistor (LDR)", pins: TWO_WAY },
  scd41: { en: "Sensirion SCD41 CO2, temperature and humidity sensor module, I2C" },
  ccs811: { en: "CCS811 air quality sensor module (eCO2 and TVOC), I2C, 3.3 V", pins: { WAK: "wake input, active low; join to GND to keep the sensor awake", INT: "interrupt output, active low, optional", RST: "reset input, active low, optional", ADD: "I2C address select" } },
  sgp30: { en: "Sensirion SGP30 air quality sensor module (eCO2 and TVOC), I2C. The board is marked 1.62 V to 1.98 V: check the seller's page or look for a voltage regulator on the board before you give it 3.3 V or 5 V" },
  sgp41: { en: "Sensirion SGP41 air quality sensor module (VOC and NOx), I2C" },
  mq9: { en: "MQ-9 gas sensor module (carbon monoxide and flammable gases); the heater takes about 150 mA at 5 V and needs warming up. Not a safety alarm", pins: { DO: "digital output, low when the gas level is above the trimmer's limit", AO: "analog output, rises with the gas level, up to the supply voltage" } },
  veml7700: { en: "VEML7700 ambient light sensor module, I2C", pins: { "3Vo": "3.3 V output of the module's regulator" } },
  mpu6050: { en: "MPU-6050 accelerometer and gyroscope module, I2C", pins: { AD0: "I2C address select", INT: "interrupt output", XDA: "auxiliary I2C data", XCL: "auxiliary I2C clock" } },
  button: { en: "momentary push button", pins: { 1: "contact 1", 2: "contact 2; joined to contact 1 only while the button is pressed" } },
  pot: { en: "potentiometer", pins: { 1: "end terminal 1", W: "wiper (middle terminal)", 2: "end terminal 2" } },
  slidepot: { en: "slide potentiometer module", pins: { SIG: "analog output, 0 V to the supply voltage" } },
  latch: { en: "latching push button 8.5 x 8.5 mm with two separate changeover switches; stays down until it is pressed again", pins: { COM: "common contact of the switch on the same side", NC: "joined to COM when the button is up", NO: "joined to COM when the button is down" } },
  rocker: { en: "rocker switch module", pins: { SIG: "digital output: high when the switch is ON, low when it is OFF" } },
  keypad: { en: "4x4 matrix keypad", pins: KEYPAD },
  ttp223: { en: "TTP223 capacitive touch button module", pins: { SIG: "digital output, high while touched" } },
  ttp226: { en: "TTP226 capacitive touch module with 8 keys", pins: Object.fromEntries([1, 2, 3, 4, 5, 6, 7, 8].map(i => ["OUT" + i, `output of key ${i}, high while touched with the default jumpers`])) },
  ky022: { en: "KY-022 infrared receiver module (38 kHz). " + NEC, pins: IR },
  irremote: { en: "infrared remote control and its receiver module (38 kHz). " + NEC, pins: IR },
  joystick: { en: "two-axis analog joystick module", pins: { VRX: "analog output, X axis", VRY: "analog output, Y axis", SW: "push switch, joined to GND while pressed" } },
  encoder: { en: "KY-040 rotary encoder module", pins: { CLK: "encoder output A", DT: "encoder output B", SW: "push switch, joined to GND while pressed", "+": "supply voltage input" } },
  servo: { en: "SG90 hobby servo", pins: { SIG: "PWM control input of the servo" } },
  dcmotor: { en: "DC motor", pins: { 1: "motor terminal 1", 2: "motor terminal 2" } },
  l298n: { en: "L298N dual H-bridge motor driver module", pins: { "12V": "motor supply input", "5V": "5 V logic supply; input or output depending on the module's jumper", ENA: "enable or PWM input for OUT1 and OUT2", ENB: "enable or PWM input for OUT3 and OUT4", IN1: "control input for OUT1", IN2: "control input for OUT2", IN3: "control input for OUT3", IN4: "control input for OUT4", OUT1: "motor A output", OUT2: "motor A output", OUT3: "motor B output", OUT4: "motor B output" } },
  relay: { en: "single-channel relay module", pins: { IN: "control input of the relay module", COM: "switch common contact", NO: "switch contact, normally open", NC: "switch contact, normally closed" } },
  nema17: { en: "NEMA 17 bipolar stepper motor 17HS4023, 1.8 degrees per step (200 steps per turn)", pins: NEMA },
  nema17b: { en: "NEMA 17 bipolar stepper motor 17HD3003-22B, 1.8 degrees per step (200 steps per turn), 1.2 A", pins: NEMA },
  a4988: { en: "A4988 stepper motor driver module, at most about 1 A without cooling", pins: { ...STEPPER, MS1: "microstep select", MS2: "microstep select", MS3: "microstep select; MS1 MS2 MS3: low low low = full step, high high high = 1/16", RST: "reset input, active low; normally joined to SLP", SLP: "sleep input, active low; pulled high on the module", VMOT: "motor supply 8 to 35 V; put a 100 uF capacitor close to it", "1A": "motor coil 1", "1B": "motor coil 1", "2A": "motor coil 2", "2B": "motor coil 2", VDD: "logic supply, 3.3 V or 5 V" } },
  drv8825: { en: "DRV8825 stepper motor driver module, at most about 1.5 A without cooling; it makes its logic supply itself", pins: { ...STEPPER, M0: "microstep select", M1: "microstep select", M2: "microstep select; M0 M1 M2: low low low = full step, high high high = 1/32", RST: "reset input, active low; must be high", SLP: "sleep input, active low; must be high", VMOT: "motor supply 8.2 to 45 V; put a 100 uF capacitor close to it", A1: "motor coil A", A2: "motor coil A", B1: "motor coil B", B2: "motor coil B", FLT: "fault output, active low; in the place of VDD, may be joined to 5 V or 3.3 V" } },
  tmc2208: { en: "TMC2208 quiet stepper motor driver module; MS1 and MS2 both low = 1/8 step, both high = 1/16", pins: TMC },
  tmc2209: { en: "TMC2209 quiet stepper motor driver module; MS1 and MS2 both low = 1/8 step, both high = 1/16", pins: TMC },
  pump: { en: "small diaphragm water pump with a DC motor", ask: "supply voltage", pins: { "+": "motor +", "-": "motor -" } },
  pwmmotor: { en: "PWM speed controller for a DC motor, set by hand with a knob, 10 A; the code cannot control it", ask: "supply voltage", pins: PWMOUT },
  magnet: { en: "electromagnet module, about 5 V", pins: { SIG: "control input, high = magnet on" } },
  mist: { en: "ultrasonic mist maker with a USB driver board, 5 V; an own button on the board turns it on and off. To control it from code, switch its 5 V supply with a MOSFET", pins: { "5V": "5 V supply from the USB connector", GND: "ground of the USB connector" } },
  ds3231: { en: "DS3231 real time clock module with a battery and an AT24C32 memory, I2C", pins: { SQW: "square wave or alarm output, optional", "32K": "32.768 kHz output, optional" } },
  nrf24: { en: "nRF24L01+ 2.4 GHz radio module; put a 10 uF capacitor between VCC and GND", pins: NRF },
  nrf24pa: { en: "nRF24L01+ 2.4 GHz radio module with an amplifier and an antenna; takes over 100 mA when it sends, so it needs its own 3.3 V regulator", pins: NRF },
  cc1101: { en: "CC1101 433 MHz radio module with an SMA antenna", pins: CC1101 },
  cc1101hw: { en: "CC1101 433 MHz radio module HW-863 with a spring antenna", pins: CC1101 },
  rfrelay: { en: "433 MHz remote control relay, 12 V, with two remote controls; works without a board and code", pins: { ...SUPPLY2, COM: "switch common contact", NO: "switch contact, normally open", NC: "switch contact, normally closed" } },
  btaudio: { en: "Bluetooth 5.0 audio receiver board with USB-C supply and a headphone jack; needs an amplifier for a loudspeaker", pins: { "5V": "5 V supply", GND: "ground, also of the audio signal", L: "audio output, left", R: "audio output, right" } },
  i2chub: { en: "I2C hub: nine places for GND, VCC, SDA and SCL. All pins with the same printed name are joined inside", pins: { GND: "ground, joined to all other GND pins of the hub", VCC: "supply, joined to all other VCC pins of the hub", SDA: "I2C data, joined to all other SDA pins of the hub", SCL: "I2C clock, joined to all other SCL pins of the hub" } },
  picamera: { en: "Raspberry Pi camera with a CSI ribbon cable; works only with a Raspberry Pi, not with an Arduino or an ESP32", pins: { CSI: "ribbon cable to the camera connector of a Raspberry Pi" } },
  mp1584: { en: "MP1584EN adjustable step-down converter, input 4.5 to 28 V, at most 3 A", ask: "output voltage it is set to", pins: CONVERTER },
  lm2596: { en: "LM2596 adjustable step-down converter, input 4 to 40 V, at most 3 A", ask: "output voltage it is set to", pins: CONVERTER },
  lm2596d: { en: "LM2596 adjustable step-down converter with a voltage display, input 4 to 40 V, at most 3 A", ask: "output voltage it is set to", pins: CONVERTER },
  xl4016: { en: "XL4016 adjustable step-down converter, 200 W, input 8 to 40 V, at most 8 A", ask: "output voltage it is set to", pins: CONVERTER },
  xhm401: { en: "XH-M401 (XL4016) adjustable step-down converter with a knob, input 8 to 40 V, at most 8 A", ask: "output voltage it is set to", pins: CONVERTER },
  buck24: { en: "24 V to 12 V step-down converter, 5 A, with wires", pins: { "IN+": "input +, 24 V (red wire)", GND: "ground of the input and the output (black wires), the same point", "OUT+": "output +, 12 V (yellow wire)" } },
  pwmdimmer: { en: "PWM dimmer module for LED strips, 3 to 24 V, 30 W, set by hand", pins: PWMOUT },
  voltmeter: { en: "small voltage display, two wires: shows the voltage that supplies it, 2.8 to 30 V", pins: { "+": "red wire: supply and measured voltage", "-": "black wire: 0 V" } },
  vameter: { en: "voltage and current display, 0 to 100 V and 10 A. Usual wiring; check the seller's picture, because wire colours vary", pins: { "ohut-pun": "thin red wire: supply of the display +, 4 to 30 V", "ohut-mus": "thin black wire: supply of the display -, joined to the thick black wire inside", "ohut-kel": "thin yellow wire: + of the voltage to measure", "paksu-mus": "thick black wire: to the minus of the supply", "paksu-pun": "thick red wire: from the minus of the load; the measured current goes from here to the thick black wire" } },
  bread400: { en: "breadboard, 400 holes: 30 columns and four supply rails. A pin here is a row of joined holes", pins: { ...board400, ...holes(30) } },
  bread170: { en: "small breadboard, 170 holes: 17 columns. A pin here is a row of joined holes", pins: holes(17) },
  buzzer: { en: "buzzer", ask: "active or passive", pins: { "+": "positive terminal", "-": "negative terminal" } },
  resistor: { en: "resistor", ask: "resistance", pins: TWO_WAY },
  capacitor: { en: "capacitor", ask: "capacitance", pins: { "+": "positive terminal", "-": "negative terminal" } },
  diode: { en: "diode", pins: { A: "anode", K: "cathode (the striped end)" } },
  transistor: { en: "transistor, bipolar or MOSFET depending on its model", ask: "model", pins: { "B/G": "base (bipolar) or gate (MOSFET)", "C/D": "collector (bipolar) or drain (MOSFET)", "E/S": "emitter (bipolar) or source (MOSFET)" } },
  battery: { en: "external power supply or battery", ask: "voltage", pins: { "+": "positive output", "-": "negative output, 0 V" } }
};

// the same boards on an adapter with screw terminals
INFO.nanoterm = { ...INFO.nano, en: INFO.nano.en + " on a screw terminal adapter; the terminals have the names of the board's pins" };
INFO.esp32term = { ...INFO.esp32, en: INFO.esp32.en + ", on a screw terminal adapter; the terminals have the names of the board's pins" };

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

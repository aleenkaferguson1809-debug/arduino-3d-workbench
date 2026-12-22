// Ready-made projects: each has a sketch and, optionally, a circuit the workbench can build for you.
// Socket references: '47a' (breadboard hole), { pin: 'D13' } (UNO socket; { pin: 'GND', n: 1 } for the
// second GND), { rail: 'tn', col: 46 } (the free rail hole nearest column 46).

export const BLANK = `void setup() {
  // runs once when the board starts

}

void loop() {
  // runs over and over again

}
`;
const NO_CODE = `// This circuit needs no code: the LED gets its power
// straight from the 5V pin. Plug in USB and it lights up.
void setup() {
}

void loop() {
}
`;
const gnd = [{ pin: 'GND' }, { rail: 'tn', col: 44 }, 'black'];

export const EXAMPLES = [
  {
    id: 'blink-builtin', title: 'Blink (built-in LED)', desc: 'Flash the UNO’s own “L” LED on pin 13 — no parts needed.',
    build: { wires: [], parts: [] },
    code: `// Blink: flashes the UNO's built-in "L" LED once a second.
void setup() {
  pinMode(LED_BUILTIN, OUTPUT);     // LED_BUILTIN is pin 13
}

void loop() {
  digitalWrite(LED_BUILTIN, HIGH);  // LED on
  delay(1000);                      // wait 1000 ms (one second)
  digitalWrite(LED_BUILTIN, LOW);   // LED off
  delay(1000);
}
`,
  },
  {
    id: 'led-no-code', title: 'Light an LED (no code)', desc: '5V → 220 Ω resistor → LED → GND. Lights as soon as the board has power.',
    build: {
      wires: [[{ pin: '5V' }, { rail: 'tp', col: 46 }, 'red'], gnd, ['41a', { rail: 'tn', col: 40 }, 'black']],
      parts: [
        { type: 'resistor', props: { ohms: 220 }, legs: [{ rail: 'tp', col: 42 }, '42b'] },
        { type: 'led', props: { color: 'red' }, legs: ['42d', '41d'] },
      ],
    },
    code: NO_CODE,
  },
  {
    id: 'blink-led', title: 'Blink an LED', desc: 'An LED and 220 Ω resistor on pin 13, switched on and off by code.',
    build: {
      wires: [gnd, [{ pin: 'D13' }, '47a', 'yellow']],
      parts: [
        { type: 'led', props: { color: 'red' }, legs: ['47c', '46c'] },
        { type: 'resistor', props: { ohms: 220 }, legs: ['46b', { rail: 'tn', col: 46 }] },
      ],
    },
    code: `// Blink an LED on the breadboard.
// Pin 13 -> LED long leg (+). LED short leg (-) -> 220 ohm resistor -> GND.
const int ledPin = 13;

void setup() {
  pinMode(ledPin, OUTPUT);
}

void loop() {
  digitalWrite(ledPin, HIGH);
  delay(500);
  digitalWrite(ledPin, LOW);
  delay(500);
}
`,
  },
  {
    id: 'traffic', title: 'Traffic lights', desc: 'Red, yellow and green LEDs on pins 12, 11 and 10, each with its own resistor.',
    build: {
      wires: [gnd, [{ pin: 'D12' }, '52a', 'red'], [{ pin: 'D11' }, '47a', 'yellow'], [{ pin: 'D10' }, '42a', 'green']],
      parts: [
        { type: 'led', props: { color: 'red' }, legs: ['52c', '51c'] },
        { type: 'resistor', props: { ohms: 220 }, legs: ['51b', { rail: 'tn', col: 51 }] },
        { type: 'led', props: { color: 'yellow' }, legs: ['47c', '46c'] },
        { type: 'resistor', props: { ohms: 220 }, legs: ['46b', { rail: 'tn', col: 46 }] },
        { type: 'led', props: { color: 'green' }, legs: ['42c', '41c'] },
        { type: 'resistor', props: { ohms: 220 }, legs: ['41b', { rail: 'tn', col: 41 }] },
      ],
    },
    code: `// Traffic lights: red, yellow and green LEDs on pins 12, 11 and 10.
const int redPin = 12;
const int yellowPin = 11;
const int greenPin = 10;

void setup() {
  pinMode(redPin, OUTPUT);
  pinMode(yellowPin, OUTPUT);
  pinMode(greenPin, OUTPUT);
}

void loop() {
  light(greenPin, 3000);    // go
  light(yellowPin, 1000);   // get ready to stop
  light(redPin, 3000);      // stop
}

// turn one LED on for a while, then off again
void light(int pin, int ms) {
  digitalWrite(pin, HIGH);
  delay(ms);
  digitalWrite(pin, LOW);
}
`,
  },
  {
    id: 'button-led', title: 'Button lights an LED', desc: 'Hold the button to light the LED. Uses the UNO’s built-in pull-up, so no extra resistor.',
    build: {
      wires: [gnd, [{ pin: 'D13' }, '52a', 'yellow'], [{ pin: 'D2' }, '38a', 'blue'], ['36a', { rail: 'tn', col: 36 }, 'black']],
      parts: [
        { type: 'led', props: { color: 'red' }, legs: ['52c', '51c'] },
        { type: 'resistor', props: { ohms: 220 }, legs: ['51b', { rail: 'tn', col: 51 }] },
        { type: 'button', legs: ['38e', '38f', '36e', '36f'], rot: 0 },
      ],
    },
    code: `// Hold the button to light the LED.
// INPUT_PULLUP keeps pin 2 HIGH. Pressing the button joins it to GND, so it reads LOW.
const int buttonPin = 2;
const int ledPin = 13;

void setup() {
  pinMode(buttonPin, INPUT_PULLUP);
  pinMode(ledPin, OUTPUT);
}

void loop() {
  if (digitalRead(buttonPin) == LOW) {   // pressed
    digitalWrite(ledPin, HIGH);
  } else {
    digitalWrite(ledPin, LOW);
  }
}
`,
  },
  {
    id: 'button-toggle', title: 'Button switches the LED on/off', desc: 'Each press flips the LED and counts presses in the Serial Monitor.',
    buildFrom: 'button-led',
    code: `// Each press switches the LED on or off,
// and prints the number of presses to the Serial Monitor.
const int buttonPin = 2;
const int ledPin = 13;

bool ledOn = false;
int lastState = HIGH;
int presses = 0;

void setup() {
  pinMode(buttonPin, INPUT_PULLUP);
  pinMode(ledPin, OUTPUT);
  Serial.begin(9600);
  Serial.println("Press the button!");
}

void loop() {
  int state = digitalRead(buttonPin);
  if (state == LOW && lastState == HIGH) {   // it has just been pressed
    ledOn = !ledOn;
    digitalWrite(ledPin, ledOn ? HIGH : LOW);
    presses++;
    Serial.print("Presses: ");
    Serial.println(presses);
    delay(50);                               // ignore the contacts bouncing
  }
  lastState = state;
}
`,
  },
  {
    id: 'fade', title: 'Fade an LED (PWM)', desc: 'analogWrite on pin ~9 fades the LED smoothly up and down.',
    build: {
      wires: [gnd, [{ pin: 'D9' }, '47a', 'yellow']],
      parts: [
        { type: 'led', props: { color: 'blue' }, legs: ['47c', '46c'] },
        { type: 'resistor', props: { ohms: 220 }, legs: ['46b', { rail: 'tn', col: 46 }] },
      ],
    },
    code: `// Fade an LED up and down with PWM.
// Only the pins marked ~ (3, 5, 6, 9, 10, 11) can do this.
const int ledPin = 9;
int brightness = 0;
int step = 5;

void setup() {
  pinMode(ledPin, OUTPUT);
}

void loop() {
  analogWrite(ledPin, brightness);   // 0 = off, 255 = full
  brightness = brightness + step;
  if (brightness <= 0 || brightness >= 255) {
    step = -step;                    // turn round at either end
  }
  delay(30);
}
`,
  },
  {
    id: 'rgb', title: 'RGB LED colours', desc: 'Mix colours on pins ~6, ~5 and ~3. The RGB LED’s longest leg goes to GND.',
    build: {
      wires: [gnd, [{ rail: 'tn', col: 59 }, { rail: 'bn', col: 59 }, 'black'],
        [{ pin: 'D6' }, '36a', 'red'], [{ pin: 'D5' }, '34a', 'green'], [{ pin: 'D3' }, '33a', 'blue'], ['35j', { rail: 'bn', col: 35 }, 'black']],
      parts: [
        { type: 'resistor', props: { ohms: 220 }, legs: ['36e', '36f'] },
        { type: 'resistor', props: { ohms: 220 }, legs: ['34e', '34f'] },
        { type: 'resistor', props: { ohms: 220 }, legs: ['33e', '33f'] },
        { type: 'rgb', legs: ['36h', '35h', '34h', '33h'], rot: 0 },
      ],
    },
    code: `// Mix colours with an RGB LED (common cathode:
// the longest leg goes to GND, the others are red, green and blue).
const int redPin = 6;
const int greenPin = 5;
const int bluePin = 3;

void setup() {
  pinMode(redPin, OUTPUT);
  pinMode(greenPin, OUTPUT);
  pinMode(bluePin, OUTPUT);
}

void loop() {
  setColor(255, 0, 0);     // red
  delay(1000);
  setColor(0, 255, 0);     // green
  delay(1000);
  setColor(0, 0, 255);     // blue
  delay(1000);
  setColor(255, 120, 0);   // orange
  delay(1000);
  setColor(120, 0, 255);   // purple
  delay(1000);
  for (int i = 0; i < 256; i++) {   // fade from red to green
    setColor(255 - i, i, 0);
    delay(8);
  }
}

void setColor(int r, int g, int b) {
  analogWrite(redPin, r);
  analogWrite(greenPin, g);
  analogWrite(bluePin, b);
}
`,
  },
  {
    id: 'power', title: 'Power the breadboard', desc: 'Red wire 5V → + rail, black wire GND → − rail: power for everything you add.',
    build: { wires: [[{ pin: '5V' }, { rail: 'tp', col: 46 }, 'red'], gnd], parts: [] },
    code: `// Powering the breadboard needs no code.
// 5V -> + rail (red line), GND -> - rail (blue line).
void setup() {
}

void loop() {
}
`,
  },
];
export const exampleById = id => EXAMPLES.find(e => e.id === id);
export const buildOf = ex => (ex.buildFrom ? exampleById(ex.buildFrom).build : ex.build);

// ELEGOO UNO R3 — parametric 3D model for three.js. 1 unit = 1 mm.
//
// Board frame (used everywhere in this file):
//   X runs along the board from the USB end (0) to the far end (68.58)
//   Y runs across the board from the power/analog edge (0) to the digital edge (53.34)
//   Z points up from the underside of the PCB (0); the PCB top is at Z = 1.6
//
// Outline, mounting holes, header pins, USB/DC jack, ICSP headers, DIP socket, 16U2,
// LEDs, regulator and capacitors follow the open Arduino UNO R3 reference layout
// (CC BY-SA), which the Elegoo board copies. Small passives, crystal, op-amp, fuse and
// diode were placed from close-up photos of the Elegoo kit board (about ±0.5 mm).
//
// buildUno({ color: 'blue' | 'black', font }) returns { root, parts, leds, setColor, setPower, tick }.

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const BOARD = { length: 68.58, width: 53.34, thick: 1.6 };
export const HOLE_D = 3.2;
export const HOLES = [[13.97, 2.54], [15.24, 50.8], [66.04, 7.62], [66.04, 35.56]];
export const MASK = { blue: '#123380', black: '#131417' };

const P = 2.54;
const T = 1.6;

export const HEADERS = [
  { key: 'hdrDigHi', name: 'Digital header · SCL to D8', x0: 18.796, y: 50.8, pins: [
    ['SCL', 'i2c', 'I²C clock — the same signal as A5'],
    ['SDA', 'i2c', 'I²C data — the same signal as A4'],
    ['AREF', 'ref', 'Optional reference voltage for analogRead()'],
    ['GND', 'gnd', 'Ground'],
    ['D13', 'dig', 'Digital I/O · SPI SCK · drives the built-in “L” LED'],
    ['D12', 'dig', 'Digital I/O · SPI MISO'],
    ['~D11', 'pwm', 'Digital I/O · PWM output · SPI MOSI'],
    ['~D10', 'pwm', 'Digital I/O · PWM output · SPI SS'],
    ['~D9', 'pwm', 'Digital I/O · PWM output'],
    ['D8', 'dig', 'Digital I/O'] ] },
  { key: 'hdrDigLo', name: 'Digital header · D7 to D0', x0: 45.72, y: 50.8, pins: [
    ['D7', 'dig', 'Digital I/O'],
    ['~D6', 'pwm', 'Digital I/O · PWM output'],
    ['~D5', 'pwm', 'Digital I/O · PWM output'],
    ['D4', 'dig', 'Digital I/O'],
    ['~D3', 'pwm', 'Digital I/O · PWM output · interrupt 1'],
    ['D2', 'dig', 'Digital I/O · interrupt 0'],
    ['D1 TX', 'ser', 'Serial transmit — shared with the USB link, keep it free while uploading'],
    ['D0 RX', 'ser', 'Serial receive — shared with the USB link, keep it free while uploading'] ] },
  { key: 'hdrPow', name: 'Power header', x0: 27.94, y: 2.54, pins: [
    ['NC', 'nc', 'Not connected (reserved)'],
    ['IOREF', 'pwr', 'Tells shields the board runs at 5 V logic'],
    ['RESET', 'ref', 'Pull LOW to reset the microcontroller'],
    ['3.3V', 'pwr', '3.3 V output from the on-board regulator, 50 mA max'],
    ['5V', 'pwr', 'Regulated 5 V output'],
    ['GND', 'gnd', 'Ground'],
    ['GND', 'gnd', 'Ground'],
    ['VIN', 'pwr', 'Raw input: the DC-jack voltage minus the diode drop, or feed 7–12 V in here'] ] },
  { key: 'hdrAna', name: 'Analog header', x0: 50.8, y: 2.54, pins: [
    ['A0', 'ana', 'Analog input, 10-bit · also digital pin 14'],
    ['A1', 'ana', 'Analog input, 10-bit · also digital pin 15'],
    ['A2', 'ana', 'Analog input, 10-bit · also digital pin 16'],
    ['A3', 'ana', 'Analog input, 10-bit · also digital pin 17'],
    ['A4', 'ana', 'Analog input · I²C SDA · digital pin 18'],
    ['A5', 'ana', 'Analog input · I²C SCL · digital pin 19'] ] },
];
export const PINS = HEADERS.flatMap(h => h.pins.map((p, i) => ({
  header: h.key, name: p[0], kind: p[1], info: p[2], x: +(h.x0 + i * P).toFixed(3), y: h.y,
})));

// ICSP header of the ATmega328P, pin 1 top-left (standard AVR 6-pin order)
export const ICSP = [
  { n: 1, name: 'MISO', x: 63.63, y: 30.48 }, { n: 2, name: '5V', x: 66.17, y: 30.48 },
  { n: 3, name: 'SCK', x: 63.63, y: 27.94 }, { n: 4, name: 'MOSI', x: 66.17, y: 27.94 },
  { n: 5, name: 'RESET', x: 63.63, y: 25.4 }, { n: 6, name: 'GND', x: 66.17, y: 25.4 },
];
const ICSP2 = [15.75, 18.29, 20.83].flatMap(x => [44.96, 47.5].map(y => [x, y]));
const JP2 = [18.92, 21.46].flatMap(x => [39.37, 41.91].map(y => [x, y]));
const DIP = { x: 46.355, y: 16.51 };                       // centre of the 28-pin socket
const DIP_PINS = [...Array(14)].map((_, i) => 29.845 + i * P);
const USB = { y: 38.1, x0: -6.3, x1: 9.4, w: 12.0, h: 10.9 };
const JACK = { y: 7.81, x0: -1.7, x1: 11.5 };
export const LEDS = {
  ledL: { x: 27.82, y: 41.29, label: 'L', color: 0xffa21f },
  ledTX: { x: 27.78, y: 36.62, label: 'TX', color: 0xffa21f },
  ledRX: { x: 27.78, y: 34.33, label: 'RX', color: 0xffa21f },
  ledOn: { x: 58.6, y: 36.2, label: 'ON', color: 0x35e06a },
};
const CAPS = [[18.42, 9.15], [25.52, 9.15]];
// [type, x, y, rotated 90°]  R6 = 0603 resistor, C6/C8 = 0603/0805 capacitor, RN = 4× resistor array
const PASSIVES = [
  ['C8', 13.0, 48.0, 0], ['C8', 13.0, 45.0, 0],
  ['R6', 12.3, 39.6, 0], ['R6', 14.3, 39.6, 0], ['RN', 14.1, 36.4, 1],
  ['C6', 12.3, 33.6, 0], ['C6', 14.3, 33.6, 0],
  ['R6', 12.3, 30.1, 0], ['C6', 15.4, 29.9, 0], ['R6', 19.0, 30.0, 0], ['C6', 22.6, 29.9, 0],
  ['C6', 24.0, 33.0, 1],
  ['R6', 27.8, 39.7, 0], ['R6', 27.8, 38.3, 0], ['R6', 27.8, 32.1, 0], ['C6', 27.8, 30.6, 0],
  ['RN', 28.6, 27.4, 0],
  ['C6', 18.3, 16.9, 1], ['R6', 21.6, 17.2, 0], ['R6', 21.6, 15.4, 0], ['C6', 26.4, 16.4, 1],
  ['RN', 58.6, 33.5, 1], ['C8', 59.7, 29.0, 1], ['C8', 59.7, 26.3, 1],
  ['R6', 41.1, 22.8, 0], ['R6', 43.6, 10.5, 0],
];

// ---------- small geometry helpers (all in the board frame) ----------
const ni = g => (g.index ? g.toNonIndexed() : g);
const merge = list => mergeGeometries(list.map(ni), false);
function boxG(w, d, h, x, y, z0, rz = 0) {
  const g = new THREE.BoxGeometry(w, d, h);
  if (rz) g.rotateZ(rz);
  return g.translate(x, y, z0 + h / 2);
}
function cylZ(r1, r2, h, x, y, z0, seg = 32) {
  const g = new THREE.CylinderGeometry(r1, r2, h, seg);
  g.rotateX(Math.PI / 2);                          // cylinder axis -> +Z (radius r1 on top)
  return g.translate(x, y, z0 + h / 2);
}
function cylX(r, len, x0, y, z, seg = 24) {
  const g = new THREE.CylinderGeometry(r, r, len, seg);
  g.rotateZ(-Math.PI / 2);                         // cylinder axis -> +X
  return g.translate(x0 + len / 2, y, z);
}
// Extrude a profile drawn in (Y, Z) along +X from x0 for `len` mm.
const toBoard = new THREE.Matrix4().set(0, 0, 1, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1);
function extrudeYZ(shape, len, x0, opts = {}) {
  const g = new THREE.ExtrudeGeometry(shape, { depth: len, bevelEnabled: false, curveSegments: 28, ...opts });
  g.applyMatrix4(toBoard);
  return g.translate(x0, 0, 0);
}
function rectPath(y0, z0, y1, z1, path = new THREE.Shape()) {
  path.moveTo(y0, z0); path.lineTo(y1, z0); path.lineTo(y1, z1); path.lineTo(y0, z1); path.closePath();
  return path;
}
function stadium(len, wid) {                        // rounded-end rectangle centred on the origin
  const r = wid / 2, a = len / 2 - r, s = new THREE.Shape();
  s.moveTo(-a, -r); s.lineTo(a, -r); s.absarc(a, 0, r, -Math.PI / 2, Math.PI / 2, false);
  s.lineTo(-a, r); s.absarc(-a, 0, r, Math.PI / 2, Math.PI * 1.5, false);
  return s;
}

export function boardShape() {
  const s = new THREE.Shape();
  s.moveTo(1, 0); s.lineTo(65.04, 0); s.absarc(65.04, 1, 1, -Math.PI / 2, 0, false);
  s.lineTo(66.04, 2.54); s.lineTo(68.58, 5.08); s.lineTo(68.58, 37.846); s.lineTo(66.04, 40.386);
  s.lineTo(66.04, 51.816); s.lineTo(64.516, 53.34); s.lineTo(1, 53.34);
  s.absarc(1, 52.34, 1, Math.PI / 2, Math.PI, false); s.lineTo(0, 1);
  s.absarc(1, 1, 1, Math.PI, Math.PI * 1.5, false);
  for (const [x, y] of HOLES) { const h = new THREE.Path(); h.absarc(x, y, HOLE_D / 2, 0, Math.PI * 2, true); s.holes.push(h); }
  return s;
}

// ---------- canvas textures ----------
function canvasTex(wmm, hmm, ppm, draw, aniso) {
  const c = document.createElement('canvas');
  c.width = Math.max(8, Math.round(wmm * ppm)); c.height = Math.max(8, Math.round(hmm * ppm));
  const g = c.getContext('2d');
  draw(g, c.width / wmm, c.width, c.height);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = aniso;
  return t;
}
function markTex(wmm, hmm, bg, lines, ink, font, aniso, extra) {
  return canvasTex(wmm, hmm, 48, (g, s, W, H) => {
    g.clearRect(0, 0, W, H);                              // transparent: only the printing shows
    if (extra) extra(g, s, W, H);
    g.fillStyle = ink; g.textAlign = 'center'; g.textBaseline = 'middle';
    lines.forEach(([txt, y, size, weight = 600]) => {
      g.font = `${weight} ${size * s}px ${font}`;
      g.fillText(txt, W / 2, y * s);
    });
  }, aniso);
}

function drawPcb(side, mask, font, S) {
  const L = BOARD.length, Wd = BOARD.width;
  const c = document.createElement('canvas');
  c.width = Math.round(L * S); c.height = Math.round(Wd * S);
  const g = c.getContext('2d');
  const X = x => x * S, Y = y => (Wd - y) * S;
  g.fillStyle = mask; g.fillRect(0, 0, c.width, c.height);
  // fine solder-mask texture
  const n = document.createElement('canvas'); n.width = n.height = 96;
  const ng = n.getContext('2d'), id = ng.createImageData(96, 96);
  for (let i = 0; i < id.data.length; i += 4) { const v = Math.random() * 255; id.data[i] = id.data[i + 1] = id.data[i + 2] = v; id.data[i + 3] = 10; }
  ng.putImageData(id, 0, 0);
  g.fillStyle = g.createPattern(n, 'repeat'); g.fillRect(0, 0, c.width, c.height);

  const tin = '#c9ccd1', hole = '#0b0c0e', silk = '#f3f5f7';
  const pad = (x, y, r, sq) => {
    g.fillStyle = tin;
    if (sq) g.fillRect(X(x) - r * S, Y(y) - r * S, 2 * r * S, 2 * r * S);
    else { g.beginPath(); g.arc(X(x), Y(y), r * S, 0, Math.PI * 2); g.fill(); }
  };
  const drill = (x, y, r) => { g.fillStyle = hole; g.beginPath(); g.arc(X(x), Y(y), r * S, 0, Math.PI * 2); g.fill(); };
  const rect = (x0, y0, x1, y1, col) => { g.fillStyle = col; g.fillRect(X(Math.min(x0, x1)), Y(Math.max(y0, y1)), Math.abs(x1 - x0) * S, Math.abs(y1 - y0) * S); };

  // plated, unpopulated JP2 pads show on both sides
  for (const [x, y] of JP2) { pad(x, y, 0.85, false); drill(x, y, 0.45); }

  if (side === 'bottom') {
    // solder pads under every through-hole lead
    for (const p of PINS) pad(p.x, p.y, 0.86, p.name === 'D0 RX' || p.name === 'NC');
    for (const p of ICSP) pad(p.x, p.y, 0.86, p.n === 1);
    for (const [x, y] of ICSP2) pad(x, y, 0.86, false);
    for (const x of DIP_PINS) for (const y of [DIP.y - 3.81, DIP.y + 3.81]) pad(x, y, 0.8, x === DIP_PINS[13] && y > DIP.y);
    for (const [x, y] of [[6.3, 36.85], [6.3, 39.35], [8.3, 36.85], [8.3, 39.35]]) pad(x, y, 0.75, false);
    for (const y of [31.65, 44.55]) rect(-0.4 + 0.1, y - 1.25, 1.9, y + 1.25, tin);
    rect(10.7, JACK.y - 1.6, 11.9, JACK.y + 1.6, tin);
    rect(4.6, JACK.y - 1.6, 5.8, JACK.y + 1.6, tin);
    rect(7.2, 12.15, 9.2, 13.35, tin);
    return c;
  }

  // ---- top side: exposed SMD pads (peek out around parts) ----
  for (const [t, x, y, r] of PASSIVES) {
    const len = t === 'C8' ? 2.0 : t === 'RN' ? 3.2 : 1.6, wid = t === 'C8' ? 1.25 : t === 'RN' ? 1.6 : 0.8;
    const a = r ? [wid, len] : [len, wid];
    if (t === 'RN') {
      for (let k = 0; k < 4; k++) {
        const o = -1.2 + k * 0.8;
        if (r) { rect(x - 1.05, y + o - 0.22, x - 0.55, y + o + 0.22, tin); rect(x + 0.55, y + o - 0.22, x + 1.05, y + o + 0.22, tin); }
        else { rect(x + o - 0.22, y - 1.05, x + o + 0.22, y - 0.55, tin); rect(x + o - 0.22, y + 0.55, x + o + 0.22, y + 1.05, tin); }
      }
    } else if (r) { rect(x - a[0] / 2 - 0.05, y - a[1] / 2 - 0.25, x + a[0] / 2 + 0.05, y - a[1] / 2 + 0.25, tin); rect(x - a[0] / 2 - 0.05, y + a[1] / 2 - 0.25, x + a[0] / 2 + 0.05, y + a[1] / 2 + 0.25, tin); }
    else { rect(x - a[0] / 2 - 0.25, y - a[1] / 2 - 0.05, x - a[0] / 2 + 0.25, y + a[1] / 2 + 0.05, tin); rect(x + a[0] / 2 - 0.25, y - a[1] / 2 - 0.05, x + a[0] / 2 + 0.25, y + a[1] / 2 + 0.05, tin); }
  }
  for (const k in LEDS) { const l = LEDS[k]; rect(l.x - 1.35, l.y - 0.75, l.x - 0.65, l.y + 0.75, tin); rect(l.x + 0.65, l.y - 0.75, l.x + 1.35, l.y + 0.75, tin); }
  for (const [x, y] of CAPS) { rect(x - 0.7, y - 4.3, x + 0.7, y - 2.9, tin); rect(x - 0.7, y + 2.9, x + 0.7, y + 4.3, tin); }
  rect(18.8 - 6.3, 26.6 - 1.0, 18.8 - 4.7, 26.6 + 1.0, tin); rect(18.8 + 4.7, 26.6 - 1.0, 18.8 + 6.3, 26.6 + 1.0, tin);
  rect(19.0, 2.4, 20.0, 4.0, tin); rect(23.2, 2.4, 24.2, 4.0, tin);

  // ---- silkscreen ----
  g.fillStyle = silk; g.strokeStyle = silk; g.lineCap = 'round'; g.lineJoin = 'round';
  const fnt = (h, w = 600) => `${w} ${h * S / 0.72}px ${font}`;
  const txt = (s, x, y, h, { rot = 0, align = 'center', w = 600 } = {}) => {
    g.save(); g.translate(X(x), Y(y)); g.rotate(rot); g.font = fnt(h, w);
    g.textAlign = align; g.textBaseline = 'middle'; g.fillText(s, 0, 0); g.restore();
  };
  const ln = (pts, w = 0.18) => { g.lineWidth = w * S; g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(X(x), Y(y)) : g.moveTo(X(x), Y(y)))); g.stroke(); };
  const box = (x0, y0, x1, y1, w) => ln([[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]], w);
  const up = -Math.PI / 2;                       // text reading bottom-to-top

  // digital pin labels (SCL/SDA sit too close to the ICSP2 header, as on the real board)
  const dl = ['AREF', 'GND', '13', '12', '~11', '~10', '~9', '8'];
  dl.forEach((s, i) => txt(s, 23.876 + i * P, 48.55, 1.0, { rot: up, align: 'right' }));
  ['7', '~6', '~5', '4', '~3', '2', 'TX→1', 'RX←0'].forEach((s, i) => txt(s, 45.72 + i * P, 48.55, 1.0, { rot: up, align: 'right' }));
  txt('DIGITAL (PWM~)', 52.4, 43.35, 1.05, { w: 600 });
  ln([[30.1, 42.2], [64.2, 42.2]], 0.2);
  // power + analog labels
  ['IOREF', 'RESET', '3.3V', '5V', 'GND', 'GND', 'Vin'].forEach((s, i) => txt(s, 30.48 + i * P, 4.4, 1.0, { rot: up, align: 'left' }));
  ['A0', 'A1', 'A2', 'A3', 'A4', 'A5'].forEach((s, i) => txt(s, 50.8 + i * P, 4.4, 1.0, { rot: up, align: 'left' }));
  txt('POWER', 35.3, 8.35, 1.05, { align: 'left' }); ln([[35.1, 9.55], [47.0, 9.55]], 0.2);
  txt('ANALOG IN', 50.5, 8.35, 1.05, { align: 'left' }); ln([[50.4, 9.55], [64.5, 9.55]], 0.2);
  // board name (the brand logo is intentionally not reproduced)
  txt('UNO R3', 43.6, 35.6, 3.3, { w: 700 });
  // LEDs, ICSP, reset
  for (const k in LEDS) { const l = LEDS[k]; box(l.x - 1.55, l.y - 0.95, l.x + 1.55, l.y + 0.95, 0.15); }
  txt('L', 25.4, 41.29, 1.05); txt('TX', 24.7, 36.62, 1.05); txt('RX', 24.7, 34.33, 1.05); txt('ON', 61.9, 36.2, 1.05);
  box(62.2, 24.0, 67.6, 31.9, 0.16); txt('ICSP', 64.9, 22.9, 0.95); txt('1', 61.6, 30.9, 0.9);
  box(14.3, 43.5, 22.3, 48.95, 0.16);
  box(17.6, 38.1, 22.8, 43.2, 0.14); txt('JP2', 23.85, 40.6, 0.75, { rot: up });
  box(2.6, 46.1, 9.6, 53.0, 0.16); txt('RESET', 6.1, 45.35, 0.9);
  // DIP-28 outline with the notch at the pin-1 end
  g.lineWidth = 0.18 * S; g.beginPath();
  g.moveTo(X(64.55), Y(17.3)); g.lineTo(X(64.55), Y(21.85)); g.lineTo(X(28.15), Y(21.85)); g.lineTo(X(28.15), Y(11.17));
  g.lineTo(X(64.55), Y(11.17)); g.lineTo(X(64.55), Y(15.72)); g.arc(X(64.55), Y(16.51), 0.79 * S, Math.PI / 2, Math.PI * 1.5, false);
  g.stroke();
  // crystal, diode, caps, regulator outlines
  g.beginPath(); g.ellipse(X(18.8), Y(26.6), 6.2 * S, 2.75 * S, 0, 0, Math.PI * 2); g.stroke();
  ln([[19.0, 4.7], [18.4, 4.7], [18.4, 1.7], [19.0, 1.7]], 0.16); ln([[24.2, 4.7], [24.8, 4.7], [24.8, 1.7], [24.2, 1.7]], 0.16);
  ln([[24.25, 1.95], [24.25, 4.45]], 0.35);
  for (const [x, y] of CAPS) ln([[x - 3.45, y + 2.4], [x - 3.45, y - 3.45], [x + 3.45, y - 3.45], [x + 3.45, y + 2.4], [x + 2.4, y + 3.45], [x - 2.4, y + 3.45], [x - 3.45, y + 2.4]], 0.15);
  for (const [x, y] of CAPS) txt('+', x - 2.75, y + 3.35, 0.9);
  box(3.6, 13.8, 11.6, 21.0, 0.15);
  txt('F1', 4.6, 23.95, 0.8);
  return c;
}

function headerSideTex(n, aniso) {
  return canvasTex(n * P, 8.5, 12, (g, s, W, H) => {
    g.fillStyle = '#17171a'; g.fillRect(0, 0, W, H);
    g.fillStyle = '#0c0c0d';
    for (let i = 1; i < n; i++) g.fillRect(i * P * s - 0.06 * s, 0, 0.12 * s, H);
    g.fillStyle = 'rgba(255,255,255,0.035)'; g.fillRect(0, 0, W, 0.35 * s);
  }, aniso);
}

function socketTopTex(n, aniso) {
  return canvasTex(n * P, P, 26, (g, s, W, H) => {
    g.fillStyle = '#141416'; g.fillRect(0, 0, W, H);
    for (let i = 0; i < n; i++) {
      const cx = (i + 0.5) * P * s, cy = H / 2;
      const o = 0.82 * s, m = 0.5 * s;
      const grd = g.createLinearGradient(cx - o, cy - o, cx + o, cy + o);
      grd.addColorStop(0, '#2b2b2e'); grd.addColorStop(1, '#0f0f10');
      g.fillStyle = grd; g.fillRect(cx - o, cy - o, 2 * o, 2 * o);
      g.fillStyle = '#030303'; g.fillRect(cx - m, cy - m, 2 * m, 2 * m);
      g.fillStyle = '#7d6531'; g.fillRect(cx - m * 0.8, cy + m * 0.35, m * 1.6, m * 0.35);
    }
  }, aniso);
}

// ---------- the model ----------
export function buildUno(opt = {}) {
  const font = opt.font || '"IBM Plex Sans Condensed", "Arial Narrow", Arial, sans-serif';
  const S = opt.texScale || 30;
  const aniso = opt.anisotropy || 4;
  let color = opt.color === 'black' ? 'black' : 'blue';

  const std = (c, r, m = 0, extra = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m, ...extra });
  const M = {
    edge: std(0xb3ae92, 0.85),
    plastic: std(0x17171a, 0.55),
    matte: std(0x111113, 0.8),
    epoxy: std(0x1c1c1f, 0.62),
    tin: std(0xb4b8be, 0.36, 1),
    steel: std(0x9ea3ab, 0.42, 1),
    steelDark: std(0x6f7379, 0.45, 1),
    gold: std(0xdcb25c, 0.22, 1),
    alu: std(0xd9dce0, 0.28, 0.9),
    ivory: std(0xf0ece2, 0.55),
    red: std(0xc8262d, 0.42),
    ceramic: std(0xb79e6c, 0.6),
    resistor: std(0x151515, 0.5),
    fuse: std(0x2b2723, 0.55),
    fuseEnd: std(0xcfb466, 0.3, 1),
    resonator: std(0xd3d0c6, 0.45),
    cavity: std(0x070708, 0.95),
  };

  const root = new THREE.Group(); root.name = 'ELEGOO_UNO_R3';
  const parts = {};
  const part = key => {
    if (!parts[key]) { const g = new THREE.Group(); g.name = key; g.userData.part = key; parts[key] = g; root.add(g); }
    return parts[key];
  };
  const mesh = (key, geo, mat, name) => {
    const m = new THREE.Mesh(geo, mat); m.castShadow = true; m.receiveShadow = true;
    if (name) m.name = name; part(key).add(m); return m;
  };
  const plane = (key, w, d, tex, x, y, z, base = M.epoxy, rz = 0) => {
    const mat = new THREE.MeshStandardMaterial({ map: tex, transparent: true, depthWrite: false, roughness: 0.7, metalness: 0, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    const g = new THREE.PlaneGeometry(w, d); if (rz) g.rotateZ(rz);
    const m = mesh(key, g.translate(x, y, z), mat); m.castShadow = false; m.userData.decal = true; return m;
  };

  // ---- PCB: top, bottom and edge as separate single-material meshes ----
  const shape = boardShape();
  const topTex = new THREE.CanvasTexture(drawPcb('top', MASK[color], font, S));
  const botTex = new THREE.CanvasTexture(drawPcb('bottom', MASK[color], font, S));
  for (const t of [topTex, botTex]) {
    t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = aniso;
  }
  const maskMat = map => new THREE.MeshPhysicalMaterial({ map, roughness: 0.6, metalness: 0, clearcoat: 0.3, clearcoatRoughness: 0.4, envMapIntensity: 0.45 });
  const unitUV = g => { const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / BOARD.length, uv.getY(i) / BOARD.width); return g; };
  const topGeo = unitUV(new THREE.ShapeGeometry(shape, 40)).translate(0, 0, T);
  const botGeo = unitUV(new THREE.ShapeGeometry(shape, 40));
  const idx = botGeo.index.array; for (let i = 0; i < idx.length; i += 3) { const a = idx[i + 1]; idx[i + 1] = idx[i + 2]; idx[i + 2] = a; }
  botGeo.computeVertexNormals();
  const ext = new THREE.ExtrudeGeometry(shape, { depth: T, bevelEnabled: false, curveSegments: 40 });
  const sideGrp = ext.groups[1];
  const sideGeo = new THREE.BufferGeometry();
  for (const a of ['position', 'normal', 'uv']) {
    const src = ext.attributes[a];
    sideGeo.setAttribute(a, new THREE.BufferAttribute(src.array.slice(sideGrp.start * src.itemSize, (sideGrp.start + sideGrp.count) * src.itemSize), src.itemSize));
  }
  ext.dispose();
  const pcbTop = mesh('pcb', topGeo, maskMat(topTex), 'pcb_top'); pcbTop.castShadow = false;
  const pcbBot = mesh('pcb', botGeo, maskMat(botTex), 'pcb_bottom'); pcbBot.castShadow = false;
  mesh('pcb', sideGeo, M.edge, 'pcb_edge');
  part('holes');

  // ---- female headers ----
  const tails = [], fillets = [];
  const tail = (x, y, w = 0.64, d = 0.64) => { tails.push(boxG(w, d, 1.75, x, y, -2.3)); fillets.push(cylZ(0.92, 0.36, 0.62, x, y, -0.62, 20)); };
  for (const h of HEADERS) {
    const n = h.pins.length, cx = h.x0 + (n - 1) * P / 2;
    const side = M.plastic.clone(); side.map = headerSideTex(n, aniso); side.color.set(0xffffff);
    mesh(h.key, boxG(n * P - 0.04, 2.5, 8.5, cx, h.y, T), side, 'header_body');
    const top = M.plastic.clone(); top.map = socketTopTex(n, aniso); top.color.set(0xffffff);
    const tp = mesh(h.key, new THREE.PlaneGeometry(n * P - 0.04, 2.5).translate(cx, h.y, T + 8.5 + 0.015), top, 'socket_tops');
    tp.castShadow = false; tp.userData.decal = true;
    h.pins.forEach((_, i) => tail(h.x0 + i * P, h.y));
  }

  // ---- male 2x3 headers (ICSP for the 328P, ICSP2 for the 16U2) ----
  const oct = (() => { const s = new THREE.Shape(), a = 1.24, c = 0.36; s.moveTo(-a + c, -a); s.lineTo(a - c, -a); s.lineTo(a, -a + c); s.lineTo(a, a - c); s.lineTo(a - c, a); s.lineTo(-a + c, a); s.lineTo(-a, a - c); s.lineTo(-a, -a + c); s.closePath(); return s; })();
  const maleHeader = (key, pts) => {
    const bodies = [], pins = [];
    for (const [x, y] of pts) {
      bodies.push(new THREE.ExtrudeGeometry(oct, { depth: 2.5, bevelEnabled: false }).translate(x, y, T));
      pins.push(boxG(0.64, 0.64, 5.4, x, y, T + 2.5), new THREE.ConeGeometry(0.45, 0.5, 4).rotateX(Math.PI / 2).rotateZ(Math.PI / 4).translate(x, y, T + 2.5 + 5.4 + 0.25));
      tail(x, y);
    }
    mesh(key, merge(bodies), M.plastic, 'header_body');
    mesh(key, merge(pins), M.gold, 'pins');
  };
  maleHeader('icsp', ICSP.map(p => [p.x, p.y]));
  maleHeader('icsp2', ICSP2);

  // ---- ATmega328P in its DIP-28 socket ----
  {
    const zs = T + 2.9;                                         // socket top
    const rails = [
      boxG(35.6, 2.4, 2.9, DIP.x, DIP.y - 3.81, T), boxG(35.6, 2.4, 2.9, DIP.x, DIP.y + 3.81, T),
      boxG(1.4, 5.2, 2.9, DIP.x - 17.1, DIP.y, T), boxG(1.4, 5.2, 2.9, DIP.x + 17.1, DIP.y, T),
      boxG(1.0, 5.2, 1.4, DIP.x - 5.9, DIP.y, T), boxG(1.0, 5.2, 1.4, DIP.x + 5.9, DIP.y, T),
    ];
    mesh('socket', merge(rails), M.matte, 'socket');
    const contacts = [], legs = [];
    for (const x of DIP_PINS) for (const sy of [-1, 1]) {
      const y = DIP.y + sy * 3.81;
      contacts.push(boxG(1.15, 1.5, 0.08, x, y, zs - 0.06));
      legs.push(boxG(1.25, 0.62, 0.26, x, DIP.y + sy * 3.64, zs + 1.05));   // shoulder out of the body
      legs.push(boxG(1.1, 0.26, 1.18, x, y, zs - 0.05));                     // down into the socket
      tail(x, y, 0.5, 0.3);
    }
    mesh('socket', merge(contacts), M.tin, 'socket_contacts');
    const chip = new THREE.Shape();
    chip.moveTo(-17.4, -3.5); chip.lineTo(17.4, -3.5); chip.lineTo(17.4, -0.95);
    chip.absarc(17.4, 0, 0.95, -Math.PI / 2, Math.PI / 2, true); chip.lineTo(17.4, 3.5); chip.lineTo(-17.4, 3.5); chip.closePath();
    const zc = zs + 0.32, hc = 3.25;
    mesh('mcu', new THREE.ExtrudeGeometry(chip, { depth: hc - 0.3, bevelEnabled: true, bevelThickness: 0.15, bevelSize: 0.15, bevelSegments: 2, curveSegments: 20 }).translate(DIP.x, DIP.y, zc + 0.15), M.epoxy, 'atmega328p');
    mesh('mcu', merge(legs), M.tin, 'leads');
    const tex = markTex(34.0, 6.6, '#1d1d20', [['ATMEGA328P-PU', 2.85, 1.25, 600], ['2347', 4.75, 0.95, 500]], '#a6a7aa', font, aniso, (g, s, W, H) => {
      const dimple = (x, r, a) => { const gr = g.createRadialGradient(x * s, H / 2, 0, x * s, H / 2, r * s); gr.addColorStop(0, `rgba(255,255,255,${a})`); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.beginPath(); g.arc(x * s, H / 2, r * s, 0, 7); g.fill(); g.strokeStyle = 'rgba(0,0,0,.5)'; g.lineWidth = 0.08 * s; g.stroke(); };
      dimple(4.3, 1.0, 0.05); dimple(29.6, 1.0, 0.05);
    });
    plane('mcu', 34.0, 6.6, tex, DIP.x - 0.25, DIP.y, zc + hc + 0.012, M.epoxy, Math.PI);
  }

  // ---- ATmega16U2 (QFN-32) ----
  {
    const x = 19.94, y = 34.67;
    mesh('usbchip', boxG(5, 5, 0.9, x, y, T), M.epoxy, 'atmega16u2');
    const pads = [];
    for (let k = 0; k < 8; k++) {
      const o = -1.75 + k * 0.5;
      pads.push(boxG(0.25, 0.08, 0.22, x + o, y - 2.52, T), boxG(0.25, 0.08, 0.22, x + o, y + 2.52, T), boxG(0.08, 0.25, 0.22, x - 2.52, y + o, T), boxG(0.08, 0.25, 0.22, x + 2.52, y + o, T));
    }
    mesh('usbchip', merge(pads), M.tin, 'pads');
    plane('usbchip', 4.9, 4.9, markTex(4.9, 4.9, '#1d1d20', [['ATMEGA', 1.9, 0.62], ['16U2-MU', 2.75, 0.62], ['2338', 3.6, 0.5, 500]], '#a3a4a7', font, aniso, (g, s) => { g.fillStyle = '#0d0d0e'; g.beginPath(); g.arc(0.65 * s, 0.65 * s, 0.3 * s, 0, 7); g.fill(); }), x, y, T + 0.912);
  }

  // ---- 16 MHz crystal for the 16U2 (HC-49/US SMD) ----
  {
    const x = 18.8, y = 26.6;
    mesh('xtal', new THREE.ExtrudeGeometry(stadium(11.6, 4.8), { depth: 0.6, bevelEnabled: false, curveSegments: 24 }).translate(x, y, T), M.plastic, 'base');
    mesh('xtal', new THREE.ExtrudeGeometry(stadium(10.4, 3.9), { depth: 2.9, bevelEnabled: true, bevelThickness: 0.3, bevelSize: 0.3, bevelSegments: 3, curveSegments: 24 }).translate(x, y, T + 0.6 + 0.3), M.steel, 'can');
    const t = markTex(6.0, 2.0, null, [['16.000', 1.0, 1.1, 600]], '#3e4147', font, aniso);
    plane('xtal', 6.0, 2.0, t, x, y, T + 0.6 + 3.5 + 0.012, M.steel);
    mesh('xtal', merge([boxG(1.3, 1.8, 0.2, x - 5.6, y, T), boxG(1.3, 1.8, 0.2, x + 5.6, y, T)]), M.tin, 'leads');
  }

  // ---- 16 MHz resonator for the 328P ----
  {
    const x = 41.3, y = 24.8;
    mesh('reson', boxG(2.2, 1.3, 0.9, x, y, T), M.resonator, 'body');
    mesh('reson', merge([boxG(0.5, 1.32, 0.92, x - 1.35, y, T), boxG(0.5, 1.32, 0.92, x + 1.35, y, T)]), M.tin, 'ends');
  }

  // ---- LM358 dual op-amp (SOIC-8) ----
  {
    const x = 18.9, y = 20.8, leads = [];
    mesh('opamp', boxG(4.9, 3.9, 1.45, x, y, T + 0.1), M.epoxy, 'lm358');
    for (const o of [-1.905, -0.635, 0.635, 1.905]) for (const sy of [-1, 1]) {
      leads.push(boxG(0.42, 0.55, 0.2, x + o, y + sy * 2.2, T + 0.62), boxG(0.42, 0.25, 0.55, x + o, y + sy * 2.48, T + 0.1), boxG(0.42, 0.65, 0.18, x + o, y + sy * 2.85, T));
    }
    mesh('opamp', merge(leads), M.tin, 'leads');
    plane('opamp', 4.8, 3.8, markTex(4.8, 3.8, '#1d1d20', [['LM358', 1.75, 0.8], ['2341', 2.75, 0.55, 500]], '#a3a4a7', font, aniso, (g, s, W, H) => { g.fillStyle = '#0d0d0e'; g.beginPath(); g.arc(0.6 * s, H - 0.6 * s, 0.28 * s, 0, 7); g.fill(); }), x, y, T + 1.562);
  }

  // ---- 5 V regulator (1117-series, SOT-223), tab towards the USB end ----
  {
    const x = 7.69, y = 17.4;
    mesh('reg5', boxG(3.5, 6.5, 1.6, x, y, T + 0.08), M.epoxy, 'body');
    const metal = [boxG(1.9, 3.0, 0.25, 5.0, y, T), boxG(0.5, 3.0, 0.9, 5.7, y, T)];
    for (const o of [-2.3, 0, 2.3]) metal.push(boxG(0.55, 0.7, 0.22, 9.65, y + o, T + 0.62), boxG(0.25, 0.7, 0.62, 9.95, y + o, T + 0.05), boxG(1.15, 0.7, 0.18, 10.55, y + o, T));
    mesh('reg5', merge(metal), M.tin, 'tab_and_leads');
    plane('reg5', 6.3, 3.3, markTex(6.3, 3.3, '#1d1d20', [['1117', 1.25, 0.95], ['5.0', 2.3, 0.85]], '#a3a4a7', font, aniso), x, y, T + 1.692, M.epoxy, Math.PI / 2);
  }

  // ---- 3.3 V regulator (SOT-23-5) and power-switch MOSFET (SOT-23) ----
  {
    const sot = (key, x, y, rot, leadsA, leadsB, w = 2.9, d = 1.6) => {
      const body = boxG(w, d, 1.0, 0, 0, T + 0.1), leads = [];
      for (const o of leadsA) leads.push(boxG(0.4, 0.75, 0.15, o, -d / 2 - 0.25, T));
      for (const o of leadsB) leads.push(boxG(0.4, 0.75, 0.15, o, d / 2 + 0.25, T));
      const g1 = body.rotateZ(rot).translate(x, y, 0), g2 = merge(leads).rotateZ(rot).translate(x, y, 0);
      mesh(key, g1, M.epoxy, 'body'); mesh(key, g2, M.tin, 'leads');
    };
    sot('reg33', 23.9, 16.2, 0, [-0.95, 0, 0.95], [-0.95, 0.95]);
    sot('mosfet', 9.0, 26.4, Math.PI / 2, [-0.95, 0.95], [0], 2.9, 1.3);
  }

  // ---- 500 mA resettable fuse (1812) ----
  {
    const x = 4.6, y = 27.0;
    mesh('fuse', boxG(3.2, 3.3, 1.1, x, y, T), M.fuse, 'body');
    mesh('fuse', merge([boxG(3.22, 0.6, 1.12, x, y - 1.95, T), boxG(3.22, 0.6, 1.12, x, y + 1.95, T)]), M.fuseEnd, 'ends');
    plane('fuse', 2.6, 2.6, markTex(2.6, 2.6, '#2b2723', [['500', 1.3, 0.85]], '#c9c2b0', font, aniso), x, y, T + 1.112, M.fuse, Math.PI / 2);
  }

  // ---- reverse-polarity diode (SMA "M7") ----
  {
    const x = 21.6, y = 3.2;
    mesh('diode', boxG(3.4, 2.6, 2.0, x, y, T), M.epoxy, 'body');
    mesh('diode', merge([boxG(0.9, 1.5, 0.95, x - 2.1, y, T), boxG(0.9, 1.5, 0.95, x + 2.1, y, T), boxG(1.2, 1.5, 0.15, x - 2.25, y, T), boxG(1.2, 1.5, 0.15, x + 2.25, y, T)]), M.tin, 'terminals');
    plane('diode', 3.3, 2.5, markTex(3.3, 2.5, '#1d1d20', [['M7', 1.25, 1.0]], '#b3b4b7', font, aniso, (g, s, W, H) => { g.fillStyle = '#8d8f93'; g.fillRect(W - 0.6 * s, 0, 0.35 * s, H); }), x, y, T + 2.012);
  }

  // ---- 47 µF / 25 V electrolytic capacitors ----
  for (const [x, y] of CAPS) {
    const s = new THREE.Shape(), a = 3.3, c = 1.0;              // chamfered corners mark the + side (+Y)
    s.moveTo(-a, -a); s.lineTo(a, -a); s.lineTo(a, a - c); s.lineTo(a - c, a); s.lineTo(-a + c, a); s.lineTo(-a, a - c); s.closePath();
    mesh('caps', new THREE.ExtrudeGeometry(s, { depth: 0.5, bevelEnabled: false }).translate(x, y, T), M.plastic, 'base');
    mesh('caps', cylZ(3.12, 3.15, 5.0, x, y, T + 0.5, 48), M.alu, 'can');
    mesh('caps', cylZ(3.17, 3.17, 0.45, x, y, T + 1.1, 48), M.steelDark, 'groove');
    mesh('caps', merge([boxG(1.0, 1.4, 0.15, x, y - 3.55, T), boxG(1.0, 1.4, 0.15, x, y + 3.55, T)]), M.tin, 'terminals');
    const tex = canvasTex(6.3, 6.3, 60, (g, sc, W, H) => {
      g.fillStyle = '#d8dbdf'; g.fillRect(0, 0, W, H);
      g.fillStyle = '#121214'; g.beginPath(); g.moveTo(0, H * 0.72); g.lineTo(W, H * 0.72); g.lineTo(W, H); g.lineTo(0, H); g.fill();
      g.fillStyle = '#1a1b1e'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.font = `700 ${1.35 * sc}px ${font}`; g.fillText('47', W / 2, H * 0.3);
      g.font = `600 ${0.95 * sc}px ${font}`; g.fillText('25V', W / 2, H * 0.5);
      g.strokeStyle = 'rgba(0,0,0,.18)'; g.lineWidth = 0.06 * sc; g.beginPath(); g.moveTo(W * 0.5, H * 0.12); g.lineTo(W * 0.5, H * 0.2); g.stroke();
    }, aniso);
    const cap = new THREE.Mesh(new THREE.CircleGeometry(3.12, 48).translate(x, y, T + 5.5 + 0.012), (() => { const m = M.alu.clone(); m.map = tex; m.color.set(0xffffff); return m; })());
    cap.receiveShadow = true; cap.userData.decal = true; part('caps').add(cap);
  }

  // ---- reset button (6 × 6 mm SMD tact switch, red actuator) ----
  {
    const x = 6.1, y = 49.6;
    mesh('reset', boxG(6.0, 6.0, 2.0, x, y, T), M.plastic, 'base');
    mesh('reset', boxG(5.9, 5.9, 0.28, x, y, T + 2.0), M.steel, 'cover');
    const legs = [];
    for (const yy of [y + 2.1, y, y - 2.1]) legs.push(boxG(1.4, 0.75, 0.2, x - 3.55, yy, T), boxG(0.25, 0.75, 1.1, x - 3.0, yy, T + 0.1));
    for (const yy of [y + 2.1, y - 2.1]) legs.push(boxG(1.4, 0.75, 0.2, x + 3.55, yy, T), boxG(0.25, 0.75, 1.1, x + 3.0, yy, T + 0.1));
    mesh('reset', merge(legs), M.tin, 'legs');
    mesh('reset', cylZ(1.6, 1.75, 1.2, x, y, T + 2.28, 40), M.red, 'actuator');
  }

  // ---- LEDs (0805) ----
  const leds = {};
  for (const k in LEDS) {
    const l = LEDS[k];
    const mat = new THREE.MeshStandardMaterial({ color: 0xf2ead2, roughness: 0.25, metalness: 0, emissive: new THREE.Color(l.color), emissiveIntensity: 0 });
    mesh(k, boxG(1.3, 1.25, 0.8, l.x, l.y, T), mat, 'lens');
    mesh(k, merge([boxG(0.36, 1.26, 0.82, l.x - 0.83, l.y, T), boxG(0.36, 1.26, 0.82, l.x + 0.83, l.y, T)]), M.tin, 'ends');
    leds[k] = mat;
  }

  // ---- small resistors and capacitors ----
  {
    const bodies = { R: [], C: [], RN: [] }, ends = [];
    for (const [t, x, y, r] of PASSIVES) {
      const rz = r ? Math.PI / 2 : 0;
      if (t === 'RN') {
        bodies.RN.push(boxG(3.2, 1.6, 0.5, 0, 0, T).rotateZ(rz).translate(x, y, 0));
        const e = []; for (let k = 0; k < 4; k++) { const o = -1.2 + k * 0.8; e.push(boxG(0.42, 0.3, 0.52, o, -0.7, T), boxG(0.42, 0.3, 0.52, o, 0.7, T)); }
        ends.push(merge(e).rotateZ(rz).translate(x, y, 0));
      } else {
        const L = t === 'C8' ? 2.0 : 1.6, W = t === 'C8' ? 1.25 : 0.8, H = t === 'C8' ? 0.6 : 0.45, e = t === 'C8' ? 0.4 : 0.3;
        bodies[t[0]].push(boxG(L - 2 * e, W, H, 0, 0, T).rotateZ(rz).translate(x, y, 0));
        ends.push(merge([boxG(e, W + 0.02, H + 0.02, -L / 2 + e / 2, 0, T), boxG(e, W + 0.02, H + 0.02, L / 2 - e / 2, 0, T)]).rotateZ(rz).translate(x, y, 0));
      }
    }
    mesh('passives', merge(bodies.R.concat(bodies.RN)), M.resistor, 'resistors');
    mesh('passives', merge(bodies.C), M.ceramic, 'capacitors');
    mesh('passives', merge(ends), M.tin, 'terminals');
  }

  // ---- USB-B receptacle (overhangs the board edge by 6.3 mm) ----
  {
    const yc = USB.y, z0 = T, w = USB.w, h = USB.h, len = USB.x1 - USB.x0;
    const pw = 8.45, ph = 7.78, pz0 = z0 + (h - ph) / 2, ch = 1.3;
    const shell = rectPath(yc - w / 2, z0, yc + w / 2, z0 + h);
    const port = new THREE.Path();
    port.moveTo(yc - pw / 2, pz0); port.lineTo(yc + pw / 2, pz0); port.lineTo(yc + pw / 2, pz0 + ph - ch);
    port.lineTo(yc + pw / 2 - ch, pz0 + ph); port.lineTo(yc - pw / 2 + ch, pz0 + ph); port.lineTo(yc - pw / 2, pz0 + ph - ch); port.closePath();
    shell.holes.push(port);
    mesh('usb', extrudeYZ(shell, len, USB.x0), M.steel, 'shell');
    mesh('usb', boxG(0.4, w, h, USB.x1 - 0.2, yc, z0), M.steel, 'back');
    mesh('usb', boxG(0.3, pw, ph, USB.x0 + 9.6, yc, pz0), M.cavity, 'cavity');
    mesh('usb', boxG(8.2, 4.6, 3.0, USB.x0 + 1.3 + 4.1, yc, pz0 + (ph - 3.0) / 2), M.ivory, 'tongue');
    const contacts = [];
    for (const o of [-1.25, 1.25]) for (const zz of [pz0 + (ph - 3.0) / 2 - 0.08, pz0 + (ph + 3.0) / 2]) contacts.push(boxG(6.0, 0.9, 0.1, USB.x0 + 1.8 + 3.0, yc + o, zz));
    mesh('usb', merge(contacts), M.gold, 'contacts');
    const extra = [boxG(2.4, 1.1, 0.14, -3.1, yc - 2.6, z0 + h), boxG(2.4, 1.1, 0.14, -3.1, yc + 2.6, z0 + h)];
    for (const yy of [31.65, 44.55]) extra.push(boxG(1.7, 0.4, 6.3, 0.76, yy, -2.3));
    for (const [xx, yy] of [[6.3, 36.85], [6.3, 39.35], [8.3, 36.85], [8.3, 39.35]]) { tails.push(boxG(0.6, 0.6, 1.75, xx, yy, -2.3)); fillets.push(cylZ(0.8, 0.34, 0.55, xx, yy, -0.55, 18)); }
    for (const yy of [31.65, 44.55]) fillets.push(cylZ(1.3, 0.6, 0.7, 0.76, yy, -0.7, 24));
    mesh('usb', merge(extra), M.steel, 'tabs');
  }

  // ---- 2.1 mm DC barrel jack ----
  {
    const yc = JACK.y, z0 = T, hz = z0 + 6.5, r = 3.15;
    const flange = rectPath(yc - 4.5, z0, yc + 4.5, z0 + 11.0);
    const hole1 = new THREE.Path(); hole1.absarc(yc, hz, r, 0, Math.PI * 2, true); flange.holes.push(hole1);
    mesh('jack', extrudeYZ(flange, 2.7, JACK.x0), M.plastic, 'collar');
    const body = rectPath(yc - 4.2, z0, yc + 4.2, z0 + 10.6);
    const hole2 = new THREE.Path(); hole2.absarc(yc, hz, r, 0, Math.PI * 2, true); body.holes.push(hole2);
    mesh('jack', extrudeYZ(body, 9.3, JACK.x0 + 2.7), M.plastic, 'body');
    mesh('jack', boxG(1.2, 8.4, 10.6, JACK.x1 - 0.6, yc, z0), M.plastic, 'back');
    mesh('jack', boxG(0.2, 6.4, 6.4, JACK.x1 - 1.3, yc, hz - 3.2), M.cavity, 'cavity');
    const metal = [cylX(1.0, 10.6, -0.4, yc, hz), boxG(0.6, 2.0, 4.8, 11.8, yc, z0)];
    mesh('jack', merge(metal), M.tin, 'contacts');
    mesh('jack', boxG(5.0, 1.4, 0.2, 5.2, yc, hz - r + 0.02), M.steelDark, 'spring');
    const tabs = [boxG(0.4, 2.2, 3.2, 11.3, yc, -2.3), boxG(0.4, 2.2, 3.2, 5.2, yc, -2.3), boxG(2.0, 0.4, 3.2, 8.2, 12.75, -2.3)];
    mesh('jack', merge(tabs), M.tin, 'tabs');
    fillets.push(cylZ(1.5, 0.7, 0.7, 11.3, yc, -0.7, 24), cylZ(1.5, 0.7, 0.7, 5.2, yc, -0.7, 24), cylZ(1.4, 0.7, 0.7, 8.2, 12.75, -0.7, 24));
  }

  // ---- underside: pin tails and solder fillets ----
  mesh('solder', merge(tails), M.tin, 'pin_tails');
  mesh('solder', merge(fillets), M.tin, 'solder_fillets');

  // ---- state ----
  let power = false;
  function setColor(c) {
    color = c === 'black' ? 'black' : 'blue';
    for (const [m, side] of [[pcbTop, 'top'], [pcbBot, 'bottom']]) {
      const old = m.material.map;
      const t = new THREE.CanvasTexture(drawPcb(side, MASK[color], font, S));
      t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = aniso;
      m.material.map = t; m.material.needsUpdate = true; old.dispose();
    }
  }
  function setPower(on) { power = on; if (!on) for (const k in leds) leds[k].emissiveIntensity = 0; }
  function tick(t) {
    if (!power) return;
    leds.ledOn.emissiveIntensity = 2.6;
    leds.ledL.emissiveIntensity = (Math.floor(t) % 2 === 0) ? 2.4 : 0;           // the classic Blink sketch
    const f = t % 3.1;
    leds.ledTX.emissiveIntensity = f > 2.2 && f < 2.6 && Math.sin(t * 60) > 0 ? 2.2 : 0;
    leds.ledRX.emissiveIntensity = f > 2.35 && f < 2.8 && Math.sin(t * 47) > 0 ? 2.2 : 0;
  }
  return { root, parts, leds, setColor, setPower, tick, materials: M, get color() { return color; } };
}

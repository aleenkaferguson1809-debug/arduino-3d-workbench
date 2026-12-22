// Starter-kit simulator: the kit's 830-point breadboard and ELEGOO UNO R3 on a bench with a parts tray.
// Drag jumper wires and parts (LEDs, RGB LED, resistors, push buttons) into holes and header sockets,
// write or load a sketch, upload it, and watch the circuit run.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { CSS2DRenderer, CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { STLExporter } from 'three/addons/exporters/STLExporter.js';
import { buildUno, BOARD, HEADERS } from './uno-model.js';
import { buildBreadboard, BB, HOLES, RAILS, ROWS, holeLabel, holeAt, netName, colX, railCol } from './breadboard-model.js';
import { makeJumper, WIRE_COLORS, PIN_LEN, HOUSING_R } from './jumper.js';
import { analyze, unoNode, pinNode, ledLevel } from './circuit.js';
import { makePart, layout as layoutModel, glow, setPressed, setResistorValue, setLedColor, disposePart, PART_TYPES, rotOffsets, LED_COLORS, RESISTOR_VALUES, ohmsText, bands } from './parts.js';
import { compileSketch, CompileError } from './cinterp.js';
import { Sim } from './sim.js';
import { EXAMPLES, BLANK, exampleById, buildOf } from './examples.js';
import { makeEditor } from './editor.js';

const $ = id => document.getElementById(id);
const FONT = '"IBM Plex Sans Condensed", "Arial Narrow", Arial, sans-serif';
const T = BOARD.thick, P = 2.54;
const UNO_Z = 2.3;                                   // the UNO rests on its solder tails
const HDR_TOP = UNO_Z + T + 8.5;                     // top of the female header sockets (12.4 mm)
const BB_AT = new THREE.Vector3(-10, -68, 0);        // breadboard in front of the UNO, power rails facing its power header
const BENCH_C = [65, -7];                            // bench point placed at the scene origin
const FOAM = { x0: 75, y0: 21, x1: 155, y1: 53, z: 6 }; // the parts tray (anti-static foam) beside the UNO
const UP = new THREE.Vector3(0, 0, 1);
const STORE = 'uno-bb-workbench-v1';
const NAMES = { red: 'Red', black: 'Black', yellow: 'Yellow', blue: 'Blue', green: 'Green', orange: 'Orange', white: 'White' };
const HDR_NAME = { hdrDigHi: 'digital header', hdrDigLo: 'digital header', hdrPow: 'power header', hdrAna: 'analog header' };
const PREFIX = { led: 'LED', resistor: 'R', button: 'BTN', rgb: 'RGB' };
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

const state = { view: 'iso', show: 'bench', usb: false, xray: false, labels: false, dims: false, tab: 'build' };
const code = { uploaded: null, ex: 'blink-builtin', error: null, runErr: null, warnings: [], uploadFx: 0 };

const INFO = {
  pcb: ['Circuit board', 'ELEGOO UNO R3', 'Two-layer board with blue solder mask. The female headers along both long edges are where jumper wires plug in.', [['Size', '68.6 × 53.3 mm']]],
  holes: ['Mounting holes', 'ELEGOO UNO R3', 'Four Ø3.2 mm holes for M3 screws or standoffs.', [['Holes', '4 × Ø3.2 mm']]],
  usb: ['USB-B port', 'Power and programming', 'Takes the USB cable from the kit. It powers the board with 5 V and carries uploads and Serial Monitor data. A 500 mA resettable fuse protects your computer’s port.', [['Supply', '5 V from the computer']]],
  jack: ['DC barrel jack', 'External power', 'For a centre-positive 5.5 × 2.1 mm plug, such as the 9 V battery lead in the kit.', [['Input', '7–12 V recommended']]],
  reg5: ['5 V regulator', '1117-series LDO', 'Turns the DC jack / VIN voltage into a steady 5 V.', [['Output', '5 V']]],
  reg33: ['3.3 V regulator', 'SOT-23-5', 'Supplies the 3.3V header pin from the 5 V rail.', [['Max draw', '50 mA']]],
  opamp: ['LM358 dual op-amp', 'Power switching and LED buffer', 'Switches off USB power when a supply is connected to VIN or the jack, and drives the “L” LED from pin 13.', []],
  mosfet: ['P-channel MOSFET', 'Automatic power switch', 'Disconnects USB power when external power is present.', []],
  fuse: ['Resettable fuse', 'PTC polyfuse, 500 mA', 'Trips if more than about 500 mA is drawn from USB — for example when 5V is shorted to GND — then resets once the fault is removed.', [['Rating', '500 mA']]],
  diode: ['Protection diode', 'M7 rectifier', 'Blocks current if a DC supply is plugged in backwards.', []],
  caps: ['47 µF capacitors', 'Aluminium electrolytic', 'Smooth the input supply and the 5 V rail.', [['Value', '47 µF, 25 V']]],
  xtal: ['16 MHz crystal', 'Clock for the USB chip', 'Keeps the ATmega16U2’s USB timing accurate.', []],
  reson: ['16 MHz resonator', 'Clock for the ATmega328P', 'Makes your sketch run at 16 MHz.', []],
  reset: ['Reset button', 'Tactile switch', 'Restarts your sketch from the top. Tap it on the model to reset.', []],
  icsp: ['ICSP header', 'Programming header for the ATmega328P', 'Male pins — a female jumper fits here, not the male-to-male wires on this bench.', [['Pitch', '2.54 mm']]],
  icsp2: ['ICSP2 header', 'Programming header for the ATmega16U2', 'Only needed to reflash the USB chip.', []],
  jp2: ['JP2 pads', 'Unpopulated header', 'Spare pins of the ATmega16U2.', []],
  mcu: ['ATmega328P', 'Main microcontroller', 'The chip that runs your sketch. It sits in a socket and can be lifted out.', [['Clock', '16 MHz'], ['Flash', '32 KB']]],
  socket: ['DIP-28 socket', 'Chip holder', 'Holds the ATmega328P.', []],
  usbchip: ['ATmega16U2', 'USB-to-serial converter', 'Shows up as a serial port on your computer.', []],
  ledOn: ['ON LED', 'Power indicator', 'Lights whenever the board has power.', []],
  ledL: ['L LED', 'Built-in LED on pin 13', 'Follows pin 13. New boards come with the Blink sketch, which flashes it once a second.', []],
  ledTX: ['TX LED', 'Serial transmit', 'Flickers when the board sends data to the computer (Serial.print).', []],
  ledRX: ['RX LED', 'Serial receive', 'Flickers when data arrives from the computer, for example during an upload.', []],
  passives: ['Resistors and capacitors', 'Surface-mount parts', 'Pull-ups, LED resistors and decoupling capacitors.', []],
  solder: ['Solder joints', 'Underside of the board', 'The through-hole leads stick out about 2.3 mm, which is what the board rests on here.', []],
};
const KIND = { dig: 'Digital', pwm: 'Digital · PWM', ana: 'Analog', pwr: 'Power', gnd: 'Ground', ser: 'Serial', i2c: 'I²C', ref: 'Control', nc: 'Unused' };
const RAIL_TEXT = 'Two long rows: + by the red line and − by the blue line. Each row is one long metal clip, so all 50 holes in it are connected from end to end. Feed 5V into + and GND into −, then take power from any hole along them.';
const BB_INFO = {
  railTop: ['Top power rails', 'Removable rail strip · 100 tie points', RAIL_TEXT, [['Rows', '+ (red line) and − (blue line)'], ['Holes', '2 × 50, in groups of 5'], ['Joined to the bottom rails?', 'No — add wires if you need both']]],
  railBottom: ['Bottom power rails', 'Removable rail strip · 100 tie points', RAIL_TEXT, [['Rows', '+ (red line) and − (blue line)'], ['Holes', '2 × 50, in groups of 5'], ['Joined to the top rails?', 'No — add wires if you need both']]],
  terminal: ['Terminal strips', '630 tie points', 'Where your parts go. Each numbered column has two separate strips: holes a–e are joined, and holes f–j are joined. Rows are not joined along the board, so a part needs its legs in different columns.', [['Columns', '63 (printed every 5: 1, 5 … 60)'], ['Rows', 'a–e and f–j'], ['Pitch', '2.54 mm']]],
  channel: ['Centre channel', 'Gap down the middle', 'Separates rows a–e from f–j. A chip or a push button sits across it.', [['Rows e to f', '7.62 mm (0.3 in)'], ['Fits', 'DIP chips such as the 74HC595 in the kit']]],
  dovetail: ['Dovetail keys', 'For joining boards', 'Slide these into the slots of a second breadboard to make a bigger one.', [['Keys', '3 along the top edge']]],
  slots: ['Dovetail slots', 'For joining boards', 'The matching slots for another board’s keys.', [['Slots', '3 along the bottom edge']]],
  tape: ['Adhesive backing', 'Foam tape with a paper liner', 'Peel off the paper to stick the breadboard down. The tape also keeps the metal clips in.', [['Thickness', '≈0.8 mm']]],
  clips: ['Metal spring clips', 'What actually connects the holes', 'Each 5-hole strip is one springy metal clip, and each rail row is one long clip.', [['Clips', '126 short + 4 long']]],
  holes: ['Tie points', 'Square openings', 'Each hole has a lead-in funnel that guides a pin onto the metal clip below.', [['Opening', '≈1.4 mm square']]],
};
const USB_INFO = ['USB cable', 'USB A-to-B, from the kit', 'Connects the UNO to your computer: it powers the board with 5 V and carries your sketches. When it is plugged in, the green ON light comes on and the uploaded sketch starts.', [['Supplies', '5 V from the computer'], ['Protection', '500 mA fuse on the UNO']]];
const TRAY_INFO = ['Parts tray', 'Anti-static foam', 'Spare parts wait here. Nothing in the foam is connected, so drag a part onto the breadboard to use it.', []];
const VIEWS = {
  iso: { dir: [-0.22, 0.95, 0.72], fov: 30, cap: '3D view — drag to orbit, pinch or scroll to zoom' },
  top: { dir: [0, 1, 1e-4], fov: 8, cap: 'Top — columns numbered 60 … 1 from left to right' },
  bottom: { dir: [0, -1, 1e-4], fov: 8, cap: 'Bottom — foam tape with its paper liner' },
  front: { dir: [0, 1e-4, 1], fov: 8, cap: 'Front — bottom rail strip and the dovetail slots' },
  back: { dir: [0, 1e-4, -1], fov: 8, cap: 'Back — dovetail keys for joining boards' },
  left: { dir: [-1, 1e-4, 0], fov: 8, cap: 'Left end — column 63' },
  right: { dir: [1, 1e-4, 0], fov: 8, cap: 'Right end — column 1' },
};

let renderer, scene, camera, controls, labelRenderer, bench, uno, bb, usb, ground, loupeCam, editor;
let center, corners, userMoved = false, tween = null, dirty = true;
let net = null, res = null, sel = null, selBox = null, pinLabels, dimGroup, tagEls = {}, hiNet, ring, legHi, downloads = null;
const sockets = new Map(), wires = [], parts = [], anims = [], timers = [];
const wireGroup = new THREE.Group(); wireGroup.name = 'jumper_wires';
const partsGroup = new THREE.Group(); partsGroup.name = 'parts';
let drag = null, downAt = null, usbOff = 24, usbAnim = null, xrayOn = null, live = [];
const loupe = { on: false, x: 0, y: 0, size: 140, target: new THREE.Vector3() };
const SPOTS = [];
for (const y of [14, 7, 0, -7, 62, 70, 78, 86]) SPOTS.push([[84, y], [148, y]]);   // desk space for loose wires
const counters = { led: 0, resistor: 0, button: 0, rgb: 0 };
const sim = new Sim({
  serial: (text, kind) => serialOut(text, kind),
  error: err => { code.runErr = err; showCodeMsg(); editor && editor.markError(err.line); updateRunUi(); setCap(); toast(`Your sketch stopped: ${err.message}`); },
  state: () => updateRunUi(),
  tone: () => {},
});

function setBg() { const c = getComputedStyle($('stage')).backgroundColor; scene.background = new THREE.Color(c && c.startsWith('rgb') ? c : '#eeede9'); dirty = true; }

async function start(data) {
  try { window.claude?.hot?.snapshot?.(() => ({ saved: serialize() })); } catch (e) { /* optional */ }
  try { await Promise.race([document.fonts.load('600 40px "IBM Plex Sans Condensed"'), new Promise(r => setTimeout(r, 1500))]); } catch (e) { /* system fonts */ }
  init(data);
}

function init(data) {
  const canvas = $('gl'), view = $('view');
  try { renderer = new THREE.WebGLRenderer({ canvas, antialias: true }); } catch (e) {
    $('loading').textContent = 'This device could not start 3D graphics (WebGL).'; return;
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  scene = new THREE.Scene();
  setBg();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.7;
  scene.add(new THREE.HemisphereLight(0xffffff, 0x8d929c, 0.45));
  const key = new THREE.DirectionalLight(0xffffff, 1.6);
  key.position.set(-60, 380, 130);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  Object.assign(key.shadow.camera, { left: -150, right: 150, top: 150, bottom: -150, near: 120, far: 900 });
  key.shadow.bias = -0.0004; key.shadow.normalBias = 0.03; key.shadow.radius = 3;
  scene.add(key);
  const fill = new THREE.DirectionalLight(0xe6eeff, 0.5); fill.position.set(120, 60, -90); scene.add(fill);
  const under = new THREE.DirectionalLight(0xffffff, 0.7); under.position.set(30, -160, 60); scene.add(under);

  bench = new THREE.Group(); bench.name = 'bench';                 // bench frame (Z up, mm) -> scene (Y up)
  bench.rotation.x = -Math.PI / 2; bench.position.set(-BENCH_C[0], 0, BENCH_C[1]);
  scene.add(bench);
  const aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  uno = buildUno({ color: 'blue', font: FONT, anisotropy: aniso });
  uno.root.position.z = UNO_Z; bench.add(uno.root);
  bb = buildBreadboard({ font: FONT, anisotropy: aniso, texScale: matchMedia('(max-width: 899px)').matches ? 15 : 18 });
  bb.root.position.copy(BB_AT); bench.add(bb.root);
  bench.add(buildFoam(), wireGroup, partsGroup);
  usb = buildUsb(); bench.add(usb.group);
  buildHighlights();

  ground = new THREE.Mesh(new THREE.PlaneGeometry(1400, 1400), new THREE.ShadowMaterial({ opacity: 0.13 }));
  ground.rotation.x = -Math.PI / 2; ground.position.y = -0.02; ground.receiveShadow = true;
  scene.add(ground);
  scene.updateMatrixWorld(true);
  buildSockets();

  camera = new THREE.PerspectiveCamera(30, 1, 0.5, 5000);
  loupeCam = new THREE.PerspectiveCamera(26, 1, 1, 1500);
  controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true; controls.dampingFactor = 0.09;
  controls.minDistance = 14; controls.maxDistance = 3000;
  controls.zoomToCursor = true;
  let touching = false;                                        // a tap is not a camera move: only a real orbit/zoom counts
  controls.addEventListener('change', () => { dirty = true; if (touching) userMoved = true; });
  controls.addEventListener('start', () => { tween = null; touching = true; });
  controls.addEventListener('end', () => { touching = false; });
  canvas.addEventListener('wheel', () => { userMoved = true; }, { passive: true });

  labelRenderer = new CSS2DRenderer({ element: $('labels') });
  buildPinLabels(); buildDims(); buildTags();
  editor = makeEditor($('editor'), { onChange: () => { code.error = null; showCodeMsg(); updateRunUi(); setCap(); saveSoon(); } });
  wireUI();
  load(data);

  const ro = new ResizeObserver(() => { resize(); if (!userMoved && !tween) goView(state.view, true); }); ro.observe(view);
  resize();
  applyToggles();
  refresh(false);
  goView(state.view, true);
  new MutationObserver(setBg).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', setBg);

  addEventListener('pagehide', save);
  document.addEventListener('visibilitychange', () => { if (document.hidden) save(); });
  view.addEventListener('pointerdown', onDown, true);
  view.addEventListener('pointermove', onMove);
  view.addEventListener('pointerup', onUp);
  view.addEventListener('pointercancel', onCancel);
  renderer.setAnimationLoop(loop);
  setupDownloads();
}

let inset = { top: 0, bottom: 0, w: 1, h: 1 };
function resize() {
  const r = $('view').getBoundingClientRect();
  const head = document.querySelector('.head'), foot = document.querySelector('.foot').getBoundingClientRect();
  const over = getComputedStyle(head).position === 'absolute';
  inset = { w: r.width, h: Math.max(1, r.height), top: over ? Math.max(0, head.getBoundingClientRect().bottom - r.top) : 0, bottom: Math.max(0, r.bottom - foot.top) };
  renderer.setSize(r.width, r.height, false);
  labelRenderer.setSize(r.width, r.height);
  camera.aspect = r.width / Math.max(1, r.height);
  camera.setViewOffset(inset.w, inset.h, 0, (inset.bottom - inset.top) / 2, inset.w, inset.h);
  camera.updateProjectionMatrix();
  dirty = true;
}

// ---------- the parts tray ----------
function buildFoam() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = '#2a2b2e'; g.fillRect(0, 0, 256, 128);
  for (let i = 0; i < 2600; i++) { const v = 30 + Math.random() * 40; g.fillStyle = `rgb(${v},${v},${v + 3})`; g.fillRect(Math.random() * 256, Math.random() * 128, 1.5, 1.5); }
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.95 });
  const { x0, y0, x1, y1, z } = FOAM;
  const m = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, y1 - y0, z).translate((x0 + x1) / 2, (y0 + y1) / 2, z / 2), mat);
  m.name = 'parts_tray'; m.receiveShadow = true; m.castShadow = true; m.userData.tray = true;
  return m;
}

// ---------- sockets: breadboard holes, UNO header sockets, tray spots ----------
const pinName = n => n.replace('~', '').replace(' TX', ' (TX)').replace(' RX', ' (RX)');
const grid = new Map();                 // spatial hash of sockets in the bench XY plane
const cellKey = (x, y) => `${Math.floor(x / 2.54)},${Math.floor(y / 2.54)}`;
function buildSockets() {
  for (const h of HOLES) {
    sockets.set(h.id, { id: h.id, kind: 'bb', hole: h, node: 'bb:' + h.net, pos: new THREE.Vector3(BB_AT.x + h.x, BB_AT.y + h.y, BB.H), label: holeLabel(h), long: holeLabel(h, true), taken: null });
  }
  for (const hd of HEADERS) hd.pins.forEach(([name, kind, info], i) => {
    const id = `uno:${hd.key}:${i}`;
    sockets.set(id, { id, kind: 'uno', pin: { name, kind, info, header: hd.key }, node: unoNode(name), pos: new THREE.Vector3(hd.x0 + i * P, hd.y, HDR_TOP), label: 'UNO ' + pinName(name), long: `the UNO’s ${pinName(name)} pin`, taken: null });
  });
  for (let i = 0; i < 31; i++) for (let j = 0; j < 12; j++) {
    const id = `f${i}_${j}`;
    sockets.set(id, { id, kind: 'foam', node: `foam:${i}:${j}`, pos: new THREE.Vector3(FOAM.x0 + 2.54 + i * P, FOAM.y0 + 2.27 + j * P, FOAM.z), label: 'parts tray', long: 'the parts tray', taken: null, fi: i, fj: j });
  }
  for (const s of sockets.values()) {
    s.world = bench.localToWorld(s.pos.clone());
    const k = cellKey(s.pos.x, s.pos.y);
    if (!grid.has(k)) grid.set(k, []);
    grid.get(k).push(s);
  }
}
function socketNear(x, y, tol, kind, skip) {
  let best = null, bd = tol;
  const cx = Math.floor(x / 2.54), cy = Math.floor(y / 2.54);
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
    for (const s of grid.get(`${cx + i},${cy + j}`) || []) {
      if (s.taken || (kind && s.kind !== kind) || (skip && skip.includes(s))) continue;
      const d = Math.hypot(s.pos.x - x, s.pos.y - y);
      if (d < bd) { bd = d; best = s; }
    }
  }
  return best;
}

// ---------- wires ----------
function addWire(color, a, b) {
  const w = makeJumper(WIRE_COLORS[color] ? color : 'red');
  w.ends.forEach(e => { e.wire = w; });
  wires.push(w); wireGroup.add(w.group);
  [a, b].forEach((spec, i) => putEnd(w.ends[i], spec));
  layoutWire(w);
  return w;
}
const inFoam = p => p.x > FOAM.x0 - 3 && p.x < FOAM.x1 + 3 && p.y > FOAM.y0 - 3 && p.y < FOAM.y1 + 3;
function putEnd(e, spec) {
  release(e);
  const s = typeof spec === 'string' ? sockets.get(spec) : null;
  if (s && !s.taken && s.kind !== 'foam') { e.socket = s.id; s.taken = e; return; }
  if (Array.isArray(spec) && spec.every(Number.isFinite) && !inFoam({ x: spec[0], y: spec[1] })) { e.parked = { x: THREE.MathUtils.clamp(spec[0], -150, 400), y: THREE.MathUtils.clamp(spec[1], -150, 200) }; return; }
  const sp = freeSpot()[0]; e.parked = { x: sp[0], y: sp[1] };
}
function release(e) {
  if (e.socket) { const s = sockets.get(e.socket); if (s && s.taken === e) s.taken = null; }
  e.socket = null; e.parked = null;
}
function freeSpot() {
  const used = p => wires.some(w => w.ends.some(e => e.parked && Math.hypot(e.parked.x - p[0], e.parked.y - p[1]) < 6));
  for (const sp of SPOTS) if (!used(sp[0]) && !used(sp[1])) return sp;
  const y = 92 + Math.random() * 20, x = 70 + Math.random() * 30;
  return [[x, y], [x + 64, y]];
}
function isLoose(e) { return !e.socket && !e.anim && !(drag && drag.active && drag.end === e); }
function layoutWire(w) {
  for (const e of w.ends) if (!e.anim && e.socket && !(drag && drag.active && drag.end === e)) { e.T.copy(sockets.get(e.socket).pos); e.U.copy(UP); }
  for (const e of w.ends) if (isLoose(e)) { const p = e.parked || (e.parked = { x: 100, y: 10 }); e.T.set(p.x, p.y, HOUSING_R); }
  w.ends.forEach((e, i) => {
    if (!isLoose(e)) return;
    const o = w.ends[1 - i].T, d = new THREE.Vector3(o.x - e.T.x, o.y - e.T.y, 0);
    if (d.lengthSq() < 4) d.set(1, 0, 0);
    e.U.copy(d.normalize());                       // lying flat, pin pointing away from the rest of the wire
  });
  w.update();
  dirty = true;
}
function removeWire(w, quiet) {
  for (const e of w.ends) { release(e); e.anim = null; }
  for (let i = anims.length - 1; i >= 0; i--) if (anims[i].e.wire === w) anims.splice(i, 1);
  wireGroup.remove(w.group); w.dispose();
  wires.splice(wires.indexOf(w), 1);
  if (sel && sel.type === 'wire' && sel.w === w) sel = null;
  if (!quiet) refresh();
}

// ---------- parts ----------
let partSeq = 0;
function addPart(type, props = {}, legIds = null, rot = 0, name = null) {
  const m = makePart(type, props);
  const p = { id: 'p' + (++partSeq), type, props: m.props, rot: rot & 3, pressed: false, model: m, name: name || `${PREFIX[type]}${++counters[type]}` };
  if (name) { const n = parseInt(name.replace(/\D/g, ''), 10); if (n > counters[type]) counters[type] = n; }
  p.legs = PART_TYPES[type].offsets.map((_, i) => ({ part: p, i, socket: null, hover: null }));
  const ok = legIds && legIds.length === p.legs.length && legIds.every(id => { const s = sockets.get(id); return s && !s.taken; });
  if (ok) legIds.forEach((id, i) => occupy(p.legs[i], sockets.get(id)));
  else { const spot = trayFit(p); if (!spot) { disposePart(m); return null; } spot.forEach((s, i) => occupy(p.legs[i], s)); }
  m.group.traverse(o => { o.userData.part = p; });
  partsGroup.add(m.group);
  const el = document.createElement('div'); el.className = 'ptag'; el.textContent = p.name;
  p.tag = new CSS2DObject(el); p.tag.center.set(0.5, 1.15); p.tag.visible = state.labels && state.show === 'bench'; bench.add(p.tag);
  parts.push(p);
  layoutPart(p);
  return p;
}
const inTray = p => p.legs.some(l => l.socket && sockets.get(l.socket).kind === 'foam');
function occupy(leg, s) { leg.socket = s.id; s.taken = leg; leg.hover = null; }
function releaseLeg(leg) { if (leg.socket) { const s = sockets.get(leg.socket); if (s && s.taken === leg) s.taken = null; } leg.socket = null; }
function offsetsOf(p) {
  if (!PART_TYPES[p.type].flex) return rotOffsets(p.type, p.rot);
  const a = sockets.get(p.legs[0].socket || p.legs[0].from), b = sockets.get(p.legs[1].socket || p.legs[1].from);
  return a && b ? [[0, 0], [b.pos.x - a.pos.x, b.pos.y - a.pos.y]] : PART_TYPES[p.type].offsets;
}
// Part bodies seen from above, so two parts can't be pushed into the same space: a circle for LEDs and
// buttons, a short capsule for a resistor lying flat.
function bodyShape(type, pts) {
  const c = pts.reduce((a, q) => ({ x: a.x + q.x / pts.length, y: a.y + q.y / pts.length }), { x: 0, y: 0 });
  if (type === 'led' || type === 'rgb') return { a: c, b: c, r: 2.5 };
  if (type === 'button') return { a: c, b: c, r: 3.3 };
  const dx = pts[1].x - pts[0].x, dy = pts[1].y - pts[0].y, d = Math.hypot(dx, dy);
  if (d < 7.6) return { a: pts[0], b: pts[0], r: 1.3 };      // standing up over its first leg
  const ux = dx / d * 3, uy = dy / d * 3;
  return { a: { x: c.x - ux, y: c.y - uy }, b: { x: c.x + ux, y: c.y + uy }, r: 1.2 };
}
const ptSeg = (p, a, b) => {
  const vx = b.x - a.x, vy = b.y - a.y, L = vx * vx + vy * vy;
  const t = L ? Math.max(0, Math.min(1, ((p.x - a.x) * vx + (p.y - a.y) * vy) / L)) : 0;
  return Math.hypot(p.x - a.x - t * vx, p.y - a.y - t * vy);
};
const turn = (o, a, b) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
function segSeg(a, b, c, d) {
  const d1 = turn(a, b, c), d2 = turn(a, b, d), d3 = turn(c, d, a), d4 = turn(c, d, b);
  if (d1 * d2 < 0 && d3 * d4 < 0) return 0;
  return Math.min(ptSeg(a, c, d), ptSeg(b, c, d), ptSeg(c, a, b), ptSeg(d, a, b));
}
function bumps(p, pts, gap = 0) {                // the first other part whose body would touch this one's
  const me = bodyShape(p.type, pts);
  for (const q of parts) {
    if (q === p || q.legs.some(l => !l.socket)) continue;
    const o = bodyShape(q.type, q.legs.map(l => sockets.get(l.socket).pos));
    if (segSeg(me.a, me.b, o.a, o.b) < me.r + o.r + gap - 0.02) return q;
  }
  return null;
}
// a free spot in the tray, with a little room around the part
const footprint = pts => {
  const xs = pts.map(q => q.x), ys = pts.map(q => q.y), m = 2.9;
  return { x0: Math.min(...xs) - m, x1: Math.max(...xs) + m, y0: Math.min(...ys) - m, y1: Math.max(...ys) + m };
};
function trayFit(p) {
  const offs = PART_TYPES[p.type].flex ? PART_TYPES[p.type].offsets : rotOffsets(p.type, p.rot);
  for (let j = 10; j >= 1; j -= 3) for (let i = 1; i < 30; i++) {
    const s0 = sockets.get(`f${i}_${j}`);
    if (!s0 || s0.taken) continue;
    const legs = [s0];
    let ok = true;
    for (let k = 1; k < offs.length && ok; k++) {
      const s = socketNear(s0.pos.x + offs[k][0], s0.pos.y + offs[k][1], 0.5, 'foam', legs);
      if (!s) ok = false; else legs.push(s);
    }
    if (!ok) continue;
    const fp = footprint(legs.map(s => s.pos));
    if (fp.x0 < FOAM.x0 || fp.x1 > FOAM.x1 || fp.y0 < FOAM.y0 || fp.y1 > FOAM.y1) continue;
    if (!bumps(p, legs.map(s => s.pos), 1.5)) return legs;
  }
  return null;
}
function legPoints(p) { return p.legs.map(l => (l.hover ? l.hover.clone() : sockets.get(l.socket).pos.clone())); }
function layoutPart(p) {
  layoutModel(p.model, legPoints(p), p.rot);
  const b = p.model.body.position;
  p.tag.position.set(b.x, b.y, b.z + (p.type === 'button' ? 7 : 11));
  p.tag.visible = state.labels && state.show === 'bench' && !inTray(p) && !p.legs.some(l => l.hover);
  dirty = true;
}
function removePart(p, quiet) {
  p.legs.forEach(releaseLeg);
  partsGroup.remove(p.model.group); disposePart(p.model);
  bench.remove(p.tag); p.tag.element.remove();
  parts.splice(parts.indexOf(p), 1);
  if (sel && sel.type === 'part' && sel.p === p) sel = null;
  if (!quiet) refresh();
}
function newPart(type, props) {
  if (state.show !== 'bench') setShow('bench');
  if (parts.length >= 60) return toast('That’s a lot of parts — remove some first');
  const p = addPart(type, props);
  if (!p) return toast('The parts tray is full — move some parts onto the breadboard first');
  select({ type: 'part', p });
  refresh();
  toast(`${p.name} is in the parts tray — drag it onto the breadboard`);
}
function flipLed(p) {
  const [a, b] = p.legs.map(l => sockets.get(l.socket));
  p.legs.forEach(releaseLeg);
  occupy(p.legs[0], b); occupy(p.legs[1], a);
  layoutPart(p); refresh();
}
function rotatePart(p) {
  const flex = PART_TYPES[p.type].flex, cur = p.legs.map(l => sockets.get(l.socket));
  let tries;
  if (flex) { const dx = cur[1].pos.x - cur[0].pos.x, dy = cur[1].pos.y - cur[0].pos.y; tries = [[[0, 0], [-dy, dx]], [[0, 0], [dy, -dx]]]; }
  else tries = [rotOffsets(p.type, (p.rot + 1) & 3)];
  p.legs.forEach(releaseLeg);
  for (const offs of tries) for (let k = 0; k < cur.length; k++) {   // pivot on each leg in turn until the rest fit
    const pv = cur[k], legs = [];
    let ok = true;
    for (let j = 0; j < offs.length && ok; j++) {
      const s = socketNear(pv.pos.x + offs[j][0] - offs[k][0], pv.pos.y + offs[j][1] - offs[k][1], flex ? 1.9 : 0.5, pv.kind, legs);
      if (!s) ok = false; else legs.push(s);
    }
    if (ok && !bumps(p, legs.map(s => s.pos))) {
      if (!flex) p.rot = (p.rot + 1) & 3;
      legs.forEach((s, j) => occupy(p.legs[j], s)); layoutPart(p); refresh(); return;
    }
  }
  cur.forEach((s, j) => occupy(p.legs[j], s));
  toast('No room to turn it here — move it somewhere with more free holes first');
}
function pressButton(p, on) {
  if (p.pressed === on) return;
  p.pressed = on; setPressed(p.model, on);
  refreshNet(); updateTags(); updateXray(); updateChecks(); runLive();
  dirty = true;
}

// ---------- USB cable ----------
function buildUsb() {
  const group = new THREE.Group(); group.name = 'usb_cable';
  const plug = new THREE.Group(); group.add(plug);
  const dark = new THREE.MeshStandardMaterial({ color: 0x232428, roughness: 0.55 });
  const metal = new THREE.MeshStandardMaterial({ color: 0xc9ccd1, roughness: 0.3, metalness: 1 });
  const toX = new THREE.Matrix4().set(0, 0, 1, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1);   // shape (u, v) -> (y, z), depth -> +x
  const rr = (w, h, r) => {
    const s = new THREE.Shape(), a = w / 2, b = h / 2;
    s.moveTo(-a + r, -b); s.lineTo(a - r, -b); s.quadraticCurveTo(a, -b, a, -b + r); s.lineTo(a, b - r); s.quadraticCurveTo(a, b, a - r, b);
    s.lineTo(-a + r, b); s.quadraticCurveTo(-a, b, -a, b - r); s.lineTo(-a, -b + r); s.quadraticCurveTo(-a, -b, -a + r, -b);
    return s;
  };
  const body = new THREE.ExtrudeGeometry(rr(14.4, 10.4, 2.4), { depth: 19, bevelEnabled: true, bevelSize: 0.6, bevelThickness: 0.6, bevelSegments: 3, curveSegments: 6 });
  body.applyMatrix4(toX); body.translate(-19.6, 0, 0);
  const relief = new THREE.CylinderGeometry(3.3, 2.4, 8, 24); relief.rotateZ(-Math.PI / 2); relief.translate(-24.2, 0, 0);
  const mate = new THREE.BoxGeometry(9, 8.45, 7.78).translate(4.5, 0, 0);
  for (const [g, m, n] of [[body, dark, 'plug_body'], [relief, dark, 'strain_relief'], [mate, metal, 'plug_metal']]) {
    const mesh = new THREE.Mesh(g, m); mesh.name = n; mesh.castShadow = true; mesh.receiveShadow = true; plug.add(mesh);
  }
  const cable = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshStandardMaterial({ color: 0x2a2b2f, roughness: 0.6 }));
  cable.name = 'cable'; cable.castShadow = true; cable.receiveShadow = true; group.add(cable);
  return { group, plug, cable };
}
function placeUsb() {
  const x = -6.3 - 0.6 - usbOff, z = UNO_Z + T + 5.45, s = x - 28.2;
  usb.plug.position.set(x, 38.1, z);
  const V = (a, b, c) => new THREE.Vector3(a, b, c);
  const curve = new THREE.CatmullRomCurve3([V(s + 0.5, 38.1, z), V(s - 9, 38.3, z - 1.2), V(s - 22, 39.5, 2.6), V(-110, 44, 2.1), V(-170, 52, 2.1)]);
  usb.cable.geometry.dispose();
  usb.cable.geometry = new THREE.TubeGeometry(curve, 80, 2.0, 12, false);
  dirty = true;
}
function setUsb(on, instant) {
  usbAnim = null;
  if (!on) state.usb = false;
  if (instant || reduced) { usbOff = on ? 0 : 24; placeUsb(); state.usb = on; refresh(); return; }
  usbAnim = { from: usbOff, to: on ? 0 : 24, t: 0, dur: 0.45, on };
  refresh();
}
function stepUsb(dt) {
  const a = usbAnim; a.t += dt;
  const s = Math.min(1, a.t / a.dur);
  usbOff = THREE.MathUtils.lerp(a.from, a.to, ease(s)); placeUsb();
  if (s >= 1) { usbAnim = null; if (a.on) { state.usb = true; refresh(); } }
}
const ease = s => (s < 0.5 ? 4 * s ** 3 : 1 - (-2 * s + 2) ** 3 / 2);

// ---------- highlights, labels, dimensions, voltage tags ----------
function buildHighlights() {
  const g = new THREE.Group(); g.name = 'highlights'; bench.add(g);
  hiNet = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: 0xffb020, transparent: true, opacity: 0.55, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }), 900);
  hiNet.count = 0; hiNet.renderOrder = 5; hiNet.frustumCulled = false; g.add(hiNet);
  const sq = (p, a, rev) => { const pts = [[-a, -a], [a, -a], [a, a], [-a, a]]; if (rev) pts.reverse(); p.moveTo(...pts[0]); pts.slice(1).forEach(q => p.lineTo(...q)); p.closePath(); return p; };
  const sh = sq(new THREE.Shape(), 1.55); sh.holes.push(sq(new THREE.Path(), 1.1, true));
  ring = new THREE.Mesh(new THREE.ShapeGeometry(sh), new THREE.MeshBasicMaterial({ color: 0xc8262d, depthTest: false, transparent: true }));
  ring.renderOrder = 12; ring.visible = false; g.add(ring);
  // grab handles on the legs of a selected LED or resistor
  const rg = new THREE.RingGeometry(0.95, 1.45, 28);
  legHi = new THREE.InstancedMesh(rg, new THREE.MeshBasicMaterial({ color: 0x1f6fff, depthTest: false, transparent: true, opacity: 0.95 }), 4);
  legHi.count = 0; legHi.renderOrder = 13; legHi.frustumCulled = false; g.add(legHi);
}
function setLegHi(p) {
  legHi.count = 0;
  if (p && PART_TYPES[p.type].flex && p.legs.every(l => l.socket)) {
    const o = new THREE.Object3D();
    p.legs.forEach((l, i) => { o.position.copy(sockets.get(l.socket).pos); o.position.z += 0.12; o.updateMatrix(); legHi.setMatrixAt(i, o.matrix); });
    legHi.count = p.legs.length; legHi.instanceMatrix.needsUpdate = true;
  }
  dirty = true;
}
// a selected LED or resistor shows a ring on each leg; pressing right on a ring moves just that leg
function legHandleAt(pt, touch) {
  if (!sel || sel.type !== 'part' || !PART_TYPES[sel.p.type].flex) return null;
  const pp = pitchPx();
  if (pp < (touch ? 14 : 9)) return null;
  const p = sel.p;
  let best = null, bd = 0.45 * pp;
  p.legs.forEach((l, i) => { const s = toScreen(sockets.get(l.socket).world), d = Math.hypot(s.x - pt.x, s.y - pt.y); if (d < bd) { bd = d; best = { kind: 'leg', part: p, leg: i }; } });
  return best;
}
function setNetHi(list, color) {
  const o = new THREE.Object3D(); let n = 0;
  for (const s of list) {
    if (n >= 900) break;
    o.position.copy(s.pos); o.position.z += 0.05;
    const k = s.kind === 'uno' ? 2.3 : 2.05; o.scale.set(k, k, 1); o.updateMatrix();
    hiNet.setMatrixAt(n++, o.matrix);
  }
  hiNet.count = n; hiNet.instanceMatrix.needsUpdate = true; hiNet.material.color.set(color); dirty = true;
}
function setRing(s, color) {
  if (!s) { ring.visible = false; dirty = true; return; }
  ring.position.copy(s.pos); ring.position.z += 0.08;
  const k = s.kind === 'uno' ? 1.12 : 1; ring.scale.set(k, k, 1);
  ring.material.color.set(color); ring.visible = true; dirty = true;
}
function netSockets(node) { const r = res.root(node); return [...sockets.values()].filter(s => s.kind !== 'foam' && res.root(s.node) === r); }

function buildPinLabels() {
  pinLabels = new THREE.Group();
  const short = { 'D1 TX': 'TX 1', 'D0 RX': 'RX 0' };
  for (const hd of HEADERS) hd.pins.forEach(([name, kind], i) => {
    const el = document.createElement('div');
    el.className = 'pl ' + (kind === 'pwm' ? 'dig' : kind);
    const sp = document.createElement('span');
    sp.textContent = short[name] || name.replace(/^~?D(\d)/, (m, d) => (kind === 'pwm' ? '~' : '') + d);
    el.appendChild(sp);
    const o = new CSS2DObject(el), top = hd.y > 26;
    o.position.set(hd.x0 + i * P, top ? BOARD.width + 1.6 : -1.6, T + 8.5);
    o.center.set(0.5, top ? 1 : 0);
    pinLabels.add(o);
  });
  uno.root.add(pinLabels);
}
const DIM_VIEWS = { L: ['iso', 'top', 'bottom', 'front', 'back'], W: ['iso', 'top', 'bottom', 'left', 'right'], H: ['iso', 'front', 'back', 'left', 'right'], D: ['iso', 'top'] };
const dimSets = {};
function buildDims() {
  dimGroup = new THREE.Group();
  const mat = new THREE.LineBasicMaterial({ color: 0xc8262d, depthTest: false, transparent: true, opacity: 0.95 });
  const { L, W, H } = BB;
  const set = (key, draw) => {
    const g = new THREE.Group(), segs = [];
    const seg = (a, b) => segs.push(new THREE.Vector3(...a), new THREE.Vector3(...b));
    const arrow = (a, b, k = 1.6) => {
      seg(a, b);
      const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), u = B.clone().sub(A).normalize();
      const n = Math.abs(u.z) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 0, 1);
      const side = u.clone().cross(n).normalize();
      for (const [p, s] of [[A, 1], [B, -1]]) for (const j of [1, -1]) segs.push(p.clone(), p.clone().addScaledVector(u, k * s).addScaledVector(side, 0.44 * k * j));
    };
    const label = (text, pos, small) => {
      const el = document.createElement('div'); el.className = 'dl' + (small ? ' s' : ''); el.textContent = text;
      const o = new CSS2DObject(el); o.position.set(...pos); g.add(o);
    };
    draw(seg, arrow, label);
    const lines = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(segs), mat); lines.renderOrder = 10;
    g.add(lines); dimGroup.add(g); dimSets[key] = g;
  };
  set('L', (seg, arrow, label) => { seg([0, -0.6, 0], [0, -12.6, 0]); seg([L, -0.6, 0], [L, -12.6, 0]); arrow([0, -11.6, 0], [L, -11.6, 0]); label('165.1 mm', [L / 2, -11.6, 0]); });
  set('W', (seg, arrow, label) => { seg([L + 0.6, 0, 0], [L + 13, 0, 0]); seg([L + 0.6, W, 0], [L + 13, W, 0]); arrow([L + 12, 0, 0], [L + 12, W, 0]); label('54.5 mm', [L + 12, W * 0.75, 0]); });
  set('H', (seg, arrow, label) => { seg([L, W, H], [L + 7, W, H]); seg([L, W, 0], [L + 7, W, 0]); arrow([L + 6, W, 0], [L + 6, W, H], 1.2); label('9.3 mm with tape', [L + 6, W + 1, H / 2], true); });
  set('D', (seg, arrow, label) => {
    const y0 = (ROWS.e + ROWS.f) / 2;
    arrow([colX(63), y0, H], [colX(62), y0, H], 0.6); label('2.54 mm pitch', [colX(62) - 1.27, y0 - 2.4, H], true);
    seg([colX(1) + 0.9, ROWS.f, H], [L + 4.4, ROWS.f, H]); seg([colX(1) + 0.9, ROWS.e, H], [L + 4.4, ROWS.e, H]);
    arrow([L + 3.4, ROWS.f, H], [L + 3.4, ROWS.e, H], 1.0); label('7.62 mm', [L + 3.6, y0, H], true);
  });
  bb.root.add(dimGroup);
}
function showDims() { dimGroup.visible = state.dims; for (const k in dimSets) dimSets[k].visible = DIM_VIEWS[k].includes(state.view); }
function buildTags() {
  for (const [key, rails] of [['top', ['tp', 'tn']], ['bottom', ['bp', 'bn']]]) {
    const el = document.createElement('div'); el.className = 'vt';
    const lines = rails.map(k => { const l = document.createElement('span'); el.appendChild(l); return [k, l]; });
    const y = (RAILS.find(r => r.key === rails[0]).y + RAILS.find(r => r.key === rails[1]).y) / 2;
    const o = new CSS2DObject(el); o.position.set(BB_AT.x + BB.L + 1.6, BB_AT.y + y, BB.H); o.center.set(0, 0.5);
    bench.add(o); tagEls[key] = { el, o, lines };
  }
}
function voltageOf(node) {                             // volts, NaN on a short, null if unpowered or not held at a voltage
  if (!net || !net.boardOn) return null;
  const r = net.root(node);
  if (net.shortRoots.has(r)) return NaN;
  const sol = sim.ensure();
  if (!sol.on || !sol.driven.has(r)) return null;
  return Math.round(sol.volt(r) * 100) / 100;
}
const vText = v => (Number.isNaN(v) ? 'short!' : Math.abs(v) < 0.05 ? '0 V' : `${(Math.round(v * 10) / 10).toFixed(1).replace(/\.0$/, '')} V`);
function updateTags() {
  for (const key of ['top', 'bottom']) {
    const { el, o, lines } = tagEls[key];
    let any = false;
    for (const [k, l] of lines) {
      const v = voltageOf('bb:rail-' + k), sign = RAILS.find(r => r.key === k).sign;
      l.hidden = v === null; if (v === null) continue;
      any = true;
      l.textContent = `${sign} ${vText(v)}`;
      l.className = Number.isNaN(v) ? 'vbad' : Math.abs(v) < 0.05 ? 'v0' : v > 4.5 ? 'v5' : 'v33';
    }
    const show = state.show === 'bench' && any && !state.dims;
    o.visible = show; el.hidden = !show;
  }
}
function voltColor(v) { return v === null ? null : Number.isNaN(v) ? new THREE.Color(0xd22be0) : Math.abs(v) < 0.05 ? new THREE.Color(0x2f7dff) : v > 4.5 ? new THREE.Color(0xff3b30) : new THREE.Color(0xff9f0a); }
function updateXray() {
  if (xrayOn !== state.xray) { bb.setXray(state.xray); xrayOn = state.xray; }
  if (state.xray && net) bb.tintClips(n => voltColor(voltageOf('bb:' + n)));
}

// ---------- camera views ----------
function updateBounds() {
  const b = new THREE.Box3();
  const addB = (x0, y0, z0, x1, y1, z1) => { for (const x of [x0, x1]) for (const y of [y0, y1]) for (const z of [z0, z1]) b.expandByPoint(bench.localToWorld(new THREE.Vector3(x, y, z))); };
  addB(BB_AT.x, BB_AT.y, 0, BB_AT.x + BB.L, BB_AT.y + BB.W, BB.H);
  if (state.dims) addB(BB_AT.x, BB_AT.y - 14, 0, BB_AT.x + BB.L + 15, BB_AT.y + BB.W + 2, BB.H + 2);
  if (state.show === 'bench') {
    addB(-26, 0, 0, BOARD.length, BOARD.width, 14.9);
    addB(FOAM.x0, FOAM.y0, 0, FOAM.x1, FOAM.y1, FOAM.z + 9);
    if (wires.length) b.union(new THREE.Box3().setFromObject(wireGroup));
    if (state.labels) addB(10, -8, HDR_TOP, BOARD.length, BOARD.width + 8, HDR_TOP);
  }
  center = b.getCenter(new THREE.Vector3());
  corners = [];
  for (const x of [b.min.x, b.max.x]) for (const y of [b.min.y, b.max.y]) for (const z of [b.min.z, b.max.z]) corners.push(new THREE.Vector3(x, y, z).sub(center));
}
function basis(dir) {
  const z = dir.clone().normalize();
  const x = new THREE.Vector3(0, 1, 0).cross(z);
  if (x.lengthSq() < 1e-10) x.set(1, 0, 0);
  x.normalize();
  return { x, y: z.clone().cross(x), z };
}
function fitDistance(dir, fov) {
  const { x, y, z } = basis(dir);
  const t = Math.tan(THREE.MathUtils.degToRad(fov / 2)), a = camera.aspect, pad = 14;
  const fx = Math.max(0.3, (inset.w - 2 * pad) / inset.w);
  const fy = Math.max(0.3, (inset.h - inset.top - inset.bottom - 2 * pad) / inset.h);
  let d = 0;
  for (const c of corners) { const dz = c.dot(z); d = Math.max(d, dz + Math.abs(c.dot(x)) / (t * a * fx), dz + Math.abs(c.dot(y)) / (t * fy)); }
  return d;
}
function slerpDir(a, b, s) {
  const dot = THREE.MathUtils.clamp(a.dot(b), -1, 1);
  if (dot > 0.9999) return a.clone().lerp(b, s).normalize();
  if (dot < -0.999) {
    const perp = Math.abs(a.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(0, 0, 1);
    const mid = perp.sub(a.clone().multiplyScalar(perp.dot(a))).normalize();
    return s < 0.5 ? slerpDir(a, mid, s * 2) : slerpDir(mid, b, (s - 0.5) * 2);
  }
  const th = Math.acos(dot), sn = Math.sin(th);
  return a.clone().multiplyScalar(Math.sin((1 - s) * th) / sn).add(b.clone().multiplyScalar(Math.sin(s * th) / sn)).normalize();
}
// On a portrait screen the 3D, top and bottom views turn a quarter so the long breadboard runs up the screen.
const PORTRAIT = { iso: [-0.72, 0.95, 0.22], top: [-1e-4, 1, 0], bottom: [-1e-4, -1, 0] };
const portrait = () => inset.w / inset.h < 0.9;
function goView(name, instant) {
  const v0 = VIEWS[name] || VIEWS.iso;
  const v = portrait() && PORTRAIT[name] ? { ...v0, dir: PORTRAIT[name] } : v0;
  userMoved = false;
  state.view = name in VIEWS ? name : 'iso';
  updateBounds();
  const dir1 = new THREE.Vector3(...v.dir).normalize(), d1 = fitDistance(dir1, v.fov);
  const has = camera.position.lengthSq() > 0;
  const dir0 = has ? camera.position.clone().sub(controls.target).normalize() : dir1.clone();
  const d0 = has ? camera.position.distanceTo(controls.target) : d1;
  const h = (d, f) => 2 * d * Math.tan(THREE.MathUtils.degToRad(f / 2));
  tween = { s: 0, dur: instant || reduced ? 0 : 0.8, dir0, dir1, h0: h(d0, camera.fov), h1: h(d1, v.fov), f0: camera.fov, f1: v.fov, t0: controls.target.clone(), t1: center.clone() };
  document.querySelectorAll('[data-view]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.view === state.view)));
  showDims(); setCap();
  if (!tween.dur) stepTween(1e9);
}
function stepTween(dt) {
  const tw = tween; if (!tw) return;
  tw.s = tw.dur ? Math.min(1, tw.s + dt / tw.dur) : 1;
  const e = ease(tw.s);
  const fov = THREE.MathUtils.lerp(tw.f0, tw.f1, e);
  const hgt = Math.exp(THREE.MathUtils.lerp(Math.log(tw.h0), Math.log(tw.h1), e));
  const d = hgt / (2 * Math.tan(THREE.MathUtils.degToRad(fov / 2)));
  controls.target.lerpVectors(tw.t0, tw.t1, e);
  camera.fov = fov;
  camera.position.copy(controls.target).addScaledVector(slerpDir(tw.dir0, tw.dir1, e), d);
  camera.lookAt(controls.target);
  camera.updateProjectionMatrix();
  if (tw.s >= 1) { tween = null; controls.update(); }
  dirty = true;
}

// ---------- toggles, tabs and buttons ----------
function applyToggles(reframe) {
  const onBench = state.show === 'bench';
  uno.root.visible = wireGroup.visible = partsGroup.visible = usb.group.visible = onBench;
  bench.getObjectByName('parts_tray').visible = onBench;
  pinLabels.visible = state.labels && onBench;
  for (const p of parts) p.tag.visible = state.labels && onBench && !inTray(p);
  showDims();
  updateXray();
  $('tXray').setAttribute('aria-pressed', String(state.xray));
  $('tLabels').setAttribute('aria-pressed', String(state.labels));
  $('tLabels').hidden = !onBench;
  $('tDims').setAttribute('aria-pressed', String(state.dims));
  $('tUsb').hidden = !onBench;
  document.querySelectorAll('[data-show]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.show === state.show)));
  if (net) { updateTags(); setCap(); }
  if (reframe && !userMoved) goView(state.view); else updateBounds();
  dirty = true;
}
function setShow(v) {
  if (drag) cancelDrag();
  state.show = v === 'board' ? 'board' : 'bench';
  if (state.show === 'board' && sel && !((sel.type === 'sock' && sockets.get(sel.id)?.kind === 'bb') || sel.type === 'bbpart')) sel = null;
  applyToggles(); goView(state.view); renderSel(); save();
}
function setTab(t) {
  state.tab = t;
  for (const k of ['build', 'code', 'board']) {
    $('tab-' + k).setAttribute('aria-selected', String(k === t));
    $('pane-' + k).hidden = k !== t;
  }
  if (t === 'code') { $('serDot').hidden = true; const s = $('serial'); s.scrollTop = s.scrollHeight; }
}
function wireUI() {
  document.querySelectorAll('[data-view]').forEach(b => b.addEventListener('click', () => goView(b.dataset.view)));
  $('tUsb').addEventListener('click', () => setUsb(!(state.usb || (usbAnim && usbAnim.on))));
  $('tRun').addEventListener('click', () => upload(true));
  $('tXray').addEventListener('click', () => { state.xray = !state.xray; applyToggles(); save(); });
  $('tLabels').addEventListener('click', () => { state.labels = !state.labels; applyToggles(true); save(); });
  $('tDims').addEventListener('click', () => { state.dims = !state.dims; applyToggles(true); save(); });
  document.querySelectorAll('[data-show]').forEach(b => b.addEventListener('click', () => setShow(b.dataset.show)));
  for (const k of ['build', 'code', 'board']) $('tab-' + k).addEventListener('click', () => { setTab(k); save(); });
  // parts bin
  const led = $('binLed');
  for (const c of Object.keys(LED_COLORS)) {
    const b = document.createElement('button');
    b.className = 'swatch'; b.style.setProperty('--c', LED_COLORS[c].body); b.setAttribute('aria-label', `Add a ${c} LED`); b.title = `${LED_COLORS[c].name} LED`;
    b.addEventListener('click', () => newPart('led', { color: c }));
    led.appendChild(b);
  }
  const ohms = $('binOhms');
  for (const v of RESISTOR_VALUES) { const o = document.createElement('option'); o.value = v; o.textContent = ohmsText(v); if (v === 220) o.selected = true; ohms.appendChild(o); }
  $('binRes').addEventListener('click', () => newPart('resistor', { ohms: +ohms.value }));
  $('binBtn').addEventListener('click', () => newPart('button', {}));
  $('binRgb').addEventListener('click', () => newPart('rgb', {}));
  const sw = $('swatches');
  for (const c of Object.keys(WIRE_COLORS)) {
    const b = document.createElement('button');
    b.className = 'swatch'; b.style.setProperty('--c', WIRE_COLORS[c]); b.setAttribute('aria-label', `Add a ${c} wire`); b.title = `${NAMES[c]} wire`;
    b.addEventListener('click', () => {
      if (wires.length >= 40) return toast('That’s plenty of wires — remove one first');
      if (state.show !== 'bench') setShow('bench');
      const w = addWire(c, ...freeSpot()); select({ type: 'wire', w }); refresh(); toast(`${NAMES[c]} wire added on the desk beside the tray`);
    });
    sw.appendChild(b);
  }
  $('bClear').addEventListener('click', () => { const snap = serialize(); resetBench(); toast('Bench cleared', { label: 'Undo', fn: () => restore(snap) }); });
  // code
  const exSel = $('exSel');
  for (const ex of EXAMPLES) { const o = document.createElement('option'); o.value = ex.id; o.textContent = ex.title; exSel.appendChild(o); }
  exSel.addEventListener('change', () => { code.ex = exSel.value; $('exDesc').textContent = exampleById(code.ex).desc; save(); });
  $('exBuild').addEventListener('click', () => runExample(exampleById(exSel.value), true));
  $('exOpen').addEventListener('click', () => runExample(exampleById(exSel.value), false));
  $('bUpload').addEventListener('click', () => upload(false));
  $('bStop').addEventListener('click', () => {
    if (sim.running) sim.halt();
    else if (code.uploaded) { code.runErr = null; showCodeMsg(); if (!state.usb && !(usbAnim && usbAnim.on)) setUsb(true); sim.resume(); }
    updateRunUi(); setCap();
  });
  $('bNew').addEventListener('click', () => { const prev = editor.value; editor.value = BLANK; saveSoon(); toast('New sketch', { label: 'Undo', fn: () => { editor.value = prev; saveSoon(); } }); });
  $('serClear').addEventListener('click', () => { $('serial').textContent = ''; serialBuf = ''; });
  $('serForm').addEventListener('submit', e => { e.preventDefault(); const t = $('serIn').value; if (t) { sim.send(t + '\n'); serialOut(`> ${t}\n`, 'in'); $('serIn').value = ''; code.uploadFx = Math.max(code.uploadFx, performance.now() + 150); } });
  window.addEventListener('keydown', e => {
    if (e.key === 'Escape' && drag) { cancelDrag(); return; }
    if (e.target.closest && e.target.closest('input,textarea,button,select')) return;
    const k = { '1': 'iso', '2': 'top', '3': 'bottom', '4': 'front', '5': 'back', '6': 'left', '7': 'right' }[e.key];
    if (k) goView(k);
  });
}

// ---------- dragging: wire ends, parts, part legs; pressing buttons ----------
const ray = new THREE.Raycaster();
const ndc = pt => new THREE.Vector2((pt.x / inset.w) * 2 - 1, -(pt.y / inset.h) * 2 + 1);
function canvasPt(e) { const r = $('gl').getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }
function toScreen(world) { const v = world.clone().project(camera); return { x: (v.x + 1) / 2 * inset.w, y: (1 - v.y) / 2 * inset.h, z: v.z }; }
function grabPoint(e) { return bench.localToWorld(e.T.clone().addScaledVector(e.U, 5.5)); }
function partPoint(p) { return bench.localToWorld(p.model.body.position.clone().add(new THREE.Vector3(0, 0, p.type === 'button' ? 2 : p.type === 'resistor' ? 0 : 5))); }
// what is under the pointer: a wire end, a part (body or one of its legs), or nothing
function grabTarget(pt, touch) {
  const handle = legHandleAt(pt, touch);
  if (handle) return handle;
  ray.setFromCamera(ndc(pt), camera);
  const hits = ray.intersectObjects([wireGroup, partsGroup], true);
  for (const h of hits) {
    const o = h.object, ud = o.userData;
    if (ud.wire) {
      if (ud.end >= 0) { const e = ud.wire.ends[ud.end]; if (!e.anim) return { kind: 'end', end: e }; }
      continue;
    }
    if (ud.part) {
      const p = ud.part;
      if (o.name === 'legs' && PART_TYPES[p.type].flex) {
        const lp = bench.worldToLocal(h.point.clone());
        const k = p.legs.map(l => sockets.get(l.socket).pos.distanceTo(lp)).reduce((bi, d, i, a) => (d < a[bi] ? i : bi), 0);
        return { kind: 'leg', part: p, leg: k };
      }
      return { kind: 'part', part: p };
    }
  }
  let best = null, bd = touch ? 30 : 17;
  for (const w of wires) for (const e of w.ends) {
    if (e.anim) continue;
    const s = toScreen(grabPoint(e)); if (s.z > 1) continue;
    const d = Math.hypot(s.x - pt.x, s.y - pt.y);
    if (d < bd) { bd = d; best = { kind: 'end', end: e }; }
  }
  for (const p of parts) {
    const s = toScreen(partPoint(p)); if (s.z > 1) continue;
    const d = Math.hypot(s.x - pt.x, s.y - pt.y);
    if (d < bd * 0.85) { bd = d / 0.85; best = { kind: 'part', part: p }; }
  }
  return best;
}
const invBench = new THREE.Matrix4();
function rayBench(pt, z) {
  ray.setFromCamera(ndc(pt), camera);
  invBench.copy(bench.matrixWorld).invert();
  const r = ray.ray.clone().applyMatrix4(invBench);
  const p = r.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 0, 1), -z), new THREE.Vector3());
  return p && Math.hypot(p.x - BENCH_C[0], p.y - BENCH_C[1]) < 650 ? p : null;
}
function pitchPx() {
  const a = toScreen(bench.localToWorld(new THREE.Vector3(BB_AT.x + 80, BB_AT.y + 27, BB.H)));
  const b = toScreen(bench.localToWorld(new THREE.Vector3(BB_AT.x + 80 + P, BB_AT.y + 27, BB.H)));
  return Math.hypot(a.x - b.x, a.y - b.y);
}
function snapRadius(touch) { return THREE.MathUtils.clamp(pitchPx() * 1.1, 10, 26) + (touch ? 4 : 0); }
function socketsByScreen(pt, touch, ok) {
  const R = snapRadius(touch), out = [];
  for (const s of sockets.values()) {
    if (s.taken || !ok(s)) continue;
    const p = toScreen(s.world); if (p.z > 1) continue;
    const d = Math.hypot(p.x - pt.x, p.y - pt.y);
    if (d < R) out.push([d, s]);
  }
  return out.sort((a, b) => a[0] - b[0]).map(x => x[1]);
}
function findSocket(pt, touch) { return socketsByScreen(pt, touch, s => s.kind !== 'foam')[0] || null; }
const overBoard = p => (p.x > -6.5 && p.x < BOARD.length + 0.5 && p.y > -0.5 && p.y < BOARD.width + 0.5) ||
  (p.x > BB_AT.x - 0.5 && p.x < BB_AT.x + BB.L + 0.5 && p.y > BB_AT.y - 0.5 && p.y < BB_AT.y + BB.W + 0.5) || inFoam(p);

function onDown(e) {
  if (drag) { e.stopPropagation(); e.preventDefault(); return; }
  downAt = null;
  if (e.target !== $('gl') || !e.isPrimary || (e.pointerType === 'mouse' && e.button !== 0)) return;
  const pt = canvasPt(e), touch = e.pointerType !== 'mouse';
  const g = state.show === 'bench' ? grabTarget(pt, touch) : null;
  if (g) {
    e.stopPropagation(); e.preventDefault();
    try { $('view').setPointerCapture(e.pointerId); } catch (err) { /* not capturable */ }
    drag = { ...g, id: e.pointerId, x0: pt.x, y0: pt.y, touch, active: false, pt };
    if (g.kind === 'end') { drag.w = g.end.wire; drag.from = { socket: g.end.socket, parked: g.end.parked && { ...g.end.parked } }; }
    if (g.kind === 'part' && g.part.type === 'button') drag.pressTimer = setTimeout(() => { if (drag && !drag.active) { drag.pressing = true; pressButton(g.part, true); } }, 220);
    return;
  }
  downAt = { x: pt.x, y: pt.y, t: performance.now() };
}
function onMove(e) {
  if (drag && e.pointerId === drag.id) {
    const pt = canvasPt(e);
    if (drag.pressing) return;
    if (!drag.active) { if (Math.hypot(pt.x - drag.x0, pt.y - drag.y0) < 6) return; beginDrag(pt); }
    moveDrag(pt); return;
  }
  if (!e.buttons && e.pointerType === 'mouse' && state.show === 'bench' && e.target === $('gl')) {
    const g = grabTarget(canvasPt(e), false);
    $('gl').style.cursor = g ? (g.kind === 'part' && g.part.type === 'button' ? 'pointer' : 'grab') : '';
  }
}
function onUp(e) {
  if (drag && e.pointerId === drag.id) {
    const d = drag;
    clearTimeout(d.pressTimer);
    if (d.pressing) { drag = null; pressButton(d.part, false); return; }
    if (d.active) { endDrag(canvasPt(e)); return; }
    drag = null;
    if (d.kind === 'end') select({ type: 'wire', w: d.w });
    else {
      select({ type: 'part', p: d.part });
      if (d.part.type === 'button') { pressButton(d.part, true); timers.push(setTimeout(() => pressButton(d.part, false), 200)); }
    }
    return;
  }
  if (downAt) {
    const pt = canvasPt(e), moved = Math.hypot(pt.x - downAt.x, pt.y - downAt.y), dt = performance.now() - downAt.t;
    downAt = null;
    if (moved < 7 && dt < 600 && e.target === $('gl')) pick(pt);
  }
}
function onCancel(e) {
  if (drag && e.pointerId === drag.id) { clearTimeout(drag.pressTimer); if (drag.pressing) { const p = drag.part; drag = null; pressButton(p, false); } else cancelDrag(); }
  downAt = null;
}
function beginDrag(pt) {
  const d = drag;
  d.active = true;
  finishTween();
  sel = null;
  $('gl').style.cursor = 'grabbing';
  if (d.kind === 'end') release(d.end);
  else {
    const p = d.part;
    d.fromLegs = p.legs.map(l => l.socket);
    d.kindFrom = sockets.get(p.legs[0].socket).kind;
    if (d.kind === 'part') {
      d.offs = offsetsOf(p);
      const s0 = toScreen(sockets.get(p.legs[0].socket).world);
      d.gx = s0.x - d.x0; d.gy = s0.y - d.y0;              // keep the part where it was grabbed
      p.legs.forEach(l => { l.from = l.socket; releaseLeg(l); l.hover = sockets.get(l.from).pos.clone(); });
    } else {
      const l = p.legs[d.leg];
      l.from = l.socket; releaseLeg(l); l.hover = sockets.get(l.from).pos.clone();
    }
  }
  refresh(false);
}
function finishTween() { if (tween) { tween = null; controls.update(); } }
// find holes for every leg of a part being moved, keeping its shape
function fitPart(d, pt) {
  const p = d.part, rigid = !PART_TYPES[p.type].flex;
  const target = { x: pt.x + d.gx, y: pt.y + d.gy };
  for (const c of socketsByScreen(target, d.touch, s => true).slice(0, 10)) {
    const legs = [c];
    let ok = true;
    for (let j = 1; j < d.offs.length && ok; j++) {
      const s = socketNear(c.pos.x + d.offs[j][0], c.pos.y + d.offs[j][1], rigid ? 0.6 : 1.9, c.kind, legs);
      if (!s) ok = false; else legs.push(s);
    }
    if (!ok) continue;
    if (!rigid) {
      const span = legs[0].pos.distanceTo(legs[1].pos);
      if (span > PART_TYPES[p.type].maxSpan || span < 2) continue;
    }
    const q = bumps(p, legs.map(s => s.pos));
    if (q) { d.blocked = d.blocked || q; continue; }
    return legs;
  }
  return null;
}
function fitLeg(d, pt) {
  const p = d.part, other = sockets.get(p.legs[1 - d.leg].socket), max = PART_TYPES[p.type].maxSpan;
  for (const s of socketsByScreen(pt, d.touch, s => s.kind === other.kind && s.pos.distanceTo(other.pos) <= max && s.pos.distanceTo(other.pos) >= 2)) {
    const pts = d.leg ? [other.pos, s.pos] : [s.pos, other.pos], q = bumps(p, pts);
    if (q) { d.blocked = d.blocked || q; continue; }
    return s;
  }
  return null;
}
function moveDrag(pt) {
  const d = drag, eff = { x: pt.x, y: pt.y - (d.touch ? 38 : 0) };
  let label = null, focus = null, netNode = null;
  d.blocked = null;
  if (d.kind === 'end') {
    const e = d.end, s = findSocket(eff, d.touch);
    if (s) e.T.copy(s.pos).add(new THREE.Vector3(0, 0, PIN_LEN + 1.6));
    else { const q = rayBench(eff, 24); if (q) e.T.copy(q); }
    e.U.copy(UP);
    d.target = s; layoutWire(d.w);
    if (s) { label = s.label; focus = s; netNode = s.node; }
  } else if (d.kind === 'part') {
    const p = d.part, legs = fitPart(d, eff);
    d.target = legs;
    if (legs) legs.forEach((s, i) => { p.legs[i].hover = s.pos.clone().add(new THREE.Vector3(0, 0, 3)); });
    else {
      const q = rayBench({ x: eff.x + d.gx, y: eff.y + d.gy }, 14);
      if (q) d.offs.forEach((o, i) => { p.legs[i].hover = new THREE.Vector3(q.x + o[0], q.y + o[1], 14); });
    }
    layoutPart(p);
    if (legs) { label = legs[0].kind === 'foam' ? 'parts tray' : legs.map(s => s.label).filter((v, i, a) => a.indexOf(v) === i).slice(0, 2).join(' · '); focus = legs[0]; }
  } else {
    const p = d.part, l = p.legs[d.leg], s = fitLeg(d, eff);
    d.target = s;
    if (s) l.hover = s.pos.clone().add(new THREE.Vector3(0, 0, 2.5));
    else { const q = rayBench(eff, 12); if (q) l.hover = q; }
    layoutPart(p);
    if (s) { label = s.label; focus = s; netNode = s.kind !== 'foam' ? s.node : null; }
  }
  if (netNode) { setNetHi(netSockets(netNode), 0x22b357); } else hiNet.count = 0;
  if (focus) setRing(focus, 0x14963f); else setRing(null);
  loupe.on = d.touch || pitchPx() < 13;
  const tag = $('dragTag');
  tag.textContent = label || (d.kind === 'end' ? (() => { const q = rayBench(eff, 0); return q && !overBoard(q) ? 'Leave it on the desk' : 'Move over a free hole'; })()
    : d.blocked ? `Too close to ${d.blocked.name}` : d.kind === 'leg' ? 'Move over a free hole within reach' : 'Move over free holes');
  tag.hidden = false;
  if (loupe.on) {
    const size = d.touch ? 132 : 150, m = 8;
    let x = eff.x - size / 2, y = eff.y - size - 40;
    if (y < m) y = Math.min(inset.h - size - m, eff.y + 60);
    x = THREE.MathUtils.clamp(x, m, Math.max(m, inset.w - size - m)); y = THREE.MathUtils.clamp(y, m, Math.max(m, inset.h - size - m));
    Object.assign(loupe, { x, y, size });
    if (focus) loupe.target.copy(focus.world);
    else if (d.kind === 'end') loupe.target.copy(bench.localToWorld(d.end.T.clone().addScaledVector(UP, -PIN_LEN)));
    else loupe.target.copy(bench.localToWorld(d.part.legs[d.kind === 'leg' ? d.leg : 0].hover.clone()));
    const el = $('loupe'); el.hidden = false; el.style.left = x + 'px'; el.style.top = y + 'px'; el.style.width = el.style.height = size + 'px';
    tag.style.left = x + 'px'; tag.style.top = (y + size + 6) + 'px'; tag.classList.add('under');
  } else {
    $('loupe').hidden = true;
    tag.style.left = (eff.x + 14) + 'px'; tag.style.top = (eff.y - 12) + 'px'; tag.classList.remove('under');
  }
  dirty = true;
}
function hideDragUi() { $('loupe').hidden = true; $('dragTag').hidden = true; loupe.on = false; hiNet.count = 0; setRing(null); $('gl').style.cursor = ''; }
function endDrag(pt) {
  const d = drag; drag = null; hideDragUi();
  const eff = { x: pt.x, y: pt.y - (d.touch ? 38 : 0) };
  if (d.kind === 'end') {
    const e = d.end, s = d.target && !d.target.taken ? d.target : null;
    if (s) {
      e.socket = s.id; s.taken = e;
      animateEnd(e, s.pos, { dur: 0.12, lift: 0, done: () => { refresh(); select({ type: 'sock', id: s.id }); } });
      return;
    }
    const q = rayBench(eff, 0);
    if (q && !overBoard(q)) e.parked = { x: q.x, y: q.y };
    else { restoreEnd(e, d.from); toast(q ? 'No free hole there, so the wire end went back' : 'The wire end went back'); }
    layoutWire(e.wire); refresh();
    return;
  }
  const p = d.part;
  if (d.kind === 'part') {
    const legs = d.target && d.target.every(s => !s.taken) ? d.target : null;
    if (legs) legs.forEach((s, i) => occupy(p.legs[i], s));
    else { p.legs.forEach(l => occupy(l, sockets.get(l.from))); toast(d.blocked ? `Too close to ${d.blocked.name}, so it went back` : 'No room there, so it went back'); }
  } else {
    const l = p.legs[d.leg], s = d.target && !d.target.taken ? d.target : null;
    occupy(l, s || sockets.get(l.from));
    if (!s) toast(d.blocked ? `Too close to ${d.blocked.name}, so the leg went back` : 'That leg can’t reach there, so it went back');
  }
  p.legs.forEach(l => { l.hover = null; delete l.from; });
  layoutPart(p);
  refresh();
  select({ type: 'part', p });
}
function restoreEnd(e, from) {
  const s = from.socket && sockets.get(from.socket);
  if (s && !s.taken) { e.socket = s.id; s.taken = e; }
  else { const sp = freeSpot()[0]; e.parked = from.parked || { x: sp[0], y: sp[1] }; }
}
function cancelDrag() {
  if (!drag) return;
  const d = drag; drag = null; hideDragUi();
  clearTimeout(d.pressTimer);
  if (!d.active) return;
  if (d.kind === 'end') { restoreEnd(d.end, d.from); layoutWire(d.w); }
  else { d.part.legs.forEach(l => { if (l.from) occupy(l, sockets.get(l.from)); l.hover = null; delete l.from; }); layoutPart(d.part); }
  refresh();
}

// ---------- animations ----------
function animateEnd(e, to, { delay = 0, dur = 0.7, lift = 20, done } = {}) {
  const a = { e, t: -delay, dur: reduced ? 0.001 : dur, to: to.clone(), lift, done, p0: null, u0: null };
  e.anim = a; anims.push(a);
}
function stepAnims(dt) {
  for (const a of [...anims]) {
    a.t += dt;
    if (a.t < 0) continue;
    const e = a.e;
    if (!a.p0) { a.p0 = e.T.clone(); a.u0 = e.U.clone(); }
    const s = Math.min(1, a.t / a.dur), k = ease(s), j = 1 - k;
    const p1 = a.p0.clone(); p1.z += a.lift; const p2 = a.to.clone(); p2.z += a.lift + PIN_LEN;
    e.T.set(0, 0, 0).addScaledVector(a.p0, j * j * j).addScaledVector(p1, 3 * j * j * k).addScaledVector(p2, 3 * j * k * k).addScaledVector(a.to, k * k * k);
    e.U.copy(a.u0).lerp(UP, Math.min(1, s * 3)).normalize();
    if (s >= 1) { e.anim = null; anims.splice(anims.indexOf(a), 1); layoutWire(e.wire); if (a.done) a.done(); }
    else layoutWire(e.wire);
  }
}
function finishAnims() {
  for (const a of anims) a.e.anim = null;
  anims.length = 0;
  while (timers.length) clearTimeout(timers.pop());
  wires.forEach(layoutWire);
}

// ---------- bench contents ----------
function clearBench() {
  cancelDrag(); finishAnims();
  for (const w of [...wires]) removeWire(w, true);
  for (const p of [...parts]) removePart(p, true);
  for (const k in counters) counters[k] = 0;
  sel = null;
}
function stockTray() {
  addPart('led', { color: 'red' }); addPart('led', { color: 'green' }); addPart('led', { color: 'yellow' });
  addPart('resistor', { ohms: 220 }); addPart('resistor', { ohms: 220 }); addPart('resistor', { ohms: 10000 });
  addPart('button', {});
}
function resetBench() {
  clearBench();
  addWire('red', ...SPOTS[0]); addWire('black', ...SPOTS[1]);
  stockTray();
  refresh();
  if (!userMoved) goView(state.view);
}
// resolve an example's socket reference to a socket id
function resolveRef(ref, used) {
  if (typeof ref === 'string') return sockets.has(ref) ? ref : null;
  if (ref.pin) {
    const order = ['hdrPow', 'hdrAna', 'hdrDigLo', 'hdrDigHi'];
    const list = [...sockets.values()].filter(s => s.kind === 'uno' && (pinName(s.pin.name).split(' ')[0] === ref.pin || s.pin.name === ref.pin))
      .sort((a, b) => order.indexOf(a.pin.header) - order.indexOf(b.pin.header));
    const free = list.filter(s => !s.taken && !used.has(s.id));
    return (free[ref.n || 0] || free[0] || {}).id || null;
  }
  if (ref.rail) {
    let best = null;
    for (let k = 0; k < 50; k++) {
      const id = ref.rail + (k + 1), s = sockets.get(id);
      if (s.taken || used.has(id)) continue;
      const d = Math.abs(railCol(k) - ref.col);
      if (!best || d < best[0]) best = [d, id];
    }
    return best ? best[1] : null;
  }
  return null;
}
function buildCircuit(b) {
  clearBench();
  const used = new Set();
  for (const [a, z, color] of b.wires) {
    const ia = resolveRef(a, used); if (ia) used.add(ia);
    const iz = resolveRef(z, used); if (iz) used.add(iz);
    if (ia && iz) addWire(color, ia, iz);
  }
  for (const pt of b.parts) {
    const ids = pt.legs.map(r => { const id = resolveRef(r, used); if (id) used.add(id); return id; });
    addPart(pt.type, pt.props || {}, ids.every(Boolean) ? ids : null, pt.rot || 0);
  }
  addWire('red', ...freeSpot()); addWire('black', ...freeSpot());
  stockTray();
}
function runExample(ex, build) {
  const snap = serialize();
  setTab('code');
  editor.value = ex.code;
  code.ex = ex.id; $('exSel').value = ex.id; $('exDesc').textContent = ex.desc;
  const b = buildOf(ex);
  if (build && (b.wires.length || b.parts.length)) {
    if (state.show !== 'bench') setShow('bench');
    buildCircuit(b);
    refresh();
    if (!userMoved) goView(state.view);
  }
  if (build) {
    upload(true);
    if (matchMedia('(max-width: 899px)').matches) $('stage').scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
  } else { updateRunUi(); save(); }
  toast(build ? `${ex.title}: built and uploaded` : `${ex.title}: code opened — press Upload to run it`, { label: 'Undo', fn: () => restore(snap) });
}

// ---------- simulation -> page ----------
function refreshNet() {
  const wl = wires.map(w => ({ ends: w.ends.map(e => ({ socket: e.anim ? null : e.socket })) }));
  const pl = parts.map(p => ({ id: p.id, type: p.type, props: p.props, pressed: p.pressed, legs: p.legs.map(l => ({ socket: l.socket })) }));
  net = analyze(sockets, wl, pl, state.usb);
  res = net;
  sim.setNet(net);
  sim.setPower(state.usb && net.boardOn);
}
function refresh(doSave = true) {
  refreshNet();
  updateTags(); updateXray(); renderWires(); renderSel(); updateChecks(); setCap(); updateRunUi();
  $('tUsb').setAttribute('aria-pressed', String(state.usb || !!(usbAnim && usbAnim.on)));
  $('tUsb').textContent = state.usb || (usbAnim && usbAnim.on) ? 'Unplug USB' : 'Plug in USB';
  if (doSave) save();
  dirty = true;
}
const partById = id => parts.find(p => p.id === id);
function ledCurrents() {                // average current per LED part: { partId: [ch0, ch1, ch2] }
  const out = new Map(), lv = sim.level;
  net.led.forEach((e, k) => { if (!out.has(e.part)) out.set(e.part, [0, 0, 0]); out.get(e.part)[e.ch] = lv[k] || 0; });
  return out;
}
const mA = i => (i * 1000 < 0.1 && i > 0 ? '<0.1 mA' : `${(i * 1000).toFixed(i < 0.01 ? 1 : 0)} mA`);
function hint() {
  if (state.show !== 'bench') return VIEWS[state.view].cap;
  if (net.dead) return 'Short circuit: 5V is wired straight to GND. Pull a wire out.';
  if (!state.usb) return 'The UNO has no power — press Upload, or Plug in USB';
  if (code.error) return `Sketch error${code.error.line ? ` on line ${code.error.line}` : ''} — see the Code tab`;
  if (code.runErr && !sim.running) return 'Your sketch stopped with an error — see the Code tab';
  if (sim.running) return `Running: ${progName()} · ${fmtTime(sim.time)}`;
  if (sim.halted) return 'Stopped — press Upload to run your sketch again';
  return 'Drag parts from the tray onto the breadboard';
}
function setCap() { if (net) $('cap').textContent = hint(); }
const fmtTime = ms => (ms < 60000 ? `${(ms / 1000).toFixed(1)} s` : `${Math.floor(ms / 60000)} min ${Math.floor(ms / 1000) % 60} s`);
function progName() { const ex = EXAMPLES.find(x => x.code === code.uploaded); return ex ? ex.title : 'your sketch'; }
// live checks: shorts, missing resistors, backwards LEDs, overloaded pins, floating inputs
let checkSig = '';
function updateChecks() {
  const out = [];
  const add = (cls, msg) => out.push([cls, msg]);
  if (net.dead) add('bad', 'Short circuit: 5V is connected straight to GND. On a real board the USB fuse would cut the power and the ON light would go out. Pull out the wire that links them.');
  else if (net.shorts.length) add('bad', `Short circuit between ${net.shorts[0].join(' and ')}. Pull out the wire that links them.`);
  if (!state.usb && !(usbAnim && usbAnim.on)) add('info', 'The USB cable is unplugged, so the UNO has no power. Press Upload (or Plug in USB) to switch it on.');
  const sol = sim.ensure(), cur = ledCurrents();
  for (const p of parts) {
    if (p.legs.some(l => !l.socket) || sockets.get(p.legs[0].socket).kind === 'foam') continue;
    const L = p.legs.map(l => net.root(sockets.get(l.socket).node));
    if ((p.type === 'led' || p.type === 'resistor') && L[0] === L[1]) add('warn', `${p.name} has both legs in holes that are already joined (the same strip), so no current goes through it. Put its legs in different columns.`);
    if (p.type === 'button' && L[0] === L[2] && !p.pressed) add('warn', `${p.name}: both sides are already joined, so pressing it changes nothing. Turn it so it bridges the middle gap.`);
    if (p.type === 'led' || p.type === 'rgb') {
      const c = cur.get(p.id) || [0, 0, 0], peak = Math.max(...c);
      if (peak > 0.03) add('bad', `${p.name} has ${mA(peak)} going through it — far too much (aim for about 10–20 mA). Add a 220 Ω resistor in series or it will burn out.`);
      if (sol.on && p.type === 'led' && sol.driven.has(L[0]) && sol.driven.has(L[1]) && sol.volt(L[1]) - sol.volt(L[0]) > 1.2)
        add('warn', `${p.name} is in backwards: its long leg (+) should face the positive side. Tap it and press Flip.`);
    }
  }
  if (sol.on) {
    for (let pn = 0; pn < 20; pn++) if (Math.abs(sol.pinI[pn]) > 0.04) add('bad', `Pin ${pn < 14 ? pn : 'A' + (pn - 14)} is ${sol.pinI[pn] > 0 ? 'supplying' : 'sinking'} ${mA(Math.abs(sol.pinI[pn]))} — over the 40 mA a pin can take. Add a resistor.`);
    if (sol.supplyI > 0.45) add('bad', `The 5V pin is supplying ${mA(sol.supplyI)} — the USB fuse trips at about 500 mA.`);
    const now = sim.now();
    for (const [pn, t] of sim.reads || []) {
      if (now - t > 1500) continue;
      if (!sol.driven.has(net.root(pinNode(pn)))) add('warn', `Your sketch reads pin ${pn < 14 ? pn : 'A' + (pn - 14)}, but nothing holds it HIGH or LOW, so it gives random values (it’s “floating”). Use INPUT_PULLUP, or a resistor to GND.`);
    }
  }
  if (!out.length) add('ok', !state.usb ? 'Everything is wired safely.' : sim.running ? 'Running — no problems found.' : 'Powered, and no problems found.');
  const sig = JSON.stringify(out.slice(0, 6));
  if (sig === checkSig) return;
  checkSig = sig;
  const box = $('check'); box.replaceChildren();
  box.append(txt('h3', '', 'Circuit check'));
  const ul = document.createElement('ul');
  for (const [cls, msg] of out.slice(0, 6)) { const li = txt('li', cls, msg); ul.append(li); }
  box.append(ul);
}
function endText(e) { return e.socket ? sockets.get(e.socket).label : e.anim ? 'moving…' : 'loose'; }
function partWhere(p) {
  const s = p.legs.map(l => l.socket && sockets.get(l.socket));
  if (s.some(x => !x)) return 'moving…';
  if (s[0].kind === 'foam') return 'in the parts tray';
  return s.map(x => x.label.replace(/^UNO /, '')).join(', ');
}
function renderWires() {
  const ul = $('wireList'); ul.replaceChildren();
  const row = (dotColor, text, onSel, onRemove, what) => {
    const li = document.createElement('li');
    const b = document.createElement('button'); b.className = 'wl-main';
    const dot = document.createElement('i'); dot.style.setProperty('--c', dotColor);
    b.append(dot, txt('span', '', text));
    b.addEventListener('click', onSel);
    const x = document.createElement('button'); x.className = 'wl-x'; x.textContent = 'Remove'; x.setAttribute('aria-label', `Remove ${what}`);
    x.addEventListener('click', onRemove);
    li.append(b, x); ul.appendChild(li);
  };
  for (const p of parts) {
    const col = p.type === 'led' ? LED_COLORS[p.props.color].body : p.type === 'resistor' ? '#4a8fd0' : p.type === 'rgb' ? 'conic-gradient(#e33, #3c3, #36f, #e33)' : '#1b1b1e';
    const what = p.type === 'resistor' ? `${p.name} · ${ohmsText(p.props.ohms)}` : p.type === 'led' ? `${p.name} · ${LED_COLORS[p.props.color].name.toLowerCase()} LED` : p.type === 'rgb' ? `${p.name} · RGB LED` : `${p.name} · push button`;
    row(col, `${what}: ${partWhere(p)}`, () => { if (state.show !== 'bench') setShow('bench'); select({ type: 'part', p }); }, () => removePart(p), p.name);
  }
  for (const w of wires) row(WIRE_COLORS[w.color], `${NAMES[w.color]} wire: ${endText(w.ends[0])} → ${endText(w.ends[1])}`, () => { if (state.show !== 'bench') setShow('bench'); select({ type: 'wire', w }); }, () => removeWire(w), `the ${w.color} wire`);
  if (!ul.children.length) ul.appendChild(txt('li', 'empty', 'Nothing on the bench — add parts above.'));
}

// ---------- tap to identify / probe ----------
function isShown(o) { for (let p = o; p; p = p.parent) if (!p.visible) return false; return true; }
function ownerOf(o) { for (let p = o; p; p = p.parent) { if (p === bb.root) return 'bb'; if (p === uno.root) return 'uno'; if (p === usb.group) return 'usb'; } return null; }
function pick(pt) {
  ray.setFromCamera(ndc(pt), camera);
  const objs = state.show === 'bench' ? [wireGroup, partsGroup, usb.group, uno.root, bb.root, bench.getObjectByName('parts_tray')] : [bb.root];
  for (const h of ray.intersectObjects(objs, true)) {
    const o = h.object;
    if (!o.isMesh || !isShown(o)) continue;
    if (o.userData.wire) return select({ type: 'wire', w: o.userData.wire });
    if (o.userData.part && typeof o.userData.part === 'object') return select({ type: 'part', p: o.userData.part });
    if (o.userData.tray) return select({ type: 'tray' });
    const owner = ownerOf(o);
    if (owner === 'usb') return select({ type: 'usb' });
    let p = o; while (p && !p.userData.part) p = p.parent;
    if (owner === 'bb') {
      const lp = bb.root.worldToLocal(h.point.clone());
      const hole = lp.z > BB.H - BB.pocket - 0.6 || o.isInstancedMesh ? holeAt(lp.x, lp.y) : null;
      if (hole) return select({ type: 'sock', id: hole.id });
      return select({ type: 'bbpart', key: p ? p.userData.part : 'terminal' });
    }
    if (owner === 'uno' && p) {
      const key = p.userData.part, hd = HEADERS.find(x => x.key === key);
      if (hd) {
        const lp = uno.root.worldToLocal(h.point.clone());
        const i = THREE.MathUtils.clamp(Math.round((lp.x - hd.x0) / P), 0, hd.pins.length - 1);
        return select({ type: 'sock', id: `uno:${key}:${i}` });
      }
      if (key === 'reset' && state.usb && code.uploaded) { sim.restart(); serialOut('\n— reset —\n', 'note'); updateRunUi(); }
      if (INFO[key]) return select({ type: 'unopart', key });
    }
  }
  select(null);
}
function select(s) { sel = s; renderSel(); }
function clearSelVisuals() {
  if (selBox) { scene.remove(selBox); selBox.geometry.dispose(); selBox = null; }
  setLegHi(null);
  if (!drag || !drag.active) { hiNet.count = 0; setRing(null); }
}
function boxAround(obj, pad = 0.6) {
  const b = new THREE.Box3().setFromObject(obj).expandByScalar(pad);
  selBox = new THREE.Box3Helper(b, 0xc8262d);
  selBox.material.depthTest = false; selBox.material.transparent = true; selBox.renderOrder = 11;
  scene.add(selBox);
}
function txt(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; e.textContent = text; return e; }
function kv(rows) {
  const dl = document.createElement('dl'); dl.className = 'kv';
  for (const [k, v] of rows) { const dd = txt('dd', '', typeof v === 'function' ? v() : v); if (typeof v === 'function') live.push(() => { dd.textContent = v(); }); dl.append(txt('dt', '', k), dd); }
  return dl;
}
function btn(label, cls, fn) { const b = txt('button', cls || 'cb', label); b.type = 'button'; b.addEventListener('click', fn); return b; }
function runLive() { for (const f of live) f(); }
function fmtV(v) {
  if (!state.usb) return 'No power — the USB cable is unplugged';
  if (net.dead) return 'No power — short circuit';
  if (v === null) return 'Not connected to anything that sets a voltage';
  if (Number.isNaN(v)) return 'Short circuit!';
  return Math.abs(v) < 0.05 ? '0 V (ground)' : `${v.toFixed(2)} V`;
}
function nodeName(n) { if (n.startsWith('uno:')) { const k = n.slice(4); return 'UNO ' + ({ '3V3': '3.3V' }[k] || k); } return netName(n.slice(3)); }
function renderSel() {
  clearSelVisuals();
  live = [];
  const card = $('card'); card.replaceChildren();
  if (sel && sel.type === 'wire' && !wires.includes(sel.w)) sel = null;
  if (sel && sel.type === 'part' && !parts.includes(sel.p)) sel = null;
  if (!sel || !net) {
    card.append(txt('p', 'role', 'Tap any hole, pin, wire or part'), txt('h2', '', 'Nothing selected'),
      txt('p', 'd', 'Tap a breadboard hole to light up everything it’s connected to and read its voltage. Tap a part to change it or see the current through it.'));
    dirty = true; return;
  }
  if (sel.type === 'sock') return cardSocket(card, sockets.get(sel.id));
  if (sel.type === 'wire') return cardWire(card, sel.w);
  if (sel.type === 'part') return cardPart(card, sel.p);
  if (sel.type === 'usb') {
    const [name, role, text, facts] = USB_INFO;
    card.append(txt('p', 'role', role), txt('h2', '', name), txt('p', 'd', text), kv(facts), btn(state.usb ? 'Unplug USB' : 'Plug in USB', 'cb', () => setUsb(!state.usb)));
    boxAround(usb.plug); dirty = true; return;
  }
  const info = sel.type === 'tray' ? TRAY_INFO : sel.type === 'bbpart' ? BB_INFO[sel.key] : INFO[sel.key];
  if (!info) { sel = null; return renderSel(); }
  const [name, role, text, facts] = info;
  card.append(txt('p', 'role', role), txt('h2', '', name), txt('p', 'd', text));
  if (facts.length) card.append(kv(facts));
  const target = sel.type === 'bbpart' ? bb.parts[sel.key] : sel.type === 'unopart' ? uno.parts[sel.key] : null;
  if (target && !['pcb', 'solder', 'tape', 'holes'].includes(sel.key)) boxAround(target);
  dirty = true;
}
function cardSocket(card, s) {
  const linked = () => {
    const r = net.root(s.node), names = new Set();
    for (const x of sockets.values()) if (x.kind !== 'foam' && net.root(x.node) === r && x.node !== s.node) names.add(nodeName(x.node));
    return names.size ? [...names].slice(0, 6).join(', ') + (names.size > 6 ? ` + ${names.size - 6} more` : '') : 'Nothing else';
  };
  const plugged = () => (s.taken ? (s.taken.wire ? `${NAMES[s.taken.wire.color]} wire` : `${s.taken.part.name} (${PART_TYPES[s.taken.part.type].legNames[s.taken.i]})`) : 'Nothing');
  const volts = () => fmtV(voltageOf(s.node));
  if (s.kind === 'bb') {
    const h = s.hole;
    if (h.kind === 'term') {
      const ae = 'abcde'.includes(h.row);
      card.append(txt('p', 'role', 'Breadboard hole'), txt('h2', '', `Hole ${h.col}${h.row}`),
        txt('p', 'd', `Column ${h.col}, row ${h.row}. Holes ${h.col}${ae ? 'a' : 'f'} to ${h.col}${ae ? 'e' : 'j'} share one metal clip, so anything plugged into them is connected. The other half of the column (rows ${ae ? 'f–j' : 'a–e'}) is separate.`));
      card.append(kv([['Voltage', volts], ['Joined by the clip', `${h.col}${ae ? 'a–e' : 'f–j'}`], ['Wired to', linked], ['Plugged in', plugged]]));
    } else {
      const rl = RAILS.find(x => x.key === h.rail), top = rl.key[0] === 't';
      card.append(txt('p', 'role', 'Power rail hole'), txt('h2', '', rl.name[0].toUpperCase() + rl.name.slice(1)),
        txt('p', 'd', `All 50 holes in this row are joined from end to end. It is the ${rl.sign} row (${rl.sign === '+' ? 'red' : 'blue'} line). The ${top ? 'top' : 'bottom'} rails are not joined to the ${top ? 'bottom' : 'top'} rails unless you add wires.`));
      card.append(kv([['Voltage', volts], ['This hole', holeLabel(h, true).replace(rl.name + ', ', '')], ['Wired to', linked], ['Plugged in', plugged]]));
    }
  } else if (s.kind === 'uno') {
    const pin = s.pin;
    card.append(txt('p', 'role', 'UNO header socket'), txt('h2', '', pinName(pin.name)), txt('p', 'd', pin.info + (pin.name === 'VIN' ? '. It has no supply when the board runs from USB — use 5V for the breadboard.' : '')), txt('span', 'kind', KIND[pin.kind]));
    card.append(kv([['Voltage', volts], ['Header', HDR_NAME[pin.header]], ['Wired to', linked], ['Plugged in', plugged]]));
  }
  setNetHi(netSockets(s.node), 0xffb020); setRing(s, 0xc8262d);
  dirty = true;
}
function cardWire(card, w) {
  const [a, b] = w.ends;
  const where = e => (e.socket ? sockets.get(e.socket).long : 'loose on the desk');
  let d = `From ${where(a)} to ${where(b)}.`;
  if (a.socket && b.socket && net.root(sockets.get(a.socket).node) === net.root(sockets.get(b.socket).node) && sockets.get(a.socket).node === sockets.get(b.socket).node) d += ' Both ends are in holes that are already joined, so this wire does nothing.';
  card.append(txt('p', 'role', `${NAMES[w.color]} jumper wire`), txt('h2', '', 'Male-to-male jumper'), txt('p', 'd', d));
  card.append(kv([['End 1', a.socket ? sockets.get(a.socket).label : 'loose'], ['End 2', b.socket ? sockets.get(b.socket).label : 'loose']]));
  const row = document.createElement('div'); row.className = 'recol';
  for (const c of Object.keys(WIRE_COLORS)) {
    const s = document.createElement('button'); s.className = 'swatch sm'; s.style.setProperty('--c', WIRE_COLORS[c]);
    s.setAttribute('aria-label', `Make it ${c}`); s.setAttribute('aria-pressed', String(c === w.color));
    s.addEventListener('click', () => { w.setColor(c); refresh(); });
    row.appendChild(s);
  }
  card.append(txt('p', 'small', 'Colour'), row, btn('Remove wire', 'cb', () => removeWire(w)));
  boxAround(w.group, 0.8);
  dirty = true;
}
function cardPart(card, p) {
  const legs = p.legs.map(l => sockets.get(l.socket));
  const where = legs.map((s, i) => [PART_TYPES[p.type].legNames[i][0].toUpperCase() + PART_TYPES[p.type].legNames[i].slice(1), s ? (s.kind === 'foam' ? 'parts tray' : s.label) : '…']);
  const current = ch => () => { const c = ledCurrents().get(p.id) || [0, 0, 0]; const i = c[ch]; return i > 1e-5 ? `${mA(i)} · ${i > 0.03 ? 'too much!' : i > 0.008 ? 'bright' : i > 0.002 ? 'lit' : 'dim'}` : 'off'; };
  const acts = document.createElement('div'); acts.className = 'acts';
  if (p.type === 'led') {
    card.append(txt('p', 'role', `${LED_COLORS[p.props.color].name} LED · 5 mm`), txt('h2', '', p.name),
      txt('p', 'd', 'Lights when current goes in through the long leg (+, anode) and out through the short leg (−, cathode, on the flat side of the rim). Always put a resistor in series — 220 Ω is the usual choice.'));
    card.append(kv([['Current', current(0)], ...where]));
    const row = document.createElement('div'); row.className = 'recol';
    for (const c of Object.keys(LED_COLORS)) {
      const s = document.createElement('button'); s.className = 'swatch sm'; s.style.setProperty('--c', LED_COLORS[c].body);
      s.setAttribute('aria-label', `Make it ${c}`); s.setAttribute('aria-pressed', String(c === p.props.color));
      s.addEventListener('click', () => { setLedColor(p.model, c); refresh(); });
      row.appendChild(s);
    }
    card.append(txt('p', 'small', 'Colour'), row);
    acts.append(btn('Flip around', 'cb', () => flipLed(p)), btn('Turn 90°', 'cb', () => rotatePart(p)));
  } else if (p.type === 'resistor') {
    const b = bands(p.props.ohms).map(x => x.n).join(', ');
    card.append(txt('p', 'role', 'Resistor · 1% metal film'), txt('h2', '', `${p.name} · ${ohmsText(p.props.ohms)}`),
      txt('p', 'd', `Limits the current in a circuit. Its five colour bands read ${b} (the last, brown band means 1%, and sits a little apart from the others).`));
    const amps = () => { const sol = sim.ensure(); if (!sol.on) return '0 mA'; const L = legs.map(s => net.root(s.node)); const v = Math.abs(sol.volt(L[0]) - sol.volt(L[1])); return `${mA(v / p.props.ohms)} · ${v.toFixed(2)} V across it`; };
    card.append(kv([['Current', amps], ...where]));
    const selEl = document.createElement('select'); selEl.className = 'selv'; selEl.setAttribute('aria-label', 'Resistance');
    for (const v of RESISTOR_VALUES) { const o = document.createElement('option'); o.value = v; o.textContent = ohmsText(v); if (v === p.props.ohms) o.selected = true; selEl.appendChild(o); }
    selEl.addEventListener('change', () => { setResistorValue(p.model, +selEl.value); refresh(); });
    card.append(txt('p', 'small', 'Value'), selEl);
    acts.append(btn('Turn 90°', 'cb', () => rotatePart(p)));
  } else if (p.type === 'button') {
    card.append(txt('p', 'role', 'Push button · 6 × 6 mm'), txt('h2', '', p.name),
      txt('p', 'd', 'Legs on opposite sides of the button are always joined, so it usually sits across the middle gap. Pressing it joins the left pair of legs to the right pair. Hold it down on the model to press it.'));
    card.append(kv([['Now', () => (p.pressed ? 'Pressed' : 'Not pressed')], ...where]));
    const hold = btn('Hold to press', 'cb pressb', () => {});
    const on = e => { e.preventDefault(); pressButton(p, true); }, off = () => pressButton(p, false);
    hold.addEventListener('pointerdown', on); hold.addEventListener('pointerup', off); hold.addEventListener('pointerleave', off); hold.addEventListener('pointercancel', off);
    acts.append(hold, btn('Turn 90°', 'cb', () => rotatePart(p)));
  } else if (p.type === 'rgb') {
    card.append(txt('p', 'role', 'RGB LED · common cathode'), txt('h2', '', p.name),
      txt('p', 'd', 'Three LEDs in one. The longest leg is − (connect it to GND); the others are red, green and blue. Give each colour its own 220 Ω resistor.'));
    card.append(kv([['Red', current(0)], ['Green', current(1)], ['Blue', current(2)], ...where]));
    acts.append(btn('Turn 90°', 'cb', () => rotatePart(p)));
  }
  acts.append(btn('Remove', 'cb', () => removePart(p)));
  card.append(acts);
  if (PART_TYPES[p.type].flex) card.append(txt('p', 'small', 'To move just one leg, drag the blue ring on that leg (zoom in if the rings are small).'));
  boxAround(p.model.group, 0.6);
  setLegHi(p);
  dirty = true;
}
let toastT = 0;
function toast(msg, action) {
  const el = $('toast'); el.replaceChildren(txt('span', '', msg));
  if (action) { const b = txt('button', '', action.label); b.addEventListener('click', () => { el.hidden = true; action.fn(); }); el.append(b); }
  el.hidden = false;
  clearTimeout(toastT); toastT = setTimeout(() => { el.hidden = true; }, action ? 6000 : 2800);
}

// ---------- code: upload, run, Serial Monitor ----------
function upload(fromHead) {
  let compiled;
  try { compiled = compileSketch(editor.value); }
  catch (e) {
    code.error = e instanceof CompileError ? e : { message: String(e.message || e), line: 0 };
    editor.markError(code.error.line); showCodeMsg(); updateRunUi(); setCap();
    if (fromHead) setTab('code');
    toast(`Can’t upload — ${withLine(code.error, 'line')}`);
    return;
  }
  code.error = null; code.runErr = null; code.warnings = compiled.warnings; code.uploaded = editor.value;
  editor.markError(0); showCodeMsg();
  code.uploadFx = performance.now() + 900;
  sim.upload(compiled.program);
  if (sim.reads) sim.reads.clear();
  serialOut('\n— uploaded —\n', 'note');
  if (!state.usb && !(usbAnim && usbAnim.on)) setUsb(true);
  updateRunUi(); setCap(); save();
}
const withLine = (e, word = 'Line') => (e.line && !new RegExp(`line ${e.line}\\b`).test(e.message) ? `${word} ${e.line}: ${e.message}` : e.message);
function showCodeMsg() {
  const box = $('codeMsg');
  box.replaceChildren();
  const items = [];
  if (code.error) items.push(['bad', withLine(code.error), code.error.line]);
  else if (code.runErr && code.uploaded === editor.value) items.push(['bad', `Your sketch stopped — ${withLine(code.runErr, 'line')}`, code.runErr.line]);
  if (!code.error && code.uploaded === editor.value) for (const w of code.warnings.slice(0, 3)) items.push(['warn', `Line ${w.line}: ${w.msg}`, w.line]);
  for (const [cls, msg, line] of items) {
    const b = txt('button', 'cm ' + cls, msg); b.type = 'button';
    b.addEventListener('click', () => { editor.markError(line); editor.focus(); });
    box.append(b);
  }
  box.hidden = !items.length;
}
function updateRunUi() {
  if (!editor) return;
  const edited = code.uploaded !== editor.value, st = $('codeState');
  let s, cls = '';
  if (code.error) { s = 'Error — fix it, then Upload'; cls = 'bad'; }
  else if (code.runErr && !sim.running) { s = 'Stopped by an error'; cls = 'bad'; }
  else if (!state.usb) s = code.uploaded ? (edited ? 'Edited — Upload to run it' : 'Uploaded · no power') : 'Not uploaded yet';
  else if (net && net.dead) { s = 'No power — short circuit'; cls = 'bad'; }
  else if (sim.running) { s = edited ? 'Running the old version — Upload to update' : `Running · ${fmtTime(sim.time)}`; cls = edited ? 'warn' : 'ok'; }
  else if (sim.halted) s = 'Stopped';
  else s = edited ? 'Edited — Upload to run it' : 'Ready';
  st.textContent = s; st.className = 'cs ' + cls;
  $('bStop').textContent = sim.running ? '■ Stop' : '▶ Run again';
  $('bStop').disabled = !sim.running && !code.uploaded;
  const name = EXAMPLES.find(x => x.code === editor.value);
  $('codeName').textContent = name ? name.title : 'Your sketch';
}
let serialBuf = '', serialPending = '';
function serialOut(text, kind) {
  if (kind === 'note' || kind === 'in') serialPending += `\u0001${kind}\u0002${text.replace(/\r/g, '')}\u0003`;
  else serialPending += text.replace(/\r/g, '');
  if (state.tab !== 'code' && kind === 'out') $('serDot').hidden = false;
}
function flushSerial() {
  if (!serialPending) return;
  const pre = $('serial'), atEnd = pre.scrollTop + pre.clientHeight >= pre.scrollHeight - 8;
  const parts2 = serialPending.split(/(\u0001\w+\u0002[\s\S]*?\u0003)/);
  serialPending = '';
  for (const s of parts2) {
    if (!s) continue;
    const m = /^\u0001(\w+)\u0002([\s\S]*)\u0003$/.exec(s);
    if (m) pre.append(txt('span', 'sn-' + m[1], m[2]));
    else pre.append(document.createTextNode(s));
  }
  while (pre.childNodes.length > 600) pre.removeChild(pre.firstChild);
  if (pre.textContent.length > 20000) pre.textContent = pre.textContent.slice(-15000);
  if (atEnd) pre.scrollTop = pre.scrollHeight;
}

// ---------- saving ----------
let saveT = 0;
function saveSoon() { clearTimeout(saveT); saveT = setTimeout(save, 600); }
function serialize() {
  return {
    v: 2, usb: state.usb, show: state.show, xray: state.xray, labels: state.labels, dims: state.dims, view: state.view, tab: state.tab,
    wires: wires.map(w => ({ c: w.color, e: w.ends.map(e => (e.socket ? e.socket : e.parked ? [+e.parked.x.toFixed(1), +e.parked.y.toFixed(1)] : null)) })),
    parts: parts.map(p => ({ t: p.type, p: p.props, l: p.legs.map(l => l.socket || l.from), r: p.rot, n: p.name })),
    code: editor ? editor.value : null, up: code.uploaded, ex: code.ex,
  };
}
function save() { try { localStorage.setItem(STORE, JSON.stringify(serialize())); } catch (e) { /* storage unavailable */ } }
function load(data) {
  let s = data && data.saved;
  if (!s) { try { s = JSON.parse(localStorage.getItem(STORE) || 'null'); } catch (e) { s = null; } }
  const fresh = !(s && (s.v === 1 || s.v === 2) && Array.isArray(s.wires));
  if (!fresh) {
    if (s.show === 'board' || s.show === 'bench') state.show = s.show;
    for (const k of ['xray', 'labels', 'dims']) state[k] = !!s[k];
    if (s.view in VIEWS) state.view = s.view;
    if (['build', 'code', 'board'].includes(s.tab)) state.tab = s.tab;
    for (const w of s.wires.slice(0, 40)) if (w && WIRE_COLORS[w.c] && Array.isArray(w.e) && w.e.length === 2) addWire(w.c, w.e[0], w.e[1]);
    if (Array.isArray(s.parts)) for (const p of s.parts.slice(0, 60)) if (p && PART_TYPES[p.t]) {
      const props = p.t === 'led' ? { color: LED_COLORS[p.p && p.p.color] ? p.p.color : 'red' } : p.t === 'resistor' ? { ohms: RESISTOR_VALUES.includes(p.p && p.p.ohms) ? p.p.ohms : 220 } : {};
      addPart(p.t, props, Array.isArray(p.l) ? p.l : null, p.r | 0, typeof p.n === 'string' ? p.n.slice(0, 12) : null);
    }
    if (s.v === 1) stockTray();
    code.ex = exampleById(s.ex) ? s.ex : 'blink-builtin';
    editor.value = typeof s.code === 'string' ? s.code : exampleById(code.ex).code;
    const up = typeof s.up === 'string' ? s.up : s.v === 1 ? exampleById('blink-builtin').code : null;   // older saves: the factory Blink
    if (up) { try { sim.upload(compileSketch(up).program); code.uploaded = up; } catch (e) { code.uploaded = null; } }
    if (s.usb) { usbOff = 0; state.usb = true; }
  } else {
    addWire('red', ...SPOTS[0]); addWire('black', ...SPOTS[1]);
    stockTray();
    editor.value = exampleById('blink-builtin').code;
    code.uploaded = editor.value;                          // new boards come with Blink already on them
    sim.upload(compileSketch(code.uploaded).program);
  }
  $('exSel').value = code.ex; $('exDesc').textContent = exampleById(code.ex).desc;
  placeUsb(); setTab(state.tab); showCodeMsg();
}
function restore(snap) {
  clearBench();
  load({ saved: snap });
  state.usb = !!snap.usb; usbOff = state.usb ? 0 : 24; placeUsb();
  applyToggles(); refresh();
}

// ---------- export ----------
function stlBuffer() {
  bb.root.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(bb.root.matrixWorld).invert(), out = new THREE.Scene();
  bb.root.traverse(o => {
    if (!o.isMesh || o.isInstancedMesh) return;
    const c = new THREE.Mesh(o.geometry, o.material); c.matrixAutoUpdate = false;
    c.matrix.multiplyMatrices(inv, o.matrixWorld); c.matrixWorld.copy(c.matrix); out.add(c);
  });
  return new STLExporter().parse(out, { binary: true }).buffer;
}
async function setupDownloads() {
  const b = $('dlStl'), note = $('dlNote');
  try { downloads = window.claude && window.claude.use ? await window.claude.use('downloads') : null; } catch (e) { downloads = null; }
  if (!downloads && !window.claude) downloads = { save: async ({ filename, data }) => {   // outside Claude: ordinary browser download
    const url = URL.createObjectURL(new Blob([data], { type: 'model/stl' })), a = document.createElement('a');
    a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 5000);
  } };
  if (!downloads) { b.hidden = true; note.textContent = 'Open this page in your Claude account to download the STL. ' + note.textContent; return; }
  b.disabled = false;
  b.addEventListener('click', async () => {
    b.disabled = true; b.textContent = 'Preparing…';
    try { await downloads.save({ filename: 'elegoo-830-breadboard.stl', data: stlBuffer() }); b.textContent = 'Download breadboard STL'; }
    catch (err) { b.textContent = err && err.code === 'declined' ? 'Download breadboard STL' : 'Download unavailable here'; }
    b.disabled = false;
  });
}

// ---------- loop ----------
function renderLoupe() {
  const { x, y, size } = loupe, H = inset.h;
  loupeCam.quaternion.copy(camera.quaternion);
  loupeCam.position.copy(loupe.target).addScaledVector(new THREE.Vector3(0, 0, 1).applyQuaternion(camera.quaternion), 34);
  loupeCam.updateMatrixWorld();
  renderer.setScissorTest(true);
  renderer.setScissor(x, H - y - size, size, size);
  renderer.setViewport(x, H - y - size, size, size);
  renderer.render(scene, loupeCam);
  renderer.setScissorTest(false);
  renderer.setViewport(0, 0, inset.w, inset.h);
}
let last = performance.now(), first = true, ledSig = '', uiT = 0;
function loop(now) {
  const dt = Math.min(0.1, (now - last) / 1000); last = now;
  if (tween) stepTween(dt); else if (controls.update()) dirty = true;
  if (anims.length) { stepAnims(dt); dirty = true; }
  if (usbAnim) { stepUsb(dt); dirty = true; }
  // run the sketch and light the parts
  if (net) {
    sim.frame(dt * 1000);
    const cur = ledCurrents();
    let sig = '';
    for (const p of parts) if (p.type === 'led' || p.type === 'rgb') {
      const c = cur.get(p.id) || [0, 0, 0], lv = c.map(ledLevel);
      glow(p.model, lv); sig += lv.map(v => v.toFixed(2)).join();
    }
    const on = sim.board.on, fx = now < code.uploadFx;
    const L = uno.leds;
    L.ledOn.emissiveIntensity = on ? 2.6 : 0;
    L.ledL.emissiveIntensity = on ? 2.4 * sim.pin13() : 0;
    L.ledTX.emissiveIntensity = on && (sim.tx() || (fx && Math.sin(now * 0.09) > 0)) ? 2.2 : 0;
    L.ledRX.emissiveIntensity = on && fx && Math.sin(now * 0.07) > 0.2 ? 2.2 : 0;
    sig += [L.ledOn, L.ledL, L.ledTX, L.ledRX].map(m => m.emissiveIntensity.toFixed(1)).join();
    if (sig !== ledSig) { ledSig = sig; dirty = true; }
    if (now - uiT > 300) { uiT = now; if (sim.running || drag) { updateTags(); updateXray(); updateChecks(); runLive(); updateRunUi(); setCap(); } }
    flushSerial();
  }
  if (!dirty) return;
  dirty = false;
  const d = camera.position.distanceTo(controls.target);
  camera.near = Math.max(0.5, d - 420); camera.far = d + 900; camera.updateProjectionMatrix();
  ground.visible = camera.position.y > -1;
  renderer.render(scene, camera);
  if (loupe.on) renderLoupe();
  labelRenderer.render(scene, camera);
  if (first) { first = false; $('loading').hidden = true; }
}

window.__wb = {
  state, code, wires, parts, sockets, sim, addWire, removeWire, addPart, removePart, pressButton, setUsb, goView, setShow, select, stlBuffer, serialize, upload, runExample, setTab,
  get net() { return net; }, get controls() { return controls; }, get bench() { return bench; }, get scene() { return scene; }, get camera() { return camera; }, get renderer() { return renderer; }, get bb() { return bb; }, get uno() { return uno; }, get editor() { return editor; },
  screenOf: id => toScreen(sockets.get(id).world), screenAt: (x, y, z) => toScreen(bench.localToWorld(new THREE.Vector3(x, y, z))), grabOf: (wi, ei) => toScreen(grabPoint(wires[wi].ends[ei])), partScreen: i => toScreen(partPoint(parts[i])), pitchPx: () => pitchPx(),
  render: () => { dirty = true; }, applyToggles, exampleById, refresh,
};
const hot = window.claude && window.claude.hot;
if (hot && hot.ready) hot.ready(start); else start((hot && hot.data) || {});

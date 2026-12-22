// UNO + breadboard workbench: the kit's 830-point breadboard beside the ELEGOO UNO R3. Drag the
// jumper-wire ends into breadboard holes or the UNO's header sockets; a live connectivity simulation
// shows what is connected and powered.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { CSS2DRenderer, CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { STLExporter } from 'three/addons/exporters/STLExporter.js';
import { buildUno, BOARD, HEADERS } from './uno-model.js';
import { buildBreadboard, BB, HOLES, RAILS, ROWS, holeLabel, holeAt, netName, colX } from './breadboard-model.js';
import { makeJumper, WIRE_COLORS, PIN_LEN, HOUSING_R } from './jumper.js';
import { evaluate, unoNode } from './circuit.js';

const $ = id => document.getElementById(id);
const FONT = '"IBM Plex Sans Condensed", "Arial Narrow", Arial, sans-serif';
const T = BOARD.thick, P = 2.54;
const UNO_Z = 2.3;                                   // the UNO rests on its solder tails
const HDR_TOP = UNO_Z + T + 8.5;                     // top of the female header sockets (12.4 mm)
const BB_AT = new THREE.Vector3(-10, -68, 0);        // breadboard in front of the UNO, power rails facing its power header
const BENCH_C = [65, -7];                            // bench point placed at the scene origin
const UP = new THREE.Vector3(0, 0, 1);
const STORE = 'uno-bb-workbench-v1';
const NAMES = { red: 'Red', black: 'Black', yellow: 'Yellow', blue: 'Blue', green: 'Green', orange: 'Orange', white: 'White' };
const SOCK = { v5: 'uno:hdrPow:4', gnd: 'uno:hdrPow:5' };
const HDR_NAME = { hdrDigHi: 'digital header', hdrDigLo: 'digital header', hdrPow: 'power header', hdrAna: 'analog header' };
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

const state = { view: 'iso', show: 'bench', usb: false, xray: false, labels: false, dims: false };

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
  reset: ['Reset button', 'Tactile switch', 'Restarts your sketch from the top.', []],
  icsp: ['ICSP header', 'Programming header for the ATmega328P', 'Male pins — a female jumper fits here, not the male-to-male wires on this bench.', [['Pitch', '2.54 mm']]],
  icsp2: ['ICSP2 header', 'Programming header for the ATmega16U2', 'Only needed to reflash the USB chip.', []],
  jp2: ['JP2 pads', 'Unpopulated header', 'Spare pins of the ATmega16U2.', []],
  mcu: ['ATmega328P', 'Main microcontroller', 'The chip that runs your sketch. It sits in a socket and can be lifted out.', [['Clock', '16 MHz'], ['Flash', '32 KB']]],
  socket: ['DIP-28 socket', 'Chip holder', 'Holds the ATmega328P.', []],
  usbchip: ['ATmega16U2', 'USB-to-serial converter', 'Shows up as a serial port on your computer.', []],
  ledOn: ['ON LED', 'Power indicator', 'Lights whenever the board has power.', []],
  ledL: ['L LED', 'Built-in LED on pin 13', 'Blinks once a second with the Blink sketch that new boards usually come with.', []],
  ledTX: ['TX LED', 'Serial transmit', 'Flickers when the board sends data to the computer.', []],
  ledRX: ['RX LED', 'Serial receive', 'Flickers when data arrives from the computer.', []],
  passives: ['Resistors and capacitors', 'Surface-mount parts', 'Pull-ups, LED resistors and decoupling capacitors.', []],
  solder: ['Solder joints', 'Underside of the board', 'The through-hole leads stick out about 2.3 mm, which is what the board rests on here.', []],
};
const KIND = { dig: 'Digital', pwm: 'Digital · PWM', ana: 'Analog', pwr: 'Power', gnd: 'Ground', ser: 'Serial', i2c: 'I²C', ref: 'Control', nc: 'Unused' };
const RAIL_TEXT = 'Two long rows: + by the red line and − by the blue line. Each row is one long metal clip, so all 50 holes in it are connected from end to end. Feed 5V into + and GND into −, then take power from any hole along them.';
const BB_INFO = {
  railTop: ['Top power rails', 'Removable rail strip · 100 tie points', RAIL_TEXT, [['Rows', '+ (red line) and − (blue line)'], ['Holes', '2 × 50, in groups of 5'], ['Joined to the bottom rails?', 'No — add wires if you need both']]],
  railBottom: ['Bottom power rails', 'Removable rail strip · 100 tie points', RAIL_TEXT, [['Rows', '+ (red line) and − (blue line)'], ['Holes', '2 × 50, in groups of 5'], ['Joined to the top rails?', 'No — add wires if you need both']]],
  terminal: ['Terminal strips', '630 tie points', 'Where your parts go. Each numbered column has two separate strips: holes a–e are joined, and holes f–j are joined. Rows are not joined along the board, so a part needs its legs in different columns.', [['Columns', '63 (printed every 5: 1, 5 … 60)'], ['Rows', 'a–e and f–j'], ['Pitch', '2.54 mm']]],
  channel: ['Centre channel', 'Gap down the middle', 'Separates rows a–e from f–j. A chip sits across it so each of its pins gets its own column, with 4 free holes beside each pin for wires.', [['Rows e to f', '7.62 mm (0.3 in)'], ['Fits', 'DIP chips such as the 74HC595 in the kit']]],
  dovetail: ['Dovetail keys', 'For joining boards', 'Slide these into the slots of a second breadboard to make a bigger one.', [['Keys', '3 along the top edge']]],
  slots: ['Dovetail slots', 'For joining boards', 'The matching slots for another board’s keys.', [['Slots', '3 along the bottom edge']]],
  tape: ['Adhesive backing', 'Foam tape with a paper liner', 'Peel off the paper to stick the breadboard down. The tape also keeps the metal clips in.', [['Thickness', '≈0.8 mm']]],
  clips: ['Metal spring clips', 'What actually connects the holes', 'Each 5-hole strip is one springy metal clip, and each rail row is one long clip. A lead pushed into a hole is gripped by the clip and connected to everything else in it.', [['Clips', '126 short + 4 long']]],
  holes: ['Tie points', 'Square openings', 'Each hole has a lead-in funnel that guides a pin onto the metal clip below.', [['Opening', '≈1.4 mm square']]],
};
const USB_INFO = ['USB cable', 'USB A-to-B, from the kit', 'Connects the UNO to your computer: it powers the board with 5 V and carries your sketches. When it is plugged in, the green ON light comes on.', [['Supplies', '5 V from the computer'], ['Protection', '500 mA fuse on the UNO']]];
const VIEWS = {
  iso: { dir: [-0.22, 0.95, 0.72], fov: 30, cap: '3D view — drag to orbit, pinch or scroll to zoom' },
  top: { dir: [0, 1, 1e-4], fov: 8, cap: 'Top — columns numbered 60 … 1 from left to right' },
  bottom: { dir: [0, -1, 1e-4], fov: 8, cap: 'Bottom — foam tape with its paper liner' },
  front: { dir: [0, 1e-4, 1], fov: 8, cap: 'Front — bottom rail strip and the dovetail slots' },
  back: { dir: [0, 1e-4, -1], fov: 8, cap: 'Back — dovetail keys for joining boards' },
  left: { dir: [-1, 1e-4, 0], fov: 8, cap: 'Left end — column 63' },
  right: { dir: [1, 1e-4, 0], fov: 8, cap: 'Right end — column 1' },
};

let renderer, scene, camera, controls, labelRenderer, bench, uno, bb, usb, ground, loupeCam;
let center, corners, userMoved = false, tween = null, dirty = true;
let res = null, sel = null, selBox = null, pinLabels, dimGroup, tagEls = {}, hiNet, ring, downloads = null;
const sockets = new Map(), wires = [], anims = [], timers = [];
const wireGroup = new THREE.Group(); wireGroup.name = 'jumper_wires';
let drag = null, downAt = null, usbOff = 24, usbAnim = null, xrayOn = null;
const loupe = { on: false, x: 0, y: 0, size: 140, target: new THREE.Vector3() };
const SPOTS = [];
for (const y of [46, 37, 28, 19, 10, 1, 64, 73]) SPOTS.push([[84, y], [148, y]]);   // free desk space beside the UNO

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
  bench.add(wireGroup);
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
  load(data);

  const ro = new ResizeObserver(() => { resize(); if (!userMoved && !tween) goView(state.view, true); }); ro.observe(view);
  resize();
  applyToggles();
  refresh(false);
  goView(state.view, true);
  wireUI();
  new MutationObserver(setBg).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', setBg);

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

// ---------- sockets: every breadboard hole and every UNO header socket ----------
const pinName = n => n.replace('~', '').replace(' TX', ' (TX)').replace(' RX', ' (RX)');
function buildSockets() {
  for (const h of HOLES) {
    sockets.set(h.id, { id: h.id, kind: 'bb', hole: h, node: 'bb:' + h.net, pos: new THREE.Vector3(BB_AT.x + h.x, BB_AT.y + h.y, BB.H), label: holeLabel(h), long: holeLabel(h, true), taken: null });
  }
  for (const hd of HEADERS) hd.pins.forEach(([name, kind, info], i) => {
    const id = `uno:${hd.key}:${i}`;
    sockets.set(id, { id, kind: 'uno', pin: { name, kind, info, header: hd.key }, node: unoNode(name), pos: new THREE.Vector3(hd.x0 + i * P, hd.y, HDR_TOP), label: 'UNO ' + pinName(name), long: `the UNO’s ${pinName(name)} pin`, taken: null });
  });
  for (const s of sockets.values()) s.world = bench.localToWorld(s.pos.clone());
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
function putEnd(e, spec) {
  release(e);
  const s = typeof spec === 'string' ? sockets.get(spec) : null;
  if (s && !s.taken) { e.socket = s.id; s.taken = e; return; }
  if (Array.isArray(spec) && spec.every(Number.isFinite)) { e.parked = { x: THREE.MathUtils.clamp(spec[0], -150, 400), y: THREE.MathUtils.clamp(spec[1], -150, 200) }; return; }
  const sp = freeSpot()[0]; e.parked = { x: sp[0], y: sp[1] };
}
function release(e) {
  if (e.socket) { const s = sockets.get(e.socket); if (s && s.taken === e) s.taken = null; }
  e.socket = null; e.parked = null;
}
function freeSpot() {
  const used = p => wires.some(w => w.ends.some(e => e.parked && Math.hypot(e.parked.x - p[0], e.parked.y - p[1]) < 6));
  for (const sp of SPOTS) if (!used(sp[0]) && !used(sp[1])) return sp;
  const y = 82 + Math.random() * 20, x = 70 + Math.random() * 30;
  return [[x, y], [x + 64, y]];
}
function isLoose(e) { return !e.socket && !e.anim && !(drag && drag.active && drag.end === e); }
function layoutWire(w) {
  for (const e of w.ends) if (!e.anim && e.socket && !(drag && drag.active && drag.end === e)) { e.T.copy(sockets.get(e.socket).pos); e.U.copy(UP); }
  for (const e of w.ends) if (isLoose(e)) { const p = e.parked || (e.parked = { x: 100, y: 30 }); e.T.set(p.x, p.y, HOUSING_R); }
  w.ends.forEach((e, i) => {
    if (!isLoose(e)) return;
    const o = w.ends[1 - i].T, d = new THREE.Vector3(o.x - e.T.x, o.y - e.T.y, 0);
    if (d.lengthSq() < 4) d.set(1, 0, 0);
    e.U.copy(d.normalize());                       // lying flat, pin pointing away from the rest of the wire
  });
  w.update();
  dirty = true;
}
function removeWire(w) {
  for (const e of w.ends) { release(e); e.anim = null; }
  for (let i = anims.length - 1; i >= 0; i--) if (anims[i].e.wire === w) anims.splice(i, 1);
  wireGroup.remove(w.group); w.dispose();
  wires.splice(wires.indexOf(w), 1);
  if (sel && sel.type === 'wire' && sel.w === w) sel = null;
  refresh();
}
function defaultWires() { addWire('red', ...SPOTS[0]); addWire('black', ...SPOTS[2]); }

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
function netSockets(node) { const r = res.root(node); return [...sockets.values()].filter(s => res.root(s.node) === r); }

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
function updateTags() {
  for (const key of ['top', 'bottom']) {
    const { el, o, lines } = tagEls[key];
    let any = false;
    for (const [k, l] of lines) {
      const v = res.voltage('bb:rail-' + k), sign = RAILS.find(r => r.key === k).sign;
      l.hidden = v === null; if (v === null) continue;
      any = true;
      l.textContent = `${sign} ${Number.isNaN(v) ? 'short!' : v === 0 ? '0 V' : v + ' V'}`;
      l.className = Number.isNaN(v) ? 'vbad' : v === 0 ? 'v0' : v === 5 ? 'v5' : 'v33';
    }
    const show = state.show === 'bench' && any && !state.dims;
    o.visible = show; el.hidden = !show;
  }
}
function voltColor(v) { return v === null ? null : Number.isNaN(v) ? new THREE.Color(0xd22be0) : v === 0 ? new THREE.Color(0x2f7dff) : v === 5 ? new THREE.Color(0xff3b30) : new THREE.Color(0xff9f0a); }
function updateXray() {
  if (xrayOn !== state.xray) { bb.setXray(state.xray); xrayOn = state.xray; }
  if (state.xray && res) bb.tintClips(net => voltColor(res.voltage('bb:' + net)));
}

// ---------- camera views ----------
function updateBounds() {
  const b = new THREE.Box3();
  const addB = (x0, y0, z0, x1, y1, z1) => { for (const x of [x0, x1]) for (const y of [y0, y1]) for (const z of [z0, z1]) b.expandByPoint(bench.localToWorld(new THREE.Vector3(x, y, z))); };
  addB(BB_AT.x, BB_AT.y, 0, BB_AT.x + BB.L, BB_AT.y + BB.W, BB.H);
  if (state.dims) addB(BB_AT.x, BB_AT.y - 14, 0, BB_AT.x + BB.L + 15, BB_AT.y + BB.W + 2, BB.H + 2);
  if (state.show === 'bench') {
    addB(-26, 0, 0, BOARD.length, BOARD.width, 14.9);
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

// ---------- toggles and buttons ----------
function applyToggles(reframe) {
  const onBench = state.show === 'bench';
  uno.root.visible = wireGroup.visible = usb.group.visible = onBench;
  pinLabels.visible = state.labels && onBench;
  showDims();
  updateXray();
  $('tXray').setAttribute('aria-pressed', String(state.xray));
  $('tLabels').setAttribute('aria-pressed', String(state.labels));
  $('tLabels').hidden = !onBench;
  $('tDims').setAttribute('aria-pressed', String(state.dims));
  $('tUsb').hidden = !onBench;
  document.querySelectorAll('[data-show]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.show === state.show)));
  if (res) { updateTags(); setCap(); }
  if (reframe && !userMoved) goView(state.view); else updateBounds();
  dirty = true;
}
function setShow(v) {
  if (drag) cancelDrag();
  state.show = v === 'board' ? 'board' : 'bench';
  if (state.show === 'board' && sel && sel.type !== 'part' && !(sel.type === 'sock' && sockets.get(sel.id)?.kind === 'bb')) sel = null;
  applyToggles(); goView(state.view); renderSel(); save();
}
function wireUI() {
  document.querySelectorAll('[data-view]').forEach(b => b.addEventListener('click', () => goView(b.dataset.view)));
  $('tUsb').addEventListener('click', () => setUsb(!(state.usb || (usbAnim && usbAnim.on))));
  $('tXray').addEventListener('click', () => { state.xray = !state.xray; applyToggles(); save(); });
  $('tLabels').addEventListener('click', () => { state.labels = !state.labels; applyToggles(true); save(); });
  $('tDims').addEventListener('click', () => { state.dims = !state.dims; applyToggles(true); save(); });
  document.querySelectorAll('[data-show]').forEach(b => b.addEventListener('click', () => setShow(b.dataset.show)));
  $('bShow').addEventListener('click', showMe);
  $('bReset').addEventListener('click', resetBench);
  const sw = $('swatches');
  for (const c of Object.keys(WIRE_COLORS)) {
    const b = document.createElement('button');
    b.className = 'swatch'; b.style.setProperty('--c', WIRE_COLORS[c]); b.setAttribute('aria-label', `Add a ${c} wire`); b.title = `Add a ${c} wire`;
    b.addEventListener('click', () => {
      if (wires.length >= 40) return toast('That’s plenty of wires — remove one first');
      if (state.show !== 'bench') setShow('bench');
      const w = addWire(c, ...freeSpot()); select({ type: 'wire', w }); refresh(); toast(`${NAMES[c]} wire added on the desk beside the UNO`);
    });
    sw.appendChild(b);
  }
  window.addEventListener('keydown', e => {
    if (e.key === 'Escape' && drag) { cancelDrag(); return; }
    if (e.target.closest && e.target.closest('input,textarea,button')) return;
    const k = { '1': 'iso', '2': 'top', '3': 'bottom', '4': 'front', '5': 'back', '6': 'left', '7': 'right' }[e.key];
    if (k) goView(k);
  });
}

// ---------- dragging wire ends ----------
const ray = new THREE.Raycaster();
const ndc = pt => new THREE.Vector2((pt.x / inset.w) * 2 - 1, -(pt.y / inset.h) * 2 + 1);
function canvasPt(e) { const r = $('gl').getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }
function toScreen(world) { const v = world.clone().project(camera); return { x: (v.x + 1) / 2 * inset.w, y: (1 - v.y) / 2 * inset.h, z: v.z }; }
function grabPoint(e) { return bench.localToWorld(e.T.clone().addScaledVector(e.U, 5.5)); }
function nearestEnd(pt, touch) {
  let best = null, bd = touch ? 30 : 17;
  for (const w of wires) for (const e of w.ends) {
    if (e.anim) continue;
    const s = toScreen(grabPoint(e)); if (s.z > 1) continue;
    const d = Math.hypot(s.x - pt.x, s.y - pt.y);
    if (d < bd) { bd = d; best = e; }
  }
  if (best) return best;
  ray.setFromCamera(ndc(pt), camera);
  const hit = ray.intersectObject(wireGroup, true).find(h => h.object.userData.end >= 0);
  return hit && !hit.object.userData.wire.ends[hit.object.userData.end].anim ? hit.object.userData.wire.ends[hit.object.userData.end] : null;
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
function findSocket(pt, touch) {
  const R = THREE.MathUtils.clamp(pitchPx() * 1.1, 10, 26) + (touch ? 4 : 0);
  let best = null, bd = R;
  for (const s of sockets.values()) {
    if (s.taken) continue;
    const p = toScreen(s.world); if (p.z > 1) continue;
    const d = Math.hypot(p.x - pt.x, p.y - pt.y);
    if (d < bd) { bd = d; best = s; }
  }
  return best;
}
const overBoard = p => (p.x > -6.5 && p.x < BOARD.length + 0.5 && p.y > -0.5 && p.y < BOARD.width + 0.5) ||
  (p.x > BB_AT.x - 0.5 && p.x < BB_AT.x + BB.L + 0.5 && p.y > BB_AT.y - 0.5 && p.y < BB_AT.y + BB.W + 0.5);

function onDown(e) {
  if (drag) { e.stopPropagation(); e.preventDefault(); return; }
  downAt = null;
  if (e.target !== $('gl') || !e.isPrimary || (e.pointerType === 'mouse' && e.button !== 0)) return;
  const pt = canvasPt(e), touch = e.pointerType !== 'mouse';
  const end = state.show === 'bench' ? nearestEnd(pt, touch) : null;
  if (end) {
    e.stopPropagation(); e.preventDefault();
    try { $('view').setPointerCapture(e.pointerId); } catch (err) { /* not capturable */ }
    drag = { end, w: end.wire, id: e.pointerId, x0: pt.x, y0: pt.y, touch, active: false, from: { socket: end.socket, parked: end.parked && { ...end.parked } }, target: null, pt };
    return;
  }
  downAt = { x: pt.x, y: pt.y, t: performance.now() };
}
function onMove(e) {
  if (drag && e.pointerId === drag.id) {
    const pt = canvasPt(e);
    if (!drag.active) { if (Math.hypot(pt.x - drag.x0, pt.y - drag.y0) < 5) return; beginDrag(); }
    moveDrag(pt); return;
  }
  if (!e.buttons && e.pointerType === 'mouse' && state.show === 'bench' && e.target === $('gl')) {
    $('gl').style.cursor = nearestEnd(canvasPt(e), false) ? 'grab' : '';
  }
}
function onUp(e) {
  if (drag && e.pointerId === drag.id) {
    const d = drag;
    if (d.active) endDrag(canvasPt(e));
    else { drag = null; select({ type: 'wire', w: d.w }); }
    return;
  }
  if (downAt) {
    const pt = canvasPt(e), moved = Math.hypot(pt.x - downAt.x, pt.y - downAt.y), dt = performance.now() - downAt.t;
    downAt = null;
    if (moved < 7 && dt < 600 && e.target === $('gl')) pick(pt);
  }
}
function onCancel(e) { if (drag && e.pointerId === drag.id) cancelDrag(); downAt = null; }

function beginDrag() {
  drag.active = true;
  finishTween();
  release(drag.end);
  sel = null;
  $('gl').style.cursor = 'grabbing';
  refresh(false);
}
function finishTween() { if (tween) { tween = null; controls.update(); } }
function moveDrag(pt) {
  const d = drag, e = d.end, eff = { x: pt.x, y: pt.y - (d.touch ? 38 : 0) };
  const s = findSocket(eff, d.touch);
  if (s) e.T.copy(s.pos).add(new THREE.Vector3(0, 0, PIN_LEN + 1.6));
  else { const p = rayBench(eff, 24); if (p) e.T.copy(p); }
  e.U.copy(UP);
  d.target = s; d.pt = eff;
  layoutWire(d.w);
  if (s) { setNetHi(netSockets(s.node), 0x22b357); setRing(s, 0x14963f); } else { hiNet.count = 0; setRing(null); }
  // magnifier: shown for touch, or when the holes are small on screen
  loupe.on = d.touch || pitchPx() < 13;
  const tag = $('dragTag');
  tag.textContent = s ? s.label : (() => { const p = rayBench(eff, 0); return p && !overBoard(p) ? 'Leave it on the desk' : 'Move over a free hole'; })();
  tag.hidden = false;
  if (loupe.on) {
    const size = d.touch ? 132 : 150, m = 8;
    let x = eff.x - size / 2, y = eff.y - size - 40;
    if (y < m) y = Math.min(inset.h - size - m, eff.y + 60);
    x = THREE.MathUtils.clamp(x, m, Math.max(m, inset.w - size - m)); y = THREE.MathUtils.clamp(y, m, Math.max(m, inset.h - size - m));
    Object.assign(loupe, { x, y, size });
    loupe.target.copy(s ? s.world : bench.localToWorld(e.T.clone().addScaledVector(UP, -PIN_LEN)));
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
  const e = d.end, eff = { x: pt.x, y: pt.y - (d.touch ? 38 : 0) };
  const s = d.target && !d.target.taken ? d.target : null;
  if (s) {
    e.socket = s.id; s.taken = e;
    animateEnd(e, s.pos, { dur: 0.12, lift: 0, done: () => { refresh(); select({ type: 'sock', id: s.id }); } });
    return;
  }
  const p = rayBench(eff, 0);
  if (p && !overBoard(p)) e.parked = { x: p.x, y: p.y };
  else { restore(e, d.from); toast(p ? 'No free hole there, so the wire end went back' : 'The wire end went back'); }
  layoutWire(e.wire); refresh();
}
function restore(e, from) {
  const s = from.socket && sockets.get(from.socket);
  if (s && !s.taken) { e.socket = s.id; s.taken = e; }
  else { const sp = freeSpot()[0]; e.parked = from.parked || { x: sp[0], y: sp[1] }; }
}
function cancelDrag() {
  if (!drag) return;
  const d = drag; drag = null; hideDragUi();
  if (d.active) { restore(d.end, d.from); layoutWire(d.w); refresh(); }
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

// ---------- the guided project ----------
function showMe() {
  if (state.show !== 'bench') setShow('bench');
  cancelDrag(); finishAnims(); sel = null;
  const red = wires.find(w => w.color === 'red') || addWire('red', ...freeSpot());
  const black = wires.find(w => w.color === 'black') || addWire('black', ...freeSpot());
  for (const w of [red, black]) for (const e of w.ends) release(e);
  const evict = s => { if (s.taken) { const o = s.taken, sp = freeSpot()[0]; release(o); o.parked = { x: sp[0], y: sp[1] - 4 }; layoutWire(o.wire); } };
  const nearestFree = (rail, pin) => {
    let best = null;
    for (let k = 1; k <= 50; k++) { const s = sockets.get(rail + k); if (!s.taken && (!best || Math.abs(s.pos.x - pin.pos.x) < Math.abs(best.pos.x - pin.pos.x))) best = s; }
    return best || sockets.get(rail + 1);
  };
  let delay = 0.05; const step = reduced ? 0 : 0.75;
  for (const [w, pinId, rail] of [[red, SOCK.v5, 'tp'], [black, SOCK.gnd, 'tn']]) {
    const pin = sockets.get(pinId); evict(pin);
    const hole = nearestFree(rail, pin); evict(hole);
    const [e0, e1] = w.ends[0].T.distanceTo(pin.pos) <= w.ends[1].T.distanceTo(pin.pos) ? w.ends : [w.ends[1], w.ends[0]];
    for (const [e, s] of [[e0, pin], [e1, hole]]) {
      e.socket = s.id; s.taken = e;
      animateEnd(e, s.pos, { delay, dur: 0.7, lift: 22, done: () => refresh() });
      delay += step;
    }
  }
  refresh();
  if (!state.usb) timers.push(setTimeout(() => setUsb(true), (delay + 0.1) * 1000));
}
function resetBench() {
  cancelDrag(); finishAnims();
  for (const w of [...wires]) { for (const e of w.ends) release(e); wireGroup.remove(w.group); w.dispose(); }
  wires.length = 0; sel = null;
  defaultWires();
  setUsb(false, true);
  if (!userMoved) goView(state.view);
}

// ---------- simulation -> UI ----------
function refresh(doSave = true) {
  res = evaluate(sockets, wires.map(w => ({ ends: w.ends.map(e => ({ socket: e.anim ? null : e.socket })) })), state.usb);
  uno.setPower(res.boardOn);
  updateTags(); updateXray(); renderProject(); renderWires(); renderSel(); setCap();
  $('tUsb').setAttribute('aria-pressed', String(state.usb || !!(usbAnim && usbAnim.on)));
  $('tUsb').textContent = state.usb || (usbAnim && usbAnim.on) ? 'Unplug USB' : 'Plug in USB';
  if (doSave) save();
  dirty = true;
}
const endsAt = node => wires.flatMap(w => w.ends.filter(e => e.socket && !e.anim && sockets.get(e.socket).node === node));
const other = e => e.wire.ends[e.wire.ends[0] === e ? 1 : 0];
const railName = k => RAILS.find(r => r.key === k).name;
function hint() {
  if (state.show !== 'bench') return VIEWS[state.view].cap;
  if (res.dead) return 'Short circuit: 5V is wired straight to GND. Pull a wire out.';
  if (res.shorts.length) return `Short circuit between ${res.shorts[0].join(' and ')}. Pull a wire out.`;
  if (res.swapped) return 'The rails are swapped: 5V should go to + and GND to −';
  if (!res.plus5.length) return 'Drag the red wire’s ends: one into the UNO’s 5V socket, one into a + hole (red line)';
  if (!res.minusGnd.length) return 'Now the black wire: a GND socket → a − hole (blue line)';
  if (!state.usb) return 'Wired! Now plug in the USB cable';
  return 'Powered. Tap any hole to see its voltage';
}
function setCap() { if (res) $('cap').textContent = hint(); }
function statusMsg() {
  if (res.dead) return ['bad', 'Short circuit: 5V is connected straight to GND. On a real board the USB fuse would cut the power and the ON light would go out (your computer may also switch the port off). Pull out the wire that links them.'];
  if (res.shorts.length) return ['bad', `Short circuit between ${res.shorts[0].join(' and ')}. Pull out the wire that links them before you plug in.`];
  if (res.swapped) return ['warn', 'The rails are swapped: a − rail is connected to 5V or a + rail to GND. It would still carry power, but every part you add later would be wired backwards. Swap the ends over.'];
  const g1 = res.plus5.length > 0, g2 = res.minusGnd.length > 0;
  const tips = [];
  const v5 = endsAt('uno:5V'), gnd = endsAt('uno:GND');
  if (v5.some(e => e.wire.color !== 'red')) tips.push('Tip: use a red wire for 5V so power wires stand out.');
  if (gnd.some(e => e.wire.color !== 'black')) tips.push('Tip: use a black wire for GND.');
  if (g1 && g2 && state.usb) {
    const both = res.plus5.length === 2 && res.minusGnd.length === 2;
    return ['ok', `Powered! The ${res.plus5.map(railName).join(' and ')} ${res.plus5.length > 1 ? 'are' : 'is'} at 5 V and the ${res.minusGnd.map(railName).join(' and ')} ${res.minusGnd.length > 1 ? 'are' : 'is'} at 0 V (ground). The green ON light is lit. Every hole along those rows now gives you power. ` +
      (both ? 'Both sides of the board are powered.' : 'The top and bottom rails aren’t joined. To power the other pair too, run a red wire from + to + and a black wire from − to −.') + (tips.length ? ' ' + tips.join(' ') : '')];
  }
  if (g1 && g2) return ['info', ['Wired correctly. Plug in the USB cable to switch it on.', ...tips].join(' ')];
  // guidance for the step in progress
  const step = !g1 ? { pin: v5, word: '5V', sign: '+', line: 'red', node: 'uno:5V' } : { pin: gnd, word: 'GND', sign: '−', line: 'blue', node: 'uno:GND' };
  for (const e of step.pin) {
    const o = other(e);
    if (!o.socket) return ['info', `One end is in ${step.word}. Now push the other end into any hole along the ${step.line} line (the ${step.sign} row).`];
    const s = sockets.get(o.socket);
    if (s.kind === 'bb' && s.hole.kind === 'term') return ['warn', `Your ${step.word} wire ends in hole ${s.label}, which is a terminal strip, not a rail. Power goes into the long rail rows along the edge: the ${step.sign} row by the ${step.line} line.`];
    if (s.kind === 'uno') return ['warn', `Both ends of that wire are in the UNO. Move one end into the ${step.sign} rail on the breadboard.`];
  }
  const railEnds = wires.flatMap(w => w.ends.filter(e => e.socket && !e.anim && sockets.get(e.socket).kind === 'bb' && sockets.get(e.socket).hole.kind === 'rail' && sockets.get(e.socket).hole.rail.endsWith(g1 ? 'n' : 'p')));
  const loose = railEnds.find(e => !other(e).socket);
  if (loose) return ['info', `Good, that end is in the ${sockets.get(loose.socket).label}. Now put the other end in the UNO’s ${step.word} socket (power header${step.word === '5V' ? ', between 3.3V and GND' : ''}).`];
  return ['info', g1 ? 'Step 1 done: the + rail is connected to 5V. Now the black wire: GND → − rail.' : 'Drag the end of a wire and drop it on a hole — it snaps in. Tap any hole to see what it’s connected to.'];
}
function renderProject() {
  const g1 = res.plus5.length > 0 && !res.dead, g2 = res.minusGnd.length > 0 && !res.dead, g3 = res.boardOn;
  [g1, g2, g3].forEach((ok, i) => $('st' + (i + 1)).classList.toggle('done', !!ok));
  const [cls, msg] = statusMsg();
  const st = $('status'); st.className = 'status ' + cls; st.textContent = msg;
}
function endText(e) { return e.socket ? sockets.get(e.socket).label : e.anim ? 'moving…' : 'loose'; }
function renderWires() {
  const ul = $('wireList'); ul.replaceChildren();
  for (const w of wires) {
    const li = document.createElement('li');
    const b = document.createElement('button'); b.className = 'wl-main';
    const dot = document.createElement('i'); dot.style.setProperty('--c', WIRE_COLORS[w.color]);
    b.append(dot, txt('span', '', `${NAMES[w.color]}: ${endText(w.ends[0])} → ${endText(w.ends[1])}`));
    b.addEventListener('click', () => { if (state.show !== 'bench') setShow('bench'); select({ type: 'wire', w }); });
    const x = document.createElement('button'); x.className = 'wl-x'; x.textContent = 'Remove'; x.setAttribute('aria-label', `Remove the ${w.color} wire`);
    x.addEventListener('click', () => removeWire(w));
    li.append(b, x); ul.appendChild(li);
  }
  if (!wires.length) ul.appendChild(txt('li', 'empty', 'No wires — add one below.'));
}

// ---------- tap to identify / probe ----------
function isShown(o) { for (let p = o; p; p = p.parent) if (!p.visible) return false; return true; }
function ownerOf(o) { for (let p = o; p; p = p.parent) { if (p === bb.root) return 'bb'; if (p === uno.root) return 'uno'; if (p === usb.group) return 'usb'; } return null; }
function pick(pt) {
  ray.setFromCamera(ndc(pt), camera);
  const objs = state.show === 'bench' ? [wireGroup, usb.group, uno.root, bb.root] : [bb.root];
  for (const h of ray.intersectObjects(objs, true)) {
    const o = h.object;
    if (!o.isMesh || !isShown(o)) continue;
    if (o.userData.wire) return select({ type: 'wire', w: o.userData.wire });
    const owner = ownerOf(o);
    if (owner === 'usb') return select({ type: 'usb' });
    let p = o; while (p && !p.userData.part) p = p.parent;
    if (owner === 'bb') {
      const lp = bb.root.worldToLocal(h.point.clone());
      const hole = lp.z > BB.H - BB.pocket - 0.6 || o.isInstancedMesh ? holeAt(lp.x, lp.y) : null;
      if (hole) return select({ type: 'sock', id: hole.id });
      return select({ type: 'part', owner: 'bb', key: p ? p.userData.part : 'terminal' });
    }
    if (owner === 'uno' && p) {
      const key = p.userData.part, hd = HEADERS.find(x => x.key === key);
      if (hd) {
        const lp = uno.root.worldToLocal(h.point.clone());
        const i = THREE.MathUtils.clamp(Math.round((lp.x - hd.x0) / P), 0, hd.pins.length - 1);
        return select({ type: 'sock', id: `uno:${key}:${i}` });
      }
      if (INFO[key]) return select({ type: 'part', owner: 'uno', key });
    }
  }
  select(null);
}
function select(s) { sel = s; renderSel(); }
function clearSelVisuals() {
  if (selBox) { scene.remove(selBox); selBox.geometry.dispose(); selBox = null; }
  if (!drag || !drag.active) { hiNet.count = 0; setRing(null); }
}
function boxAround(obj, pad = 0.6) {
  const b = new THREE.Box3().setFromObject(obj).expandByScalar(pad);
  selBox = new THREE.Box3Helper(b, 0xc8262d);
  selBox.material.depthTest = false; selBox.material.transparent = true; selBox.renderOrder = 11;
  scene.add(selBox);
}
function txt(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; e.textContent = text; return e; }
function kv(rows) { const dl = document.createElement('dl'); dl.className = 'kv'; for (const [k, v] of rows) dl.append(txt('dt', '', k), txt('dd', '', v)); return dl; }
function fmtV(v) {
  if (!state.usb) return 'No power — the USB cable is unplugged';
  if (res.dead) return 'No power — short circuit';
  if (v === null) return 'Not connected to 5V, 3.3V or GND';
  if (Number.isNaN(v)) return 'Short circuit!';
  return v === 0 ? '0 V (ground)' : `${v.toFixed(1)} V`;
}
function nodeName(n) { if (n.startsWith('uno:')) { const k = n.slice(4); return 'UNO ' + ({ '3V3': '3.3V' }[k] || k); } return netName(n.slice(3)); }
function renderSel() {
  clearSelVisuals();
  const card = $('card'); card.replaceChildren();
  if (sel && sel.type === 'wire' && !wires.includes(sel.w)) sel = null;
  if (!sel || !res) {
    card.append(txt('p', 'role', 'Tap any hole, pin, wire or part'), txt('h2', '', 'Nothing selected'),
      txt('p', 'd', 'Tap a breadboard hole to light up every hole it is connected to and read its voltage. Tap a wire to recolour or remove it.'));
    dirty = true; return;
  }
  if (sel.type === 'sock') return cardSocket(card, sockets.get(sel.id));
  if (sel.type === 'wire') return cardWire(card, sel.w);
  if (sel.type === 'usb') {
    const [name, role, text, facts] = USB_INFO;
    card.append(txt('p', 'role', role), txt('h2', '', name), txt('p', 'd', text), kv(facts));
    const b = txt('button', 'cb', state.usb ? 'Unplug USB' : 'Plug in USB'); b.addEventListener('click', () => setUsb(!state.usb)); card.append(b);
    boxAround(usb.plug); dirty = true; return;
  }
  const dict = sel.owner === 'bb' ? BB_INFO : INFO, info = dict[sel.key];
  if (!info) { sel = null; return renderSel(); }
  const [name, role, text, facts] = info;
  card.append(txt('p', 'role', role), txt('h2', '', name), txt('p', 'd', text));
  if (facts.length) card.append(kv(facts));
  const target = (sel.owner === 'bb' ? bb : uno).parts[sel.key];
  if (target && sel.key !== 'pcb' && sel.key !== 'solder' && sel.key !== 'tape' && sel.key !== 'holes') boxAround(target);
  dirty = true;
}
function cardSocket(card, s) {
  const v = res.voltage(s.node), linked = new Set();
  const r = res.root(s.node);
  for (const x of sockets.values()) if (res.root(x.node) === r && x.node !== s.node) linked.add(nodeName(x.node));
  const plugged = s.taken ? `${NAMES[s.taken.wire.color]} wire` : 'Nothing';
  let links = linked.size ? [...linked].slice(0, 6).join(', ') + (linked.size > 6 ? ` + ${linked.size - 6} more` : '') : null;
  if (s.kind === 'bb') {
    const h = s.hole;
    if (h.kind === 'term') {
      const ae = 'abcde'.includes(h.row), rows = ae ? 'a–e' : 'f–j';
      card.append(txt('p', 'role', 'Breadboard hole'), txt('h2', '', `Hole ${h.col}${h.row}`),
        txt('p', 'd', `Column ${h.col}, row ${h.row}. Holes ${h.col}${ae ? 'a' : 'f'} to ${h.col}${ae ? 'e' : 'j'} share one metal clip, so anything plugged into them is connected. The other half of the column (rows ${ae ? 'f–j' : 'a–e'}) is separate.`));
      card.append(kv([['Voltage', fmtV(v)], ['Joined by the clip', `${h.col}${rows}`], ['Wired to', links || 'Nothing else'], ['Plugged in', plugged]]));
    } else {
      const rl = RAILS.find(x => x.key === h.rail), top = rl.key[0] === 't';
      card.append(txt('p', 'role', 'Power rail hole'), txt('h2', '', rl.name[0].toUpperCase() + rl.name.slice(1)),
        txt('p', 'd', `All 50 holes in this row are joined from end to end. It is the ${rl.sign} row (${rl.sign === '+' ? 'red' : 'blue'} line). The ${top ? 'top' : 'bottom'} rails are not joined to the ${top ? 'bottom' : 'top'} rails unless you add wires.`));
      card.append(kv([['Voltage', fmtV(v)], ['This hole', holeLabel(h, true).replace(rl.name + ', ', '')], ['Wired to', links || 'Nothing else'], ['Plugged in', plugged]]));
    }
  } else {
    const pin = s.pin;
    card.append(txt('p', 'role', 'UNO header socket'), txt('h2', '', pinName(pin.name)), txt('p', 'd', pin.info + (pin.name === 'VIN' ? '. It has no supply when the board runs from USB — use 5V for the breadboard.' : '')), txt('span', 'kind', KIND[pin.kind]));
    card.append(kv([['Voltage', fmtV(v)], ['Header', HDR_NAME[pin.header]], ['Wired to', links || 'Nothing'], ['Plugged in', plugged]]));
  }
  setNetHi(netSockets(s.node), 0xffb020); setRing(s, 0xc8262d);
  dirty = true;
}
function cardWire(card, w) {
  const [a, b] = w.ends;
  const where = e => (e.socket ? sockets.get(e.socket).long : 'loose on the desk');
  let d = `From ${where(a)} to ${where(b)}.`;
  if (a.socket && b.socket && sockets.get(a.socket).node === sockets.get(b.socket).node) d += ' Both ends are in holes that are already connected, so this wire does nothing.';
  card.append(txt('p', 'role', `${NAMES[w.color]} jumper wire`), txt('h2', '', 'Male-to-male jumper'), txt('p', 'd', d));
  card.append(kv([['End 1', a.socket ? sockets.get(a.socket).label : 'loose'], ['End 2', b.socket ? sockets.get(b.socket).label : 'loose']]));
  const row = document.createElement('div'); row.className = 'recol';
  for (const c of Object.keys(WIRE_COLORS)) {
    const s = document.createElement('button'); s.className = 'swatch sm'; s.style.setProperty('--c', WIRE_COLORS[c]);
    s.setAttribute('aria-label', `Make it ${c}`); s.setAttribute('aria-pressed', String(c === w.color));
    s.addEventListener('click', () => { w.setColor(c); refresh(); });
    row.appendChild(s);
  }
  const rm = txt('button', 'cb', 'Remove wire'); rm.addEventListener('click', () => removeWire(w));
  card.append(txt('p', 'small', 'Colour'), row, rm);
  boxAround(w.group, 0.8);
  dirty = true;
}
let toastT = 0;
function toast(msg) {
  const el = $('toast'); el.textContent = msg; el.hidden = false;
  clearTimeout(toastT); toastT = setTimeout(() => { el.hidden = true; }, 2600);
}

// ---------- saving ----------
function serialize() {
  return {
    v: 1, usb: state.usb, show: state.show, xray: state.xray, labels: state.labels, dims: state.dims, view: state.view,
    wires: wires.map(w => ({ c: w.color, e: w.ends.map(e => (e.socket ? e.socket : e.parked ? [+e.parked.x.toFixed(1), +e.parked.y.toFixed(1)] : null)) })),
  };
}
function save() { try { localStorage.setItem(STORE, JSON.stringify(serialize())); } catch (e) { /* storage unavailable */ } }
function load(data) {
  let s = data && data.saved;
  if (!s) { try { s = JSON.parse(localStorage.getItem(STORE) || 'null'); } catch (e) { s = null; } }
  if (s && s.v === 1 && Array.isArray(s.wires)) {
    if (s.show === 'board' || s.show === 'bench') state.show = s.show;
    for (const k of ['xray', 'labels', 'dims']) state[k] = !!s[k];
    if (s.view in VIEWS) state.view = s.view;
    for (const w of s.wires.slice(0, 40)) if (w && WIRE_COLORS[w.c] && Array.isArray(w.e) && w.e.length === 2) addWire(w.c, w.e[0], w.e[1]);
    if (s.usb) { usbOff = 0; state.usb = true; }
  }
  if (!wires.length) defaultWires();
  placeUsb();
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
  const btn = $('dlStl'), note = $('dlNote');
  try { downloads = window.claude && window.claude.use ? await window.claude.use('downloads') : null; } catch (e) { downloads = null; }
  if (!downloads && !window.claude) downloads = { save: async ({ filename, data }) => {   // outside Claude: ordinary browser download
    const url = URL.createObjectURL(new Blob([data], { type: 'model/stl' })), a = document.createElement('a');
    a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 5000);
  } };
  if (!downloads) { btn.hidden = true; note.textContent = 'Open this page in your Claude account to download the STL. ' + note.textContent; return; }
  btn.disabled = false;
  btn.addEventListener('click', async () => {
    btn.disabled = true; btn.textContent = 'Preparing…';
    try { await downloads.save({ filename: 'elegoo-830-breadboard.stl', data: stlBuffer() }); btn.textContent = 'Download breadboard STL'; }
    catch (err) { btn.textContent = err && err.code === 'declined' ? 'Download breadboard STL' : 'Download unavailable here'; }
    btn.disabled = false;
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
let last = performance.now(), first = true, ledSig = '';
function loop(now) {
  const dt = Math.min(0.1, (now - last) / 1000); last = now;
  if (tween) stepTween(dt); else if (controls.update()) dirty = true;
  if (anims.length) { stepAnims(dt); dirty = true; }
  if (usbAnim) { stepUsb(dt); dirty = true; }
  if (res && res.boardOn) {
    uno.tick(now / 1000);
    const sig = Object.values(uno.leds).map(m => (m.emissiveIntensity > 0 ? 1 : 0)).join('');
    if (sig !== ledSig) { ledSig = sig; dirty = true; }
  } else if (ledSig) { ledSig = ''; dirty = true; }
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
  state, wires, sockets, addWire, removeWire, setUsb, showMe, resetBench, goView, setShow, select, stlBuffer, serialize,
  get res() { return res; }, get scene() { return scene; }, get camera() { return camera; }, get renderer() { return renderer; }, get bb() { return bb; }, get uno() { return uno; },
  screenOf: id => toScreen(sockets.get(id).world), grabOf: (wi, ei) => toScreen(grabPoint(wires[wi].ends[ei])), pitchPx: () => pitchPx(),
  render: () => { dirty = true; }, applyToggles,
};
const hot = window.claude && window.claude.hot;
if (hot && hot.ready) hot.ready(start); else start((hot && hot.data) || {});

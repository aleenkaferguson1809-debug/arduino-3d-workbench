// Viewer for the ELEGOO UNO R3 model: views, overlays, part picking and STL export.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { CSS2DRenderer, CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { STLExporter } from 'three/addons/exporters/STLExporter.js';
import { buildUno, BOARD, HOLES, HEADERS, PINS } from '../uno-model.js';

const $ = id => document.getElementById(id);
const T = BOARD.thick, P = 2.54;
const FONT = '"IBM Plex Sans Condensed", "Arial Narrow", Arial, sans-serif';

const state = { view: 'iso', labels: false, dims: false, power: false, color: 'blue' };

const INFO = {
  pcb: ['Circuit board', 'Printed circuit board', 'Two-layer FR-4 board with blue solder mask and white silkscreen (the standalone Elegoo board uses black mask).', [['Size', '68.6 × 53.3 mm'], ['Thickness', '1.6 mm'], ['Holes', '4 × Ø3.2 mm']]],
  holes: ['Mounting holes', 'For M3 screws or standoffs', 'Four Ø3.2 mm holes. Positions are measured from the bottom-left corner (USB end, power-header edge).', [['Hole 1', '13.97, 2.54 mm'], ['Hole 2', '15.24, 50.80 mm'], ['Hole 3', '66.04, 7.62 mm'], ['Hole 4', '66.04, 35.56 mm']]],
  usb: ['USB-B port', 'Power and programming', 'Takes the USB A-to-B cable from the kit. It powers the board with 5 V and carries uploads and Serial Monitor data. A 500 mA resettable fuse protects your computer’s port.', [['Overhang', '6.3 mm past the board edge'], ['Shell', '12.0 × 10.9 mm'], ['Supply', '5 V from the computer']]],
  jack: ['DC barrel jack', 'External power', 'For a centre-positive 5.5 × 2.1 mm plug, such as the 9 V battery lead in the kit. The 5 V regulator turns this into the board supply.', [['Input', '7–12 V recommended'], ['Limits', '6–20 V'], ['Height', '11 mm above the board']]],
  reg5: ['5 V regulator', '1117-series LDO, SOT-223', 'Turns the DC jack / VIN voltage into a steady 5 V. It runs warm when the input voltage is high or the load is heavy.', [['Output', '5 V'], ['Package', 'SOT-223']]],
  reg33: ['3.3 V regulator', 'SOT-23-5', 'A small regulator that supplies the 3.3V header pin from the 5 V rail.', [['Output', '3.3 V'], ['Max draw', '50 mA']]],
  opamp: ['LM358 dual op-amp', 'Power switching and LED buffer', 'One half switches off USB power when a supply is connected to VIN or the jack; the other half drives the “L” LED from pin 13 so the LED never loads the pin.', [['Package', 'SOIC-8']]],
  mosfet: ['P-channel MOSFET', 'Automatic power switch', 'Disconnects USB power when external power is present, so the two supplies never fight each other.', [['Package', 'SOT-23']]],
  fuse: ['Resettable fuse', 'PTC polyfuse, 500 mA', 'Trips if more than about 500 mA is drawn from USB, then resets by itself once the short or overload is removed.', [['Rating', '500 mA'], ['Package', '1812']]],
  diode: ['Protection diode', 'M7 rectifier, SMA', 'Blocks current if a DC supply is plugged in backwards. VIN sits about 0.7 V below the jack voltage because of it.', [['Type', '1 A rectifier'], ['Package', 'SMA']]],
  caps: ['47 µF capacitors', 'Aluminium electrolytic, 25 V', 'Smooth the input supply and the 5 V rail. The black band on top marks the negative side.', [['Value', '47 µF, 25 V'], ['Size', 'Ø6.3 × 5.5 mm']]],
  xtal: ['16 MHz crystal', 'Clock for the USB chip', 'Keeps the ATmega16U2’s USB timing accurate.', [['Frequency', '16.000 MHz'], ['Package', 'HC-49/US SMD']]],
  reson: ['16 MHz resonator', 'Clock for the ATmega328P', 'This ceramic resonator is what makes your sketch run at 16 MHz.', [['Type', 'Ceramic resonator'], ['Size', '3.2 × 1.3 mm']]],
  reset: ['Reset button', '6 × 6 mm tactile switch', 'Restarts your sketch from the top, the same as pulling the RESET pin LOW. Uploading a sketch resets the board automatically.', [['Actuator', 'Red, Ø3.5 mm']]],
  icsp: ['ICSP header', 'Programming header for the ATmega328P', 'Burn a bootloader or program the chip directly with a programmer. It also carries the SPI signals, which is how many shields reach them.', [['Pins 1 · 2', 'MISO · 5V'], ['Pins 3 · 4', 'SCK · MOSI'], ['Pins 5 · 6', 'RESET · GND'], ['Pitch', '2.54 mm']]],
  icsp2: ['ICSP2 header', 'Programming header for the ATmega16U2', 'Only needed to reflash the USB chip’s firmware.', [['Layout', '2 × 3 pins'], ['Pitch', '2.54 mm']]],
  jp2: ['JP2 pads', 'Unpopulated 2 × 2 header', 'Spare pins of the ATmega16U2 broken out to plated holes.', [['Pitch', '2.54 mm']]],
  mcu: ['ATmega328P-PU', 'Main microcontroller', 'The brain of the board: an 8-bit AVR chip that runs your sketch. The notch marks the pin 1 end.', [['Clock', '16 MHz'], ['Flash', '32 KB (0.5 KB bootloader)'], ['SRAM', '2 KB'], ['EEPROM', '1 KB'], ['Package', 'DIP-28 in a socket']]],
  socket: ['DIP-28 socket', 'Removable chip holder', 'Holds the ATmega328P so it can be lifted out, replaced, or moved to a breadboard project.', [['Row spacing', '7.62 mm'], ['Pitch', '2.54 mm']]],
  usbchip: ['ATmega16U2', 'USB-to-serial converter', 'Shows up as a serial port on your computer and passes data to and from pins 0 and 1.', [['Package', 'QFN-32, 5 × 5 mm'], ['Clock', 'Its own 16 MHz crystal']]],
  ledOn: ['ON LED', 'Power indicator', 'Lights whenever the board has power.', [['Package', '0805']]],
  ledL: ['L LED', 'Built-in LED on pin 13', 'The LED the Blink example flashes. It is driven through the op-amp buffer.', [['Pin', 'D13'], ['Package', '0805']]],
  ledTX: ['TX LED', 'Serial transmit', 'Flickers when the board sends data to the computer over USB.', [['Package', '0805']]],
  ledRX: ['RX LED', 'Serial receive', 'Flickers when data arrives from the computer, for example during an upload.', [['Package', '0805']]],
  passives: ['Resistors and capacitors', '0603 and 0805 surface-mount parts', 'Pull-ups, LED resistors and decoupling capacitors that keep the chips stable.', []],
  solder: ['Solder joints', 'Underside of the board', 'Through-hole leads soldered on the bottom. They stick out about 2.3 mm, so leave clearance under the board or use standoffs.', [['Depth below PCB', '≈2.3 mm']]],
};
const KIND = { dig: 'Digital', pwm: 'Digital · PWM', ana: 'Analog', pwr: 'Power', gnd: 'Ground', ser: 'Serial', i2c: 'I²C', ref: 'Control', nc: 'Unused' };
const VIEWS = {
  iso: { dir: [-0.6, 0.64, 0.8], fov: 30, cap: '3D view — drag to orbit, pinch to zoom, tap a part' },
  top: { dir: [0, 1, 1e-4], fov: 8, cap: 'Top — bird’s-eye view, USB on the left' },
  bottom: { dir: [0, -1, 1e-4], fov: 8, cap: 'Bottom — every through-hole solder joint' },
  front: { dir: [0, 1e-4, 1], fov: 8, cap: 'Front — power and analog headers' },
  back: { dir: [0, 1e-4, -1], fov: 8, cap: 'Back — digital headers' },
  left: { dir: [-1, 1e-4, 0], fov: 8, cap: 'Left end — USB-B port and DC jack' },
  right: { dir: [1, 1e-4, 0], fov: 8, cap: 'Right end — ICSP header' },
};

let renderer, scene, camera, controls, labelRenderer, model, holder, ground, center, corners, modelBox, userMoved = false;
let tween = null, dirty = true, selBox = null, pinMark = null, pinLabels, dimGroup, downloads = null;

function setBg() { const c = getComputedStyle($('stage')).backgroundColor; scene.background = new THREE.Color(c && c.startsWith('rgb') ? c : '#eeede9'); dirty = true; }

async function start(data) {
  Object.assign(state, data && data.state ? data.state : {});
  try { window.claude?.hot?.snapshot?.(() => ({ state: { ...state } })); } catch (e) { /* optional */ }
  try {
    await Promise.race([document.fonts.load('600 40px "IBM Plex Sans Condensed"'), new Promise(r => setTimeout(r, 1500))]);
  } catch (e) { /* fall back to system fonts */ }
  init();
}

function init() {
  const stage = $('view'), canvas = $('gl');
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  } catch (e) {
    $('loading').textContent = 'This device could not start 3D graphics (WebGL).';
    return;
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
  const key = new THREE.DirectionalLight(0xffffff, 1.65);
  key.position.set(-45, 170, 70);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  Object.assign(key.shadow.camera, { left: -70, right: 70, top: 70, bottom: -70, near: 60, far: 420 });
  key.shadow.bias = -0.0004; key.shadow.normalBias = 0.03; key.shadow.radius = 3;
  scene.add(key);
  const fill = new THREE.DirectionalLight(0xe6eeff, 0.55); fill.position.set(90, 50, -70); scene.add(fill);
  const under = new THREE.DirectionalLight(0xffffff, 0.75); under.position.set(30, -140, 60); scene.add(under);

  model = buildUno({ color: state.color, font: FONT, anisotropy: Math.min(8, renderer.capabilities.getMaxAnisotropy()) });
  holder = new THREE.Group();                                  // board frame (Z up) -> scene (Y up)
  holder.rotation.x = -Math.PI / 2;
  holder.position.set(-BOARD.length / 2, 0, BOARD.width / 2);
  holder.add(model.root);
  scene.add(holder);

  ground = new THREE.Mesh(new THREE.PlaneGeometry(600, 600), new THREE.ShadowMaterial({ opacity: 0.13 }));
  ground.rotation.x = -Math.PI / 2; ground.position.y = -2.45; ground.receiveShadow = true;
  scene.add(ground);

  scene.updateMatrixWorld(true);
  modelBox = new THREE.Box3().setFromObject(holder);
  updateBounds();

  camera = new THREE.PerspectiveCamera(30, 1, 0.5, 4000);
  controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true; controls.dampingFactor = 0.09;
  controls.minDistance = 18; controls.maxDistance = 2200;
  controls.target.copy(center);
  controls.addEventListener('change', () => { dirty = true; });
  controls.addEventListener('start', () => { tween = null; userMoved = true; });

  labelRenderer = new CSS2DRenderer({ element: $('labels') });
  buildPinLabels();
  buildDims();

  const ro = new ResizeObserver(() => { resize(); if (!userMoved && !tween) goView(state.view, true); }); ro.observe(stage);
  resize();
  applyToggles();
  goView(state.view, true);
  wireUI();
  new MutationObserver(setBg).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', setBg);

  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointerup', onUp);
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

// ---------- camera views ----------
function updateBounds() {
  const b = modelBox.clone();
  const add = (x, y, z) => b.expandByPoint(model.root.localToWorld(new THREE.Vector3(x, y, z)));
  if (state.dims) { add(-14, -12, -2.3); add(BOARD.length + 12, BOARD.width + 13, T + 11); }
  if (state.labels) { add(10, -8, T + 8.5); add(BOARD.length, BOARD.width + 8, T + 8.5); }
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
  const t = Math.tan(THREE.MathUtils.degToRad(fov / 2)), a = camera.aspect;
  const pad = 14;                                             // px kept clear around the model
  const fx = Math.max(0.3, (inset.w - 2 * pad) / inset.w);
  const fy = Math.max(0.3, (inset.h - inset.top - inset.bottom - 2 * pad) / inset.h);
  let d = 0;
  for (const c of corners) {
    const dz = c.dot(z);
    d = Math.max(d, dz + Math.abs(c.dot(x)) / (t * a * fx), dz + Math.abs(c.dot(y)) / (t * fy));
  }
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
function goView(name, instant) {
  const v = VIEWS[name] || VIEWS.iso;
  userMoved = false;
  state.view = name in VIEWS ? name : 'iso';
  const dir1 = new THREE.Vector3(...v.dir).normalize();
  const d1 = fitDistance(dir1, v.fov);
  const dir0 = camera.position.lengthSq() ? camera.position.clone().sub(controls.target).normalize() : dir1.clone();
  const d0 = camera.position.lengthSq() ? camera.position.distanceTo(controls.target) : d1;
  const h = (d, f) => 2 * d * Math.tan(THREE.MathUtils.degToRad(f / 2));
  tween = { s: 0, dur: instant ? 0 : 0.8, dir0, dir1, h0: h(d0, camera.fov), h1: h(d1, v.fov), f0: camera.fov, f1: v.fov, t0: controls.target.clone(), t1: center.clone() };
  document.querySelectorAll('[data-view]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.view === state.view)));
  $('cap').textContent = v.cap;
  if (instant) stepTween(1e9);
}
function stepTween(dt) {
  const tw = tween; if (!tw) return;
  tw.s = tw.dur ? Math.min(1, tw.s + dt / tw.dur) : 1;
  const e = tw.s < 0.5 ? 4 * tw.s ** 3 : 1 - (-2 * tw.s + 2) ** 3 / 2;
  const fov = THREE.MathUtils.lerp(tw.f0, tw.f1, e);
  const hgt = Math.exp(THREE.MathUtils.lerp(Math.log(tw.h0), Math.log(tw.h1), e));
  const d = hgt / (2 * Math.tan(THREE.MathUtils.degToRad(fov / 2)));
  const dir = slerpDir(tw.dir0, tw.dir1, e);
  controls.target.lerpVectors(tw.t0, tw.t1, e);
  camera.fov = fov;
  camera.position.copy(controls.target).addScaledVector(dir, d);
  camera.lookAt(controls.target);
  camera.updateProjectionMatrix();
  if (tw.s >= 1) { tween = null; controls.update(); }
  dirty = true;
}

// ---------- overlays ----------
function buildPinLabels() {
  pinLabels = new THREE.Group();
  const short = { 'D1 TX': 'TX 1', 'D0 RX': 'RX 0' };
  for (const p of PINS) {
    const el = document.createElement('div');
    el.className = 'pl ' + (p.kind === 'pwm' ? 'dig' : p.kind);
    const sp = document.createElement('span');
    sp.textContent = short[p.name] || p.name.replace(/^~?D(\d)/, (m, d) => (p.kind === 'pwm' ? '~' : '') + d);
    el.appendChild(sp);
    const o = new CSS2DObject(el);
    const top = p.y > 26;
    o.position.set(p.x, top ? BOARD.width + 1.6 : -1.6, T + 8.5);
    o.center.set(0.5, top ? 1 : 0);
    pinLabels.add(o);
  }
  model.root.add(pinLabels);
}

function buildDims() {
  dimGroup = new THREE.Group();
  const mat = new THREE.LineBasicMaterial({ color: 0xc8262d, depthTest: false, transparent: true, opacity: 0.95 });
  const segs = [];
  const seg = (a, b) => segs.push(new THREE.Vector3(...a), new THREE.Vector3(...b));
  const arrow = (a, b) => {                                    // dimension line with arrow heads
    seg(a, b);
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), u = B.clone().sub(A).normalize();
    const n = Math.abs(u.z) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 0, 1);
    const side = u.clone().cross(n).normalize();
    for (const [p, s] of [[A, 1], [B, -1]]) for (const k of [1, -1]) {
      const q = p.clone().addScaledVector(u, 1.6 * s).addScaledVector(side, 0.7 * k);
      segs.push(p.clone(), q);
    }
  };
  const label = (text, pos, small) => {
    const el = document.createElement('div'); el.className = 'dl' + (small ? ' s' : ''); el.textContent = text;
    const o = new CSS2DObject(el); o.position.set(...pos); dimGroup.add(o);
  };
  const L = BOARD.length, W = BOARD.width;
  // PCB length, in front of the analog edge
  seg([0, -0.6, 0], [0, -10.6, 0]); seg([L, 4.4, 0], [L, -10.6, 0]); arrow([0, -9.6, 0], [L, -9.6, 0]); label('68.6 mm', [L / 2, -9.6, 0]);
  // overall length including the USB overhang, behind the digital edge
  seg([-6.3, 44.6, 0], [-6.3, W + 11.6, 0]); seg([L, 38.4, 0], [L, W + 11.6, 0]); arrow([-6.3, W + 10.6, 0], [L, W + 10.6, 0]); label('74.9 mm with USB', [L / 2 - 3, W + 10.6, 0]);
  // width, beyond the far end
  seg([66.8, 0, 0], [L + 10.6, 0, 0]); seg([65.2, W, 0], [L + 10.6, W, 0]); arrow([L + 9.6, 0, 0], [L + 9.6, W, 0]); label('53.3 mm', [L + 9.6, W / 2, 0]);
  // overall height at the USB end
  seg([-6.3, 38.1, T + 11.04], [-13.6, 38.1, T + 11.04]); seg([0.76, 38.1, -2.3], [-13.6, 38.1, -2.3]);
  arrow([-12.6, 38.1, -2.3], [-12.6, 38.1, T + 11.04]); label('≈14.9 mm overall', [-12.6, 38.1, 5.2]);
  // header height and PCB thickness at the far end
  seg([L - 3.6, 2.54, T + 8.5], [L + 6.6, 2.54, T + 8.5]); seg([L, 2.54, T], [L + 6.6, 2.54, T]);
  arrow([L + 5.6, 2.54, T], [L + 5.6, 2.54, T + 8.5]); label('8.5 mm headers', [L + 5.6, 2.54, T + 4.25], true);
  label('1.6 mm PCB', [L + 1.2, 20, 0.8], true);
  // the odd 0.16 in gap between D7 and D8, and the holes
  label('4.06 mm gap', [43.69, W + 0.2, T + 8.5], true);
  for (const [x, y] of HOLES) label('Ø3.2', [x, y, T], true);
  const geo = new THREE.BufferGeometry().setFromPoints(segs);
  const lines = new THREE.LineSegments(geo, mat); lines.renderOrder = 10;
  dimGroup.add(lines);
  model.root.add(dimGroup);
}

function applyToggles(reframe) {
  pinLabels.visible = state.labels;
  dimGroup.visible = state.dims;
  model.setPower(state.power);
  if (model.color !== state.color) model.setColor(state.color);
  $('tLabels').setAttribute('aria-pressed', String(state.labels));
  $('tDims').setAttribute('aria-pressed', String(state.dims));
  $('tPower').setAttribute('aria-pressed', String(state.power));
  document.querySelectorAll('[data-color]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.color === state.color)));
  updateBounds();
  if (reframe && !userMoved) goView(state.view);
  dirty = true;
}

function wireUI() {
  document.querySelectorAll('[data-view]').forEach(b => b.addEventListener('click', () => goView(b.dataset.view)));
  $('tLabels').addEventListener('click', () => { state.labels = !state.labels; applyToggles(true); });
  $('tDims').addEventListener('click', () => { state.dims = !state.dims; applyToggles(true); });
  $('tPower').addEventListener('click', () => { state.power = !state.power; applyToggles(); });
  document.querySelectorAll('[data-color]').forEach(b => b.addEventListener('click', () => { state.color = b.dataset.color; applyToggles(); }));
  window.addEventListener('keydown', e => {
    if (e.target.closest && e.target.closest('input,textarea')) return;
    const k = { '1': 'iso', '2': 'top', '3': 'bottom', '4': 'front', '5': 'back', '6': 'left', '7': 'right' }[e.key];
    if (k) goView(k);
  });
}

// ---------- picking ----------
let downAt = null;
function onDown(e) { downAt = { x: e.clientX, y: e.clientY, t: performance.now() }; }
function onUp(e) {
  if (!downAt) return;
  const moved = Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y), dt = performance.now() - downAt.t;
  downAt = null;
  if (moved < 7 && dt < 600) pick(e.clientX, e.clientY);
}
const ray = new THREE.Raycaster();
function pick(cx, cy) {
  const r = $('gl').getBoundingClientRect();
  ray.setFromCamera(new THREE.Vector2(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1), camera);
  const hits = ray.intersectObject(model.root, true).filter(h => h.object.isMesh);
  for (const h of hits) {
    let o = h.object;
    while (o && !o.userData.part) o = o.parent;
    if (!o) continue;
    const key = o.userData.part;
    const hdr = HEADERS.find(x => x.key === key);
    if (hdr) {
      const lp = model.root.worldToLocal(h.point.clone());
      const i = THREE.MathUtils.clamp(Math.round((lp.x - hdr.x0) / P), 0, hdr.pins.length - 1);
      return showPin(PINS.find(p => p.header === key && Math.abs(p.x - (hdr.x0 + i * P)) < 0.01));
    }
    if (key === 'pcb') {
      const lp = model.root.worldToLocal(h.point.clone());
      if (HOLES.some(([x, y]) => Math.hypot(lp.x - x, lp.y - y) < 2.1)) return showPart('holes');
    }
    return showPart(key);
  }
  // nothing hit: maybe the ray went straight through a mounting hole
  const inv = new THREE.Matrix4().copy(model.root.matrixWorld).invert();
  const local = ray.ray.clone().applyMatrix4(inv);
  for (const z of [T, 0]) {
    const p = local.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 0, 1), -z), new THREE.Vector3());
    if (p && HOLES.some(([x, y]) => Math.hypot(p.x - x, p.y - y) < 2.1)) return showPart('holes');
  }
  showPart(null);
}

function clearSel() {
  if (selBox) { scene.remove(selBox); selBox.geometry.dispose(); selBox = null; }
  if (pinMark) { model.root.remove(pinMark); pinMark.geometry.dispose(); pinMark = null; }
}
function showPart(key) {
  clearSel();
  const card = $('card'); card.replaceChildren();
  if (!key || !INFO[key]) {
    card.append(el('p', 'role', 'Tap any part or pin'), el('h2', '', 'ELEGOO UNO R3'), el('p', 'd', 'Nothing selected. Tap a chip, connector, LED or header pin on the model to see what it does.'));
    dirty = true; return;
  }
  const [name, role, text, facts] = INFO[key];
  card.append(el('p', 'role', role), el('h2', '', name), el('p', 'd', text));
  if (facts.length) card.append(kv(facts));
  if (key !== 'pcb' && key !== 'solder') {
    const target = key === 'holes' ? null : model.parts[key];
    const b = new THREE.Box3();
    if (target) b.setFromObject(target);
    else for (const [x, y] of HOLES) for (const z of [0, T]) b.expandByPoint(model.root.localToWorld(new THREE.Vector3(x, y, z)));
    b.expandByScalar(0.5);
    selBox = new THREE.Box3Helper(b, 0xc8262d);
    selBox.material.depthTest = false; selBox.material.transparent = true; selBox.renderOrder = 11;
    scene.add(selBox);
  }
  dirty = true;
}
function showPin(p) {
  clearSel();
  const hdr = HEADERS.find(h => h.key === p.header);
  const card = $('card'); card.replaceChildren();
  const facts = [['Header', hdr.name], ['Position', `${p.x.toFixed(2)}, ${p.y.toFixed(2)} mm`]];
  if (['dig', 'pwm', 'ana', 'ser', 'i2c'].includes(p.kind)) facts.push(['Max current', '20 mA']);
  card.append(el('p', 'role', 'Header pin'), el('h2', '', p.name), el('p', 'd', p.info), el('span', 'kind', KIND[p.kind]), kv(facts));
  const s = 1.15, z = T + 8.5 + 0.06;
  const g = new THREE.BufferGeometry().setFromPoints([[-s, -s], [s, -s], [s, s], [-s, s]].map(([a, b]) => new THREE.Vector3(p.x + a, p.y + b, z)));
  pinMark = new THREE.LineLoop(g, new THREE.LineBasicMaterial({ color: 0xc8262d, depthTest: false, transparent: true }));
  pinMark.renderOrder = 12;
  model.root.add(pinMark);
  dirty = true;
}
function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; e.textContent = text; return e; }
function kv(rows) {
  const dl = document.createElement('dl'); dl.className = 'kv';
  for (const [k, v] of rows) dl.append(el('dt', '', k), el('dd', '', v));
  return dl;
}

// ---------- export ----------
export function stlBuffer() {
  const parent = model.root.parent;
  const hidden = [];
  model.root.traverse(o => { if (o.userData.decal || o === pinLabels || o === dimGroup || o === pinMark) { if (o.visible) { hidden.push(o); o.visible = false; } } });
  const tmp = new THREE.Scene();
  parent.remove(model.root); tmp.add(model.root); model.root.updateMatrixWorld(true);
  const keep = [];
  tmp.traverse(o => { if (o.isMesh && isShown(o)) keep.push(o); });
  const out = new THREE.Scene();
  for (const m of keep) { const c = new THREE.Mesh(m.geometry, m.material); c.matrixAutoUpdate = false; c.matrix.copy(m.matrixWorld); c.matrixWorld.copy(m.matrixWorld); out.add(c); }
  const dv = new STLExporter().parse(out, { binary: true });
  tmp.remove(model.root); parent.add(model.root); scene.updateMatrixWorld(true);
  hidden.forEach(o => { o.visible = true; });
  pinLabels.visible = state.labels; dimGroup.visible = state.dims;
  return dv.buffer;
}
function isShown(o) { for (let p = o; p; p = p.parent) if (!p.visible) return false; return true; }

async function setupDownloads() {
  const btn = $('dlStl'), note = $('dlNote');
  try { downloads = window.claude && window.claude.use ? await window.claude.use('downloads') : null; } catch (e) { downloads = null; }
  if (!downloads && !window.claude) downloads = { save: async ({ filename, data }) => {   // outside Claude: ordinary browser download
    const url = URL.createObjectURL(new Blob([data], { type: 'model/stl' })), a = document.createElement('a');
    a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 5000);
  } };
  if (!downloads) {
    btn.hidden = true;
    note.textContent = 'Open this page in your Claude account to download the STL. ' + note.textContent;
    return;
  }
  btn.disabled = false;
  btn.addEventListener('click', async () => {
    btn.disabled = true; btn.textContent = 'Preparing…';
    try {
      await downloads.save({ filename: 'elegoo-uno-r3.stl', data: stlBuffer() });
      btn.textContent = 'Download STL';
    } catch (err) {
      btn.textContent = err && err.code === 'declined' ? 'Download STL' : 'Download unavailable here';
    }
    btn.disabled = false;
  });
}

// ---------- loop ----------
let last = performance.now(), first = true;
function loop(now) {
  const dt = Math.min(0.1, (now - last) / 1000); last = now;
  if (tween) stepTween(dt);
  else if (controls.update()) dirty = true;
  if (state.power) { model.tick(now / 1000); dirty = true; }
  if (!dirty) return;
  dirty = false;
  const d = camera.position.distanceTo(controls.target);
  camera.near = Math.max(0.5, d - 170); camera.far = d + 450; camera.updateProjectionMatrix();
  const below = camera.position.y < -1;
  ground.visible = !below;
  if (pinLabels) pinLabels.visible = state.labels && !below;
  renderer.render(scene, camera);
  labelRenderer.render(scene, camera);
  if (first) { first = false; $('loading').hidden = true; }
}


window.__uno = { goView, state, applyToggles, stlBuffer, get model() { return model; }, get scene() { return scene; }, get renderer() { return renderer; }, get camera() { return camera; }, showPart, showPin, render: () => { dirty = true; } };
const hot = window.claude && window.claude.hot;
if (hot && hot.ready) hot.ready(start); else start((hot && hot.data) || {});

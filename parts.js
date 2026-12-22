// Kit parts for the workbench: 5 mm LEDs, a 5 mm RGB LED (common cathode), resistors (1% metal film,
// 5 colour bands) and 6 × 6 mm push buttons. 1 unit = 1 mm, Z up (bench frame).
//
//   makePart(type, props) -> model { group, ... }
//   layout(model, legPoints, rot)   places the body and bends the legs down into the given hole positions
//   glow(model, levels)             lights an LED from the simulated current (levels 0..1.3 per channel)
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const LED_COLORS = {
  red: { name: 'Red', body: '#e3242b', glow: '#ff3020' },
  yellow: { name: 'Yellow', body: '#f2c41c', glow: '#ffd52a' },
  green: { name: 'Green', body: '#20a64b', glow: '#3dff6e' },
  blue: { name: 'Blue', body: '#2563eb', glow: '#3d84ff' },
  white: { name: 'White', body: '#f1f0ea', glow: '#fff6e8' },
};
export const RESISTOR_VALUES = [10, 100, 220, 330, 1000, 2000, 5100, 10000, 100000, 1000000];
export const ohmsText = v => (v >= 1e6 ? `${v / 1e6} MΩ` : v >= 1000 ? `${v / 1000} kΩ` : `${v} Ω`);
const BAND = ['#1b1b1b', '#7a4a21', '#d8262b', '#f08a1c', '#f4d21c', '#2b9a44', '#2a5fd6', '#8c4fc8', '#8a8a8a', '#f4f4f4'];
const BAND_NAME = ['black', 'brown', 'red', 'orange', 'yellow', 'green', 'blue', 'violet', 'grey', 'white'];
export function bands(v) {             // 5-band code: three digits, multiplier, tolerance (brown = 1%)
  let m = 0, n = v;
  while (n >= 1000) { n /= 10; m++; }
  while (n < 100) { n *= 10; m--; }
  n = Math.round(n);
  const d = [Math.floor(n / 100), Math.floor(n / 10) % 10, n % 10];
  const mult = m === -1 ? { c: '#c9a23a', n: 'gold' } : m === -2 ? { c: '#c0c0c0', n: 'silver' } : { c: BAND[m], n: BAND_NAME[m] };
  return [...d.map(x => ({ c: BAND[x], n: BAND_NAME[x] })), mult, { c: BAND[1], n: 'brown' }];
}
// leg offsets (mm) from leg 0 for rigid parts; flexible parts start with their legs this far apart
export const PART_TYPES = {
  led: { name: 'LED', flex: true, maxSpan: 12, offsets: [[0, 0], [2.54, 0]], legNames: ['long leg (+, anode)', 'short leg (−, cathode)'] },
  resistor: { name: 'Resistor', flex: true, maxSpan: 30, offsets: [[0, 0], [10.16, 0]], legNames: ['leg 1', 'leg 2'] },
  button: { name: 'Push button', flex: false, offsets: [[0, 0], [0, -7.62], [5.08, 0], [5.08, -7.62]], legNames: ['leg A1', 'leg A2', 'leg B1', 'leg B2'] },
  rgb: { name: 'RGB LED', flex: false, offsets: [[0, 0], [2.54, 0], [5.08, 0], [7.62, 0]], legNames: ['red leg', 'long leg (−, common)', 'green leg', 'blue leg'] },
};
export function rotOffsets(type, rot) {
  return PART_TYPES[type].offsets.map(([x, y]) => {
    for (let k = 0; k < (rot & 3); k++) [x, y] = [-y, x];
    return [x, y];
  });
}

const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);
const legMat = new THREE.MeshStandardMaterial({ color: 0xc9cdd2, roughness: 0.32, metalness: 1 });
const cylUnit = new THREE.CylinderGeometry(1, 1, 1, 6, 1, false).translate(0, 0.5, 0);
function polyline(points, r) {
  const geos = [];
  const q = new THREE.Quaternion(), s = new THREE.Vector3(), d = new THREE.Vector3(), m = new THREE.Matrix4();
  for (let i = 0; i < points.length - 1; i++) {
    d.subVectors(points[i + 1], points[i]);
    const len = d.length();
    if (len < 1e-4) continue;
    q.setFromUnitVectors(Y, d.multiplyScalar(1 / len));
    m.compose(points[i], q, s.set(r, len + (i < points.length - 2 ? r : 0), r));
    geos.push(cylUnit.clone().applyMatrix4(m));
  }
  return geos.length ? mergeGeometries(geos) : new THREE.BufferGeometry();
}
let glowTex = null;
function glowTexture() {
  if (glowTex) return glowTex;
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d'), r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.18, 'rgba(255,255,255,0.75)'); r.addColorStop(0.5, 'rgba(255,255,255,0.18)'); r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r; g.fillRect(0, 0, 128, 128);
  glowTex = new THREE.CanvasTexture(c); glowTex.colorSpace = THREE.SRGBColorSpace;
  return glowTex;
}
function makeGlow(color) {             // the bright spot inside the lens
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: new THREE.Color(color).lerp(new THREE.Color(1, 1, 1), 0.45), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0 }));
  sp.visible = false; sp.renderOrder = 6; sp.raycast = () => {};
  return sp;
}
const poolGeo = new THREE.PlaneGeometry(1, 1);
function makePool(color) {             // the LED's light falling on the board around it
  const m = new THREE.Mesh(poolGeo, new THREE.MeshBasicMaterial({ map: glowTexture(), color: new THREE.Color(color), transparent: true, opacity: 0, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
  m.visible = false; m.renderOrder = 4; m.raycast = () => {}; m.name = 'light_on_board';
  return m;
}

// ---------- shared geometry ----------
let G = null;
function geos() {
  if (G) return G;
  G = {};
  // 5 mm LED: flange with the flat on the cathode (+X) side, then the domed body
  const R = 2.9, flat = 2.45, a = Math.acos(flat / R);
  const sh = new THREE.Shape(); sh.absarc(0, 0, R, a, 2 * Math.PI - a, false);
  G.flange = new THREE.ExtrudeGeometry(sh, { depth: 1.0, bevelEnabled: false, curveSegments: 28 });
  const pts = [new THREE.Vector2(2.5, 0.95), new THREE.Vector2(2.5, 6.1)];
  for (let i = 1; i <= 12; i++) { const t = (i / 12) * Math.PI / 2; pts.push(new THREE.Vector2(Math.max(1e-3, 2.5 * Math.cos(t)), 6.1 + 2.5 * Math.sin(t))); }
  G.dome = new THREE.LatheGeometry(pts, 32).rotateX(Math.PI / 2);
  // the lead frame you can see through the epoxy (anvil and post)
  G.frame = mergeGeometries([new THREE.BoxGeometry(0.5, 0.5, 4.2).translate(-0.9, 0, 3.0), new THREE.BoxGeometry(1.2, 0.5, 3.2).translate(0.85, 0, 2.5)]);
  // resistor: dog-bone body, axis along Y, 6.0 mm long
  const rp = [[0.001, -3.0], [0.9, -3.0], [1.15, -2.85], [1.25, -2.45], [1.18, -1.9], [1.08, -1.5], [1.06, 0]];
  const prof = [...rp, ...rp.slice(0, -1).reverse().map(([r, y]) => [r, -y])].map(([r, y]) => new THREE.Vector2(r, y));
  G.res = new THREE.LatheGeometry(prof, 28);
  const uv = G.res.attributes.uv, pos = G.res.attributes.position;
  for (let i = 0; i < uv.count; i++) uv.setY(i, (pos.getY(i) + 3) / 6);
  // 6 × 6 mm tactile switch: black base, steel cover, round actuator
  G.btnBase = new THREE.BoxGeometry(6, 6, 3.1).translate(0, 0, 1.55 + 0.15);
  const plate = new THREE.Shape(); plate.moveTo(-3, -3); plate.lineTo(3, -3); plate.lineTo(3, 3); plate.lineTo(-3, 3); plate.closePath();
  const hole = new THREE.Path(); hole.absarc(0, 0, 1.85, 0, Math.PI * 2, true); plate.holes.push(hole);
  G.btnPlate = mergeGeometries([
    new THREE.ExtrudeGeometry(plate, { depth: 0.3, bevelEnabled: false, curveSegments: 28 }).translate(0, 0, 3.25),
    ...[[3.05, 0, 0.12, 1.6], [-3.05, 0, 0.12, 1.6]].map(([x, y, w, d]) => new THREE.BoxGeometry(w, d, 2.0).translate(x, y, 2.35).toNonIndexed()),
  ]);
  G.btnCap = new THREE.CylinderGeometry(1.7, 1.75, 1.5, 28).rotateX(Math.PI / 2).translate(0, 0, 3.55 + 0.75);
  G.btnDots = mergeGeometries([[-2.3, -2.3], [2.3, -2.3], [-2.3, 2.3], [2.3, 2.3]].map(([x, y]) => new THREE.CylinderGeometry(0.35, 0.35, 0.1, 12).rotateX(Math.PI / 2).translate(x, y, 3.25)));
  return G;
}
function bandTexture(v) {
  const c = document.createElement('canvas'); c.width = 64; c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#4a8fd0'; g.fillRect(0, 0, 64, 256);              // blue body of a 1% metal-film resistor
  const sh = g.createLinearGradient(0, 0, 0, 256);
  sh.addColorStop(0, 'rgba(255,255,255,0.0)'); sh.addColorStop(0.5, 'rgba(255,255,255,0.08)'); sh.addColorStop(1, 'rgba(0,0,0,0.0)');
  g.fillStyle = sh; g.fillRect(0, 0, 64, 256);
  // bands from one end: three digits, multiplier, then a gap and the tolerance band
  const b = bands(v), at = [0.22, 0.33, 0.44, 0.55, 0.76];
  b.forEach((band, i) => { g.fillStyle = band.c; g.fillRect(0, (1 - at[i] - 0.045) * 256, 64, 0.075 * 256); });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// ---------- building ----------
export function makePart(type, props = {}) {
  const g = geos();
  const group = new THREE.Group(); group.name = `part_${type}`;
  const body = new THREE.Group(); group.add(body);
  const legs = new THREE.Mesh(new THREE.BufferGeometry(), legMat); legs.castShadow = true; legs.name = 'legs';
  group.add(legs);
  const m = { type, group, body, legs, props: { ...props }, mats: {}, glows: [] };
  const mesh = (geo, mat, name, parent = body) => { const x = new THREE.Mesh(geo, mat); x.castShadow = true; x.receiveShadow = true; x.name = name; parent.add(x); return x; };
  if (type === 'led' || type === 'rgb') {
    const col = type === 'rgb' ? '#eef0f2' : LED_COLORS[props.color || 'red'].body;
    const epoxy = new THREE.MeshStandardMaterial({ color: col, roughness: 0.38, metalness: 0, transparent: true, opacity: type === 'rgb' ? 0.93 : 0.9, emissive: new THREE.Color(0), emissiveIntensity: 1 });
    m.mats.epoxy = epoxy; epoxy.userData.base = epoxy.color.clone();
    mesh(g.flange, epoxy, 'flange'); mesh(g.dome, epoxy, 'epoxy');
    if (type === 'led') mesh(g.frame, new THREE.MeshStandardMaterial({ color: 0x8f9399, roughness: 0.4, metalness: 0.8, transparent: true, opacity: 0.55 }), 'lead_frame');
    const glow = makeGlow(type === 'rgb' ? '#ffffff' : LED_COLORS[props.color || 'red'].glow);
    glow.position.set(0, 0, 6.2); body.add(glow); m.glows.push(glow);
    m.pool = makePool(type === 'rgb' ? '#ffffff' : LED_COLORS[props.color || 'red'].glow); group.add(m.pool);
  } else if (type === 'resistor') {
    const mat = new THREE.MeshStandardMaterial({ map: bandTexture(props.ohms || 220), roughness: 0.45, metalness: 0 });
    m.mats.body = mat;
    mesh(g.res, mat, 'resistor_body');
  } else if (type === 'button') {
    mesh(g.btnBase, new THREE.MeshStandardMaterial({ color: 0x1b1b1e, roughness: 0.6 }), 'switch_base');
    mesh(g.btnPlate, new THREE.MeshStandardMaterial({ color: 0xc8ccd2, roughness: 0.3, metalness: 1 }), 'steel_cover');
    mesh(g.btnDots, new THREE.MeshStandardMaterial({ color: 0x2a2a2e, roughness: 0.5 }), 'rivets');
    m.cap = mesh(g.btnCap, new THREE.MeshStandardMaterial({ color: 0x232327, roughness: 0.5, emissive: new THREE.Color(0) }), 'actuator');
  }
  group.traverse(o => { if (o.isMesh) o.userData.partModel = m; });
  return m;
}
export function setResistorValue(m, ohms) {
  m.props.ohms = ohms;
  const old = m.mats.body.map; m.mats.body.map = bandTexture(ohms); m.mats.body.needsUpdate = true; old.dispose();
}
export function setLedColor(m, color) {
  m.props.color = color;
  m.mats.epoxy.color.set(LED_COLORS[color].body); m.mats.epoxy.userData.base = m.mats.epoxy.color.clone();
  m.glows[0].material.color.set(LED_COLORS[color].glow).lerp(new THREE.Color(1, 1, 1), 0.45);
  m.pool.material.color.set(LED_COLORS[color].glow);
}
export function setPressed(m, on) { if (!m.cap) return; m.cap.position.z = on ? -0.4 : 0; m.cap.material.emissive.set(on ? 0x2a6bff : 0x000000); m.cap.material.emissiveIntensity = on ? 0.35 : 0; }

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const DEPTH = 5.5;                       // how far a lead goes down into a hole
// P: leg end positions on the hole tops (bench frame). rot: quarter turns for rigid parts.
export function layout(m, P, rot = 0) {
  const top = Math.max(...P.map(p => p.z));
  let paths = [];
  if (m.type === 'led') {
    const u = V(P[1].x - P[0].x, P[1].y - P[0].y, 0); if (u.lengthSq() < 1e-6) u.set(1, 0, 0); u.normalize();
    const mid = P[0].clone().add(P[1]).multiplyScalar(0.5), base = top + 3.2;
    m.body.position.set(mid.x, mid.y, base);
    m.body.quaternion.setFromUnitVectors(X, u);
    m.pool.position.set(mid.x, mid.y, top + 0.06);
    const ex = [-1.27, 1.27].map(s => V(mid.x + u.x * s, mid.y + u.y * s, base + 0.2));
    paths = P.map((p, i) => [V(p.x, p.y, p.z - DEPTH), V(p.x, p.y, p.z + 0.9), ex[i]]);
  } else if (m.type === 'resistor') {
    const u = V(P[1].x - P[0].x, P[1].y - P[0].y, 0), d = u.length();
    if (d >= 7.6) {
      u.normalize();
      const mid = P[0].clone().add(P[1]).multiplyScalar(0.5), zb = top + 1.9;
      m.body.position.set(mid.x, mid.y, zb);
      m.body.quaternion.setFromUnitVectors(Y, u);
      paths = P.map((p, i) => { const s = i ? 1 : -1, end = V(mid.x + u.x * s * 2.95, mid.y + u.y * s * 2.95, zb); return [V(p.x, p.y, p.z - DEPTH), V(p.x, p.y, zb - 0.35), V(p.x + u.x * -s * 0.35, p.y + u.y * -s * 0.35, zb), end]; });
    } else {                              // legs too close to lie flat: the resistor stands up over leg 1
      const z0 = P[0].z + 1.4;
      m.body.position.set(P[0].x, P[0].y, z0 + 3.0);
      m.body.quaternion.setFromUnitVectors(Y, Z);
      const zt = z0 + 6.0 + 1.4;
      paths = [
        [V(P[0].x, P[0].y, P[0].z - DEPTH), V(P[0].x, P[0].y, z0 + 0.05)],
        [V(P[0].x, P[0].y, z0 + 5.95), V(P[0].x, P[0].y, zt), V(P[1].x, P[1].y, zt), V(P[1].x, P[1].y, P[1].z - DEPTH)],
      ];
    }
  } else if (m.type === 'button' || m.type === 'rgb') {
    const c = P.reduce((a, p) => a.add(p), V(0, 0, 0)).multiplyScalar(1 / P.length);
    const ang = (rot & 3) * Math.PI / 2;
    if (m.type === 'button') {
      m.body.position.set(c.x, c.y, top);
      m.body.rotation.set(0, 0, ang);
      const exits = [[-2.25, 3.0], [-2.25, -3.0], [2.25, 3.0], [2.25, -3.0]].map(([x, y]) => {
        const cs = Math.cos(ang), sn = Math.sin(ang);
        return V(c.x + x * cs - y * sn, c.y + x * sn + y * cs, top + 0.5);
      });
      paths = P.map((p, i) => [V(p.x, p.y, p.z - 3.6), V(p.x, p.y, p.z + 0.25), exits[i]]);
    } else {
      const base = top + 3.6;
      m.body.position.set(c.x, c.y, base);
      m.pool.position.set(c.x, c.y, top + 0.06);
      m.body.rotation.set(0, 0, ang);
      const cs = Math.cos(ang), sn = Math.sin(ang);
      paths = P.map((p, i) => { const lx = -1.9 + i * 1.27; return [V(p.x, p.y, p.z - DEPTH), V(p.x, p.y, p.z + 0.9), V(c.x + lx * cs, c.y + lx * sn, base + 0.2)]; });
    }
  }
  const r = m.type === 'button' ? 0.3 : 0.25;
  m.legs.geometry.dispose();
  const pieces = paths.map(p => polyline(p, r)).filter(x => x.attributes.position);
  m.legs.geometry = pieces.length ? mergeGeometries(pieces) : new THREE.BufferGeometry();
}
// levels: one per channel (LED: [l], RGB: [r, g, b])
export function glow(m, levels) {
  if (m.type === 'led') {
    const l = levels[0] || 0, k = Math.min(1, l), c = new THREE.Color(LED_COLORS[m.props.color].glow);
    m.mats.epoxy.color.copy(m.mats.epoxy.userData.base).multiplyScalar(1 - 0.6 * k);   // the light comes from inside, not from the room
    m.mats.epoxy.emissive.copy(c).multiplyScalar(0.8 * k);
    light(m, k, l);
  } else if (m.type === 'rgb') {
    const [r = 0, g = 0, b = 0] = levels, mx = Math.max(r, g, b);
    const c = new THREE.Color(1, 0.15, 0.1).multiplyScalar(r).add(new THREE.Color(0.15, 1, 0.25).multiplyScalar(g)).add(new THREE.Color(0.15, 0.35, 1).multiplyScalar(b));
    if (mx > 0) c.multiplyScalar(1 / Math.max(c.r, c.g, c.b, 1e-6));
    const k = Math.min(1, mx);
    m.mats.epoxy.color.copy(m.mats.epoxy.userData.base).multiplyScalar(1 - 0.6 * k);
    m.mats.epoxy.emissive.copy(c).multiplyScalar(0.8 * k);
    m.glows[0].material.color.copy(c).lerp(new THREE.Color(1, 1, 1), 0.45); m.pool.material.color.copy(c);
    light(m, k, mx);
  }
}
function light(m, k, l) {
  const sp = m.glows[0], pool = m.pool;
  sp.visible = pool.visible = l > 0.02;
  sp.material.opacity = 0.75 * k;
  const s = 4 + 5 * Math.min(1.2, l); sp.scale.set(s, s, 1);
  pool.material.opacity = 0.6 * k;
  const r = 9 + 15 * Math.min(1.2, l); pool.scale.set(r, r, 1);
}
export function disposePart(m) {
  if (m.pool) m.pool.material.dispose();
  m.legs.geometry.dispose();
  for (const k in m.mats) { if (m.mats[k].map) m.mats[k].map.dispose(); m.mats[k].dispose(); }
  m.glows.forEach(s => s.material.dispose());
}

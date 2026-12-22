// Elegoo 830-point solderless breadboard (MB-102 type) — three.js model. 1 unit = 1 mm.
//
// Breadboard frame:
//   X along the board from the left end (0) to the right end (165.1), oriented like the kit photo:
//     the printed column numbers run 60 … 1 from left to right, so column 1 is at the right-hand end
//   Y across from the bottom edge (0) to the top edge (54.5)
//   Z up from the desk (0): 0.8 mm foam tape, then the 8.5 mm body, top surface at Z = 9.3
//
// Hole grid of the MB-102 layout: 63 columns × rows a–e / f–j at 2.54 mm, rows e and f 7.62 mm apart
// across the centre channel; two removable rail strips, each with a + row and a − row of 50 holes
// (10 groups of 5, beside columns 61–57 … 7–3), each row connected along its whole length.
// Edge margins, the rail-to-terminal spacing and the printed legend were measured from photos of the kit board.

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const BB = {
  L: 165.1, W: 54.5, tape: 0.8, H: 9.3, pitch: 2.54,
  strip: 9.7, gap: 0.16,                  // rail strip width and the hairline joint to the terminal block
  ch: 1.3, chDepth: 2.6,                  // centre channel half-width and depth
  hs: 0.72, hf: 0.42, funnel: 0.7, pocket: 2.6,   // square opening, lead-in funnel and pocket depth
};
export const ROWS = {
  tp: 50.76, tn: 48.22,
  a: 41.22, b: 38.68, c: 36.14, d: 33.60, e: 31.06,
  f: 23.44, g: 20.90, h: 18.36, i: 15.82, j: 13.28,
  bp: 6.28, bn: 3.74,
};
export const colX = c => +(BB.L - 3.81 - (c - 1) * BB.pitch).toFixed(3);   // column 1 at the right-hand end
const RAIL_POS = [...Array(50)].map((_, k) => 3 + Math.floor(k / 5) * 6 + (k % 5)); // grid position, 1 = left-most
export const railX = k => +(3.81 + (RAIL_POS[k] - 1) * BB.pitch).toFixed(3);
export const railCol = k => 64 - RAIL_POS[k];                                  // the column a rail hole sits beside
export const RAILS = [
  { key: 'tp', name: 'top + rail', sign: '+', y: ROWS.tp },
  { key: 'tn', name: 'top − rail', sign: '−', y: ROWS.tn },
  { key: 'bp', name: 'bottom + rail', sign: '+', y: ROWS.bp },
  { key: 'bn', name: 'bottom − rail', sign: '−', y: ROWS.bn },
];

// Every tie point: id like "12c" or "bp7", its net and its position on the top surface.
export const HOLES = [];
for (let c = 1; c <= 63; c++) {
  for (const r of 'abcde') HOLES.push({ id: `${c}${r}`, kind: 'term', col: c, row: r, x: colX(c), y: ROWS[r], net: `col${c}-ae` });
  for (const r of 'fghij') HOLES.push({ id: `${c}${r}`, kind: 'term', col: c, row: r, x: colX(c), y: ROWS[r], net: `col${c}-fj` });
}
for (const rl of RAILS) for (let k = 0; k < 50; k++) HOLES.push({ id: `${rl.key}${k + 1}`, kind: 'rail', rail: rl.key, idx: k + 1, x: railX(k), y: rl.y, net: `rail-${rl.key}` });
export const HOLE_BY_ID = Object.fromEntries(HOLES.map(h => [h.id, h]));

export function holeLabel(h, long) {
  if (h.kind === 'term') return long ? `column ${h.col}, row ${h.row}` : `${h.col}${h.row}`;
  const r = RAILS.find(x => x.key === h.rail);
  return long ? `${r.name}, beside column ${railCol(h.idx - 1)}` : r.name;
}
export function netName(net) {
  if (net.startsWith('rail-')) return RAILS.find(r => 'rail-' + r.key === net).name;
  const m = net.match(/^col(\d+)-(ae|fj)$/);
  return m ? `column ${m[1]}, rows ${m[2] === 'ae' ? 'a–e' : 'f–j'}` : net;
}
export function holeAt(x, y) {                     // nearest tie point to a point on the top surface, or null
  let best = null, bd = 1.3;
  for (const h of HOLES) { const d = Math.max(Math.abs(h.x - x), Math.abs(h.y - y)); if (d < bd) { bd = d; best = h; } }
  return best;
}

// ---------- printed top surface ----------
function drawTop(font, S) {
  const c = document.createElement('canvas');
  c.width = Math.round(BB.L * S); c.height = Math.round(BB.W * S);
  const g = c.getContext('2d');
  const X = x => x * S, Y = y => (BB.W - y) * S;
  g.fillStyle = '#f3f2ee'; g.fillRect(0, 0, c.width, c.height);
  const n = document.createElement('canvas'); n.width = n.height = 64;
  const ng = n.getContext('2d'), id = ng.createImageData(64, 64);
  for (let i = 0; i < id.data.length; i += 4) { const v = 120 + Math.random() * 135; id.data[i] = id.data[i + 1] = id.data[i + 2] = v; id.data[i + 3] = 9; }
  ng.putImageData(id, 0, 0);
  g.fillStyle = g.createPattern(n, 'repeat'); g.fillRect(0, 0, c.width, c.height);

  // faint shading around each opening (moulded lead-in)
  for (const h of HOLES) {
    const r = g.createRadialGradient(X(h.x), Y(h.y), 0.6 * S, X(h.x), Y(h.y), 1.2 * S);
    r.addColorStop(0, 'rgba(120,118,110,0.18)'); r.addColorStop(1, 'rgba(120,118,110,0)');
    g.fillStyle = r; g.fillRect(X(h.x) - 1.2 * S, Y(h.y) - 1.2 * S, 2.4 * S, 2.4 * S);
  }
  // printed red / blue rail lines and the +/− marks at both ends
  const line = (y, col) => { g.fillStyle = col; g.fillRect(X(6.2), Y(y) - 0.2 * S, (158.9 - 6.2) * S, 0.4 * S); };
  line(52.45, '#d8323c'); line(46.55, '#3d93db'); line(7.95, '#d8323c'); line(2.05, '#3d93db');
  const plus = (x, y) => { g.fillStyle = '#d8323c'; g.fillRect(X(x) - 0.75 * S, Y(y) - 0.16 * S, 1.5 * S, 0.32 * S); g.fillRect(X(x) - 0.16 * S, Y(y) - 0.75 * S, 0.32 * S, 1.5 * S); };
  const minus = (x, y) => { g.fillStyle = '#3d93db'; g.fillRect(X(x) - 0.16 * S, Y(y) - 0.7 * S, 0.32 * S, 1.4 * S); };   // printed turned, like the legend
  for (const x of [2.3, 162.8]) { plus(x, ROWS.tp); minus(x, ROWS.tn); plus(x, ROWS.bp); minus(x, ROWS.bn); }

  // legend: printed turned 90°, reading top to bottom
  g.fillStyle = '#2c2c2e'; g.textAlign = 'center'; g.textBaseline = 'middle';
  const txt = (s, x, y, h) => { g.save(); g.translate(X(x), Y(y)); g.rotate(Math.PI / 2); g.font = `600 ${h * S / 0.72}px ${font}`; g.fillText(s, 0, 0); g.restore(); };
  for (const n of [1, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55, 60]) { txt(String(n), colX(n), 43.5, 1.05); txt(String(n), colX(n), 11.0, 1.05); }
  for (const r of 'abcdefghij') { txt(r, 1.55, ROWS[r], 1.05); txt(r, 163.55, ROWS[r], 1.05); }
  return c;
}

function tapeTex() {
  const c = document.createElement('canvas'); c.width = 512; c.height = 170;
  const g = c.getContext('2d');
  g.fillStyle = '#ece6d8'; g.fillRect(0, 0, c.width, c.height);
  for (let i = 0; i < 1800; i++) { g.fillStyle = `rgba(120,110,90,${Math.random() * 0.07})`; g.fillRect(Math.random() * c.width, Math.random() * c.height, 1 + Math.random() * 3, 1); }
  return c;
}

// ---------- geometry helpers ----------
const ni = g => (g.index ? g.toNonIndexed() : g);
function box(x0, y0, z0, x1, y1, z1) {
  return new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
}
function openBox(x0, y0, z0, x1, y1, z1) {          // a box without its top face (the perforated top closes it)
  const g = box(x0, y0, z0, x1, y1, z1);
  const idx = Array.from(g.index.array), top = g.groups[4];   // BoxGeometry faces: +x −x +y −y +z −z
  idx.splice(top.start, top.count);
  g.setIndex(idx); g.clearGroups();
  return g;
}
// Flat top surface over a rectangle with square openings cut for every hole inside it.
function perforatedTop(x0, x1, y0, y1, holes, z) {
  const hs = BB.hs, pos = [], uv = [];
  const quad = (ax, ay, bx, by) => {
    if (bx - ax < 1e-5 || by - ay < 1e-5) return;
    for (const [x, y] of [[ax, ay], [bx, ay], [bx, by], [ax, ay], [bx, by], [ax, by]]) { pos.push(x, y, z); uv.push(x / BB.L, y / BB.W); }
  };
  const rows = new Map();
  for (const h of holes) { const k = h.y.toFixed(3); if (!rows.has(k)) rows.set(k, []); rows.get(k).push(h.x); }
  const ys = [...rows.keys()].map(Number).sort((a, b) => a - b);
  let cy = y0;
  for (const y of ys) {
    quad(x0, cy, x1, y - hs);
    const xs = rows.get(y.toFixed(3)).sort((a, b) => a - b);
    let cx = x0;
    for (const x of xs) { quad(cx, y - hs, x - hs, y + hs); cx = x + hs; }
    quad(cx, y - hs, x1, y + hs);
    cy = y + hs;
  }
  quad(x0, cy, x1, y1);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 2 ? 1 : 0)), 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return g;
}
// The inside of every opening: a sloped lead-in, a square shaft and a dark floor over the clip.
function pocketGeometry(holes, z) {
  const P = [], N = [], C = [];
  const { hs, hf } = BB, zf = z - BB.funnel, zb = z - BB.pocket;
  const v = new THREE.Vector3(), w = new THREE.Vector3(), n = new THREE.Vector3(), mid = new THREE.Vector3();
  // shades: [top edge, bottom edge] — dark towards the bottom, standing in for the light the hole blocks
  const quad = (a, b, c, d, shades, cx, cy) => {
    v.subVectors(b, a); w.subVectors(c, a); n.crossVectors(v, w).normalize();
    mid.copy(a).add(b).add(c).add(d).multiplyScalar(0.25);
    const inward = (cx - mid.x) * n.x + (cy - mid.y) * n.y + (mid.z < z - 0.01 && Math.abs(n.z) > 0.99 ? 1 : 0) * n.z;
    const tri = inward >= 0 ? [a, b, c, a, c, d] : [a, c, b, a, d, c];
    if (inward < 0) n.negate();
    const zt = Math.max(a.z, b.z, c.z, d.z), zb = Math.min(a.z, b.z, c.z, d.z);
    for (const p of tri) {
      const k = zt - zb < 1e-6 ? 0 : (zt - p.z) / (zt - zb), sh = shades[0] + (shades[1] - shades[0]) * k;
      P.push(p.x, p.y, p.z); N.push(n.x, n.y, n.z); C.push(sh, sh, sh);
    }
  };
  const V = (x, y, zz) => new THREE.Vector3(x, y, zz);
  for (const h of holes) {
    const { x, y } = h;
    const t = [V(x - hs, y - hs, z), V(x + hs, y - hs, z), V(x + hs, y + hs, z), V(x - hs, y + hs, z)];
    const m = [V(x - hf, y - hf, zf), V(x + hf, y - hf, zf), V(x + hf, y + hf, zf), V(x - hf, y + hf, zf)];
    const b = [V(x - hf, y - hf, zb), V(x + hf, y - hf, zb), V(x + hf, y + hf, zb), V(x - hf, y + hf, zb)];
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      quad(t[i], t[j], m[j], m[i], [0.42, 0.1], x, y);
      quad(m[i], m[j], b[j], b[i], [0.045, 0.012], x, y);
    }
    quad(b[0], b[1], b[2], b[3], [0.02, 0.02], x, y);   // floor faces up
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
  return g;
}

// ---------- the model ----------
export function buildBreadboard(opt = {}) {
  const font = opt.font || '"IBM Plex Sans Condensed", "Arial Narrow", Arial, sans-serif';
  const S = opt.texScale || 18, aniso = opt.anisotropy || 4;
  const root = new THREE.Group(); root.name = 'Breadboard_830';
  const parts = {};
  const part = key => { if (!parts[key]) { const g = new THREE.Group(); g.name = key; g.userData.part = key; parts[key] = g; root.add(g); } return parts[key]; };
  const shellMeshes = [];
  const add = (key, geo, mat, name, shadow = true) => {
    const m = new THREE.Mesh(geo, mat); m.castShadow = shadow; m.receiveShadow = true; m.name = name;
    m.userData.castShadow = shadow;
    part(key).add(m); shellMeshes.push(m); return m;
  };

  const white = new THREE.MeshStandardMaterial({ color: 0xf1f0ec, roughness: 0.55, metalness: 0 });
  const channelMat = new THREE.MeshStandardMaterial({ color: 0xdcdbd5, roughness: 0.7 });
  const pocketMat = new THREE.MeshStandardMaterial({ color: 0xf1f0ec, roughness: 0.75, vertexColors: true });
  const slotMat = new THREE.MeshStandardMaterial({ color: 0x8f8e89, roughness: 0.85 });
  const topTex = new THREE.CanvasTexture(drawTop(font, S)); topTex.colorSpace = THREE.SRGBColorSpace; topTex.anisotropy = aniso;
  const topMat = new THREE.MeshStandardMaterial({ map: topTex, roughness: 0.5, metalness: 0 });
  const tex = new THREE.CanvasTexture(tapeTex()); tex.colorSpace = THREE.SRGBColorSpace;
  const tapeMat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9 });

  const { L, W, tape: z0, H: zt, strip: s, gap: gp, ch } = BB, mid = W / 2;
  const holesIn = (y0, y1) => HOLES.filter(h => h.y > y0 && h.y < y1);

  // bottom power-rail strip, the terminal block (two halves either side of the channel), top power-rail strip
  add('railBottom', openBox(0, 0, z0, L, s, zt), white, 'rail_strip_bottom');
  add('railBottom', perforatedTop(0, L, 0, s, holesIn(0, s), zt), topMat, 'rail_bottom_top', false);
  add('terminal', mergeGeometries([openBox(0, s + gp, z0, L, mid - ch, zt), openBox(0, mid + ch, z0, L, W - s - gp, zt)].map(ni)), white, 'terminal_block');
  add('terminal', perforatedTop(0, L, s + gp, mid - ch, holesIn(s, mid), zt), topMat, 'terminal_top_fj', false);
  add('terminal', perforatedTop(0, L, mid + ch, W - s - gp, holesIn(mid, W - s), zt), topMat, 'terminal_top_ae', false);
  add('channel', box(0, mid - ch, z0, L, mid + ch, zt - BB.chDepth), channelMat, 'centre_channel', false);
  add('railTop', openBox(0, W - s, z0, L, W, zt), white, 'rail_strip_top');
  add('railTop', perforatedTop(0, L, W - s, W, holesIn(W - s, W), zt), topMat, 'rail_top_top', false);
  add('holes', pocketGeometry(HOLES, zt), pocketMat, 'tie_point_openings', false);

  // dovetail keys on the top edge (they slide into the slots of the next board) and the slots on the bottom edge
  const dove = new THREE.Shape(); dove.moveTo(-2.0, 0); dove.lineTo(2.0, 0); dove.lineTo(2.6, 1.3); dove.lineTo(-2.6, 1.3); dove.closePath();
  const DX = [14.6, 82.55, 150.5];
  add('dovetail', mergeGeometries(DX.map(x => ni(new THREE.ExtrudeGeometry(dove, { depth: zt - z0 - 1.2, bevelEnabled: false }).translate(x, W, z0 + 0.6)))), white, 'dovetail_keys');
  add('slots', mergeGeometries(DX.map(x => ni(box(x - 2.0, -0.03, z0 + 0.6, x + 2.0, 0.6, zt - 0.6)))), slotMat, 'dovetail_slots', false);

  // foam tape with its paper liner
  add('tape', box(0.35, 0.35, 0, L - 0.35, W - 0.35, z0), tapeMat, 'adhesive_tape', false);

  // hidden metal spring clips: one under each 5-hole strip and one long clip per rail row (shown in X-ray)
  const leaf = (x) => ni(box(x - 0.11, -0.5, 2.0, x + 0.11, 0.5, zt - BB.pocket - 0.3));
  const clipGeo = mergeGeometries([leaf(-0.44), leaf(0.44), ni(box(-0.55, -0.5, 1.6, 0.55, 0.5, 2.0))]);
  const clipList = [];
  for (let c = 1; c <= 63; c++) {
    clipList.push({ net: `col${c}-ae`, x: colX(c), y: (ROWS.a + ROWS.e) / 2, len: ROWS.a - ROWS.e + 2.0, rot: 0 });
    clipList.push({ net: `col${c}-fj`, x: colX(c), y: (ROWS.f + ROWS.j) / 2, len: ROWS.f - ROWS.j + 2.0, rot: 0 });
  }
  for (const rl of RAILS) clipList.push({ net: `rail-${rl.key}`, x: (railX(0) + railX(49)) / 2, y: rl.y, len: railX(49) - railX(0) + 2.0, rot: Math.PI / 2 });
  const clipMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.32, metalness: 0.9 });
  const clips = new THREE.InstancedMesh(clipGeo, clipMat, clipList.length);
  const o = new THREE.Object3D();
  clipList.forEach((cl, i) => {
    o.position.set(cl.x, cl.y, 0); o.rotation.set(0, 0, cl.rot); o.scale.set(1, cl.len, 1); o.updateMatrix();
    clips.setMatrixAt(i, o.matrix); clips.setColorAt(i, new THREE.Color(0xc4c8cd));
  });
  clips.name = 'metal_clips'; clips.visible = false; clips.castShadow = false;
  part('clips').add(clips);

  const shellMats = [white, channelMat, topMat, slotMat, pocketMat, tapeMat];
  function setXray(on) {
    for (const m of shellMats) { m.transparent = on; m.opacity = on ? 0.2 : 1; m.depthWrite = !on; m.needsUpdate = true; }
    for (const m of shellMeshes) m.castShadow = on ? false : m.userData.castShadow;
    clips.visible = on;
  }
  const plain = new THREE.Color(0xc4c8cd);
  function tintClips(colorOf) {                // colorOf(net) -> THREE.Color | null
    clipList.forEach((cl, i) => clips.setColorAt(i, colorOf(cl.net) || plain));
    clips.instanceColor.needsUpdate = true;
  }
  return { root, parts, setXray, tintClips, clips };
}

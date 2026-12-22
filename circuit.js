// Connectivity simulation for the UNO + breadboard workbench.
// Nets are found with union-find: each 5-hole breadboard strip and each rail row is one node, each
// UNO header pin maps to its internal node (all GND pins are one node, IOREF is the 5 V rail, SDA/SCL
// are A4/A5), and every jumper with both ends plugged in joins two nodes.

export function unoNode(name) {
  if (name === 'GND') return 'uno:GND';
  if (name === '5V' || name === 'IOREF') return 'uno:5V';
  if (name === '3.3V') return 'uno:3V3';
  if (name === 'SCL') return 'uno:A5';
  if (name === 'SDA') return 'uno:A4';
  return 'uno:' + name.replace('~', '').split(' ')[0];
}
export const SOURCES = { 'uno:5V': 5, 'uno:3V3': 3.3, 'uno:GND': 0 };
const SRC_NAME = { 'uno:5V': '5V', 'uno:3V3': '3.3V', 'uno:GND': 'GND' };

class UF {
  constructor() { this.p = new Map(); }
  find(a) {
    if (!this.p.has(a)) { this.p.set(a, a); return a; }
    let r = a; while (this.p.get(r) !== r) r = this.p.get(r);
    let x = a; while (this.p.get(x) !== r) { const n = this.p.get(x); this.p.set(x, r); x = n; }
    return r;
  }
  union(a, b) { const ra = this.find(a), rb = this.find(b); if (ra !== rb) this.p.set(ra, rb); }
}

// sockets: Map id -> { node }; wires: [{ ends: [{ socket }] }]; usb: is the USB cable plugged in
export function evaluate(sockets, wires, usb) {
  const uf = new UF();
  for (const w of wires) {
    const [a, b] = w.ends;
    if (a.socket && b.socket) uf.union(sockets.get(a.socket).node, sockets.get(b.socket).node);
  }
  const byRoot = new Map();
  for (const n in SOURCES) { const r = uf.find(n); if (!byRoot.has(r)) byRoot.set(r, []); byRoot.get(r).push(n); }
  const shorts = [...byRoot.values()].filter(l => l.length > 1).map(l => l.map(n => SRC_NAME[n]));
  const dead = shorts.some(l => l.includes('5V') && l.includes('GND'));        // the USB fuse trips
  const boardOn = !!usb && !dead;
  const shortRoots = new Set([...byRoot.entries()].filter(([, l]) => l.length > 1).map(([r]) => r));
  const voltage = node => {                    // volts, NaN on a shorted net, null if unpowered / not a supply
    if (!boardOn) return null;
    const r = uf.find(node);
    if (shortRoots.has(r)) return NaN;
    const l = byRoot.get(r);
    return l ? SOURCES[l[0]] : null;
  };
  const same = (x, y) => uf.find(x) === uf.find(y);
  const on = (keys, src) => keys.filter(k => same('bb:rail-' + k, src));
  return {
    usb: !!usb, boardOn, dead, shorts,
    root: node => uf.find(node), same, voltage,
    plus5: on(['tp', 'bp'], 'uno:5V'),
    minusGnd: on(['tn', 'bn'], 'uno:GND'),
    swapped: on(['tn', 'bn'], 'uno:5V').length > 0 || on(['tp', 'bp'], 'uno:GND').length > 0,
  };
}

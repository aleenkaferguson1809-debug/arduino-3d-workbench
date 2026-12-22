// Circuit model for the workbench: which holes and pins are joined, and the voltages and currents in the
// circuit once the UNO's pins and the parts are taken into account.
//
//   analyze(sockets, wires, parts, usb) -> net   joined nodes (union-find), power status, part elements
//   solve(net, board)                    -> sol   node voltages, LED currents, pin currents, warnings
//
// The solver is a small nodal analysis: resistors, LEDs (forward voltage + series resistance, switched
// on/off until consistent), the 5 V and 3.3 V supplies, and each pin as a 5 V/0 V source behind ~25 Ω
// (OUTPUT) or 5 V behind 35 kΩ (INPUT_PULLUP). PWM pins are averaged over their duty cycle.

export function unoNode(name) {
  if (name === 'GND') return 'uno:GND';
  if (name === '5V' || name === 'IOREF') return 'uno:5V';
  if (name === '3.3V') return 'uno:3V3';
  if (name === 'SCL') return 'uno:A5';
  if (name === 'SDA') return 'uno:A4';
  return 'uno:' + name.replace('~', '').split(' ')[0];
}
export const pinNode = p => (p < 14 ? 'uno:D' + p : 'uno:A' + (p - 14));
export const SOURCES = { 'uno:5V': 5, 'uno:3V3': 3.3, 'uno:GND': 0 };
const SRC_NAME = { 'uno:5V': '5V', 'uno:3V3': '3.3V', 'uno:GND': 'GND' };
// forward voltage (V) and series resistance (Ω) of the kit's 5 mm LEDs
export const LED_SPEC = { red: [1.85, 15], yellow: [1.95, 15], green: [2.05, 15], blue: [2.95, 20], white: [2.95, 20] };
export const RGB_SPEC = [[1.9, 15], [2.9, 20], [2.95, 20]];          // red, green, blue (common cathode)
const R_PIN = 25, R_PULLUP = 35000, R_5V = 0.05, R_3V3 = 0.5;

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

// parts: [{ id, type, props, legs: [{ socket }], pressed }]
export function analyze(sockets, wires, parts, usb) {
  const uf = new UF();
  const nodeOf = (sock, fallback) => (sock ? sockets.get(sock).node : fallback);
  for (const w of wires) { const [a, b] = w.ends; if (a.socket && b.socket) uf.union(nodeOf(a.socket), nodeOf(b.socket)); }
  const raw = { res: [], led: [] };
  for (const p of parts) {
    const L = p.legs.map((l, i) => nodeOf(l.socket, `float:${p.id}:${i}`));
    if (p.type === 'button') { uf.union(L[0], L[1]); uf.union(L[2], L[3]); if (p.pressed) uf.union(L[0], L[2]); }
    else if (p.type === 'resistor') raw.res.push({ a: L[0], b: L[1], r: p.props.ohms, part: p.id });
    else if (p.type === 'led') { const [vf, rs] = LED_SPEC[p.props.color] || LED_SPEC.red; raw.led.push({ a: L[0], c: L[1], vf, rs, part: p.id, ch: 0 }); }
    else if (p.type === 'rgb') [[0, 0], [1, 2], [2, 3]].forEach(([ch, leg]) => raw.led.push({ a: L[leg], c: L[1], vf: RGB_SPEC[ch][0], rs: RGB_SPEC[ch][1], part: p.id, ch }));
  }
  const root = n => uf.find(n);
  const res = raw.res.map(e => ({ ...e, a: root(e.a), b: root(e.b) }));
  const led = raw.led.map(e => ({ ...e, a: root(e.a), c: root(e.c) }));
  // supplies joined to each other by wires: a short circuit
  const byRoot = new Map();
  for (const n in SOURCES) { const r = root(n); if (!byRoot.has(r)) byRoot.set(r, []); byRoot.get(r).push(n); }
  const shortGroups = [...byRoot.values()].filter(l => l.length > 1);
  const shorts = shortGroups.map(l => l.map(n => SRC_NAME[n]));
  const shortRoots = new Set([...byRoot.entries()].filter(([, l]) => l.length > 1).map(([r]) => r));
  const dead = shorts.some(l => l.includes('5V') && l.includes('GND'));
  const same = (x, y) => root(x) === root(y);
  const on = (keys, src) => keys.filter(k => same('bb:rail-' + k, src));
  return {
    usb: !!usb, boardOn: !!usb && !dead, dead, shorts, shortRoots, root, same, res, led,
    plus5: on(['tp', 'bp'], 'uno:5V'),
    minusGnd: on(['tn', 'bn'], 'uno:GND'),
    swapped: on(['tn', 'bn'], 'uno:5V').length > 0 || on(['tp', 'bp'], 'uno:GND').length > 0,
  };
}

function gauss(A, b, n) {
  const M = Float64Array.from(A), x = Float64Array.from(b);
  for (let c = 0; c < n; c++) {
    let p = c, best = Math.abs(M[c * n + c]);
    for (let r = c + 1; r < n; r++) { const v = Math.abs(M[r * n + c]); if (v > best) { best = v; p = r; } }
    if (best < 1e-30) continue;
    if (p !== c) { for (let k = 0; k < n; k++) { const t = M[c * n + k]; M[c * n + k] = M[p * n + k]; M[p * n + k] = t; } const t = x[c]; x[c] = x[p]; x[p] = t; }
    const piv = M[c * n + c];
    for (let r = c + 1; r < n; r++) {
      const f = M[r * n + c] / piv;
      if (f === 0) continue;
      for (let k = c; k < n; k++) M[r * n + k] -= f * M[c * n + k];
      x[r] -= f * x[c];
    }
  }
  const v = new Float64Array(n);
  for (let r = n - 1; r >= 0; r--) {
    let s = x[r];
    for (let k = r + 1; k < n; k++) s -= M[r * n + k] * v[k];
    const d = M[r * n + r];
    v[r] = Math.abs(d) < 1e-30 ? 0 : s / d;
  }
  return v;
}

// one DC operating point for the given sources [{ node, v, r }]
function operate(net, sources) {
  const gnd = net.root('uno:GND');
  const idx = new Map();
  let n = 0;
  const id = r => (r === gnd ? -1 : idx.has(r) ? idx.get(r) : (idx.set(r, n), n++));
  const res = net.res.map(e => ({ a: id(e.a), b: id(e.b), g: 1 / Math.max(e.r, 1e-3) }));
  const leds = net.led.map(e => ({ ia: id(e.a), ic: id(e.c), vf: e.vf, rs: e.rs, on: false }));
  const src = sources.map(s => ({ ...s, i: id(s.node) }));
  let V = new Float64Array(n);
  const at = k => (k < 0 ? 0 : V[k]);
  if (n) {
    for (let iter = 0; iter < 40; iter++) {
      const G = new Float64Array(n * n), I = new Float64Array(n);
      const sg = (a, b, g) => {
        if (a >= 0) G[a * n + a] += g;
        if (b >= 0) G[b * n + b] += g;
        if (a >= 0 && b >= 0) { G[a * n + b] -= g; G[b * n + a] -= g; }
      };
      for (let k = 0; k < n; k++) G[k * n + k] += 1e-9;
      for (const r of res) sg(r.a, r.b, r.g);
      for (const s of src) { const g = 1 / s.r; sg(s.i, -1, g); if (s.i >= 0) I[s.i] += s.v * g; }
      for (const d of leds) {
        if (!d.on) { sg(d.ia, d.ic, 1e-9); continue; }
        const g = 1 / d.rs;
        sg(d.ia, d.ic, g);
        if (d.ia >= 0) I[d.ia] += g * d.vf;
        if (d.ic >= 0) I[d.ic] -= g * d.vf;
      }
      V = gauss(G, I, n);
      let changed = false;
      for (const d of leds) {
        const vd = at(d.ia) - at(d.ic);
        if (!d.on && vd > d.vf + 1e-6) { d.on = true; changed = true; }
        else if (d.on && vd < d.vf - 1e-6) { d.on = false; changed = true; }
      }
      if (!changed) break;
    }
  }
  return {
    volt: r => (r === gnd ? 0 : idx.has(r) ? V[idx.get(r)] : 0),
    ledI: leds.map(d => (d.on ? Math.max(0, (at(d.ia) - at(d.ic) - d.vf) / d.rs) : 0)),
    srcI: src.map(s => (s.v - at(s.i)) / s.r),
  };
}

// board: { on, mode[20], out[20], pwm[20] (duty 0..1, or -1) }
function sourcesFor(net, board, highPins) {
  const S = [];
  if (!board.on) return S;
  S.push({ node: net.root('uno:5V'), v: 5, r: R_5V, kind: '5V' });
  S.push({ node: net.root('uno:3V3'), v: 3.3, r: R_3V3, kind: '3V3' });
  for (let p = 0; p < 20; p++) {
    const node = net.root(pinNode(p)), m = board.mode[p];
    if (m === 1) {
      const frac = board.pwm[p] > 0 && board.pwm[p] < 1;
      S.push({ node, v: (frac ? highPins.has(p) : board.out[p]) ? 5 : 0, r: R_PIN, kind: 'pin', pin: p });
    } else if (m === 2 || (m === 0 && board.out[p])) S.push({ node, v: 5, r: R_PULLUP, kind: 'pullup', pin: p });
  }
  return S;
}

export function solve(net, board) {
  const sol = { volt: () => 0, led: new Float64Array(net.led.length), pinI: new Float64Array(20), supplyI: 0, driven: new Set(), warnings: [], on: board.on };
  if (!board.on) return sol;
  const base = sourcesFor(net, board, new Set());
  const op = operate(net, base);
  const frac = [];
  for (let p = 0; p < 20; p++) if (board.mode[p] === 1 && board.pwm[p] > 0 && board.pwm[p] < 1) frac.push(p);
  const led = Float64Array.from(op.ledI);
  let volt = op.volt;
  if (frac.length) {
    const deltas = [];
    for (const p of frac) {
      const o2 = operate(net, sourcesFor(net, board, new Set([p])));
      const d = board.pwm[p];
      o2.ledI.forEach((x, k) => { led[k] += d * (x - op.ledI[k]); });
      deltas.push([d, o2.volt]);
    }
    volt = r => deltas.reduce((v, [d, f]) => v + d * (f(r) - op.volt(r)), op.volt(r));
  }
  sol.volt = volt; sol.led = led;
  base.forEach((s, k) => { if (s.kind === 'pin') sol.pinI[s.pin] = op.srcI[k]; if (s.kind === '5V') sol.supplyI = op.srcI[k]; });
  // which nodes are held at a definite voltage (through wires, resistors and closed buttons)
  const uf = new UF();
  for (const r of net.res) uf.union(r.a, r.b);
  const held = new Set(base.map(s => uf.find(s.node)));
  held.add(uf.find(net.root('uno:GND')));
  sol.driven = { has: r => held.has(uf.find(r)) };
  return sol;
}

export const ledLevel = i => (i <= 1e-5 ? 0 : Math.min(1.3, Math.log10(i / 1e-5) / Math.log10(2e-2 / 1e-5)));

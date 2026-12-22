// Runs an uploaded sketch against the simulated circuit, in simulated time.
// The sketch's pin calls change the board state; the circuit is re-solved at each change and LED currents
// are averaged over every animation frame, so fast blinking and PWM look as they would to the eye.
import { Runner } from './cinterp.js';
import { solve, pinNode } from './circuit.js';

const OUTPUT = 1, INPUT_PULLUP = 2;
const PWM = new Set([3, 5, 6, 9, 10, 11]);
const blankBoard = () => ({ on: false, mode: new Array(20).fill(0), out: new Array(20).fill(0), pwm: new Array(20).fill(-1), serial: false, tone: null });

export class Sim {
  constructor(cb) {
    this.cb = cb;                         // { serial(text, kind), error(err), state(), tone(pin, freq|null) }
    this.net = null; this.program = null; this.runner = null;
    this.powered = false; this.halted = false; this.board = blankBoard();
    this.sol = null; this.dirty = true;
    this.cur = new Float64Array(0); this.acc = new Float64Array(0); this.level = new Float64Array(0);
    this.lastT = 0; this.txUntil = 0; this.noBeginNote = false; this.rxBuf = []; this.reads = new Map();
    this.hw = this.makeHw();
  }
  get running() { return !!(this.powered && this.program && this.runner && !this.halted && !this.runner.error); }
  get time() { return this.runner ? this.runner.time : 0; }
  now() { return this.runner ? this.runner.rt.now() : 0; }
  // ---- inputs from the page ----
  setNet(net) {
    if (this.running) this.before(this.now());
    this.net = net; this.dirty = true;
    const n = net.led.length;
    if (this.cur.length !== n) { this.cur = new Float64Array(n); this.acc = new Float64Array(n); this.level = new Float64Array(n); }
    this.board.on = this.powered && net.boardOn;
  }
  upload(program) { this.program = program; this.halted = false; this.restart(); }
  setPower(on) {
    if (on === this.powered) return;
    this.powered = on;
    if (on) this.restart(); else { this.runner = null; this.reset(); }
  }
  halt() { this.halted = true; this.runner = null; this.reset(); this.cb.state(); }
  resume() { this.halted = false; this.restart(); }
  restart() {
    this.reset();
    if (this.powered && this.program && !this.halted && this.net && this.net.boardOn) {
      this.runner = new Runner(this.program, this.hw);
      this.lastT = 0; this.acc.fill(0);
    } else this.runner = null;
    this.cb.state();
  }
  reset() {
    this.board = blankBoard();
    this.board.on = this.powered && !!(this.net && this.net.boardOn);
    this.noBeginNote = false; this.rxBuf = []; this.dirty = true;
    this.cb.tone(null, null);
  }
  // ---- circuit ----
  solveNow() {
    this.board.on = this.powered && !!(this.net && this.net.boardOn);
    this.sol = solve(this.net, this.board);
    this.cur = this.sol.led; this.dirty = false;
    if (this.acc.length !== this.cur.length) { this.acc = new Float64Array(this.cur.length); this.level = new Float64Array(this.cur.length); }
  }
  ensure() { if (this.dirty || !this.sol) this.solveNow(); return this.sol; }
  before(t) {                             // account for time up to t before the board changes
    if (this.dirty) this.solveNow();
    const dt = t - this.lastT;
    if (dt > 0) { for (let k = 0; k < this.cur.length; k++) this.acc[k] += this.cur[k] * dt; this.lastT = t; }
  }
  readDigital(p) {
    this.reads.set(p, this.now());
    const sol = this.ensure(), node = this.net.root(pinNode(p));
    if (!sol.driven.has(node)) return (Math.imul(Math.floor(this.now() / 9) + p * 7919, 2654435761) >>> 31) & 1;   // floating: random
    return sol.volt(node) >= 2.5 ? 1 : 0;
  }
  readAnalog(p) {
    this.reads.set(p, this.now());
    const sol = this.ensure(), node = this.net.root(pinNode(p));
    if (!sol.driven.has(node)) return 300 + ((Math.imul(Math.floor(this.now() / 5) + p, 2654435761) >>> 0) % 400);
    return Math.max(0, Math.min(1023, Math.round(sol.volt(node) / 5 * 1023)));
  }
  makeHw() {
    return {
      pinMode: (p, m) => {
        const B = this.board;
        if (B.mode[p] === m && m !== OUTPUT) return;
        this.before(this.now());
        B.mode[p] = m;
        if (m === INPUT_PULLUP) B.out[p] = 1; else if (m === 0) B.out[p] = 0;
        if (m !== OUTPUT) B.pwm[p] = -1;
        this.dirty = true;
        if ((p === 0 || p === 1) && B.serial) this.cb.serial(`(pin ${p} is used by Serial — using it for something else will mix up the data)\n`, 'note');
      },
      digitalWrite: (p, v) => {
        const B = this.board;
        if (B.out[p] === v && B.pwm[p] < 0) return;
        this.before(this.now());
        B.out[p] = v; B.pwm[p] = -1; this.dirty = true;
      },
      analogWrite: (p, v) => {
        const B = this.board;
        this.before(this.now());
        B.mode[p] = OUTPUT;
        if (!PWM.has(p) || v <= 0 || v >= 255) { B.out[p] = v >= 128 ? 1 : 0; B.pwm[p] = -1; }
        else { B.out[p] = 1; B.pwm[p] = v / 255; }
        this.dirty = true;
      },
      digitalRead: p => this.readDigital(p),
      analogRead: p => this.readAnalog(p),
      tone: (p, f, d) => { this.board.tone = { p, f, until: d ? this.now() + d : Infinity }; this.cb.tone(p, f); },
      noTone: p => { if (this.board.tone && this.board.tone.p === p) { this.board.tone = null; this.cb.tone(null, null); } },
      serialBegin: () => { this.board.serial = true; },
      serialWrite: text => {
        if (!this.board.serial) { if (!this.noBeginNote) { this.noBeginNote = true; this.cb.serial('(Serial.begin(9600) was not called in setup(), so nothing is sent)\n', 'note'); } return; }
        this.txUntil = performance.now() + 60;
        this.cb.serial(text, 'out');
      },
      serialAvailable: () => this.rxBuf.length,
      serialRead: () => (this.rxBuf.length ? this.rxBuf.shift() : -1),
    };
  }
  send(text) { for (const ch of text) this.rxBuf.push(ch.charCodeAt(0) & 255); }
  // ---- once per animation frame: run the sketch for dt ms of simulated time ----
  frame(dt) {
    if (!this.net) return this.level;
    if (this.running) {
      const r = this.runner, t0 = r.time;
      this.lastT = t0; this.acc.fill(0);
      r.advance(t0 + Math.min(dt, 100));
      if (r.error) { this.cb.error(r.error); this.halted = true; }
      const t1 = r.time;
      this.before(t1);
      if (t1 - t0 > 1e-9) for (let k = 0; k < this.level.length; k++) this.level[k] = this.acc[k] / (t1 - t0);
      else this.level.set(this.cur);
      const tn = this.board.tone;
      if (tn && tn.until <= t1) { this.board.tone = null; this.cb.tone(null, null); }
    } else {
      if (this.dirty || !this.sol) this.solveNow();
      this.level.set(this.cur);
    }
    return this.level;
  }
  // the UNO's own LEDs
  pin13() {
    const sol = this.ensure(), node = this.net.root(pinNode(13));
    if (!this.board.on) return 0;
    if (!sol.driven.has(node)) return 0.12;                 // floating pin 13: the "L" LED glows faintly
    return sol.volt(node) > 2.5 ? 1 : 0;
  }
  tx() { return performance.now() < this.txUntil; }
}

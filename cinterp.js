// Arduino sketch interpreter — runs the everyday subset of Arduino C/C++ inside the page.
//
//   compileSketch(source) -> { program, warnings }   (throws CompileError with .line)
//   new Runner(program, hw).advance(targetMs)         runs the sketch up to a simulated time
//
// Types behave like on the UNO's ATmega328P: int is 16-bit, long 32-bit, float and double are both
// 32-bit floats. delay() pauses in simulated time, so a sketch runs at real speed without freezing
// the page; loops that never call delay() are cut into time slices.

export class CompileError extends Error { constructor(message, line) { super(message); this.line = line; } }
export class RunError extends Error { constructor(message, line) { super(message); this.line = line; } }

const US_PER_OP = 1;            // simulated microseconds per executed statement
const SLICE_OPS = 20000;        // statements per time slice before the sketch yields to the page

// ---------- values and types ----------
// type tags: b bool, i8 char, u8 byte, i16 int, u16 unsigned int, i32 long, u32 unsigned long, f float, str String
function conv(t, v) {
  switch (t) {
    case 'f': return Math.fround(+v);
    case 'b': return v ? 1 : 0;
    case 'str': return v;
    case 'i16': { v = Math.trunc(+v); if (!Number.isFinite(v)) return 0; v = ((v % 65536) + 65536) % 65536; return v >= 32768 ? v - 65536 : v; }
    case 'u16': { v = Math.trunc(+v); if (!Number.isFinite(v)) return 0; return ((v % 65536) + 65536) % 65536; }
    case 'i8': { v = Math.trunc(+v); if (!Number.isFinite(v)) return 0; v = ((v % 256) + 256) % 256; return v >= 128 ? v - 256 : v; }
    case 'u8': { v = Math.trunc(+v); if (!Number.isFinite(v)) return 0; return ((v % 256) + 256) % 256; }
    case 'i32': { v = Math.trunc(+v); return Number.isFinite(v) ? v | 0 : 0; }
    case 'u32': { v = Math.trunc(+v); return Number.isFinite(v) ? v >>> 0 : 0; }
    default: return v;
  }
}
const RANK = { i16: 2, u16: 3, i32: 4, u32: 5, f: 6 };
const promote = t => (t === 'b' || t === 'i8' || t === 'u8' ? 'i16' : t);
function common(a, b) {
  if (a === 'str' || b === 'str') return 'str';
  a = promote(a); b = promote(b);
  if (a === 'f' || b === 'f') return 'f';
  return RANK[a] >= RANK[b] ? a : b;
}
const SIZE = { b: 1, i8: 1, u8: 1, i16: 2, u16: 2, i32: 4, u32: 4, f: 4, str: 6 };
const TYPE_NAME = { b: 'bool', i8: 'char', u8: 'byte', i16: 'int', u16: 'unsigned int', i32: 'long', u32: 'unsigned long', f: 'float', str: 'String', void: 'void' };
function fmtFloat(v, d) {
  if (Number.isNaN(v)) return 'nan';
  if (!Number.isFinite(v)) return 'inf';
  if (v > 4294967040 || v < -4294967040) return 'ovf';
  return v.toFixed(Math.max(0, Math.min(d, 10)));
}
function strOf(t, v) {
  if (t === 'str') return v;
  if (t === 'i8') return String.fromCharCode(v & 255);
  if (t === 'f') return fmtFloat(v, 2);
  if (t === 'b') return v ? '1' : '0';
  return String(v);
}
function printFmt(t, v, fmt) {
  if (t === 'str') return String(v);
  if (fmt === undefined) {
    if (t === 'i8') return String.fromCharCode(v & 255);
    if (t === 'f') return fmtFloat(v, 2);
    return t === 'b' ? (v ? '1' : '0') : String(v);
  }
  if (t === 'f') return fmtFloat(v, fmt);
  if (fmt === 10) return String(v);
  if (![2, 8, 16].includes(fmt)) return String(v);
  return (v >>> 0).toString(fmt).toUpperCase();
}

// ---------- lexer ----------
const OPS = ['<<=', '>>=', '++', '--', '<<', '>>', '<=', '>=', '==', '!=', '&&', '||', '+=', '-=', '*=', '/=', '%=', '&=', '|=', '^=', '::', '->',
  '+', '-', '*', '/', '%', '<', '>', '=', '!', '~', '&', '|', '^', '?', ':', ';', ',', '.', '(', ')', '[', ']', '{', '}'];
const ESC = { n: '\n', t: '\t', r: '\r', 0: '\0', '\\': '\\', '"': '"', "'": "'", a: '\x07', b: '\b', f: '\f', v: '\v', '?': '?' };

function lexRaw(src, line, defines, includes) {
  const toks = [];
  let i = 0;
  const n = src.length;
  const fail = m => { throw new CompileError(m, line); };
  const esc = () => {                     // after a backslash
    const c = src[i];
    if (c === 'x') { const m = /^[0-9a-fA-F]{1,2}/.exec(src.slice(i + 1, i + 3)); if (!m) fail('Bad \\x escape'); i += 1 + m[0].length; return String.fromCharCode(parseInt(m[0], 16)); }
    if (!(c in ESC)) fail(`Unknown escape \\${c}`);
    i++; return ESC[c];
  };
  while (i < n) {
    const c = src[i];
    if (c === '\n') { line++; i++; continue; }
    if (c <= ' ') { i++; continue; }
    if (c === '/' && src[i + 1] === '/') { while (i < n && src[i] !== '\n') i++; continue; }
    if (c === '/' && src[i + 1] === '*') {
      const at = line; i += 2;
      while (i < n && !(src[i] === '*' && src[i + 1] === '/')) { if (src[i] === '\n') line++; i++; }
      if (i >= n) throw new CompileError('This /* comment is never closed with */', at);
      i += 2; continue;
    }
    if (c === '#') {
      if (!defines) fail('# lines must start at the beginning of a line');
      let text = '';
      while (i < n && src[i] !== '\n') {
        if (src[i] === '\\' && src[i + 1] === '\n') { i += 2; line++; continue; }
        text += src[i++];
      }
      text = text.replace(/\/\*.*?\*\//g, '').replace(/\/\/.*$/, '');
      const m = /^#\s*(\w*)\s*(.*)$/.exec(text);
      const kw = m ? m[1] : '', rest = m ? m[2].trim() : '';
      if (kw === 'include') includes.push(rest.replace(/[<>"]/g, '').trim());
      else if (kw === 'define') {
        const d = /^([A-Za-z_]\w*)(\(?)/.exec(rest);
        if (!d) fail('#define needs a name, for example: #define LED_PIN 13');
        if (d[2]) fail('#define with brackets (a macro function) is not supported here — write a normal function instead');
        defines.set(d[1], { body: rest.slice(d[1].length), line });
      } else if (!['pragma', 'ifndef', 'ifdef', 'endif', 'undef'].includes(kw)) fail(`#${kw} is not supported in this simulator`);
      continue;
    }
    if ((c >= '0' && c <= '9') || (c === '.' && src[i + 1] >= '0' && src[i + 1] <= '9')) {
      const m = /^(?:(0[xX][0-9a-fA-F]+)|(0[bB][01]+)|((?:\d+\.\d*|\.\d+|\d+)(?:[eE][+-]?\d+)?))([uUlLfF]*)/.exec(src.slice(i, i + 80));
      const text = m[0], suf = m[4].toLowerCase();
      let v, f = false;
      if (m[1]) v = parseInt(m[1].slice(2), 16);
      else if (m[2]) v = parseInt(m[2].slice(2), 2);
      else {
        const s = m[3];
        f = /[.eE]/.test(s) || suf.includes('f');
        if (!f && s.length > 1 && s[0] === '0') { if (/[89]/.test(s)) fail(`${s} is not a valid number (a leading 0 makes it octal)`); v = parseInt(s, 8); }
        else v = f ? parseFloat(s) : parseInt(s, 10);
      }
      i += text.length;
      if (/[A-Za-z_]/.test(src[i] || '')) fail(`Unexpected letters straight after the number ${text}`);
      toks.push({ k: 'num', v, f, suf, text, line });
      continue;
    }
    if (c === '"') {
      i++; let s = '';
      while (i < n && src[i] !== '"') { if (src[i] === '\n') fail('Text in "quotes" must end on the same line'); if (src[i] === '\\') { i++; s += esc(); } else s += src[i++]; }
      if (i >= n) fail('Missing closing " quote');
      i++; toks.push({ k: 'str', v: s, line }); continue;
    }
    if (c === "'") {
      i++; let ch;
      if (src[i] === '\\') { i++; ch = esc(); } else ch = src[i++];
      if (src[i] !== "'") fail("A character in 'single quotes' must be one letter — use \"double quotes\" for text");
      i++; toks.push({ k: 'chr', v: (ch || '\0').charCodeAt(0), line }); continue;
    }
    if (/[A-Za-z_]/.test(c)) { let j = i + 1; while (j < n && /\w/.test(src[j])) j++; toks.push({ k: 'id', v: src.slice(i, j), line }); i = j; continue; }
    const op = OPS.find(o => src.startsWith(o, i));
    if (!op) fail(`Unexpected character '${c}'`);
    toks.push({ k: 'op', v: op, line }); i += op.length;
  }
  return toks;
}
function lex(src) {
  const defines = new Map(), includes = [];
  const raw = lexRaw(src, 1, defines, includes), out = [];
  const expand = (tok, seen) => {
    const d = tok.k === 'id' && defines.get(tok.v);
    if (d && !seen.has(tok.v)) {
      if (!d.toks) d.toks = lexRaw(d.body, d.line, null, null);
      const s2 = new Set(seen); s2.add(tok.v);
      for (const t of d.toks) expand({ ...t, line: tok.line }, s2);
    } else out.push(tok);
  };
  for (const t of raw) expand(t, new Set());
  return { toks: out, includes };
}

// ---------- parser (tokens -> syntax tree) ----------
const BASE = new Map(Object.entries({ void: 'void', bool: 'b', boolean: 'b', char: 'i8', byte: 'u8', int: 'i16', short: 'i16', long: 'i32', float: 'f', double: 'f', word: 'u16', String: 'str', size_t: 'u16', int8_t: 'i8', uint8_t: 'u8', int16_t: 'i16', uint16_t: 'u16', int32_t: 'i32', uint32_t: 'u32', int64_t: 'i32', uint64_t: 'u32' }));
const QUAL = new Set(['const', 'static', 'volatile', 'unsigned', 'signed', 'inline', 'register', 'constexpr', 'long']);
const LATER_LIBS = new Set(['Servo', 'LiquidCrystal', 'LiquidCrystal_I2C', 'Stepper', 'IRrecv', 'dht', 'DHT', 'MFRC522', 'LedControl', 'Keypad', 'SR04', 'NewPing']);
const PREC = { '||': 1, '&&': 2, '|': 3, '^': 4, '&': 5, '==': 6, '!=': 6, '<': 7, '<=': 7, '>': 7, '>=': 7, '<<': 8, '>>': 8, '+': 9, '-': 9, '*': 10, '/': 10, '%': 10 };
const ASSIGN = new Set(['=', '+=', '-=', '*=', '/=', '%=', '&=', '|=', '^=', '<<=', '>>=']);
const desc = t => (t.k === 'eof' ? 'the end of the sketch' : t.k === 'str' ? 'some "text"' : t.k === 'num' ? `'${t.text}'` : t.k === 'chr' ? 'a character' : `'${t.v}'`);

class Parser {
  constructor(toks) { this.t = toks; this.i = 0; const last = toks[toks.length - 1]; this.eof = { k: 'eof', v: '', line: last ? last.line : 1 }; }
  peek(o = 0) { return this.t[this.i + o] || this.eof; }
  next() { return this.t[this.i++] || this.eof; }
  is(v, o = 0) { const t = this.peek(o); return (t.k === 'op' || t.k === 'id') && t.v === v; }
  accept(v) { if (this.is(v)) { this.i++; return true; } return false; }
  expect(v, ctx) {
    if (this.is(v)) return this.next();
    const t = this.peek(), prev = this.t[this.i - 1];
    if (v === ';') { const ln = prev ? prev.line : t.line; throw new CompileError(`Missing ; at the end of line ${ln}`, ln); }
    throw new CompileError(`Expected '${v}'${ctx ? ' ' + ctx : ''} but found ${desc(t)}`, t.k === 'eof' && prev ? prev.line : t.line);
  }
  isTypeStart(o = 0) { const t = this.peek(o); return t.k === 'id' && (BASE.has(t.v) || QUAL.has(t.v)); }
  parseType() {
    const line = this.peek().line;
    let isConst = false, isStatic = false, uns = null, base = null, longs = 0, seen = false;
    for (;;) {
      const t = this.peek();
      if (t.k !== 'id') break;
      if (t.v === 'const' || t.v === 'constexpr') isConst = true;
      else if (t.v === 'static') isStatic = true;
      else if (t.v === 'volatile' || t.v === 'inline' || t.v === 'register') { /* no effect here */ }
      else if (t.v === 'unsigned') uns = true;
      else if (t.v === 'signed') uns = false;
      else if (t.v === 'long') longs++;
      else if (BASE.has(t.v) && !base) base = t.v;
      else break;
      this.i++; seen = true;
    }
    if (!seen) throw new CompileError('Expected a type such as int', line);
    let tag;
    if (longs) tag = uns ? 'u32' : 'i32';
    else if (!base) tag = uns ? 'u16' : 'i16';
    else {
      tag = BASE.get(base);
      if (uns && tag === 'i8') tag = 'u8'; else if (uns && tag === 'i16') tag = 'u16'; else if (uns && tag === 'i32') tag = 'u32';
    }
    if (this.is('*')) {
      if (tag === 'i8' || tag === 'u8') { while (this.accept('*')) { /* char* text */ } tag = 'str'; }
      else throw new CompileError("Pointers (*) aren't supported in this simulator", this.peek().line);
    }
    return { t: tag, isConst, isStatic, line };
  }
  program() {
    const items = [];
    while (this.peek().k !== 'eof') {
      if (this.accept(';')) continue;
      const t = this.peek();
      if (t.k === 'id' && LATER_LIBS.has(t.v)) throw new CompileError(`The ${t.v} library isn't in the simulator yet — it arrives with the parts that use it`, t.line);
      if (t.k === 'id' && (t.v === 'struct' || t.v === 'class' || t.v === 'enum' || t.v === 'typedef' || t.v === 'union')) throw new CompileError(`'${t.v}' isn't supported in this simulator yet`, t.line);
      if (!this.isTypeStart()) {
        if (t.k === 'id' && /^(if|for|while|do|switch|return)$/.test(t.v)) throw new CompileError(`'${t.v}' must be inside a function such as loop()`, t.line);
        if (t.k === 'op' && t.v === '}') throw new CompileError('There is an extra } here — check your brackets', t.line);
        throw new CompileError(`Expected a variable or a function here, found ${desc(t)}. Code must go inside setup() or loop()`, t.line);
      }
      const type = this.parseType();
      const nameTok = this.next();
      if (nameTok.k !== 'id') throw new CompileError(`Expected a name after the type, found ${desc(nameTok)}`, nameTok.line);
      if (this.is('(')) items.push(this.func(type, nameTok));
      else { items.push(this.declRest(type, nameTok)); this.expect(';'); }
    }
    return items;
  }
  func(type, nameTok) {
    this.expect('(');
    const params = [];
    if (this.is('void') && this.is(')', 1)) this.next();
    else if (!this.is(')')) {
      do {
        const pt = this.parseType();
        if (this.is('&')) throw new CompileError('Reference parameters (&) are not supported here — return the value instead', pt.line);
        const pn = this.next();
        if (pn.k !== 'id') throw new CompileError(`Expected a parameter name, found ${desc(pn)}`, pn.line);
        let isArray = false;
        if (this.accept('[')) { if (!this.is(']')) this.assign(); this.expect(']'); isArray = true; }
        if (this.is('=')) throw new CompileError('Default parameter values are not supported here', pn.line);
        params.push({ name: pn.v, t: pt.t, isArray, line: pn.line });
      } while (this.accept(','));
    }
    this.expect(')', `to close the brackets of ${nameTok.v}(`);
    if (this.accept(';')) return { k: 'proto', name: nameTok.v, line: nameTok.line };
    if (!this.is('{')) throw new CompileError(`Expected { to start the body of ${nameTok.v}()`, this.peek().line);
    return { k: 'func', name: nameTok.v, ret: type.t, params, body: this.block(), line: nameTok.line };
  }
  declRest(type, nameTok) {
    const items = [];
    let nt = nameTok;
    for (;;) {
      if (nt.k !== 'id') throw new CompileError(`Expected a name, found ${desc(nt)}`, nt.line);
      const it = { name: nt.v, dims: [], init: null, line: nt.line };
      while (this.accept('[')) { it.dims.push(this.is(']') ? null : this.assign()); this.expect(']'); }
      if (this.accept('=')) it.init = this.is('{') ? this.initList() : this.assign();
      else if (this.is('(')) { this.next(); const a = this.args(); if (a.length !== 1) throw new CompileError(`Use = to give ${nt.v} a starting value`, nt.line); it.init = a[0]; }
      items.push(it);
      if (!this.accept(',')) break;
      nt = this.next();
    }
    return { k: 'decl', type, items, line: nameTok.line };
  }
  initList() {
    const line = this.expect('{').line, els = [];
    while (!this.is('}')) {
      els.push(this.is('{') ? this.initList() : this.assign());
      if (!this.accept(',')) break;
    }
    this.expect('}', 'to close the { list }');
    return { k: 'list', els, line };
  }
  args() { const a = []; if (!this.is(')')) do a.push(this.assign()); while (this.accept(',')); this.expect(')', 'to close the brackets'); return a; }
  block() {
    const line = this.expect('{').line, body = [];
    while (!this.is('}')) {
      if (this.peek().k === 'eof') throw new CompileError('Missing } — a { opened here is never closed', line);
      body.push(this.stmt());
    }
    this.next();
    return { k: 'block', body, line };
  }
  stmt() {
    const t = this.peek();
    if (this.is('{')) return this.block();
    if (this.accept(';')) return { k: 'empty', line: t.line };
    if (t.k === 'id') {
      switch (t.v) {
        case 'if': {
          this.next(); this.expect('(', "after 'if'");
          const cond = this.expr(); this.expect(')', 'to close the if (...) condition');
          const then = this.stmt(); let els = null;
          if (this.accept('else')) els = this.stmt();
          return { k: 'if', cond, then, els, line: t.line };
        }
        case 'while': { this.next(); this.expect('(', "after 'while'"); const cond = this.expr(); this.expect(')', 'to close the while (...) condition'); return { k: 'while', cond, body: this.stmt(), line: t.line }; }
        case 'do': {
          this.next(); const body = this.stmt();
          if (!this.accept('while')) throw new CompileError("A do { } loop needs 'while (...)' after it", this.peek().line);
          this.expect('('); const cond = this.expr(); this.expect(')'); this.expect(';');
          return { k: 'do', body, cond, line: t.line };
        }
        case 'for': {
          this.next(); this.expect('(', "after 'for'");
          let init = null;
          if (!this.is(';')) init = this.isTypeStart() ? this.localDecl() : { k: 'expr', e: this.expr(), line: t.line };
          this.expect(';');
          const cond = this.is(';') ? null : this.expr(); this.expect(';');
          const upd = this.is(')') ? null : this.expr(); this.expect(')', 'to close the for (...)');
          return { k: 'for', init, cond, upd, body: this.stmt(), line: t.line };
        }
        case 'switch': {
          this.next(); this.expect('('); const disc = this.expr(); this.expect(')'); this.expect('{');
          const cases = []; let cur = null;
          while (!this.is('}')) {
            if (this.peek().k === 'eof') throw new CompileError('Missing } at the end of the switch', t.line);
            const ln = this.peek().line;
            if (this.accept('case')) { const test = this.cond(); this.expect(':', 'after the case value'); cur = { test, body: [], line: ln }; cases.push(cur); }
            else if (this.accept('default')) { this.expect(':'); cur = { test: null, body: [], line: ln }; cases.push(cur); }
            else { if (!cur) throw new CompileError('Statements in a switch must come after a case label', ln); cur.body.push(this.stmt()); }
          }
          this.next();
          return { k: 'switch', disc, cases, line: t.line };
        }
        case 'break': this.next(); this.expect(';'); return { k: 'break', line: t.line };
        case 'continue': this.next(); this.expect(';'); return { k: 'continue', line: t.line };
        case 'return': { this.next(); const e = this.is(';') ? null : this.expr(); this.expect(';'); return { k: 'return', e, line: t.line }; }
        case 'else': throw new CompileError("'else' without a matching 'if' — check the { } brackets before it", t.line);
        case 'case': case 'default': throw new CompileError(`'${t.v}' can only be used inside a switch`, t.line);
        case 'goto': throw new CompileError("'goto' isn't supported", t.line);
        default:
          if (LATER_LIBS.has(t.v)) throw new CompileError(`The ${t.v} library isn't in the simulator yet`, t.line);
      }
    }
    if (this.isTypeStart() && !this.is('(', 1)) {
      // a function definition here means the function above was never closed with }
      let j = this.i; while (this.t[j] && this.t[j].k === 'id' && (BASE.has(this.t[j].v) || QUAL.has(this.t[j].v))) j++;
      const nm = this.t[j], br = this.t[j + 1];
      if (nm && nm.k === 'id' && br && br.v === '(') {
        let depth = 0, k = j + 1;
        for (; k < this.t.length; k++) { const v = this.t[k].v; if (v === '(') depth++; else if (v === ')' && --depth === 0) break; }
        const after = this.t[k + 1];
        if (after && after.k === 'op' && after.v === '{') throw new CompileError(`Missing } before ${nm.v}() — the function above it is never closed`, nm.line);
      }
      const d = this.localDecl(); this.expect(';'); return d;
    }
    const e = this.expr(); this.expect(';');
    return { k: 'expr', e, line: t.line };
  }
  localDecl() { const type = this.parseType(); return this.declRest(type, this.next()); }
  expr() {
    const e = this.assign();
    if (!this.is(',')) return e;
    const list = [e];
    while (this.accept(',')) list.push(this.assign());
    return { k: 'comma', list, line: e.line };
  }
  assign() {
    const left = this.cond(), t = this.peek();
    if (t.k === 'op' && ASSIGN.has(t.v)) { this.next(); return { k: 'assign', op: t.v, target: left, value: this.assign(), line: t.line }; }
    return left;
  }
  cond() {
    const test = this.bin(1);
    if (!this.is('?')) return test;
    const line = this.next().line, cons = this.expr();
    this.expect(':', 'in the ? : expression');
    return { k: 'cond', test, cons, alt: this.cond(), line };
  }
  bin(min) {
    let left = this.unary();
    for (;;) {
      const t = this.peek(), p = t.k === 'op' ? PREC[t.v] : undefined;
      if (p === undefined || p < min) return left;
      this.next();
      const right = this.bin(p + 1);
      left = { k: t.v === '&&' || t.v === '||' ? 'logic' : 'bin', op: t.v, left, right, line: t.line };
    }
  }
  unary() {
    const t = this.peek();
    if (t.k === 'op') {
      if (t.v === '!' || t.v === '-' || t.v === '+' || t.v === '~') { this.next(); return { k: 'unary', op: t.v, arg: this.unary(), line: t.line }; }
      if (t.v === '++' || t.v === '--') { this.next(); return { k: 'update', op: t.v, prefix: true, arg: this.unary(), line: t.line }; }
      if (t.v === '&') throw new CompileError("The & (address-of) operator isn't supported here", t.line);
      if (t.v === '*') throw new CompileError("Pointers (*) aren't supported here", t.line);
      if (t.v === '(' && this.isTypeStart(1)) {
        const save = this.i; this.next();
        const ty = this.parseType();
        if (this.accept(')')) return { k: 'cast', t: ty.t, arg: this.unary(), line: t.line };
        this.i = save;
      }
    }
    if (t.k === 'id' && t.v === 'sizeof') {
      this.next(); this.expect('(', 'after sizeof');
      let node;
      if (this.isTypeStart()) node = { k: 'sizeof', ty: this.parseType().t, line: t.line };
      else node = { k: 'sizeof', arg: this.expr(), line: t.line };
      this.expect(')');
      return node;
    }
    return this.postfix();
  }
  postfix() {
    let e = this.primary();
    for (;;) {
      const t = this.peek();
      if (t.k !== 'op') return e;
      if (t.v === '(') {
        if (e.k !== 'id') throw new CompileError('Only named functions can be called with ( )', t.line);
        this.next(); e = { k: 'call', name: e.name, args: this.args(), line: e.line };
      } else if (t.v === '[') { this.next(); const idx = this.expr(); this.expect(']', 'to close the [ index'); e = { k: 'index', arr: e, idx, line: t.line }; }
      else if (t.v === '.') {
        this.next(); const m = this.next();
        if (m.k !== 'id') throw new CompileError(`Expected a name after the dot, found ${desc(m)}`, m.line);
        if (!this.accept('(')) throw new CompileError(`.${m.v} needs brackets: .${m.v}()`, m.line);
        e = { k: 'method', obj: e, name: m.v, args: this.args(), line: m.line };
      } else if (t.v === '->' || t.v === '::') throw new CompileError(`'${t.v}' isn't supported in this simulator`, t.line);
      else if (t.v === '++' || t.v === '--') { this.next(); e = { k: 'update', op: t.v, prefix: false, arg: e, line: t.line }; }
      else return e;
    }
  }
  primary() {
    const t = this.next();
    if (t.k === 'num') return { k: 'num', v: t.v, f: t.f, suf: t.suf, line: t.line };
    if (t.k === 'str') { let s = t.v; while (this.peek().k === 'str') s += this.next().v; return { k: 'str', v: s, line: t.line }; }
    if (t.k === 'chr') return { k: 'chr', v: t.v, line: t.line };
    if (t.k === 'id') {
      if (BASE.has(t.v) && this.is('(')) {
        this.next(); const a = this.args();
        if (t.v === 'String') return { k: 'call', name: 'String', args: a, line: t.line };
        if (a.length !== 1) throw new CompileError(`${t.v}( ) converts one value`, t.line);
        return { k: 'cast', t: BASE.get(t.v), arg: a[0], line: t.line };
      }
      return { k: 'id', name: t.v, line: t.line };
    }
    if (t.k === 'op' && t.v === '(') { const e = this.expr(); this.expect(')', 'to close the bracket'); return e; }
    if (t.k === 'op' && t.v === '}') throw new CompileError('Unexpected } — the line before may be missing something', t.line);
    throw new CompileError(`Unexpected ${desc(t)}`, t.line);
  }
}

// ---------- compiler (syntax tree -> closures) ----------
const CONSTS = new Map(Object.entries({
  HIGH: ['i16', 1], LOW: ['i16', 0], INPUT: ['i16', 0], OUTPUT: ['i16', 1], INPUT_PULLUP: ['i16', 2], LED_BUILTIN: ['i16', 13],
  A0: ['i16', 14], A1: ['i16', 15], A2: ['i16', 16], A3: ['i16', 17], A4: ['i16', 18], A5: ['i16', 19],
  true: ['b', 1], false: ['b', 0], PI: ['f', Math.fround(Math.PI)], HALF_PI: ['f', Math.fround(Math.PI / 2)], TWO_PI: ['f', Math.fround(Math.PI * 2)],
  DEG_TO_RAD: ['f', Math.fround(Math.PI / 180)], RAD_TO_DEG: ['f', Math.fround(180 / Math.PI)],
  DEC: ['i16', 10], HEX: ['i16', 16], OCT: ['i16', 8], BIN: ['i16', 2], NULL: ['i16', 0],
}));
const PWM = new Set([3, 5, 6, 9, 10, 11]);
const K = (t, v) => ({ t, g: false, ev: () => v, cv: v });
const BRK = { brk: 1 }, CNT = { cnt: 1 };
const RVOID = { ret: undefined };

function pinOf(p, line) {
  if (!Number.isInteger(p) || p < 0 || p > 19) throw new RunError(`Pin ${p} doesn't exist on the UNO (use 0–13 or A0–A5)`, line);
  return p;
}
function lift(kids, fn) {
  if (!kids.some(k => k.g)) {
    if (kids.length === 1) { const a = kids[0].ev; return { g: false, ev: f => fn(a(f)) }; }
    if (kids.length === 2) { const a = kids[0].ev, b = kids[1].ev; return { g: false, ev: f => fn(a(f), b(f)) }; }
    if (kids.length === 0) return { g: false, ev: () => fn() };
    return { g: false, ev: f => fn(...kids.map(k => k.ev(f))) };
  }
  return { g: true, ev: function* (f) { const vals = []; for (const k of kids) vals.push(k.g ? yield* k.ev(f) : k.ev(f)); return fn(...vals); } };
}
function arith(op, t, line) {
  const C = v => conv(t, v);
  const isF = t === 'f', uns = t === 'u16' || t === 'u32';
  switch (op) {
    case '+': return (x, y) => C(x + y);
    case '-': return (x, y) => C(x - y);
    case '*': return t === 'i32' ? (x, y) => Math.imul(x, y) : t === 'u32' ? (x, y) => Math.imul(x, y) >>> 0 : (x, y) => C(x * y);
    case '/': return isF ? (x, y) => C(x / y) : (x, y) => { if (y === 0) throw new RunError('Division by zero', line); return C(Math.trunc(x / y)); };
    case '%': return (x, y) => { if (y === 0) throw new RunError('Division by zero (the % of 0)', line); return C(x % y); };
    case '&': return (x, y) => C(x & y);
    case '|': return (x, y) => C(x | y);
    case '^': return (x, y) => C(x ^ y);
    case '<<': return (x, y) => C(x << y);
    case '>>': return uns ? (x, y) => C(x >>> y) : (x, y) => C(x >> y);
  }
  throw new CompileError(`Unknown operator ${op}`, line);
}
function cmp(op, t) {
  const c = t === 'str' ? (v => String(v)) : (v => conv(t, v));
  switch (op) {
    case '==': return (x, y) => (c(x) === c(y) ? 1 : 0);
    case '!=': return (x, y) => (c(x) !== c(y) ? 1 : 0);
    case '<': return (x, y) => (c(x) < c(y) ? 1 : 0);
    case '<=': return (x, y) => (c(x) <= c(y) ? 1 : 0);
    case '>': return (x, y) => (c(x) > c(y) ? 1 : 0);
    case '>=': return (x, y) => (c(x) >= c(y) ? 1 : 0);
  }
}
function lev(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}

class Compiler {
  constructor() {
    this.globals = new Map(); this.nglobals = 0; this.inits = []; this.warnings = [];
    this.scopes = []; this.fn = null; this.loopDepth = 0; this.switchDepth = 0;
  }
  warn(line, msg) { if (!this.warnings.some(w => w.line === line && w.msg === msg)) this.warnings.push({ line, msg }); }
  lookup(name) {
    for (let i = this.scopes.length - 1; i >= 0; i--) { const s = this.scopes[i].get(name); if (s) return s; }
    return this.globals.get(name);
  }
  names() {
    const n = new Set([...this.globals.keys(), ...CONSTS.keys(), ...BUILTINS.keys(), 'Serial']);
    for (const s of this.scopes) for (const k of s.keys()) n.add(k);
    return [...n];
  }
  undeclared(name, line, isCall) {
    const all = this.names(), low = name.toLowerCase();
    const hit = all.find(x => x.toLowerCase() === low) || all.filter(x => Math.abs(x.length - name.length) <= 2).sort((a, b) => lev(a, name) - lev(b, name)).find(x => lev(x, name) <= 2);
    if (hit) return new CompileError(`'${name}' was not declared. Did you mean ${hit}? (names are case-sensitive)`, line);
    return new CompileError(isCall ? `There is no function called ${name}()` : `'${name}' was not declared — declare it first, for example: int ${name} = 0;`, line);
  }
  declare(name, sym, line) {
    const scope = this.scopes.length ? this.scopes[this.scopes.length - 1] : this.globals;
    if (scope.has(name)) throw new CompileError(`'${name}' is declared twice`, line);
    if (!this.scopes.length && (CONSTS.has(name) || BUILTINS.has(name))) throw new CompileError(`'${name}' is already a built-in Arduino name — pick another name`, line);
    scope.set(name, sym);
  }
  slot(isStatic) {
    if (!this.fn || isStatic) return { global: true, slot: this.nglobals++ };
    return { global: false, slot: this.fn.nslots++ };
  }
  constEval(n) {
    try { const e = this.cx(n); return e.cv; } catch (err) { return undefined; }
  }
  val(e, n, what) {
    if (e.t === 'void') throw new CompileError(`${what || 'That'} doesn't give back a value`, n.line);
    if (e.t === 'obj') throw new CompileError('Serial is not a value', n.line);
    return e;
  }
  // ---- programme ----
  compile(items) {
    const funcs = items.filter(i => i.k === 'func');
    for (const fd of funcs) {
      if (this.globals.has(fd.name)) throw new CompileError(`There are two things called ${fd.name}`, fd.line);
      if (BUILTINS.has(fd.name)) throw new CompileError(`${fd.name}() is already a built-in Arduino function — pick another name`, fd.line);
      this.globals.set(fd.name, { kind: 'func', fi: { name: fd.name, ret: fd.ret, params: fd.params, nslots: 0, run: null, line: fd.line } });
    }
    for (const it of items) if (it.k === 'decl') this.inits.push(this.decl(it));
    for (const fd of funcs) this.func(fd);
    const setup = this.globals.get('setup'), loop = this.globals.get('loop');
    if (!setup || setup.kind !== 'func') throw new CompileError('Your sketch needs a setup() function: void setup() { }', 1);
    if (!loop || loop.kind !== 'func') throw new CompileError('Your sketch needs a loop() function: void loop() { }', 1);
    const inits = this.inits, ng = () => this.nglobals, sfi = setup.fi, lfi = loop.fi;
    return {
      start(rt) {
        return (function* () {
          const g = new Array(ng()).fill(0), f0 = { v: [], g, rt };
          for (const s of inits) yield* s(f0);
          yield* sfi.run({ v: new Array(sfi.nslots), g, rt });
          for (;;) {
            yield* lfi.run({ v: new Array(lfi.nslots), g, rt });
            rt.ops += 2;
            if (rt.ops >= rt.sliceEnd) yield -1;
          }
        })();
      },
    };
  }
  func(fd) {
    const fi = this.globals.get(fd.name).fi;
    this.fn = fi; this.scopes = [new Map()];
    fd.params.forEach(p => {
      const { slot } = this.slot(false);
      this.declare(p.name, { kind: 'var', t: p.t, global: false, slot, dims: p.isArray ? [null] : null, line: p.line }, p.line);
    });
    const body = this.block(fd.body, false);
    this.scopes = []; this.fn = null;
    const ret = fd.ret;
    if (fd.name === 'loop' || fd.name === 'setup') { if (fd.params.length) throw new CompileError(`${fd.name}() takes no values`, fd.line); }
    fi.run = function* (f) {
      const s = yield* body(f);
      if (s && s.ret !== undefined) return ret === 'void' ? undefined : (ret === 'str' ? String(s.ret) : conv(ret, s.ret));
      return ret === 'void' ? undefined : (ret === 'str' ? '' : 0);
    };
  }
  // ---- declarations ----
  decl(d) {
    const parts = [];
    for (const it of d.items) {
      if (d.type.t === 'void') throw new CompileError(`A variable can't be void`, it.line);
      const where = this.slot(d.type.isStatic);
      let dims = null, init = null;
      if (it.dims.length) {
        dims = it.dims.map((x, i) => {
          if (x === null) {
            if (i === 0 && it.init && it.init.k === 'list') return it.init.els.length;
            if (i === 0 && it.init && it.init.k === 'str') return it.init.v.length + 1;
            throw new CompileError(`Give the size of ${it.name}[ ]`, it.line);
          }
          const v = this.constEval(x);
          if (!Number.isInteger(v) || v <= 0) throw new CompileError(`The size of ${it.name}[ ] must be a fixed whole number above 0`, it.line);
          return v;
        });
        if (dims.length > 2) throw new CompileError('Arrays with more than 2 dimensions are not supported', it.line);
      }
      const charText = !!(dims && d.type.t === 'i8' && it.init && it.init.k === 'str');   // char msg[] = "hi";
      const t = charText ? 'str' : d.type.t;
      const sym = { kind: 'var', t, global: where.global, slot: where.slot, dims: charText ? null : dims, isConst: d.type.isConst, line: it.line };
      if (it.init) {
        if (sym.dims) {
          if (it.init.k !== 'list') throw new CompileError(`Use { } to fill the array ${it.name}, e.g. = {1, 2, 3}`, it.line);
          init = this.listInit(it.init, sym, it.name);
        } else {
          if (it.init.k === 'list') throw new CompileError(`${it.name} is not an array, so it can't take a { } list`, it.line);
          const e = this.val(this.cx(it.init), it.init, 'That');
          if (t !== 'str' && e.t === 'str') throw new CompileError(`Can't store text in the ${TYPE_NAME[t]} ${it.name}`, it.line);
          if (e.arr) throw new CompileError(`Can't copy a whole array into ${it.name}`, it.line);
          if (d.type.isConst && e.cv !== undefined) sym.cv = t === 'str' ? strOf(e.t, e.cv) : conv(t, e.cv);
          init = { e, conv: t === 'str' ? (v => strOf(e.t, v)) : (v => conv(t, v)) };
        }
      } else if (d.type.isConst && !sym.dims) throw new CompileError(`The constant ${it.name} needs a value, e.g. const int ${it.name} = 13;`, it.line);
      this.declare(it.name, sym, it.line);
      parts.push({ sym, init, dims: sym.dims, t });
    }
    const zero = t => (t === 'str' ? '' : 0);
    const mk = (dims, t) => { const z = t === 'str' ? '' : 0; return dims.length === 1 ? new Array(dims[0]).fill(z) : Array.from({ length: dims[0] }, () => new Array(dims[1]).fill(z)); };
    const steps = parts.map(({ sym, init, dims, t }) => {
      const k = sym.slot, G = sym.global;
      const store = G ? (f, v) => { f.g[k] = v; } : (f, v) => { f.v[k] = v; };
      if (dims) {
        if (init) return function* (f) { const a = mk(dims, t); yield* init(f, a); store(f, a); };
        return function* (f) { store(f, mk(dims, t)); };
      }
      if (!init) return function* (f) { store(f, zero(t)); };
      const { e, conv: cv } = init;
      if (e.g) return function* (f) { store(f, cv(yield* e.ev(f))); };
      const ev = e.ev;
      return function* (f) { store(f, cv(ev(f))); };
    });
    const isStatic = d.type.isStatic && this.fn;
    const run = function* (f) { f.rt.ops++; for (const s of steps) yield* s(f); };
    if (isStatic) { this.inits.push(run); return function* () {}; }
    return run;
  }
  listInit(list, sym, name) {
    const t = sym.t, dims = sym.dims;
    const cells = [];
    const walk = (node, depth, path) => {
      if (node.k === 'list') {
        if (depth >= dims.length) throw new CompileError(`Too many { } levels for ${name}`, node.line);
        if (node.els.length > dims[depth]) throw new CompileError(`${name} has room for ${dims[depth]} items but the list has ${node.els.length}`, node.line);
        node.els.forEach((el, i) => walk(el, depth + 1, [...path, i]));
      } else {
        if (depth !== dims.length) {
          if (dims.length === 2 && depth === 1) {   // flat list filling a 2-D array
            const r = Math.floor(path[0] / dims[1]), c = path[0] % dims[1];
            if (r >= dims[0]) throw new CompileError(`Too many values for ${name}`, node.line);
            path = [r, c];
          } else throw new CompileError(`Use nested { } for the rows of ${name}`, node.line);
        }
        const e = this.val(this.cx(node), node, 'That');
        if (e.t === 'str' && t !== 'str') throw new CompileError(`${name} holds numbers, not text`, node.line);
        cells.push({ path, e });
      }
    };
    walk(list, 0, []);
    return function* (f, a) {
      for (const { path, e } of cells) {
        const raw = e.g ? yield* e.ev(f) : e.ev(f), v = t === 'str' ? strOf(e.t, raw) : conv(t, raw);
        if (path.length === 1) a[path[0]] = v; else a[path[0]][path[1]] = v;
      }
    };
  }
  // ---- statements ----
  block(n, newScope = true) {
    if (newScope) this.scopes.push(new Map());
    const list = n.body.map(s => this.stmt(s));
    if (newScope) this.scopes.pop();
    if (list.length === 1) return list[0];
    return function* (f) { for (let i = 0; i < list.length; i++) { const r = yield* list[i](f); if (r) return r; } };
  }
  cond(n, what) {
    if (n.k === 'assign' && n.op === '=') this.warn(n.line, `Did you mean == in this ${what}? A single = changes the value instead of comparing it.`);
    const e = this.val(this.cx(n), n, 'The condition');
    if (e.arr) throw new CompileError('An array can not be used as a condition', n.line);
    return e;
  }
  stmt(n) {
    switch (n.k) {
      case 'empty': return function* () {};
      case 'block': return this.block(n);
      case 'decl': return this.decl(n);
      case 'expr': {
        const e = this.cx(n.e), line = n.line;
        if (e.g) { const ev = e.ev; return function* (f) { f.rt.ops++; f.rt.line = line; yield* ev(f); }; }
        const ev = e.ev; return function* (f) { f.rt.ops++; f.rt.line = line; ev(f); };
      }
      case 'if': {
        const c = this.cond(n.cond, 'if'), th = this.stmt(n.then), el = n.els ? this.stmt(n.els) : null;
        return function* (f) {
          f.rt.ops++;
          const v = c.g ? yield* c.ev(f) : c.ev(f);
          if (v) return yield* th(f);
          if (el) return yield* el(f);
        };
      }
      case 'while': {
        const c = this.cond(n.cond, 'while'); this.loopDepth++; const body = this.stmt(n.body); this.loopDepth--;
        return function* (f) {
          const rt = f.rt;
          for (;;) {
            rt.ops++;
            if (!(c.g ? yield* c.ev(f) : c.ev(f))) return;
            const s = yield* body(f);
            if (s === BRK) return;
            if (s && s !== CNT) return s;
            if (rt.ops >= rt.sliceEnd) yield -1;
          }
        };
      }
      case 'do': {
        this.loopDepth++; const body = this.stmt(n.body); this.loopDepth--; const c = this.cond(n.cond, 'while');
        return function* (f) {
          const rt = f.rt;
          for (;;) {
            rt.ops++;
            const s = yield* body(f);
            if (s === BRK) return;
            if (s && s !== CNT) return s;
            if (!(c.g ? yield* c.ev(f) : c.ev(f))) return;
            if (rt.ops >= rt.sliceEnd) yield -1;
          }
        };
      }
      case 'for': {
        this.scopes.push(new Map());
        const init = n.init ? this.stmt(n.init) : null;
        const c = n.cond ? this.cond(n.cond, 'for') : null;
        const u = n.upd ? this.cx(n.upd) : null;
        this.loopDepth++; const body = this.stmt(n.body); this.loopDepth--;
        this.scopes.pop();
        return function* (f) {
          const rt = f.rt;
          if (init) yield* init(f);
          for (;;) {
            rt.ops++;
            if (c && !(c.g ? yield* c.ev(f) : c.ev(f))) return;
            const s = yield* body(f);
            if (s === BRK) return;
            if (s && s !== CNT) return s;
            if (u) { if (u.g) yield* u.ev(f); else u.ev(f); }
            if (rt.ops >= rt.sliceEnd) yield -1;
          }
        };
      }
      case 'switch': {
        const d = this.val(this.cx(n.disc), n.disc, 'The switch value');
        if (d.t === 'str' || d.t === 'f') throw new CompileError('switch only works with whole numbers (int, char…)', n.line);
        this.switchDepth++;
        const seen = new Set();
        const cases = n.cases.map(cs => {
          let v = null;
          if (cs.test) {
            v = this.constEval(cs.test);
            if (v === undefined || typeof v !== 'number') throw new CompileError('A case value must be a fixed number or character', cs.line);
            if (seen.has(v)) throw new CompileError(`case ${v} appears twice`, cs.line);
            seen.add(v);
          }
          this.scopes.push(new Map());
          const body = cs.body.map(s => this.stmt(s));
          this.scopes.pop();
          return { v, body };
        });
        this.switchDepth--;
        return function* (f) {
          f.rt.ops++;
          const v = d.g ? yield* d.ev(f) : d.ev(f);
          let start = cases.findIndex(cs => cs.v !== null && cs.v === v);
          if (start < 0) start = cases.findIndex(cs => cs.v === null);
          if (start < 0) return;
          for (let i = start; i < cases.length; i++) for (const s of cases[i].body) {
            const r = yield* s(f);
            if (r === BRK) return;
            if (r) return r;
          }
        };
      }
      case 'break':
        if (!this.loopDepth && !this.switchDepth) throw new CompileError("'break' must be inside a loop or switch", n.line);
        return function* () { return BRK; };
      case 'continue':
        if (!this.loopDepth) throw new CompileError("'continue' must be inside a loop", n.line);
        return function* () { return CNT; };
      case 'return': {
        const ret = this.fn.ret;
        if (!n.e) { if (ret !== 'void') this.warn(n.line, `${this.fn.name}() should give back a value here`); return function* () { return RVOID; }; }
        if (ret === 'void') throw new CompileError(`${this.fn.name}() is void, so it can't return a value`, n.line);
        const e = this.val(this.cx(n.e), n.e, 'That');
        if (ret !== 'str' && e.t === 'str') throw new CompileError(`${this.fn.name}() returns a number, not text`, n.line);
        const conv1 = ret === 'str' ? (v => strOf(e.t, v)) : (v => v);
        return function* (f) { f.rt.ops++; return { ret: conv1(e.g ? yield* e.ev(f) : e.ev(f)) }; };
      }
      case 'proto': case 'func': throw new CompileError('Functions must be written outside other functions', n.line);
    }
    throw new CompileError('Unsupported statement', n.line);
  }
  // ---- expressions ----
  cx(n) {
    switch (n.k) {
      case 'num': {
        let t;
        if (n.f) t = 'f';
        else if (n.suf.includes('l')) t = n.suf.includes('u') ? 'u32' : 'i32';
        else if (n.suf.includes('u')) t = n.v > 65535 ? 'u32' : 'u16';
        else t = n.v <= 32767 ? 'i16' : n.v <= 2147483647 ? 'i32' : 'u32';
        return K(t, conv(t, n.v));
      }
      case 'str': return K('str', n.v);
      case 'chr': return K('i8', conv('i8', n.v));
      case 'id': return this.id(n);
      case 'unary': {
        const a = this.val(this.cx(n.arg), n.arg);
        if (a.arr) throw new CompileError(`Can't use ${n.op} on an array`, n.line);
        if (a.t === 'str' && n.op !== '!') throw new CompileError(`Can't use ${n.op} on text`, n.line);
        let t, fn;
        if (n.op === '!') { t = 'b'; fn = x => (x ? 0 : 1); }
        else if (n.op === '-') { t = promote(a.t); fn = x => conv(t, -x); }
        else if (n.op === '+') { t = promote(a.t); fn = x => x; }
        else { if (a.t === 'f') throw new CompileError('~ only works on whole numbers', n.line); t = promote(a.t); fn = x => conv(t, ~x); }
        const e = { ...lift([a], fn), t };
        if (a.cv !== undefined) { e.cv = fn(a.cv); e.ev = () => e.cv; e.g = false; }
        return e;
      }
      case 'bin': {
        const a = this.val(this.cx(n.left), n.left), b = this.val(this.cx(n.right), n.right);
        if (a.arr || b.arr) throw new CompileError(`Can't use ${n.op} on a whole array — pick one item with [ ]`, n.line);
        let t, fn;
        if (['==', '!=', '<', '<=', '>', '>='].includes(n.op)) {
          if ((a.t === 'str') !== (b.t === 'str')) throw new CompileError(`Can't compare text with a number`, n.line);
          fn = cmp(n.op, common(a.t, b.t)); t = 'b';
        } else if (n.op === '+' && (a.t === 'str' || b.t === 'str')) {
          if (n.left.k === 'str' && b.t !== 'str') this.warn(n.line, 'On a real Arduino, "text" + number does not join them — write String("text") + number, or print them separately.');
          const ta = a.t, tb = b.t;
          fn = (x, y) => strOf(ta, x) + strOf(tb, y); t = 'str';
        } else {
          if (a.t === 'str' || b.t === 'str') throw new CompileError(`Can't use ${n.op} on text`, n.line);
          t = n.op === '<<' || n.op === '>>' ? promote(a.t) : common(a.t, b.t);
          if (t === 'f' && ['%', '&', '|', '^', '<<', '>>'].includes(n.op)) throw new CompileError(`${n.op} only works on whole numbers (int, long…), not float`, n.line);
          fn = arith(n.op, t, n.line);
          if ((n.op === '/' || n.op === '%') && t !== 'f' && b.cv === 0) throw new CompileError('Division by zero', n.line);
        }
        const e = { ...lift([a, b], fn), t };
        if (a.cv !== undefined && b.cv !== undefined) { try { e.cv = fn(a.cv, b.cv); e.ev = () => e.cv; e.g = false; } catch (err) { /* evaluated at run time */ } }
        return e;
      }
      case 'logic': {
        const a = this.val(this.cx(n.left), n.left), b = this.val(this.cx(n.right), n.right);
        const and = n.op === '&&';
        if (!a.g && !b.g) {
          const A = a.ev, B = b.ev;
          const e = { t: 'b', g: false, ev: and ? f => (A(f) && B(f) ? 1 : 0) : f => (A(f) || B(f) ? 1 : 0) };
          if (a.cv !== undefined && b.cv !== undefined) e.cv = and ? (a.cv && b.cv ? 1 : 0) : (a.cv || b.cv ? 1 : 0);
          return e;
        }
        return { t: 'b', g: true, ev: function* (f) {
          const x = a.g ? yield* a.ev(f) : a.ev(f);
          if (and ? !x : x) return and ? 0 : 1;
          return (b.g ? yield* b.ev(f) : b.ev(f)) ? 1 : 0;
        } };
      }
      case 'cond': {
        const c = this.val(this.cx(n.test), n.test), x = this.val(this.cx(n.cons), n.cons), y = this.val(this.cx(n.alt), n.alt);
        const t = (x.t === 'str' || y.t === 'str') ? 'str' : common(x.t, y.t);
        const cx = t === 'str' ? (v => strOf(x.t, v)) : (v => conv(t, v)), cy = t === 'str' ? (v => strOf(y.t, v)) : (v => conv(t, v));
        if (!c.g && !x.g && !y.g) { const C = c.ev, X = x.ev, Y = y.ev; return { t, g: false, ev: f => (C(f) ? cx(X(f)) : cy(Y(f))) }; }
        return { t, g: true, ev: function* (f) { return (c.g ? yield* c.ev(f) : c.ev(f)) ? cx(x.g ? yield* x.ev(f) : x.ev(f)) : cy(y.g ? yield* y.ev(f) : y.ev(f)); } };
      }
      case 'assign': return this.assign(n);
      case 'update': return this.update(n);
      case 'call': return this.call(n);
      case 'method': return this.method(n);
      case 'index': return this.index(n);
      case 'cast': {
        const a = this.val(this.cx(n.arg), n.arg), t = n.t;
        if (a.arr) throw new CompileError("Can't convert a whole array", n.line);
        if (t === 'void') return { ...lift([a], () => undefined), t: 'void' };
        if (a.t === 'str' && t !== 'str') throw new CompileError('Use .toInt() or .toFloat() to turn text into a number', n.line);
        const fn = t === 'str' ? (v => strOf(a.t, v)) : (v => conv(t, v));
        const e = { ...lift([a], fn), t };
        if (a.cv !== undefined) { e.cv = fn(a.cv); e.ev = () => e.cv; e.g = false; }
        return e;
      }
      case 'sizeof': {
        if (n.ty) return K('u16', SIZE[n.ty] || 2);
        const a = this.cx(n.arg);
        if (a.arr) {
          if (a.dims.some(d => d === null)) { this.warn(n.line, 'sizeof on an array passed into a function gives 2 on Arduino (the size of a pointer), not the array size'); return K('u16', 2); }
          return K('u16', a.dims.reduce((p, d) => p * d, 1) * (SIZE[a.t] || 2));
        }
        return K('u16', SIZE[a.t] || 2);
      }
      case 'comma': {
        const list = n.list.map(x => this.cx(x)), last = list[list.length - 1];
        return { t: last.t, ...lift(list, (...v) => v[v.length - 1]) };
      }
      case 'list': throw new CompileError('A { } list can only be used to fill an array when it is declared', n.line);
    }
    throw new CompileError('Unsupported expression', n.line);
  }
  id(n) {
    const s = this.lookup(n.name);
    if (s) {
      if (s.kind === 'var') {
        const k = s.slot, get = s.global ? f => f.g[k] : f => f.v[k];
        if (s.dims) return { t: s.t, g: false, ev: get, arr: true, dims: s.dims, name: n.name };
        if (s.cv !== undefined) return { ...K(s.t, s.cv), name: n.name };
        return { t: s.t, g: false, ev: get, name: n.name };
      }
      if (s.kind === 'func') throw new CompileError(`${n.name} is a function — call it with brackets: ${n.name}()`, n.line);
    }
    const c = CONSTS.get(n.name);
    if (c) return K(c[0], c[1]);
    if (/^B[01]{1,8}$/.test(n.name)) return K('i16', parseInt(n.name.slice(1), 2));
    if (n.name === 'Serial') return { t: 'obj', g: false, ev: () => null, obj: 'Serial' };
    throw this.undeclared(n.name, n.line);
  }
  // an assignable place: a variable or an array item
  place(n) {
    if (n.k === 'id') {
      const s = this.lookup(n.name);
      if (!s) { if (CONSTS.has(n.name)) throw new CompileError(`${n.name} is a built-in constant and can't be changed`, n.line); throw this.undeclared(n.name, n.line); }
      if (s.kind !== 'var') throw new CompileError(`Can't assign to ${n.name}`, n.line);
      if (s.dims) throw new CompileError(`Can't assign to the whole array ${n.name} — set one item, e.g. ${n.name}[0] = 5;`, n.line);
      if (s.isConst) throw new CompileError(`${n.name} is a constant, so it can't be changed`, n.line);
      const k = s.slot;
      return { t: s.t, simple: true, get: s.global ? f => f.g[k] : f => f.v[k], set: s.global ? (f, v) => { f.g[k] = v; } : (f, v) => { f.v[k] = v; } };
    }
    if (n.k === 'index') {
      const a = this.cx(n.arr), i = this.val(this.cx(n.idx), n.idx, 'The index');
      if (!a.arr) throw new CompileError(`${a.name || 'That'} is not an array`, n.line);
      if (a.dims.length !== 1 && !a.sub) throw new CompileError('Pick a single item, e.g. grid[1][2]', n.line);
      if (i.t === 'f' || i.t === 'str') throw new CompileError('An array index must be a whole number', n.line);
      const sym = this.lookup(a.name);
      if (sym && sym.isConst) throw new CompileError(`${a.name} is a constant array, so it can't be changed`, n.line);
      const line = n.line, chk = (arr, x) => { if (x < 0 || x >= arr.length) throw new RunError(`Index ${x} is outside the array (it has ${arr.length} items: 0 to ${arr.length - 1})`, line); };
      return { t: a.t, simple: false, ref: lift([a, i], (arr, x) => { chk(arr, x); return [arr, x]; }) };
    }
    throw new CompileError('Only a variable or an array item can be changed here', n.line);
  }
  assign(n) {
    const L = this.place(n.target);
    const R = this.val(this.cx(n.value), n.value, 'That');
    if (R.arr) throw new CompileError("Can't copy a whole array", n.line);
    if (L.t !== 'str' && R.t === 'str') throw new CompileError(`Can't store text in a ${TYPE_NAME[L.t]} variable`, n.line);
    let fn;
    if (n.op === '=') fn = L.t === 'str' ? ((o, v) => strOf(R.t, v)) : ((o, v) => conv(L.t, v));
    else {
      const op = n.op.slice(0, -1);
      if (L.t === 'str') { if (op !== '+') throw new CompileError(`Only += works on text`, n.line); fn = (o, v) => o + strOf(R.t, v); }
      else {
        const t = op === '<<' || op === '>>' ? promote(L.t) : common(L.t, R.t);
        if (t === 'f' && ['%', '&', '|', '^', '<<', '>>'].includes(op)) throw new CompileError(`${n.op} only works on whole numbers`, n.line);
        const ar = arith(op, t, n.line), lt = L.t;
        fn = (o, v) => conv(lt, ar(o, v));
      }
    }
    return this.mutate(L, R, fn, true);
  }
  update(n) {
    const L = this.place(n.arg);
    if (L.t === 'str') throw new CompileError(`Can't use ${n.op} on text`, n.line);
    const d = n.op === '++' ? 1 : -1, t = L.t;
    const fn = o => conv(t, o + d);
    const e = this.mutate(L, null, fn, n.prefix);
    return e;
  }
  // read-modify-write on a place; returns the new value (prefix/assign) or the old one (postfix)
  mutate(L, R, fn, retNew) {
    const t = L.t;
    if (L.simple) {
      const get = L.get, set = L.set;
      if (!R) return { t, g: false, ev: f => { const o = get(f), v = fn(o); set(f, v); return retNew ? v : o; } };
      if (!R.g) { const r = R.ev; return { t, g: false, ev: f => { const v = fn(get(f), r(f)); set(f, v); return v; } }; }
      return { t, g: true, ev: function* (f) { const rv = yield* R.ev(f); const v = fn(get(f), rv); set(f, v); return v; } };
    }
    const ref = L.ref;
    if (!ref.g && (!R || !R.g)) {
      const rf = ref.ev, r = R && R.ev;
      return { t, g: false, ev: f => { const [a, i] = rf(f); const o = a[i], v = R ? fn(o, r(f)) : fn(o); a[i] = v; return retNew ? v : o; } };
    }
    return { t, g: true, ev: function* (f) {
      const [a, i] = ref.g ? yield* ref.ev(f) : ref.ev(f);
      const rv = R ? (R.g ? yield* R.ev(f) : R.ev(f)) : undefined;
      const o = a[i], v = R ? fn(o, rv) : fn(o); a[i] = v; return retNew ? v : o;
    } };
  }
  index(n) {
    const a = this.cx(n.arr), i = this.val(this.cx(n.idx), n.idx, 'The index');
    if (i.t === 'f' || i.t === 'str') throw new CompileError('An array index must be a whole number', n.line);
    const line = n.line;
    if (a.t === 'str' && !a.arr) {
      return { t: 'i8', ...lift([a, i], (s, x) => { if (x < 0 || x >= s.length) return 0; return s.charCodeAt(x); }) };
    }
    if (!a.arr) throw new CompileError(`${a.name || 'That'} is not an array`, n.line);
    const get = (arr, x) => { if (x < 0 || x >= arr.length) throw new RunError(`Index ${x} is outside the array (it has ${arr.length} items: 0 to ${arr.length - 1})`, line); return arr[x]; };
    const e = { t: a.t, ...lift([a, i], get) };
    if (a.dims.length > 1) { e.arr = true; e.dims = a.dims.slice(1); e.sub = true; e.name = a.name; }
    return e;
  }
  call(n) {
    const s = this.lookup(n.name);
    if (s && s.kind === 'func') return this.userCall(s.fi, n);
    if (s && s.kind === 'var') throw new CompileError(`${n.name} is a variable, not a function`, n.line);
    const b = BUILTINS.get(n.name);
    if (b) return this.builtin(n.name, b, n.args.map(a => this.cx(a)), n);
    throw this.undeclared(n.name, n.line, true);
  }
  userCall(fi, n) {
    if (n.args.length !== fi.params.length) throw new CompileError(`${fi.name}() needs ${fi.params.length} value${fi.params.length === 1 ? '' : 's'} but got ${n.args.length}`, n.line);
    const args = n.args.map((a, i) => {
      const e = this.val(this.cx(a), a, 'That'), p = fi.params[i];
      if (p.isArray && !e.arr) throw new CompileError(`${fi.name}() needs an array as value ${i + 1}`, a.line);
      if (!p.isArray && e.arr) throw new CompileError(`${fi.name}() needs a single value as value ${i + 1}, not a whole array`, a.line);
      if (!p.isArray && p.t !== 'str' && e.t === 'str') throw new CompileError(`${fi.name}() needs a number as value ${i + 1}, not text`, a.line);
      return { e, cv: p.isArray ? (v => v) : p.t === 'str' ? (v => strOf(e.t, v)) : (v => conv(p.t, v)) };
    });
    const line = n.line;
    return { t: fi.ret, g: true, ev: function* (f) {
      const frame = new Array(Math.max(fi.nslots, args.length));
      for (let i = 0; i < args.length; i++) { const { e, cv } = args[i]; frame[i] = cv(e.g ? yield* e.ev(f) : e.ev(f)); }
      const rt = f.rt;
      if (++rt.depth > 150) throw new RunError(`Too many nested calls to ${fi.name}() — is it calling itself forever?`, line);
      rt.ops++;
      const r = yield* fi.run({ v: frame, g: f.g, rt });
      rt.depth--;
      if (rt.ops >= rt.sliceEnd) yield -1;
      return r;
    } };
  }
  builtin(name, b, args, n) {
    if (args.length < b.min || args.length > b.max) {
      const want = b.min === b.max ? `${b.min}` : `${b.min} to ${b.max}`;
      throw new CompileError(`${name}() needs ${want} value${b.max === 1 ? '' : 's'} but got ${args.length}`, n.line);
    }
    args.forEach((a, i) => { this.val(a, n.args[i], 'That'); if (a.arr) throw new CompileError(`${name}() needs single values, not a whole array`, n.line); });
    if (b.num) args.forEach((a, i) => { if (a.t === 'str') throw new CompileError(`${name}() needs numbers, not text`, n.args[i].line); });
    const types = args.map(a => a.t), t = typeof b.ret === 'function' ? b.ret(types) : b.ret, line = n.line;
    if (b.check) b.check(this, args, n);
    const call = b.call;
    if (b.gen) return { t, g: true, ev: function* (f) { const v = []; for (const a of args) v.push(a.g ? yield* a.ev(f) : a.ev(f)); return yield* call(f.rt, v, types, line); } };
    const out = t === 'void' || t === 'str' ? (x => x) : (x => conv(t, x));
    if (!args.some(a => a.g)) {
      const evs = args.map(a => a.ev);
      if (evs.length === 0) return { t, g: false, ev: f => out(call(f.rt, [], types, line)) };
      if (evs.length === 1) { const a0 = evs[0]; return { t, g: false, ev: f => out(call(f.rt, [a0(f)], types, line)) }; }
      if (evs.length === 2) { const a0 = evs[0], a1 = evs[1]; return { t, g: false, ev: f => out(call(f.rt, [a0(f), a1(f)], types, line)) }; }
      return { t, g: false, ev: f => out(call(f.rt, evs.map(e => e(f)), types, line)) };
    }
    return { t, g: true, ev: function* (f) { const v = []; for (const a of args) v.push(a.g ? yield* a.ev(f) : a.ev(f)); return out(call(f.rt, v, types, line)); } };
  }
  method(n) {
    const o = this.cx(n.obj);
    const args = n.args.map(a => this.cx(a));
    if (o.obj === 'Serial') {
      const m = SERIAL.get(n.name);
      if (!m) throw new CompileError(`Serial.${n.name}() isn't supported in this simulator`, n.line);
      return this.builtin(`Serial.${n.name}`, m, args, n);
    }
    if (o.t === 'str' && !o.arr) {
      const m = STRING_METHODS.get(n.name);
      if (!m) throw new CompileError(`The String method .${n.name}() isn't supported here`, n.line);
      return this.builtin(`.${n.name}`, m, [o, ...args], { ...n, args: [n.obj, ...n.args] });
    }
    throw new CompileError(`${o.name || 'That'} has no .${n.name}() — only Serial and String values have methods here`, n.line);
  }
}

// ---------- built-in functions ----------
const B = (min, max, ret, call, extra = {}) => ({ min, max, ret, call, num: true, ...extra });
const anyNum = ts => promote(ts[0]);
const common2 = ts => ts.reduce((a, b) => common(a, b));
const f1 = fn => B(1, 1, 'f', (rt, [x]) => fn(x));
const pwmCheck = (c, args, n) => {
  const p = args[0].cv;
  if (p !== undefined && !PWM.has(p) && p >= 0 && p <= 19) c.warn(n.line, `Pin ${p} has no PWM (only ~3, ~5, ~6, ~9, ~10 and ~11 do), so analogWrite will just switch it fully on or off`);
};
const BUILTINS = new Map(Object.entries({
  pinMode: B(2, 2, 'void', (rt, [p, m], _, line) => { if (![0, 1, 2].includes(m)) throw new RunError('pinMode needs INPUT, OUTPUT or INPUT_PULLUP', line); rt.hw.pinMode(pinOf(p, line), m); }),
  digitalWrite: B(2, 2, 'void', (rt, [p, v], _, line) => rt.hw.digitalWrite(pinOf(p, line), v ? 1 : 0)),
  digitalRead: B(1, 1, 'i16', (rt, [p], _, line) => rt.hw.digitalRead(pinOf(p, line))),
  analogWrite: B(2, 2, 'void', (rt, [p, v], _, line) => rt.hw.analogWrite(pinOf(p, line), Math.max(0, Math.min(255, Math.trunc(v)))), { check: pwmCheck }),
  analogRead: B(1, 1, 'i16', (rt, [p], _, line) => { let q = p; if (q >= 0 && q <= 5) q += 14; if (q < 14 || q > 19) throw new RunError(`analogRead needs an analog pin A0–A5 (got ${p})`, line); return rt.hw.analogRead(q); }),
  analogReference: B(1, 1, 'void', () => {}),
  delay: B(1, 1, 'void', function* (rt, [ms]) { yield Math.max(0, Number(ms) >>> 0); }, { gen: true }),
  delayMicroseconds: B(1, 1, 'void', function* (rt, [us]) { yield Math.max(0, us) / 1000; }, { gen: true }),
  millis: B(0, 0, 'u32', rt => Math.floor(rt.now())),
  micros: B(0, 0, 'u32', rt => Math.floor(rt.now() * 1000 / 4) * 4),
  tone: B(2, 3, 'void', (rt, [p, fq, d], _, line) => rt.hw.tone(pinOf(p, line), fq, d)),
  noTone: B(1, 1, 'void', (rt, [p], _, line) => rt.hw.noTone(pinOf(p, line))),
  random: B(1, 2, 'i32', (rt, a) => { let lo = 0, hi = a[0]; if (a.length === 2) { lo = a[0]; hi = a[1]; } if (hi <= lo) return lo; return lo + Math.floor(rt.rand() * (hi - lo)); }),
  randomSeed: B(1, 1, 'void', (rt, [s]) => rt.seed(s)),
  map: B(5, 5, 'i32', (rt, [x, a, b, c, d], _, line) => { if (b === a) throw new RunError('map() can\'t work when the two "from" values are the same', line); return Math.trunc(((x - a) * (d - c)) / (b - a)) + c; }),
  constrain: B(3, 3, common2, (rt, [x, a, b]) => (x < a ? a : x > b ? b : x)),
  min: B(2, 2, common2, (rt, [a, b]) => (a < b ? a : b)),
  max: B(2, 2, common2, (rt, [a, b]) => (a > b ? a : b)),
  abs: B(1, 1, anyNum, (rt, [x]) => Math.abs(x)),
  sq: B(1, 1, anyNum, (rt, [x]) => x * x),
  pow: B(2, 2, 'f', (rt, [a, b]) => Math.pow(a, b)),
  sqrt: f1(Math.sqrt), sin: f1(Math.sin), cos: f1(Math.cos), tan: f1(Math.tan), asin: f1(Math.asin), acos: f1(Math.acos), atan: f1(Math.atan),
  exp: f1(Math.exp), log: f1(Math.log), log10: f1(Math.log10), fabs: f1(Math.abs), floor: f1(Math.floor), ceil: f1(Math.ceil),
  atan2: B(2, 2, 'f', (rt, [y, x]) => Math.atan2(y, x)),
  round: B(1, 1, 'i32', (rt, [x]) => (x < 0 ? -Math.round(-x) : Math.round(x))),
  bitRead: B(2, 2, 'i16', (rt, [x, b]) => (x >>> b) & 1),
  bit: B(1, 1, 'u32', (rt, [b]) => 2 ** b),
  lowByte: B(1, 1, 'u8', (rt, [x]) => x & 255),
  highByte: B(1, 1, 'u8', (rt, [x]) => (x >>> 8) & 255),
  interrupts: B(0, 0, 'void', () => {}),
  noInterrupts: B(0, 0, 'void', () => {}),
  isDigit: B(1, 1, 'b', (rt, [c]) => c >= 48 && c <= 57),
  String: B(0, 2, 'str', (rt, a, ts) => {
    if (!a.length) return '';
    if (ts[0] === 'str') return a[0];
    if (ts[0] === 'f') return fmtFloat(a[0], a.length > 1 ? a[1] : 2);
    if (a.length > 1) return printFmt(ts[0], a[0], a[1]);
    return strOf(ts[0], a[0]);
  }, { num: false }),
}));
const SERIAL = new Map(Object.entries({
  begin: B(1, 2, 'void', (rt, [baud]) => rt.hw.serialBegin(baud)),
  end: B(0, 0, 'void', () => {}),
  print: B(1, 2, 'void', (rt, a, ts) => rt.hw.serialWrite(printFmt(ts[0], a[0], a[1])), { num: false }),
  println: B(0, 2, 'void', (rt, a, ts) => rt.hw.serialWrite((a.length ? printFmt(ts[0], a[0], a[1]) : '') + '\r\n'), { num: false }),
  write: B(1, 1, 'void', (rt, [x], ts) => rt.hw.serialWrite(ts[0] === 'str' ? x : String.fromCharCode(x & 255)), { num: false }),
  available: B(0, 0, 'i16', rt => rt.hw.serialAvailable()),
  read: B(0, 0, 'i16', rt => rt.hw.serialRead()),
  flush: B(0, 0, 'void', () => {}),
}));
const S = (min, max, ret, call) => ({ min, max, ret, call, num: false });
const STRING_METHODS = new Map(Object.entries({
  length: S(1, 1, 'u16', (rt, [s]) => s.length),
  charAt: S(2, 2, 'i8', (rt, [s, i]) => (i >= 0 && i < s.length ? s.charCodeAt(i) : 0)),
  substring: S(2, 3, 'str', (rt, [s, a, b]) => s.substring(a, b === undefined ? s.length : b)),
  indexOf: S(2, 2, 'i16', (rt, [s, x], ts) => s.indexOf(ts[1] === 'str' ? x : String.fromCharCode(x))),
  lastIndexOf: S(2, 2, 'i16', (rt, [s, x], ts) => s.lastIndexOf(ts[1] === 'str' ? x : String.fromCharCode(x))),
  toInt: S(1, 1, 'i32', (rt, [s]) => parseInt(s, 10) || 0),
  toFloat: S(1, 1, 'f', (rt, [s]) => parseFloat(s) || 0),
  equals: S(2, 2, 'b', (rt, [s, x]) => (s === String(x) ? 1 : 0)),
  equalsIgnoreCase: S(2, 2, 'b', (rt, [s, x]) => (s.toLowerCase() === String(x).toLowerCase() ? 1 : 0)),
  startsWith: S(2, 2, 'b', (rt, [s, x]) => (s.startsWith(String(x)) ? 1 : 0)),
  endsWith: S(2, 2, 'b', (rt, [s, x]) => (s.endsWith(String(x)) ? 1 : 0)),
  compareTo: S(2, 2, 'i16', (rt, [s, x]) => (s < x ? -1 : s > x ? 1 : 0)),
  c_str: S(1, 1, 'str', (rt, [s]) => s),
}));

// ---------- public API ----------
export function compileSketch(src) {
  const { toks } = lex(src);
  const items = new Parser(toks).program();
  const c = new Compiler();
  const program = c.compile(items);
  return { program, warnings: c.warnings.sort((a, b) => a.line - b.line) };
}

// Runs a compiled sketch against `hw` in simulated time (milliseconds).
export class Runner {
  constructor(program, hw) { this.program = program; this.hw = hw; this.reset(); }
  reset() {
    let s = 0x9e3779b9;
    const rt = this.rt = {
      hw: this.hw, ops: 0, sliceEnd: SLICE_OPS, depth: 0, line: 0,
      now: () => this.time + (rt.ops - this.base) * US_PER_OP / 1000,
      rand: () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; },
      seed: v => { s = (v | 0) ^ 0x5bd1e995; },
    };
    this.time = 0; this.wake = 0; this.base = 0; this.error = null; this.done = false;
    this.gen = this.program.start(rt);
  }
  advance(target) {
    let slices = 0;
    while (!this.error && !this.done && this.time < target) {
      if (this.wake > this.time) { this.time = Math.min(this.wake, target); continue; }
      const rt = this.rt;
      this.base = rt.ops; rt.sliceEnd = rt.ops + SLICE_OPS;
      let r;
      try { r = this.gen.next(); } catch (e) {
        this.error = e instanceof RunError ? e : new RunError(e && e.message ? e.message : String(e), rt.line);
        return;
      }
      this.time += (rt.ops - this.base) * US_PER_OP / 1000;
      this.base = rt.ops;
      if (r.done) { this.done = true; return; }
      if (r.value > 0) this.wake = this.time + r.value;
      if (++slices > 3000) break;
    }
  }
  now() { return this.time; }
}

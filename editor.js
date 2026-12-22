// A small code editor for sketches: a textarea over a highlighted copy, with line numbers,
// Tab/Enter indentation and an error line marker. No libraries.
const KW = new Set(['void', 'int', 'long', 'unsigned', 'signed', 'short', 'char', 'byte', 'bool', 'boolean', 'float', 'double', 'word', 'String', 'const', 'static', 'volatile',
  'if', 'else', 'for', 'while', 'do', 'switch', 'case', 'default', 'break', 'continue', 'return', 'true', 'false', 'size_t', 'uint8_t', 'int16_t', 'uint16_t', 'int32_t', 'uint32_t', 'sizeof']);
const FN = new Set(['pinMode', 'digitalWrite', 'digitalRead', 'analogWrite', 'analogRead', 'delay', 'delayMicroseconds', 'millis', 'micros', 'tone', 'noTone',
  'random', 'randomSeed', 'map', 'constrain', 'min', 'max', 'abs', 'pow', 'sqrt', 'sq', 'setup', 'loop', 'Serial', 'begin', 'print', 'println', 'write', 'available', 'read']);
const CONST = new Set(['HIGH', 'LOW', 'INPUT', 'OUTPUT', 'INPUT_PULLUP', 'LED_BUILTIN', 'A0', 'A1', 'A2', 'A3', 'A4', 'A5', 'PI', 'DEC', 'HEX', 'BIN', 'OCT']);
const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export function highlight(src) {
  let out = '', i = 0;
  const n = src.length;
  while (i < n) {
    const c = src[i];
    if (c === '/' && src[i + 1] === '/') { let j = src.indexOf('\n', i); if (j < 0) j = n; out += `<span class="t-c">${esc(src.slice(i, j))}</span>`; i = j; continue; }
    if (c === '/' && src[i + 1] === '*') { let j = src.indexOf('*/', i + 2); j = j < 0 ? n : j + 2; out += `<span class="t-c">${esc(src.slice(i, j))}</span>`; i = j; continue; }
    if (c === '"' || c === "'") {
      let j = i + 1;
      while (j < n && src[j] !== c && src[j] !== '\n') j += src[j] === '\\' ? 2 : 1;
      j = Math.min(n, j + 1);
      out += `<span class="t-s">${esc(src.slice(i, j))}</span>`; i = j; continue;
    }
    if (c === '#') { let j = src.indexOf('\n', i); if (j < 0) j = n; out += `<span class="t-p">${esc(src.slice(i, j))}</span>`; i = j; continue; }
    if (/[0-9]/.test(c)) { const m = /^(0x[0-9a-fA-F]+|\d+\.?\d*(e[+-]?\d+)?)[uUlLfF]*/.exec(src.slice(i)); out += `<span class="t-n">${m[0]}</span>`; i += m[0].length; continue; }
    if (/[A-Za-z_]/.test(c)) {
      const m = /^[A-Za-z_]\w*/.exec(src.slice(i))[0];
      const cls = KW.has(m) ? 't-k' : FN.has(m) ? 't-f' : CONST.has(m) ? 't-n' : '';
      out += cls ? `<span class="${cls}">${m}</span>` : m;
      i += m.length; continue;
    }
    out += esc(c); i++;
  }
  return out + '\n';
}

export function makeEditor(host, { onChange }) {
  host.classList.add('ed');
  host.innerHTML = '<div class="ed-gut" aria-hidden="true"></div><div class="ed-main"><pre class="ed-hl" aria-hidden="true"></pre><div class="ed-err" hidden></div><textarea class="ed-ta" spellcheck="false" autocapitalize="off" autocomplete="off" autocorrect="off" wrap="off" aria-label="Arduino sketch"></textarea></div>';
  const ta = host.querySelector('textarea'), hl = host.querySelector('.ed-hl'), gut = host.querySelector('.ed-gut'), mark = host.querySelector('.ed-err');
  let errLine = 0;
  const render = () => {
    hl.innerHTML = highlight(ta.value);
    const lines = ta.value.split('\n').length;
    let g = '';
    for (let k = 1; k <= lines; k++) g += `<div${k === errLine ? ' class="bad"' : ''}>${k}</div>`;
    gut.innerHTML = g;
    sync();
  };
  const sync = () => {
    hl.style.transform = `translate(${-ta.scrollLeft}px, ${-ta.scrollTop}px)`;
    gut.style.transform = `translateY(${-ta.scrollTop}px)`;
    if (errLine) { mark.hidden = false; mark.style.transform = `translateY(${(errLine - 1) * 20 - ta.scrollTop}px)`; } else mark.hidden = true;
  };
  ta.addEventListener('input', () => { errLine = 0; render(); onChange && onChange(ta.value); });
  ta.addEventListener('scroll', sync);
  ta.addEventListener('keydown', e => {
    if (e.key === 'Tab' && !e.metaKey && !e.ctrlKey && !e.altKey) {
      e.preventDefault();
      const s = ta.selectionStart, en = ta.selectionEnd;
      if (e.shiftKey) {
        const ls = ta.value.lastIndexOf('\n', s - 1) + 1;
        if (ta.value.startsWith('  ', ls)) { ta.setRangeText('', ls, ls + 2, 'preserve'); ta.selectionStart = ta.selectionEnd = Math.max(ls, s - 2); }
      } else ta.setRangeText('  ', s, en, 'end');
      ta.dispatchEvent(new Event('input'));
    } else if (e.key === 'Enter' && !e.metaKey && !e.ctrlKey && !e.altKey) {
      const s = ta.selectionStart, ls = ta.value.lastIndexOf('\n', s - 1) + 1, line = ta.value.slice(ls, s);
      let ind = /^\s*/.exec(line)[0];
      if (/\{\s*$/.test(line)) ind += '  ';
      e.preventDefault();
      ta.setRangeText('\n' + ind, s, ta.selectionEnd, 'end');
      ta.dispatchEvent(new Event('input'));
    } else if (e.key === '}' && !e.metaKey && !e.ctrlKey) {
      const s = ta.selectionStart, ls = ta.value.lastIndexOf('\n', s - 1) + 1;
      if (/^\s+$/.test(ta.value.slice(ls, s)) && s - ls >= 2) { e.preventDefault(); ta.setRangeText('}', s - 2, ta.selectionEnd, 'end'); ta.dispatchEvent(new Event('input')); }
    }
  });
  return {
    get value() { return ta.value; },
    set value(v) { ta.value = v; errLine = 0; render(); },
    markError(line) { errLine = line || 0; render(); if (line) { const top = (line - 1) * 20; if (top < ta.scrollTop || top > ta.scrollTop + ta.clientHeight - 40) ta.scrollTop = Math.max(0, top - 60); sync(); } },
    focus() { ta.focus(); },
    textarea: ta,
  };
}

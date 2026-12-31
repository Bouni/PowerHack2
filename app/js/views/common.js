import { h, fmtNumber } from '../ui.js';
import { toDisplay, kelvinToC } from '../registers.js';

/** A <span> that shows a register value and follows changes. */
export function bound(app, id, sub = '', fmt = (v) => v) {
  const el = h('span.val', {}, '–');
  app.watch(id, sub, (raw) => {
    const out = fmt(raw);
    el.replaceChildren(out instanceof Node ? out : String(out === '' || out == null ? '–' : out));
  });
  return el;
}

/** Display text for a register value, with unit. */
export function display(reg, raw) {
  if (raw == null || raw === '') return '–';
  if (reg.kind === 'bool') return raw === '1' ? 'On' : raw === '0' ? 'Off' : raw;
  const v = toDisplay(reg, raw);
  if (reg.kind === 'number') {
    const n = fmtNumber(v);
    if (reg.unit === 'K') return `${n} K (${kelvinToC(v)} °C)`;
    return reg.unit ? `${n} ${reg.unit}` : n;
  }
  return v;
}

export const boundReg = (app, reg) => bound(app, reg.id, reg.sub, (raw) => display(reg, raw));

/** "2026-03-18" -> Date (local) */
export const parseDate = (s) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s ?? '');
  return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null;
};

export const fmtDate = (s) => {
  const d = parseDate(s);
  return d ? d.toLocaleDateString() : s || '–';
};

export const fmtDateTime = (s) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2}):?(\d{2})?/.exec(s ?? '');
  if (!m) return s || '–';
  return new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] ?? 0)).toLocaleString();
};

export const wheelTime = (s) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2}):?(\d{2})?/.exec(s ?? '');
  return m ? new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] ?? 0)) : null;
};

export const pad2 = (n) => String(n).padStart(2, '0');
export const wheelStamp = (d = new Date()) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`;

export const page = (...children) => h('div.page', {}, children);
export const grid = (cls, ...children) => h('div.grid', { class: cls }, children);

/** Toolbar row above a page. */
export const toolbar = (...children) => h('div.toolbar', {}, children);

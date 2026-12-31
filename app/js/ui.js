// Small DOM, dialog and chart helpers. No dependencies.

export function h(tag, attrs = {}, ...children) {
  const [name, ...classes] = tag.split('.');
  const el = name === 'svg' || attrs.svg ? document.createElementNS('http://www.w3.org/2000/svg', name) : document.createElement(name || 'div');
  if (classes.length) el.setAttribute('class', classes.join(' '));
  for (const [k, v] of Object.entries(attrs ?? {})) {
    if (v == null || v === false || k === 'svg') continue;
    if (k === 'class') el.setAttribute('class', [el.getAttribute('class'), v].filter(Boolean).join(' '));
    else if (k.startsWith('on')) el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k === 'html') el.innerHTML = v;
    else if (k in el && !(el instanceof SVGElement) && typeof v !== 'string') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  append(el, children);
  return el;
}

function append(el, children) {
  for (const c of children.flat(Infinity)) {
    if (c == null || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
}

export const clear = (el) => {
  el.replaceChildren();
  return el;
};

// ------------------------------------------------------------------- icons

const ICONS = {
  overview: 'M3 12l9-8 9 8M5 10v10h5v-6h4v6h5V10',
  live: 'M3 12h4l3-8 4 16 3-8h4',
  settings: 'M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0M14 4v4M8 10v4M16 16v4',
  counters: 'M5 4h14v16H5zM9 8h6M9 12h6M9 16h3',
  usage: 'M4 20V10M10 20V4M16 20v-7M22 20H2',
  activity: 'M3 20h18M6 16V9M10 16V5M14 16v-6M18 16v-9',
  log: 'M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01',
  terminal: 'M4 5h16v14H4zM7 9l3 3-3 3M12 15h5',
  firmware: 'M7 3h10v18H7zM10 7h4M12 17v.01M4 8h3M4 12h3M4 16h3M17 8h3M17 12h3M17 16h3',
  tools: 'M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.6 2.6-2.4-.6-.6-2.4z',
  history: 'M3 12a9 9 0 1 0 3-6.7M3 4v5h5M12 7v5l3 3',
  plug: 'M9 2v6M15 2v6M6 8h12v4a6 6 0 0 1-12 0zM12 18v4',
  unplug: 'M4 4l16 16M9 2v4M15 2v6M6 8h3M14 8h4v4a6 6 0 0 1-1.5 4M12 18v4M7.5 14A6 6 0 0 1 6 12V8',
  sun: 'M12 4V2M12 22v-2M4 12H2M22 12h-2M5.6 5.6 4.2 4.2M19.8 19.8l-1.4-1.4M5.6 18.4l-1.4 1.4M19.8 4.2l-1.4 1.4M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8z',
  moon: 'M21 13A9 9 0 1 1 11 3a7 7 0 0 0 10 10z',
  report: 'M6 2h9l5 5v15H6zM14 2v6h6M9 13h8M9 17h8',
  refresh: 'M20 11A8 8 0 0 0 5.3 6.3L3 9M3 3v6h6M4 13a8 8 0 0 0 14.7 4.7L21 15M21 21v-6h-6',
  save: 'M5 3h11l4 4v14H5zM8 3v5h7M8 21v-7h8v7',
  download: 'M12 3v12M7 10l5 5 5-5M4 21h16',
  unlock: 'M5 11h14v10H5zM8 11V7a4 4 0 0 1 7.6-1.8',
  upload: 'M12 21V9M7 14l5-5 5 5M4 3h16',
  reset: 'M3 12a9 9 0 1 0 3-6.7M3 4v5h5',
  play: 'M7 4v16l13-8z',
  pause: 'M7 4h4v16H7zM14 4h4v16h-4z',
  battery: 'M3 7h16v10H3zM21 10v4M6 10v4M9 10v4',
  clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2',
  wheel: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM12 3v6M12 15v6M3 12h6M15 12h6',
  info: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 11v5M12 8h.01',
  alert: 'M12 3 2 20h20zM12 10v4M12 17h.01',
  check: 'M4 12l5 5L20 6',
  x: 'M6 6l12 12M18 6 6 18',
  search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM21 21l-5-5',
  trash: 'M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14',
  eye: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
  compare: 'M8 3v18M16 3v18M3 8h5M16 16h5M3 16h5M16 8h5',
  chip: 'M7 7h10v10H7zM10 10h4v4h-4zM9 3v4M15 3v4M9 17v4M15 17v4M3 9h4M3 15h4M17 9h4M17 15h4',
};

export function icon(name, size = 18) {
  const svg = h('svg', { svg: true, viewBox: '0 0 24 24', width: size, height: size, class: 'icon', 'aria-hidden': 'true' });
  svg.append(h('path', { svg: true, d: ICONS[name] ?? ICONS.info }));
  return svg;
}

// ------------------------------------------------------------------ toasts

let toastHost;
export function toast(text, kind = 'info', ms = 4000) {
  toastHost ??= document.body.appendChild(h('div.toasts', { role: 'status', 'aria-live': 'polite' }));
  const t = h('div.toast', { class: kind }, icon(kind === 'error' ? 'alert' : kind === 'success' ? 'check' : 'info'), h('span', {}, text));
  toastHost.append(t);
  requestAnimationFrame(() => t.classList.add('in'));
  setTimeout(() => {
    t.classList.remove('in');
    setTimeout(() => t.remove(), 300);
  }, ms);
}

// ----------------------------------------------------------------- dialogs

/** Generic modal. Resolves with the value given to close(), or null on cancel. */
export function modal({ title, body, actions = [], wide = false, dismissable = true }) {
  return new Promise((resolve) => {
    const dlg = h('dialog.modal', { class: wide ? 'wide' : '' });
    const close = (value = null) => {
      dlg.close();
      dlg.remove();
      resolve(value);
    };
    const content = typeof body === 'function' ? body(close) : body;
    dlg.append(
      h('form.modal-card', { method: 'dialog', onsubmit: (e) => e.preventDefault() },
        h('header', {}, h('h2', {}, title), dismissable && h('button.icon-btn', { type: 'button', title: 'Close', onclick: () => close(null) }, icon('x'))),
        h('div.modal-body', {}, content),
        actions.length > 0 && h('footer', {}, actions.map((a) =>
          h('button.btn', { type: a.submit ? 'submit' : 'button', class: a.kind ?? '', onclick: () => {
            const v = a.value === undefined ? true : typeof a.value === 'function' ? a.value() : a.value;
            if (v !== undefined) close(v);
          } }, a.label)))),
    );
    dlg.addEventListener('cancel', (e) => {
      e.preventDefault();
      if (dismissable) close(null);
    });
    document.body.append(dlg);
    dlg.showModal();
  });
}

export const confirmDialog = (title, message, { ok = 'OK', danger = false } = {}) =>
  modal({ title, body: h('p', {}, message), actions: [{ label: 'Cancel', value: null }, { label: ok, kind: danger ? 'danger' : 'primary', value: true }] });

export const alertDialog = (title, message) => modal({ title, body: h('p', {}, message), actions: [{ label: 'OK', kind: 'primary', value: true }] });

/** Ask the user to type a word to confirm something dangerous. */
export function typedConfirm(title, message, word) {
  const input = h('input.input', { placeholder: word, autocomplete: 'off', spellcheck: false });
  return modal({
    title,
    body: [h('div.callout.danger', {}, icon('alert'), h('div', {}, message)), h('label.field', {}, h('span', {}, `Type ${word} to continue`), input)],
    actions: [{ label: 'Cancel', value: null }, { label: 'Continue', kind: 'danger', value: () => (input.value.trim().toUpperCase() === word ? true : (input.classList.add('invalid'), undefined)) }],
  });
}

// ------------------------------------------------------------------ files

export function download(name, content, type = 'application/json') {
  const blob = content instanceof Blob ? content : new Blob([content], { type });
  const a = h('a', { href: URL.createObjectURL(blob), download: name });
  document.body.append(a);
  a.click();
  setTimeout(() => {
    URL.revokeObjectURL(a.href);
    a.remove();
  }, 1000);
}

export function pickFile(accept) {
  return new Promise((resolve) => {
    const input = h('input', { type: 'file', accept, style: { display: 'none' } });
    input.addEventListener('change', () => {
      resolve(input.files[0] ?? null);
      input.remove();
    });
    document.body.append(input);
    input.click();
  });
}

// ------------------------------------------------------------------ format

export const fmtNumber = (v, digits) => {
  const n = Number(v);
  if (v === '' || v == null || !Number.isFinite(n)) return v ?? '';
  return n.toLocaleString(undefined, digits == null ? { maximumFractionDigits: 3 } : { minimumFractionDigits: digits, maximumFractionDigits: digits });
};

export const timestamp = () => {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
};

export const escapeHtml = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// ------------------------------------------------------------------ charts

/** Sparkline that keeps its own sample buffer. */
export function sparkline(n = 90) {
  const w = 240, ht = 56;
  const svg = h('svg', { svg: true, viewBox: `0 0 ${w} ${ht}`, preserveAspectRatio: 'none', class: 'spark' });
  const area = h('path', { svg: true, class: 'spark-area' });
  const line = h('path', { svg: true, class: 'spark-line' });
  svg.append(area, line);
  const data = [];
  svg.push = (v) => {
    const x = Number(v);
    if (!Number.isFinite(x)) return;
    data.push(x);
    if (data.length > n) data.shift();
    let lo = Math.min(...data), hi = Math.max(...data);
    if (hi - lo < 1e-9) {
      hi += 1;
      lo -= 1;
    }
    const pts = data.map((d, i) => [(i / (n - 1)) * w, ht - 4 - ((d - lo) / (hi - lo)) * (ht - 8)]);
    const off = w - pts[pts.length - 1][0];
    const p = pts.map(([x0, y], i) => `${i ? 'L' : 'M'}${(x0 + off).toFixed(1)},${y.toFixed(1)}`).join('');
    line.setAttribute('d', p);
    area.setAttribute('d', `${p}L${w},${ht}L${(pts[0][0] + off).toFixed(1)},${ht}Z`);
  };
  svg.data = data;
  return svg;
}

/** 240° arc gauge. */
export function gauge({ min = 0, max = 10, unit = '', label = '' }) {
  const R = 80, cx = 100, cy = 100, start = 150, sweep = 240;
  const pt = (a) => [cx + R * Math.cos((a * Math.PI) / 180), cy + R * Math.sin((a * Math.PI) / 180)];
  const arc = (a0, a1) => {
    const [x0, y0] = pt(a0), [x1, y1] = pt(a1);
    return `M${x0},${y0}A${R},${R} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${x1},${y1}`;
  };
  const svg = h('svg', { svg: true, viewBox: '0 0 200 180', class: 'gauge' });
  const grad = h('defs', { svg: true }, h('linearGradient', { svg: true, id: 'gaugeGrad', x1: '0', x2: '1', y1: '0', y2: '0' },
    h('stop', { svg: true, offset: '0', 'stop-color': 'var(--accent-2)' }), h('stop', { svg: true, offset: '1', 'stop-color': 'var(--accent)' })));
  const track = h('path', { svg: true, d: arc(start, start + sweep), class: 'gauge-track' });
  const fill = h('path', { svg: true, d: arc(start, start + 0.01), class: 'gauge-fill' });
  const value = h('text', { svg: true, x: cx, y: cy + 4, class: 'gauge-value', 'text-anchor': 'middle' }, '–');
  const u = h('text', { svg: true, x: cx, y: cy + 28, class: 'gauge-unit', 'text-anchor': 'middle' }, unit);
  const l = h('text', { svg: true, x: cx, y: 172, class: 'gauge-label', 'text-anchor': 'middle' }, label);
  const ticks = h('g', { svg: true, class: 'gauge-ticks' });
  for (let i = 0; i <= 10; i++) {
    const a = ((start + (sweep * i) / 10) * Math.PI) / 180;
    ticks.append(h('line', { svg: true, x1: cx + (R - 14) * Math.cos(a), y1: cy + (R - 14) * Math.sin(a), x2: cx + (R - (i % 5 ? 18 : 22)) * Math.cos(a), y2: cy + (R - (i % 5 ? 18 : 22)) * Math.sin(a) }));
  }
  svg.append(grad, track, fill, ticks, value, u, l);
  svg.set = (v, text) => {
    const x = Number(v);
    if (!Number.isFinite(x)) {
      value.textContent = '–';
      return;
    }
    const f = Math.max(0, Math.min(1, (x - min) / (max - min)));
    fill.setAttribute('d', arc(start, start + Math.max(0.01, f * sweep)));
    value.textContent = text ?? fmtNumber(x, 1);
  };
  return svg;
}

/** Ring showing a percentage. */
export function ring(label = '') {
  const R = 52, C = 2 * Math.PI * R;
  const svg = h('svg', { svg: true, viewBox: '0 0 140 140', class: 'ring' });
  const fg = h('circle', { svg: true, cx: 70, cy: 70, r: R, class: 'ring-fg', 'stroke-dasharray': `0 ${C}` });
  const txt = h('text', { svg: true, x: 70, y: 76, 'text-anchor': 'middle', class: 'ring-value' }, '–');
  const lab = h('text', { svg: true, x: 70, y: 98, 'text-anchor': 'middle', class: 'ring-label' }, label);
  svg.append(h('circle', { svg: true, cx: 70, cy: 70, r: R, class: 'ring-bg' }), fg, txt, lab);
  svg.set = (pct) => {
    const p = Number(pct);
    if (!Number.isFinite(p)) return;
    const f = Math.max(0, Math.min(100, p)) / 100;
    fg.setAttribute('stroke-dasharray', `${(f * C).toFixed(1)} ${C}`);
    fg.classList.toggle('low', p < 20);
    txt.textContent = `${Math.round(p)}%`;
  };
  return svg;
}

/** Vertical bar chart: items [{label, value, sub}] */
export function barChart(items, { unit = '', height = 220 } = {}) {
  const max = Math.max(1, ...items.map((i) => Number(i.value) || 0));
  const step = niceStep(max / 4);
  const top = Math.ceil(max / step) * step;
  const chart = h('div.bars', { style: { height: `${height}px` } });
  const grid = h('div.bars-grid');
  for (let v = top; v >= 0; v -= step) grid.append(h('div.bars-line', {}, h('span', {}, fmtNumber(v))));
  chart.append(grid);
  const cols = h('div.bars-cols');
  for (const it of items) {
    const v = Number(it.value) || 0;
    cols.append(h('div.bars-col', { title: `${it.label}: ${fmtNumber(v)} ${unit}` },
      h('div.bars-track', {}, h('div.bars-bar', { class: it.current ? 'current' : '', style: { height: `${(v / top) * 100}%` } }, h('span.bars-val', {}, it.value === '' || it.value == null ? '–' : fmtNumber(v)))),
      h('div.bars-label', {}, it.label, it.sub && h('small', {}, it.sub))));
  }
  chart.append(cols);
  return chart;
}

function niceStep(x) {
  const p = 10 ** Math.floor(Math.log10(x || 1));
  for (const m of [1, 2, 2.5, 5, 10]) if (m * p >= x) return m * p;
  return 10 * p;
}

/** Card with a header. */
export const card = (title, { icon: ic, actions, class: cls } = {}, ...body) =>
  h('section.card', { class: cls }, (title || actions) && h('header.card-head', {}, h('h3', {}, ic && icon(ic), title), actions && h('div.card-actions', {}, actions)), h('div.card-body', {}, body));

export const badge = (text, kind = '') => h('span.badge', { class: kind }, text);

export const kv = (pairs) => h('dl.kv', {}, pairs.filter(Boolean).map(([k, v]) => [h('dt', {}, k), h('dd', {}, v ?? '–')]));

export function toggle(checked, onchange, { disabled = false, label } = {}) {
  const input = h('input', { type: 'checkbox', checked, disabled, onchange: () => onchange(input.checked) });
  return h('label.switch', { title: label }, input, h('span.slider'), label && h('span.switch-label', {}, label));
}

export const spinner = () => h('span.spinner', { 'aria-label': 'Loading' });

export const empty = (text, ic = 'info') => h('div.empty', {}, icon(ic, 28), h('p', {}, text));

import { h, card, icon, badge, download, timestamp, empty, spinner } from '../ui.js';
import { LOG_CODES } from '../registers.js';
import { PRIORITY } from '../protocol.js';
import { page, toolbar } from './common.js';

const SEVERITY = { 1: ['Info', 'ok'], 2: ['Attention', 'warn'], 3: ['Fault', 'error'] };

/** "<date> <time> <codeInfo> <code>   <msgnr> <text>" as parsed by the original tool. */
export function parseLogLine(line) {
  const i1 = line.indexOf(' ');
  const i2 = line.indexOf(' ', i1 + 1);
  if (i1 < 0 || i2 < 0) return null;
  const date = line.slice(0, i2);
  let rest = line.slice(i2 + 1);
  const i3 = rest.indexOf(' ');
  const codeInfo = rest.slice(0, i3);
  rest = rest.slice(i3 + 1);
  const i4 = rest.indexOf(' ');
  const code = rest.slice(0, i4);
  rest = rest.slice(i4 + 1);
  const lead = rest.length - rest.trimStart().length;
  const msgnr = rest.substr(lead, 3);
  const text = rest.slice(lead + 4).trim();
  const known = LOG_CODES[msgnr];
  return { date, codeInfo, code, msgnr, text: text || known?.[1] || '', severity: known?.[0] ?? 0, raw: line };
}

/** Slot indexes, newest entry first. */
export function logSlots(count, max) {
  const n = Math.min(count, max);
  const out = [];
  for (let k = 0; k < n; k++) {
    const abs = count - 1 - k;
    out.push(count <= max ? abs : abs % max);
  }
  return out;
}

export default {
  id: 'log',
  title: 'Event log',
  icon: 'log',
  render(app) {
    let sev = 0, query = '', loading = false;
    const tbody = h('tbody');
    const status = h('span.muted');
    const counts = h('span.log-counts');

    const entries = () => {
      const count = Number(app.get('047')), max = Number(app.get('060'));
      if (!count || !max) return [];
      return logSlots(count, max).map((slot, k) => {
        const raw = app.get('062', String(slot));
        return raw ? { n: count - k, slot, ...parseLogLine(raw) } : null;
      }).filter((e) => e && e.date);
    };

    const draw = () => {
      const all = entries();
      const shown = all.filter((e) => (!sev || e.severity === sev) && (!query || `${e.msgnr} ${e.text} ${e.date}`.toLowerCase().includes(query)));
      tbody.replaceChildren(...shown.map((e) => {
        const [label, kind] = SEVERITY[e.severity] ?? ['–', ''];
        return h('tr', { class: kind }, h('td.mono.muted', {}, e.n), h('td.mono', {}, e.date), h('td', {}, badge(label, kind)), h('td.mono', {}, e.msgnr), h('td', {}, e.text), h('td.mono.muted', { title: 'code info / code' }, `${e.codeInfo} / ${e.code}`));
      }));
      const by = (s) => all.filter((e) => e.severity === s).length;
      counts.replaceChildren(`${all.length} entries`, ' · ', badge(`${by(3)} faults`, 'error'), ' ', badge(`${by(2)} attention`, 'warn'));
    };

    const fetchLog = async (force = false) => {
      if (!app.isLive || loading) return;
      loading = true;
      status.replaceChildren(spinner(), ' Reading the event log…');
      const max = Number(await app.read('060', '', { priority: PRIORITY.HIGH }));
      const count = Number(await app.read('047', '', { priority: PRIORITY.HIGH }));
      const slots = logSlots(count || 0, max || 0);
      let done = 0;
      for (const slot of slots) {
        if (!app.isLive) break;
        if (force || !app.get('062', String(slot))) await app.read('062', String(slot));
        done++;
        if (done % 5 === 0 || done === slots.length) {
          status.replaceChildren(spinner(), ` Reading the event log… ${done} / ${slots.length}`);
          draw();
        }
      }
      loading = false;
      status.replaceChildren(slots.length ? `Read ${new Date().toLocaleTimeString()}` : 'The log is empty');
      draw();
    };

    const exportCsv = () => {
      const lines = ['number;date;severity;message number;message;code info;code', ...entries().map((e) => [e.n, e.date, SEVERITY[e.severity]?.[0] ?? '', e.msgnr, `"${e.text.replace(/"/g, '""')}"`, e.codeInfo, e.code].join(';'))];
      download(`eventlog-${(app.get('005') || 'wheel').replace(/[^\w-]+/g, '_')}-${timestamp()}.csv`, lines.join('\n'), 'text/csv');
    };

    const filterBtns = [[0, 'All'], [3, 'Faults'], [2, 'Attention'], [1, 'Info']].map(([s, label]) => {
      const b = h('button.seg', { class: s === sev ? 'active' : '', onclick: () => {
        sev = s;
        for (const x of filterBtns) x.classList.toggle('active', x === b);
        draw();
      } }, label);
      return b;
    });
    const search = h('input.input.search', { type: 'search', placeholder: 'Search', oninput: () => {
      query = search.value.trim().toLowerCase();
      draw();
    } });

    draw();
    if (app.isLive && !entries().length) fetchLog();
    else status.textContent = app.isLive ? '' : 'Showing the stored log';

    return page(
      toolbar(h('div.segmented', {}, filterBtns), search, h('span.spacer'), status,
        h('button.btn', { onclick: () => fetchLog(true), disabled: app.readonly }, icon('refresh'), 'Read again'),
        h('button.btn', { onclick: exportCsv }, icon('download'), 'Export CSV')),
      card('', {}, counts, h('div.table-wrap', {}, h('table.table.log', {}, h('thead', {}, h('tr', {}, ['#', 'Date and time', 'Severity', 'Code', 'Message', 'Info'].map((t) => h('th', {}, t)))), tbody)),
        !app.isLive && !entries().length && empty('No event log in this snapshot.')));
  },
};

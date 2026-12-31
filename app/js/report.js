// Printable service report built from the values that were read.

import { IDENTITY, BATTERY_STATE, cmdKey } from './registers.js';
import { escapeHtml as e } from './ui.js';
import { display, fmtDate, fmtDateTime } from './views/common.js';
import { parseLogLine, logSlots } from './views/log.js';

export function buildReport(app) {
  const p = app.product;
  const v = (id, sub = '') => app.values.get(cmdKey(id, sub));
  const row = (k, val) => `<tr><th>${e(k)}</th><td>${e(val ?? '–')}</td></tr>`;
  const table = (rows) => `<table>${rows.join('')}</table>`;

  const ident = IDENTITY.map((f) => row(f.label, f.kind === 'date' ? fmtDate(v(f.id, f.sub)) : v(f.id, f.sub)));
  ident.unshift(row('Product', `${p.name} (system type ${app.systemType})`));
  ident.push(row('Next periodic check', fmtDate(v('114'))), row('Wheel clock', fmtDateTime(v('002'))));

  const versions = p.versions.map((x) => row(x.label, [x.fw && v(x.fw.id, x.fw.sub), x.hw && v(x.hw.id, x.hw.sub)].filter(Boolean).join(' · ')));

  const battery = [
    row('State of charge', v('074') != null ? `${v('074')} %` : null),
    row('Status', BATTERY_STATE[Number(v('077'))] ?? v('077')),
    row('Full charge capacity', v('076') && `${v('076')} mAh`),
    row('Design capacity', v('079') && `${v('079')} mAh`),
    row('Charge cycles (lifetime)', v('078', 'T')),
  ];

  const settings = p.settings.map((s) => `<h3>${e(s.title)}</h3>` + s.groups.map((g) => {
    const items = g.items.filter((r) => app.visible(r) && v(r.id, r.sub) != null);
    return items.length ? `<h4>${e(g.title)}</h4>` + table(items.map((r) => row(r.label, display(r, v(r.id, r.sub))))) : '';
  }).join('')).join('');

  const counters = p.counters.map((g) => {
    const items = g.items.filter((r) => app.visible(r));
    return `<h4>${e(g.title)}</h4>` + table(items.map((r) => row(r.label, display(r, v(r.id, r.sub)))));
  }).join('');

  const usage = table(p.usage.map((r) => {
    const n = Number(v(r.id, r.sub)) / (r.mult || 1);
    return row(r.label, Number.isFinite(n) ? `${n.toFixed(1)} of ${r.max} ${r.unit ?? ''} (${((n / r.max) * 100).toFixed(1)} %)` : null);
  }));

  const count = Number(v('047')), max = Number(v('060'));
  const logRows = count && max ? logSlots(count, max).slice(0, 100).map((slot) => v('062', String(slot))).filter(Boolean).map(parseLogLine).filter(Boolean) : [];
  const log = logRows.length
    ? `<table class="log"><tr><th>Date</th><th>Code</th><th>Message</th></tr>${logRows.map((l) => `<tr class="s${l.severity}"><td>${e(l.date)}</td><td>${e(l.msgnr)}</td><td>${e(l.text)}</td></tr>`).join('')}</table>`
    : '<p>Not read.</p>';

  const now = new Date();
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>Service report ${e(v('005') ?? '')}</title>
<style>
body{font:13px/1.45 system-ui,sans-serif;color:#111;max-width:900px;margin:24px auto;padding:0 20px}
h1{font-size:22px;margin:0}h2{font-size:16px;margin:28px 0 8px;border-bottom:2px solid #0a84ff;padding-bottom:4px}
h3{font-size:14px;margin:16px 0 4px}h4{font-size:12px;margin:10px 0 4px;color:#555;text-transform:uppercase;letter-spacing:.04em}
table{border-collapse:collapse;width:100%;margin-bottom:6px}th,td{text-align:left;padding:3px 8px;border-bottom:1px solid #e3e3e3;vertical-align:top}
th{width:45%;font-weight:500;color:#444}.log th{width:auto}.s3 td{color:#b00020}.s2 td{color:#a35c00}
.meta{color:#666}.cols{display:grid;grid-template-columns:1fr 1fr;gap:24px}@media print{body{margin:0}.noprint{display:none}}
button{font:inherit;padding:6px 14px;border-radius:6px;border:1px solid #bbb;background:#f4f4f4;cursor:pointer}
</style></head><body>
<p class="noprint" style="text-align:right"><button onclick="print()">Print / save as PDF</button></p>
<h1>Service report: ${e(p.name)}</h1>
<p class="meta">Created ${e(now.toLocaleString())}${app.snapshotInfo?.stored ? ` from a snapshot taken ${e(new Date(app.snapshotInfo.time).toLocaleString())}` : ''} · PowerHack open service tool</p>
<div class="cols"><div><h2>System</h2>${table(ident)}</div><div><h2>Components</h2>${table(versions)}<h2>Battery</h2>${table(battery)}</div></div>
<h2>Usage</h2>${usage}
<h2>Counters</h2>${counters}
<h2>Settings</h2>${settings}
<h2>Event log (newest ${logRows.length})</h2>${log}
</body></html>`;
}

import { h, card, icon, toast, confirmDialog, modal, empty, badge } from '../ui.js';
import { snapshots } from '../store.js';
import { PRODUCTS, IDENTITY, cmdKey } from '../registers.js';
import { display, page, toolbar } from './common.js';

/** key -> { label, reg } for everything we know a name for. */
export function labelMap(systemType) {
  const m = new Map();
  const p = PRODUCTS[systemType];
  for (const f of IDENTITY) m.set(cmdKey(f.id, f.sub), { label: f.label });
  m.set('114?', { label: 'Next periodic check' });
  m.set('002?', { label: 'Wheel clock' });
  if (!p) return m;
  const add = (r, prefix = '') => m.set(cmdKey(r.id, r.sub), { label: prefix ? `${prefix}: ${r.label}` : r.label, reg: r });
  for (const s of p.settings) for (const g of s.groups) for (const r of g.items) add(r, g.title);
  for (const g of p.counters) for (const r of g.items) add(r, g.title);
  for (const g of p.live) for (const r of g.items) add(r, g.title);
  for (const v of p.versions) {
    if (v.fw) m.set(cmdKey(v.fw.id, v.fw.sub), { label: `${v.label} firmware` });
    if (v.hw) m.set(cmdKey(v.hw.id, v.hw.sub), { label: `${v.label} hardware` });
  }
  return m;
}

const VOLATILE = /^(002|07[1-5]|07[7]|22[7-9]|23[1-7]|019|062|047|097)\?/;

export function diffSnapshots(a, b) {
  const labels = labelMap(b.systemType);
  const keys = new Set([...Object.keys(a.values), ...Object.keys(b.values)]);
  const rows = [];
  for (const k of keys) {
    if (VOLATILE.test(k)) continue;
    const va = a.values[k], vb = b.values[k];
    if (va === vb) continue;
    const l = labels.get(k);
    rows.push({ key: k, label: l?.label ?? `AT+SP${k}`, a: l?.reg ? display(l.reg, va) : va ?? '–', b: l?.reg ? display(l.reg, vb) : vb ?? '–' });
  }
  return rows.sort((x, y) => x.label.localeCompare(y.label));
}

export default {
  id: 'history',
  title: 'History',
  icon: 'history',
  needsProduct: false,
  render(app) {
    const host = h('div.history', {}, h('p.muted', {}, 'Loading…'));
    const selected = new Set();
    const compareBtn = h('button.btn', { disabled: true, onclick: () => compare() }, icon('compare'), 'Compare selected');
    let list = [];

    const compare = async () => {
      const [a, b] = list.filter((s) => selected.has(s.id)).sort((x, y) => x.time - y.time);
      const rows = diffSnapshots(a, b);
      await modal({
        title: 'Differences',
        wide: true,
        body: [
          h('p.muted', {}, `${new Date(a.time).toLocaleString()} → ${new Date(b.time).toLocaleString()}. Live readings (clock, voltages, speed…) are left out.`),
          rows.length ? h('div.table-wrap', {}, h('table.table.diff', {}, h('thead', {}, h('tr', {}, h('th', {}, 'Value'), h('th', {}, 'Earlier'), h('th', {}, 'Later'))),
            h('tbody', {}, rows.map((r) => h('tr', {}, h('td', {}, r.label), h('td', {}, r.a), h('td.new', {}, r.b)))))) : empty('No differences.', 'check'),
        ],
        actions: [{ label: 'Close', kind: 'primary', value: true }],
      });
    };

    const draw = async () => {
      list = await snapshots.list();
      selected.clear();
      compareBtn.disabled = true;
      if (!list.length) {
        host.replaceChildren(empty('No snapshots yet. One is stored automatically every time you connect a wheel.', 'history'));
        return;
      }
      const byDevice = new Map();
      for (const s of list) {
        if (!byDevice.has(s.device)) byDevice.set(s.device, []);
        byDevice.get(s.device).push(s);
      }
      host.replaceChildren(...[...byDevice.values()].map((snaps) => {
        const s0 = snaps[0];
        return card(`${s0.productName || 'Wheel'} · ${s0.serviceId || 'no service ID'}`, { icon: 'wheel' },
          h('div.muted.small', {}, `Serial ${s0.serial || '–'} · ${snaps.length} snapshot${snaps.length > 1 ? 's' : ''}`),
          h('table.table.snapshots', {}, h('tbody', {}, snaps.map((s) => {
            const cb = h('input', { type: 'checkbox', onchange: () => {
              cb.checked ? selected.add(s.id) : selected.delete(s.id);
              compareBtn.disabled = selected.size !== 2;
            } });
            return h('tr', {},
              h('td', {}, cb),
              h('td', {}, new Date(s.time).toLocaleString()),
              h('td', {}, s.note ? badge(s.note) : ''),
              h('td.mono.muted', {}, s.values['000?MAIN'] ?? ''),
              h('td.right', {},
                h('button.btn.small', { onclick: () => app.openSnapshot(s) }, icon('eye', 16), 'Open'),
                h('button.icon-btn', { title: 'Export to file', onclick: () => app.exportSnapshot(s) }, icon('download', 16)),
                h('button.icon-btn', { title: 'Delete', onclick: async () => {
                  if (await confirmDialog('Delete snapshot?', `Snapshot from ${new Date(s.time).toLocaleString()} is removed from this browser.`, { ok: 'Delete', danger: true })) {
                    await snapshots.remove(s.id);
                    toast('Snapshot deleted');
                    draw();
                  }
                } }, icon('trash', 16))));
          }))));
      }));
    };
    draw().catch((e) => host.replaceChildren(h('div.callout.danger', {}, e.message)));
    const onChange = () => draw();
    app.addEventListener('snapshots', onChange);
    app.onLeave(() => app.removeEventListener('snapshots', onChange));

    return page(toolbar(h('span.muted', {}, 'Snapshots are stored only in this browser.'), h('span.spacer'), compareBtn,
      h('button.btn', { onclick: () => app.importSnapshot() }, icon('upload'), 'Import file…')), host);
  },
};

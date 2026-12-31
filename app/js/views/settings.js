import { h, icon, toast, modal, download, pickFile, timestamp, badge, empty, toggle } from '../ui.js';
import { toDisplay, toRaw, validate, cmdKey } from '../registers.js';
import { PRIORITY } from '../protocol.js';
import { display, fmtDateTime, fmtDate, page, toolbar } from './common.js';

const writable = (app, reg) => !reg.ro && !app.readonly;

export default {
  id: 'settings',
  title: 'Settings',
  icon: 'settings',
  render(app) {
    const p = app.product;
    const rows = new Map(); // key -> row state
    let filter = '';

    const saveBtn = h('button.btn.primary', { onclick: () => save(), disabled: true });
    const discardBtn = h('button.btn', { onclick: () => discard(), disabled: true }, icon('x'), 'Discard');
    const search = h('input.input.search', { type: 'search', placeholder: 'Filter settings', oninput: () => {
      filter = search.value.trim().toLowerCase();
      applyFilter();
    } });

    const updateButtons = () => {
      const changed = [...rows.values()].filter((r) => r.dirty);
      const invalid = changed.some((r) => r.error);
      saveBtn.disabled = !changed.length || invalid || app.readonly;
      saveBtn.replaceChildren(icon('save'), changed.length ? `Save ${changed.length} change${changed.length > 1 ? 's' : ''}` : 'Save');
      discardBtn.disabled = !changed.length;
    };

    function control(row) {
      const { reg } = row;
      const disabled = !writable(app, reg);
      if (reg.ro) return h('span.ro-value', {}, row.out);
      if (reg.kind === 'bool') {
        const t = toggle(false, (checked) => setValue(row, checked ? '1' : '0'), { disabled });
        row.setInput = (v) => (t.querySelector('input').checked = v === '1');
        return t;
      }
      const input = h('input.input', {
        type: reg.kind === 'date' ? 'date' : 'text',
        inputmode: reg.kind === 'number' ? 'decimal' : undefined,
        disabled,
        maxlength: reg.kind === 'text' ? 32 : undefined,
        oninput: () => setValue(row, input.value),
      });
      row.setInput = (v) => {
        if (document.activeElement !== input) input.value = v;
      };
      row.input = input;
      return h('div.input-unit', {}, input, reg.unit && h('span.unit', {}, reg.unit === 'K' ? 'K' : reg.unit));
    }

    function setValue(row, v) {
      row.value = v;
      row.dirty = v !== row.original;
      row.error = row.dirty ? validate(row.reg, v) : null;
      renderRow(row);
      updateButtons();
    }

    function renderRow(row) {
      row.el.classList.toggle('dirty', row.dirty);
      row.el.classList.toggle('invalid', !!row.error);
      row.status.replaceChildren(row.error ? badge(row.error, 'error') : row.failed ? badge('not accepted', 'error') : row.dirty ? badge('changed', 'warn') : row.verified ? badge('saved', 'ok') : '');
      row.setInput?.(row.value ?? '');
      if (row.reg.ro) row.out.replaceChildren(row.reg.kind === 'datetime' ? fmtDateTime(row.rawValue) : row.reg.kind === 'date' ? fmtDate(row.rawValue) : display(row.reg, row.rawValue));
    }

    function makeRow(reg) {
      const key = cmdKey(reg.id, reg.sub);
      // The same register can be listed twice; share one state.
      const row = { reg, key, original: '', value: '', dirty: false, error: null, out: h('span') };
      row.status = h('span.row-status');
      const range = reg.min != null && reg.max != null && reg.kind === 'number' ? `${reg.min} – ${reg.max}` : '';
      row.el = h('div.setting', { 'data-search': `${reg.label} ${reg.id}`.toLowerCase() },
        h('div.setting-label', {}, h('span', {}, reg.label), reg.hint && h('span.hint', { title: reg.hint }, icon('info', 14)), h('code.reg', { title: `AT+SP${reg.id}?${reg.sub}` }, reg.id)),
        h('div.setting-control', {}, control(row)),
        h('div.setting-range', {}, range),
        row.status);
      app.watch(reg.id, reg.sub, (raw) => {
        row.rawValue = raw;
        const v = toDisplay(reg, raw);
        if (!row.dirty) {
          row.original = v;
          row.value = v;
        } else row.original = v;
        renderRow(row);
      });
      if (!rows.has(key)) rows.set(key, row);
      else rows.get(key).twins = [...(rows.get(key).twins ?? []), row];
      return row.el;
    }

    const sections = p.settings.map((sec) => {
      const groups = sec.groups.map((g) => {
        const items = g.items.filter((r) => app.visible(r));
        if (!items.length) return null;
        return h('div.setting-group', {}, h('h4', {}, g.title), items.map(makeRow));
      }).filter(Boolean);
      if (!groups.length) return null;
      return h('section.card.settings-card', {}, h('header.card-head', {}, h('h3', {}, sec.title)), h('div.card-body', {}, groups));
    }).filter(Boolean);

    function applyFilter() {
      for (const el of host.querySelectorAll('.setting')) el.hidden = !!filter && !el.dataset.search.includes(filter);
      for (const g of host.querySelectorAll('.setting-group')) g.hidden = ![...g.querySelectorAll('.setting')].some((x) => !x.hidden);
      for (const c of host.querySelectorAll('.settings-card')) c.hidden = ![...c.querySelectorAll('.setting-group')].some((x) => !x.hidden);
    }

    function discard() {
      for (const row of rows.values()) {
        row.value = row.original;
        row.dirty = false;
        row.error = null;
        renderRow(row);
      }
      updateButtons();
    }

    async function save() {
      const changed = [...rows.values()].filter((r) => r.dirty && !r.error);
      if (!changed.length) return;
      const ok = await modal({
        title: 'Write settings to the wheel?',
        wide: true,
        body: [
          h('p', {}, 'These values will be written. Each one is read back afterwards to check that the wheel accepted it.'),
          h('table.table.diff', {}, h('thead', {}, h('tr', {}, h('th', {}, 'Setting'), h('th', {}, 'Current'), h('th', {}, 'New'))),
            h('tbody', {}, changed.map((r) => h('tr', {}, h('td', {}, r.reg.label, h('small.muted', {}, ` ${r.reg.id}${r.reg.sub ? `?${r.reg.sub}` : ''}`)), h('td', {}, r.original || '–'), h('td.new', {}, r.value, r.reg.unit ? ` ${r.reg.unit}` : ''))))),
          h('p.small.muted', {}, 'Settings change how the wheel drives. Test the result carefully before using it. If the wheel was provided by your health insurer, it may belong to them: ask them before changing it.'),
        ],
        actions: [{ label: 'Cancel', value: null }, { label: 'Write', kind: 'primary', value: true }],
      });
      if (!ok) return;
      saveBtn.disabled = true;
      let good = 0;
      for (const row of changed) {
        const raw = toRaw(row.reg, row.value);
        let accepted = false;
        try {
          accepted = await app.write(row.reg.id, row.reg.sub, raw);
        } catch (e) {
          console.warn(e);
        }
        const back = await app.read(row.reg.id, row.reg.sub, { priority: PRIORITY.HIGH });
        row.failed = !accepted || back !== raw;
        row.verified = !row.failed;
        row.dirty = row.failed;
        if (row.verified) {
          good++;
          row.original = row.value;
        }
        renderRow(row);
      }
      updateButtons();
      if (good === changed.length) toast(`${good} setting${good > 1 ? 's' : ''} written and verified`, 'success');
      else toast(`${changed.length - good} of ${changed.length} settings were not accepted by the wheel`, 'error', 7000);
    }

    async function reload() {
      for (const row of rows.values()) await app.read(row.reg.id, row.reg.sub, { priority: PRIORITY.HIGH });
      toast('Settings read again', 'success');
    }

    function backup() {
      const settings = {};
      for (const [key, row] of rows) if (!row.reg.ro && app.values.has(key)) settings[key] = app.values.get(key);
      for (const sec of p.settings) for (const g of sec.groups) for (const r of g.items) {
        const k = cmdKey(r.id, r.sub);
        if (!r.ro && app.values.has(k)) settings[k] = app.values.get(k);
      }
      const doc = { format: 'powerhack-settings', version: 1, time: new Date().toISOString(), systemType: app.systemType, product: p.name, serviceId: app.get('005') ?? '', serial: app.get('111') ?? '', settings };
      download(`settings-${(doc.serviceId || 'wheel').replace(/[^\w-]+/g, '_')}-${timestamp()}.json`, JSON.stringify(doc, null, 1));
    }

    async function restore() {
      const file = await pickFile('.json,application/json');
      if (!file) return;
      let doc;
      try {
        doc = JSON.parse(await file.text());
        if (doc.format !== 'powerhack-settings') throw new Error('This is not a settings backup file.');
      } catch (e) {
        toast(e.message, 'error');
        return;
      }
      if (Number(doc.systemType) !== app.systemType) {
        const go = await modal({ title: 'Different product', body: h('p', {}, `The backup was made on a ${doc.product} (type ${doc.systemType}), this wheel is a ${p.name}. Only settings that exist on both are loaded.`), actions: [{ label: 'Cancel', value: null }, { label: 'Load anyway', kind: 'primary', value: true }] });
        if (!go) return;
      }
      let n = 0, skipped = 0;
      for (const [key, raw] of Object.entries(doc.settings ?? {})) {
        const row = rows.get(key);
        if (!row || row.reg.ro) {
          skipped++;
          continue;
        }
        const v = toDisplay(row.reg, raw);
        if (v !== row.original) {
          setValue(row, v);
          n++;
        }
      }
      toast(n ? `${n} values loaded from the backup. Review them and press Save.` : 'The wheel already has all the values from the backup.', n ? 'info' : 'success', 6000);
      if (skipped) console.info(`${skipped} backup entries are not shown at the current access level or are read-only.`);
    }

    const host = page(
      toolbar(search, h('span.spacer'),
        h('button.btn', { onclick: reload, disabled: app.readonly }, icon('refresh'), 'Read again'),
        h('button.btn', { onclick: backup }, icon('download'), 'Backup'),
        h('button.btn', { onclick: restore, disabled: app.readonly }, icon('upload'), 'Restore'),
        discardBtn, saveBtn),
      app.readonly && h('div.callout', {}, icon('info'), 'Read only: connect to a wheel to change settings.'),
      sections.length ? h('div.settings', {}, sections) : empty('No settings at the selected access level.'));
    updateButtons();
    const guard = (e) => {
      if ([...rows.values()].some((r) => r.dirty)) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', guard);
    app.onLeave(() => window.removeEventListener('beforeunload', guard));
    return host;
  },
};

import { h, card, icon, toast, confirmDialog, typedConfirm, modal, kv } from '../ui.js';
import { IDENTITY, PRODUCTS } from '../registers.js';
import { PRIORITY } from '../protocol.js';
import { prefs } from '../store.js';
import { bound, fmtDateTime, wheelStamp, page } from './common.js';

export default {
  id: 'tools',
  title: 'Tools',
  icon: 'tools',
  render(app) {
    const ro = app.readonly;

    // ---------------------------------------------------------- identity
    const fields = IDENTITY.map((f) => {
      const input = h('input.input', { type: f.kind === 'date' ? 'date' : 'text', maxlength: f.max, disabled: ro });
      app.watch(f.id, f.sub, (v) => {
        if (document.activeElement !== input) input.value = v;
      });
      return { f, input };
    });
    const saveIdentity = async () => {
      const changes = fields.filter(({ f, input }) => input.value !== (app.get(f.id, f.sub) ?? ''));
      for (const { f, input } of changes) {
        const v = input.value.trim();
        if (f.kind === 'date' ? !/^\d{4}-\d{2}-\d{2}$/.test(v) : v.length < f.min || v.length > f.max) {
          toast(`${f.label}: ${f.kind === 'date' ? 'enter a valid date' : `${f.min} to ${f.max} characters`}`, 'error');
          input.focus();
          return;
        }
        if (v.includes('\r') || v.includes('\n')) return toast(`${f.label} must be one line`, 'error');
      }
      if (!changes.length) return toast('Nothing changed');
      let ok = 0;
      for (const { f, input } of changes) {
        if (await app.write(f.id, f.sub, input.value.trim())) ok++;
        await app.read(f.id, f.sub, { priority: PRIORITY.HIGH });
      }
      toast(ok === changes.length ? 'System identity saved' : `${changes.length - ok} field(s) were not accepted`, ok === changes.length ? 'success' : 'error');
      app.renderChrome();
    };
    const identity = card('System identity', { icon: 'wheel' },
      h('div.form.cols-2', {}, fields.map(({ f, input }) => h('label.field', {}, h('span', {}, f.label), input, f.max && h('small', {}, `up to ${f.max} characters`)))),
      h('div.actions', {}, h('button.btn.primary', { onclick: saveIdentity, disabled: ro }, icon('save'), 'Save identity')));

    // ---------------------------------------------------------- clock & periodic check
    const sync = async () => {
      if (await app.write('002', '', wheelStamp())) {
        await app.read('002', '', { priority: PRIORITY.HIGH });
        toast('Wheel clock set to the computer time', 'success');
      } else toast('The wheel refused the time', 'error');
    };
    if (app.isLive) app.poll(() => app.read('002', '', { priority: PRIORITY.LOW }), 1000);

    const next = h('input.input', { type: 'date', disabled: ro });
    app.watch('114', '', (v) => {
      if (document.activeElement !== next) next.value = v;
    });
    const plusYear = () => {
      const d = new Date();
      d.setMonth(d.getMonth() + 12);
      next.value = d.toISOString().slice(0, 10);
    };
    const saveNext = async () => {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(next.value)) return toast('Enter a valid date', 'error');
      const ok = await app.write('114', '', next.value);
      await app.read('114', '', { priority: PRIORITY.HIGH });
      toast(ok ? 'Next periodic check saved' : 'The wheel did not accept the date', ok ? 'success' : 'error');
    };
    const service = card('Clock and service', { icon: 'clock' },
      kv([['Wheel clock', bound(app, '002', '', fmtDateTime)]]),
      h('div.actions', {}, h('button.btn', { onclick: sync, disabled: ro }, icon('clock'), 'Set to computer time')),
      h('hr'),
      h('label.field', {}, h('span', {}, 'Next periodic check'), h('div.row', {}, next, h('button.btn.small', { onclick: plusYear, disabled: ro }, 'In 12 months'))),
      h('div.actions', {}, h('button.btn.primary', { onclick: saveNext, disabled: ro }, icon('save'), 'Save date')));

    // ---------------------------------------------------------- system type
    const typeSel = h('select.input', { disabled: ro }, Object.values(PRODUCTS).map((p) => h('option', { value: p.systemType, selected: p.systemType === app.systemType }, `${p.name} (${p.systemType})`)));
    const setType = async () => {
      const n = Number(typeSel.value);
      if (n === app.systemType) return toast('That is already the system type');
      const ok = await typedConfirm('Change the system type?', `The wheel is told it is a ${PRODUCTS[n].name}. Its settings change meaning and the wheel restarts. Only do this if you know the hardware matches.`, 'CHANGE');
      if (!ok) return;
      const r = await app.command(`AT+SP030=ID=${n}`);
      if (!r.ok) return toast('The wheel did not accept the new system type', 'error');
      await app.command('AT+SP007=RESET').catch(() => {});
      toast('System type changed, reconnecting…');
      app.reconnect(3500);
    };
    const sysType = prefs.level >= 4 && card('System type', { icon: 'chip' },
      h('p.muted', {}, 'Which WheelDrive variant the controller behaves as.'),
      h('div.row', {}, typeSel, h('button.btn.danger', { onclick: setType, disabled: ro }, 'Write')));

    // ---------------------------------------------------------- resets
    const resets = app.product.resets.filter((x) => x.level <= prefs.level);
    const doReset = async (x) => {
      const ok = x.level >= 3
        ? await typedConfirm(x.label, `${x.hint} The wheel restarts afterwards. This cannot be undone. Make a settings backup first.`, 'RESET')
        : await confirmDialog(x.label, `${x.hint} The wheel restarts afterwards.`, { ok: 'Reset', danger: true });
      if (!ok) return;
      await app.saveSnapshot(`Before ${x.label.toLowerCase()}`).catch(() => {});
      const r = await app.command(`AT+SP004=${x.sub}`);
      if (!r.ok) return toast('The wheel did not accept the reset', 'error');
      await app.command('AT+SP007=RESET').catch(() => {});
      toast(`${x.label} done, reconnecting…`, 'success');
      app.reconnect(3500);
    };
    const resetCard = resets.length > 0 && card('Reset', { icon: 'reset' },
      h('ul.reset-list', {}, resets.map((x) => h('li', {}, h('div', {}, h('strong', {}, x.label), h('p.muted', {}, x.hint)), h('button.btn.danger.small', { onclick: () => doReset(x), disabled: ro }, 'Reset')))),
      h('p.small.muted', {}, 'A snapshot of all values is stored in History before each reset.'));

    // ---------------------------------------------------------- snapshots
    const saveNow = async () => {
      const note = h('input.input', { placeholder: 'Optional note, e.g. “after service”' });
      const ok = await modal({ title: 'Save snapshot', body: h('label.field', {}, h('span', {}, 'Note'), note), actions: [{ label: 'Cancel', value: null }, { label: 'Save', kind: 'primary', value: true }] });
      if (!ok) return;
      await app.saveSnapshot(note.value);
      toast('Snapshot saved to History', 'success');
    };
    const snaps = card('Snapshots', { icon: 'history' },
      h('p.muted', {}, 'A snapshot holds every value read from the wheel. Use it to document a service visit or to compare later.'),
      h('div.actions', {}, h('button.btn', { onclick: saveNow, disabled: !app.values.size }, icon('save'), 'Save snapshot'),
        h('button.btn', { onclick: () => app.exportSnapshot(), disabled: !app.values.size }, icon('download'), 'Export to file'),
        h('button.btn', { onclick: () => app.report() }, icon('report'), 'Service report')));

    return page(h('div.grid.cols-2', {}, identity, h('div.stack', {}, service, snaps), sysType, resetCard));
  },
};

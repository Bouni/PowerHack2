import { h, card, icon, toast, confirmDialog, empty } from '../ui.js';
import { PRIORITY } from '../protocol.js';
import { boundReg, page, toolbar } from './common.js';

export default {
  id: 'counters',
  title: 'Counters',
  icon: 'counters',
  render(app) {
    const groups = app.product.counters.map((g) => ({ ...g, items: g.items.filter((r) => app.visible(r)) })).filter((g) => g.items.length);
    if (!groups.length) return page(empty('No counters at the selected access level.'));

    const reset = async (reg, group) => {
      const ok = await confirmDialog('Reset counter?', `“${group.title}: ${reg.label}” will be set to 0 on the wheel. This cannot be undone.`, { ok: 'Reset', danger: true });
      if (!ok) return;
      const done = await app.write(reg.id, reg.sub, '0');
      await app.read(reg.id, reg.sub, { priority: PRIORITY.HIGH });
      toast(done ? `${reg.label} reset` : 'The wheel did not accept the reset', done ? 'success' : 'error');
    };

    const refresh = async () => {
      for (const g of groups) for (const r of g.items) await app.read(r.id, r.sub, { priority: PRIORITY.HIGH });
      toast('Counters read again', 'success');
    };

    return page(
      toolbar(h('span.spacer'), h('button.btn', { onclick: refresh, disabled: app.readonly }, icon('refresh'), 'Read again')),
      h('div.grid.cols-3', {}, groups.map((g) => card(g.title, {},
        h('ul.counters', {}, g.items.map((r) => h('li', {},
          h('span.counter-label', {}, r.label),
          h('span.counter-value', {}, boundReg(app, r)),
          h('button.icon-btn', { title: 'Reset to 0', disabled: app.readonly, onclick: () => reset(r, g) }, icon('reset', 16)))))))));
  },
};

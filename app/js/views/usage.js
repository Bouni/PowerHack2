import { h, card, fmtNumber, icon } from '../ui.js';
import { toDisplay } from '../registers.js';
import { page } from './common.js';

export default {
  id: 'usage',
  title: 'Usage',
  icon: 'usage',
  render(app) {
    const items = app.product.usage.filter((r) => app.visible(r));
    return page(
      h('p.lead.muted', {}, 'How much of the expected service life has been used. Bars turn orange at the warning level and red at the service limit.'),
      card('Service life', { icon: 'usage' }, h('div.usage', {}, items.map((r) => {
        const bar = h('div.usage-bar');
        const txt = h('span.usage-text', {}, '–');
        const pctEl = h('span.usage-pct', {}, '');
        app.watch(r.id, r.sub, (raw) => {
          const v = Number(toDisplay(r, raw));
          if (!Number.isFinite(v)) return;
          const pct = (v / r.max) * 100;
          bar.style.width = `${Math.min(100, pct)}%`;
          bar.className = `usage-bar ${pct >= r.error ? 'error' : pct >= r.warn ? 'warn' : 'ok'}`;
          txt.textContent = `${fmtNumber(v, r.mult > 1 ? 1 : 0)} of ${fmtNumber(r.max)}${r.unit ? ` ${r.unit}` : ''}`;
          pctEl.textContent = `${pct.toFixed(1)} %`;
        });
        return h('div.usage-row', {},
          h('div.usage-head', {}, h('span.usage-label', {}, r.label), pctEl),
          h('div.usage-track', {}, bar, h('i.mark', { style: { left: `${r.warn}%` }, title: `Warning at ${r.warn} %` }), h('i.mark.err', { style: { left: `${r.error}%` }, title: `Service limit at ${r.error} %` })),
          txt);
      }))),
      h('p.muted.small', {}, icon('info', 14), ' Limits: warning at 65 %, service limit at 90 % of the maximum, as in the original tool.'));
  },
};

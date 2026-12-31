import { h, card, barChart, kv, fmtNumber } from '../ui.js';
import { page } from './common.js';

const MONTHS = Array.from({ length: 12 }, (_, i) => new Date(2000, i, 1).toLocaleString(undefined, { month: 'short' }));

export default {
  id: 'activity',
  title: 'Activity',
  icon: 'activity',
  render(app) {
    const now = new Date();
    return page(...app.product.activity.map((a) => {
      // Oldest month first, ending with the current month (like the original).
      const months = [];
      for (let k = 11; k >= 0; k--) {
        const d = new Date(now.getFullYear(), now.getMonth() - k, 1);
        months.push({ m: d.getMonth() + 1, label: MONTHS[d.getMonth()], sub: String(d.getFullYear()).slice(2), current: k === 0 });
      }
      const host = h('div.chart-host');
      const draw = () => host.replaceChildren(barChart(months.map((x) => ({ label: x.label, sub: `’${x.sub}`, value: app.get(a.id, `M${x.m}`) ?? '', current: x.current })), { unit: a.unit }));
      draw();
      for (let m = 1; m <= 12; m++) app.watch(a.id, `M${m}`, draw);
      const total = h('span.val', {}, '–');
      app.watch(a.id, 'T', (v) => (total.textContent = fmtNumber(v)));
      const sum = h('span.val', {}, '–');
      const updSum = () => {
        const s = months.reduce((acc, x) => acc + (Number(app.get(a.id, `M${x.m}`)) || 0), 0);
        sum.textContent = fmtNumber(s);
      };
      for (let m = 1; m <= 12; m++) app.watch(a.id, `M${m}`, updSum);
      return card(`${a.label} per month`, { icon: 'activity' }, host, kv([['Last 12 months', sum], ['Lifetime total', total]]));
    }));
  },
};

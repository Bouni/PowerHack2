import { h, card, kv, ring, badge, icon, toast, fmtNumber } from '../ui.js';
import { BATTERY_STATE, kelvinToC } from '../registers.js';
import { PRIORITY } from '../protocol.js';
import { bound, fmtDate, fmtDateTime, parseDate, wheelTime, wheelStamp, page, grid } from './common.js';

function checkBadge(raw) {
  const d = parseDate(raw);
  if (!d) return raw || '–';
  const days = Math.round((d - new Date()) / 86_400_000);
  const kind = days < 0 ? 'error' : days < 31 ? 'warn' : 'ok';
  const text = days < 0 ? `${-days} days overdue` : days === 0 ? 'today' : `in ${days} days`;
  return h('span', {}, d.toLocaleDateString(), ' ', badge(text, kind));
}

export default {
  id: 'overview',
  title: 'Overview',
  icon: 'overview',
  render(app) {
    const p = app.product;

    // ---- identity
    const identity = card('System', { icon: 'wheel', actions: app.isLive && h('button.btn.small.ghost', { onclick: () => app.navigate('tools') }, 'Edit') },
      h('div.identity', {},
        h('div.identity-main', {}, h('div.product', {}, p.name), h('div.sub', {}, 'System type ', bound(app, '030'))),
        kv([
          ['Service ID', bound(app, '005')],
          ['Product type', bound(app, '110')],
          ['Serial number', bound(app, '111')],
          ['Production date', bound(app, '115', '', fmtDate)],
          ['Facility', bound(app, '009', 'FACILITY')],
          ['Location', bound(app, '009', 'LOCATION')],
          ['Next periodic check', bound(app, '114', '', checkBadge)],
        ])));

    // ---- clock
    const pcClock = h('span.val', {}, new Date().toLocaleString());
    const offset = h('span.val', {}, '–');
    const updateOffset = (raw) => {
      const d = wheelTime(raw);
      if (!d) return;
      const s = Math.round((d - new Date()) / 1000);
      offset.replaceChildren(Math.abs(s) <= 5 ? badge('in sync', 'ok') : badge(`${s > 0 ? '+' : ''}${s} s`, Math.abs(s) > 120 ? 'error' : 'warn'));
    };
    app.watch('002', '', updateOffset);
    const tick = setInterval(() => pcClock.replaceChildren(new Date().toLocaleString()), 1000);
    app.onLeave(() => clearInterval(tick));
    const sync = async () => {
      if (await app.write('002', '', wheelStamp())) {
        toast('Wheel clock set to the computer time', 'success');
        await app.read('002', '', { priority: PRIORITY.HIGH });
      } else toast('The wheel refused the time', 'error');
    };
    const clock = card('Clock', { icon: 'clock', actions: app.isLive && h('button.btn.small', { onclick: sync }, 'Sync now') },
      kv([['Wheel', bound(app, '002', '', fmtDateTime)], ['Computer', pcClock], ['Difference', offset]]));

    // ---- battery
    const soc = ring('charge');
    app.watch('074', '', (v) => soc.set(v));
    const battery = card('Battery', { icon: 'battery' },
      h('div.battery', {}, soc,
        kv([
          ['Status', bound(app, '077', '', (v) => BATTERY_STATE[Number(v)] ?? v)],
          ['Voltage', bound(app, '072', '', (v) => `${fmtNumber(v / 1000, 2)} V`)],
          ['Temperature', bound(app, '071', '', (v) => `${kelvinToC(v / 10)} °C`)],
          ['Full charge capacity', bound(app, '076', '', (v) => `${fmtNumber(v)} mAh`)],
          ['Design capacity', bound(app, '079', '', (v) => `${fmtNumber(v)} mAh`)],
          ['Charge cycles', bound(app, '078', 'T')],
        ])));

    // ---- components
    const comps = card('Components', { icon: 'chip', actions: app.isLive && h('button.btn.small.ghost', { onclick: () => app.navigate('firmware') }, 'Firmware update') },
      h('table.table', {}, h('thead', {}, h('tr', {}, h('th', {}, 'Component'), h('th', {}, 'Firmware'), h('th', {}, 'Hardware'))),
        h('tbody', {}, p.versions.map((v) => h('tr', {}, h('td', {}, v.label), h('td.mono', {}, v.fw ? bound(app, v.fw.id, v.fw.sub) : '–'), h('td.mono', {}, v.hw ? bound(app, v.hw.id, v.hw.sub) : '–'))))));

    // ---- health
    const health = card('Health', { icon: 'check' },
      h('ul.health', {}, p.health.map((item) => {
        const li = h('li', {}, h('span.status-dot'), h('span.health-label', {}, item.label), h('span.health-msg', {}, '–'));
        app.watch(item.id, item.sub, (raw) => {
          const m = item.match.find((x) => raw.toLowerCase().includes(x.text));
          li.className = m ? m.status : 'ok';
          li.querySelector('.health-msg').textContent = m ? m.message : raw ? raw : 'OK';
        });
        return li;
      })));

    // ---- highlights
    const stat = (label, el, ic) => h('div.stat', {}, icon(ic, 22), h('div', {}, h('div.stat-value', {}, el), h('div.stat-label', {}, label)));
    const stats = h('div.stats', {},
      stat('Total distance', bound(app, '225', '', (v) => `${fmtNumber(v / 1000, 1)} km`), 'wheel'),
      stat('Rim pushes', h('span', {}, bound(app, '238', '', (v) => fmtNumber(v)), ' / ', bound(app, '239', '', (v) => fmtNumber(v))), 'activity'),
      stat('Highest speed', bound(app, '224', '', (v) => `${fmtNumber(v / 10, 1)} km/h`), 'live'),
      stat('Unexpected power-offs', bound(app, '226', '', (v) => fmtNumber(v)), 'alert'));

    if (app.isLive) {
      app.poll(() => app.read('002', '', { priority: PRIORITY.LOW }), 1000);
      app.poll(() => app.readMany([['074'], ['077'], ['072'], ['071'], ['019', '1']], { priority: PRIORITY.LOW }), 5000);
    }

    return page(stats, grid('cols-2', identity, h('div.stack', {}, battery, clock)), grid('cols-2', comps, health));
  },
};

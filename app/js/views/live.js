import { h, card, gauge, sparkline, icon, download, timestamp, fmtNumber, empty } from '../ui.js';
import { PRIORITY } from '../protocol.js';
import { toDisplay, kelvinToC } from '../registers.js';
import { display, page, toolbar } from './common.js';

export default {
  id: 'live',
  title: 'Live values',
  icon: 'live',
  render(app) {
    const p = app.product;
    const groups = p.live.map((g) => ({ ...g, items: g.items.filter((r) => app.visible(r)) })).filter((g) => g.items.length);
    const regs = groups.flatMap((g) => g.items);
    if (!regs.length) return page(empty('No live values at the selected access level.'));

    let running = app.isLive;
    let recording = null;
    const interval = Math.max(250, regs.length * 30);

    // Speed gauge
    const limit = Number(toDisplay({ kind: 'number', mult: 1 }, app.get('218'))) || 10;
    const g = gauge({ min: 0, max: Math.max(6, limit), unit: 'km/h', label: 'Current speed' });
    const speedReg = regs.find((r) => r.id === '235');
    if (speedReg) app.watch('235', '', (raw) => g.set(toDisplay(speedReg, raw)));
    const modeEl = h('span.val', {}, '–');
    app.watch('237', '', (v) => modeEl.replaceChildren(v || '–'));
    const handle = h('span.badge', {}, '–');
    app.watch('228', '', (v) => {
      handle.textContent = v === '1' ? 'Handle detected' : v === '0' ? 'No handle' : v;
      handle.className = `badge ${v === '1' ? 'ok' : 'warn'}`;
    });
    const hero = h('section.card.live-hero', {}, h('div.gauge-wrap', {}, g),
      h('div.live-side', {}, h('div.big-label', {}, 'Speed mode'), h('div.big-value', {}, modeEl), h('div', {}, handle),
        h('p.muted', {}, `Updated every ${interval} ms while this page is open.`)));

    // Tiles
    const tiles = groups.map((grp) =>
      card(grp.title, {}, h('div.tiles', {}, grp.items.filter((r) => r.id !== '235').map((r) => {
        const value = h('div.tile-value', {}, '–');
        const sp = r.chart ? sparkline() : null;
        app.watch(r.id, r.sub, (raw) => {
          value.textContent = r.unit === 'K' ? `${kelvinToC(toDisplay(r, raw))} °C` : display(r, raw);
          if (sp) sp.push(toDisplay(r, raw));
        });
        return h('div.metric', {}, h('div.metric-label', {}, r.label), value, sp);
      }))));

    // Controls
    const playBtn = h('button.btn', { onclick: () => setRunning(!running), disabled: !app.isLive });
    const recBtn = h('button.btn', { onclick: () => toggleRecording(), disabled: !app.isLive });
    const setRunning = (v) => {
      running = v;
      playBtn.replaceChildren(icon(v ? 'pause' : 'play'), v ? 'Pause' : 'Resume');
    };
    const toggleRecording = () => {
      if (recording) {
        const head = ['time', ...regs.map((r) => `${r.label}${r.unit ? ` [${r.unit}]` : ''}`)];
        const lines = [head.join(';'), ...recording.map((row) => row.join(';'))];
        download(`live-${timestamp()}.csv`, lines.join('\n'), 'text/csv');
        recording = null;
      } else recording = [];
      recBtn.replaceChildren(icon(recording ? 'save' : 'download'), recording ? 'Stop and save CSV' : 'Record to CSV');
      recBtn.classList.toggle('danger', !!recording);
    };
    setRunning(running);
    recording = null;
    recBtn.replaceChildren(icon('download'), 'Record to CSV');

    if (app.isLive) {
      const list = [...new Map(regs.map((r) => [`${r.id}?${r.sub}`, [r.id, r.sub]])).values()];
      if (!list.some(([id]) => id === '235')) list.push(['235', '']);
      app.poll(async () => {
        if (!running) return;
        const vals = await app.readMany(list, { priority: PRIORITY.LOW });
        if (recording) recording.push([new Date().toISOString(), ...regs.map((r) => toDisplay(r, vals[list.findIndex(([id, s]) => id === r.id && s === r.sub)] ?? ''))]);
      }, interval);
    }

    return page(toolbar(playBtn, recBtn, h('span.muted', {}, app.isLive ? '' : 'Not connected: showing the last values read.')), hero, h('div.grid.cols-3', {}, tiles));
  },
};

export const _fmt = fmtNumber;

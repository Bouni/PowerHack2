import { h, icon, toggle, download, timestamp } from '../ui.js';
import { page, toolbar } from './common.js';

const visible = (s) => s.replace(/\r/g, '␍').replace(/\n/g, '␊\n').replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, (c) => `<${c.charCodeAt(0).toString(16).padStart(2, '0')}>`);

/** "235" -> AT+SP235?, "9?FACILITY" -> AT+SP009?FACILITY, "215=30" -> AT+SP215=30 */
export function expand(input) {
  const t = input.trim();
  if (/^AT/i.test(t)) return t.replace(/^at/, 'AT');
  if (/^\d+$/.test(t)) return `AT+SP${t.padStart(3, '0')}?`;
  const m = /^(\d+)([?=].*)$/.exec(t);
  if (m) return `AT+SP${m[1].padStart(3, '0')}${m[2]}`;
  return null;
}

let history = [];
let showAll = false;

export default {
  id: 'terminal',
  title: 'Terminal',
  icon: 'terminal',
  needsProduct: false,
  liveOnly: false,
  render(app) {
    const out = h('pre.console', { tabindex: 0 });
    const lines = [];
    const add = (cls, text) => {
      const el = h('span', { class: cls }, text);
      out.append(el);
      lines.push(`[${cls}] ${text}`);
      if (out.childNodes.length > 1500) out.firstChild.remove();
      out.scrollTop = out.scrollHeight;
    };
    let mine = false;
    const onTraffic = (e) => {
      if (!showAll && !mine) return;
      add(e.detail.dir, visible(e.detail.text));
    };
    app.addEventListener('traffic', onTraffic);
    app.onLeave(() => app.removeEventListener('traffic', onTraffic));
    if (showAll) for (const t of app.traffic.slice(-200)) add(t.dir, visible(t.text));

    let hpos = history.length;
    const input = h('input.input.mono', { placeholder: app.isLive ? 'AT+SP030?   or just 30, 215=30, 9?FACILITY' : 'Connect to a wheel to send commands', disabled: !app.isLive, autocomplete: 'off', spellcheck: false,
      onkeydown: async (e) => {
        if (e.key === 'ArrowUp' && hpos > 0) {
          input.value = history[--hpos];
          e.preventDefault();
        } else if (e.key === 'ArrowDown') {
          hpos = Math.min(history.length, hpos + 1);
          input.value = history[hpos] ?? '';
          e.preventDefault();
        } else if (e.key === 'Enter') {
          const text = input.value;
          const cmd = expand(text);
          if (!cmd) {
            add('err', `Not a command: ${text}\n`);
            return;
          }
          if (history[history.length - 1] !== text) history.push(text);
          hpos = history.length;
          input.value = '';
          add('cmd', `\n› ${cmd}\n`);
          mine = true;
          try {
            const r = await app.command(cmd);
            add(r.ok ? 'ok' : 'err', `${r.ok ? 'OK' : 'ERROR'}${r.value ? `  value: ${r.value}` : ''}\n`);
          } catch (err) {
            add('err', `${err.message}\n`);
          } finally {
            mine = false;
          }
        }
      } });

    const quick = ['030', '000?MAIN', '000?UI', '085', '005', '111', '002', '047', '060'].map((c) =>
      h('button.chip', { disabled: !app.isLive, onclick: () => {
        input.value = c;
        input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
      } }, c));

    setTimeout(() => input.focus(), 50);
    return page(
      toolbar(toggle(showAll, (v) => (showAll = v), { label: 'Show all traffic (including background polling)' }), h('span.spacer'),
        h('button.btn', { onclick: () => out.replaceChildren() }, icon('trash'), 'Clear'),
        h('button.btn', { onclick: () => download(`terminal-${timestamp()}.txt`, lines.join('')) }, icon('download'), 'Save')),
      h('div.terminal', {}, out, h('div.terminal-input', {}, h('span.prompt', {}, '›'), input), h('div.chips', {}, quick)),
      h('p.muted.small', {}, icon('info', 14), ' Commands go to the wheel unchanged. Writing unknown registers can change the wheel in ways this tool does not know about.'));
  },
};

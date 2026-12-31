import { PtClient, PRIORITY, webSerialSupported, requestPort, describePort, USB_FILTERS } from './protocol.js';
import { PRODUCTS, IDENTITY, cmdKey, LEVELS } from './registers.js';
import { SimPort } from './sim.js';
import { snapshots, makeSnapshot, prefs, savePrefs, parseSnapshot } from './store.js';
import { h, clear, icon, toast, modal, confirmDialog, typedConfirm, pickFile, download, timestamp, spinner } from './ui.js';
import { buildReport } from './report.js';

import overview from './views/overview.js';
import live from './views/live.js';
import settings from './views/settings.js';
import counters from './views/counters.js';
import usage from './views/usage.js';
import activity from './views/activity.js';
import log from './views/log.js';
import terminal from './views/terminal.js';
import firmware from './views/firmware.js';
import tools from './views/tools.js';
import historyView from './views/history.js';

const VIEWS = [overview, live, settings, counters, usage, activity, log, terminal, firmware, tools, historyView];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

class App extends EventTarget {
  constructor() {
    super();
    this.mode = 'idle'; // idle | connecting | live | snapshot
    this.client = null;
    this.port = null;
    this.systemType = null;
    this.product = null;
    this.values = new Map(); // "id?sub" -> raw string
    this.watchers = new Map();
    this.snapshotInfo = null; // set when viewing a stored snapshot or after losing the connection
    this.view = null;
    this.viewCleanups = [];
    this.collecting = null;
    this.traffic = [];
  }

  // ------------------------------------------------------------ values

  get(id, sub = '') {
    return this.values.get(cmdKey(id, sub));
  }

  set(key, raw) {
    if (raw == null) return;
    const old = this.values.get(key);
    this.values.set(key, raw);
    if (old !== raw) {
      for (const fn of this.watchers.get(key) ?? []) fn(raw);
      if (key === '005?') this.renderChrome();
    }
  }

  /** Call fn(raw) now (if known) and whenever the value changes. Removed on view change. */
  watch(id, sub, fn) {
    const key = cmdKey(id, sub);
    let set = this.watchers.get(key);
    if (!set) this.watchers.set(key, (set = new Set()));
    set.add(fn);
    const cur = this.values.get(key);
    if (cur !== undefined) fn(cur);
    this.onLeave(() => set.delete(fn));
  }

  get isLive() {
    return this.mode === 'live' && this.client?.connected;
  }

  get readonly() {
    return !this.isLive;
  }

  async read(id, sub = '', { priority = PRIORITY.NORMAL } = {}) {
    if (!this.isLive) return this.get(id, sub) ?? null;
    try {
      const v = await this.client.read(id, sub, { priority });
      if (v != null) this.set(cmdKey(id, sub), v);
      return v;
    } catch (err) {
      if (priority !== PRIORITY.LOW) console.warn(err);
      return null;
    }
  }

  async readMany(list, opts) {
    const out = [];
    for (const [id, sub] of list) out.push(this.read(id, sub, opts));
    return Promise.all(out);
  }

  async write(id, sub, raw) {
    if (!this.isLive) throw new Error('Not connected to a wheel');
    const ok = await this.client.write(id, sub ?? '', raw);
    if (ok) this.set(cmdKey(id, sub), String(raw));
    return ok;
  }

  async command(text) {
    if (!this.isLive) throw new Error('Not connected to a wheel');
    return this.client.command(text);
  }

  visible(reg) {
    return (reg.level ?? 1) <= prefs.level && (!reg.adv || prefs.advanced);
  }

  // ------------------------------------------------------------ connection

  async connectSerial() {
    if (!webSerialSupported()) {
      toast('This browser has no Web Serial support. Use a current Chrome, Edge or Firefox on a desktop computer.', 'error', 8000);
      return;
    }
    let port;
    try {
      port = await requestPort({ any: prefs.anyPort });
    } catch {
      return; // user cancelled the chooser
    }
    await this.connect(port);
  }

  async connectSimulator(systemType = 200) {
    await this.connect(new SimPort(systemType));
  }

  async connect(port, { quiet = false } = {}) {
    await this.disconnect({ quiet: true });
    this.port = port;
    this.setMode('connecting');
    this.client = new PtClient(port, { timeout: port.simulated ? 400 : prefs.timeout });
    this.client.addEventListener('traffic', (e) => this.onTraffic(e.detail));
    this.client.addEventListener('log', (e) => console.info(e.detail.text));
    this.client.addEventListener('disconnect', () => this.onLost());
    try {
      await this.client.connect();
    } catch (err) {
      this.client = null;
      this.setMode(quiet ? 'connecting' : 'idle');
      if (!quiet) {
        toast(err.message, 'error', 8000);
        this.renderView();
      }
      return false;
    }
    this.values = new Map();
    this.snapshotInfo = null;
    const st = await this.client.read('030').catch(() => null);
    this.set('030?', st ?? '');
    this.systemType = Number(st);
    this.product = PRODUCTS[this.systemType] ?? null;
    this.setMode('live');
    if (!this.product) {
      toast(`System type ${st ?? 'unknown'} is not a WheelDrive (200, 201 or 202). Only the terminal is available.`, 'error', 10000);
      this.navigate('terminal');
      return true;
    }
    toast(`Connected to ${this.product.name} on ${describePort(port)}`, 'success');
    this.navigate(this.view && this.view.id !== 'history' ? this.view.id : 'overview');
    this.collect();
    return true;
  }

  async disconnect({ quiet = false } = {}) {
    if (!this.client) return;
    const c = this.client;
    this.client = null;
    await c.disconnect().catch(() => {});
    if (!quiet) {
      this.snapshotInfo = this.values.size ? { time: Date.now(), lost: false, offline: true } : null;
      this.setMode(this.values.size ? 'snapshot' : 'idle');
      this.renderView();
    }
  }

  onLost() {
    if (!this.client) return;
    this.client = null;
    toast('Connection to the wheel lost. Showing the last values read.', 'error', 6000);
    this.snapshotInfo = { time: Date.now(), lost: true };
    this.setMode(this.values.size ? 'snapshot' : 'idle');
    this.renderView();
  }

  /** Reconnect to the same port, e.g. after a reset. */
  async reconnect(delay = 3500) {
    const port = this.port;
    await this.disconnect({ quiet: true });
    this.setMode('connecting');
    await sleep(delay);
    for (let i = 0; i < 6; i++) {
      if (await this.connect(port, { quiet: i < 5 })) return true;
      await sleep(1500);
    }
    return false;
  }

  /** Close the AT session but keep the port for the bootloader. */
  async releaseForFlash() {
    const c = this.client;
    this.client = null;
    this.setMode('flashing');
    await c?.release();
  }

  async autoConnect() {
    if (!prefs.autoConnect || !webSerialSupported()) return;
    const ports = await navigator.serial.getPorts();
    const match = ports.find((p) => {
      const i = p.getInfo();
      return USB_FILTERS.some((f) => f.usbVendorId === i.usbVendorId && f.usbProductId === i.usbProductId);
    });
    if (match && this.mode === 'idle') await this.connect(match);
  }

  onTraffic(t) {
    this.traffic.push({ ...t, time: Date.now() });
    if (this.traffic.length > 2000) this.traffic.splice(0, 500);
    this.dispatchEvent(new CustomEvent('traffic', { detail: t }));
  }

  // ------------------------------------------------------------ collection

  /** Read everything once (like the original's start-up read-out) and keep a snapshot. */
  async collect() {
    if (this.collecting) return this.collecting;
    const p = this.product;
    const list = [];
    const add = (id, sub = '') => list.push([id, sub]);
    for (const f of IDENTITY) add(f.id, f.sub);
    add('114'); add('002'); add('077');
    for (const v of p.versions) for (const k of ['fw', 'hw']) if (v[k]) add(v[k].id, v[k].sub);
    for (const s of p.settings) for (const g of s.groups) for (const r of g.items) add(r.id, r.sub);
    for (const g of p.counters) for (const r of g.items) add(r.id, r.sub);
    for (const r of p.usage) add(r.id, r.sub);
    for (const a of p.activity) {
      for (let m = 1; m <= 12; m++) add(a.id, `M${m}`);
      add(a.id, 'T');
      add(a.id);
    }
    for (const hItem of p.health) add(hItem.id, hItem.sub);
    for (const g of p.live) for (const r of g.items) add(r.id, r.sub);
    add('047'); add('060');
    const seen = new Set();
    const unique = list.filter(([id, sub]) => !seen.has(`${id}?${sub}`) && seen.add(`${id}?${sub}`));

    this.collecting = (async () => {
      let done = 0;
      this.dispatchEvent(new CustomEvent('progress', { detail: 0 }));
      for (const [id, sub] of unique) {
        if (!this.isLive) return;
        await this.read(id, sub);
        done++;
        if (done % 4 === 0) this.dispatchEvent(new CustomEvent('progress', { detail: done / unique.length }));
      }
      this.dispatchEvent(new CustomEvent('progress', { detail: 1 }));
      if (!this.port?.simulated) await this.saveSnapshot('Automatic, on connect').catch((e) => console.warn(e));
    })();
    try {
      await this.collecting;
    } finally {
      this.collecting = null;
    }
  }

  async saveSnapshot(note = '') {
    const snap = makeSnapshot({ values: this.values, systemType: this.systemType, productName: this.product?.name ?? '', note });
    await snapshots.add(snap);
    this.dispatchEvent(new Event('snapshots'));
    return snap;
  }

  async openSnapshot(snap) {
    await this.disconnect({ quiet: true });
    this.values = new Map(Object.entries(snap.values));
    this.systemType = Number(snap.systemType);
    this.product = PRODUCTS[this.systemType] ?? null;
    this.snapshotInfo = { time: snap.time, note: snap.note, stored: true };
    this.setMode('snapshot');
    this.navigate('overview');
  }

  async importSnapshot() {
    const file = await pickFile('.json,application/json');
    if (!file) return;
    try {
      const snap = parseSnapshot(await file.text());
      await snapshots.add(snap);
      this.dispatchEvent(new Event('snapshots'));
      toast('Snapshot imported', 'success');
      await this.openSnapshot(snap);
    } catch (err) {
      toast(err.message, 'error');
    }
  }

  exportSnapshot(snap = makeSnapshot({ values: this.values, systemType: this.systemType, productName: this.product?.name ?? '' })) {
    const name = `${(snap.serviceId || 'wheel').replace(/[^\w-]+/g, '_')}-${timestamp()}.json`;
    download(name, JSON.stringify(snap, null, 1));
  }

  report() {
    const html = buildReport(this);
    const w = window.open('', '_blank');
    if (w) {
      w.document.write(html);
      w.document.close();
    } else {
      download(`report-${timestamp()}.html`, html, 'text/html');
    }
  }

  // ------------------------------------------------------------ views & shell

  setMode(mode) {
    this.mode = mode;
    document.body.dataset.mode = mode;
    this.renderChrome();
    this.dispatchEvent(new Event('state'));
  }

  onLeave(fn) {
    this.viewCleanups.push(fn);
  }

  /** Run fn every ms while the current view stays open and the wheel is connected. */
  poll(fn, ms) {
    let stop = false;
    this.onLeave(() => (stop = true));
    (async () => {
      while (!stop && this.isLive) {
        const t = performance.now();
        try {
          await fn();
        } catch (e) {
          console.warn(e);
        }
        await sleep(Math.max(20, ms - (performance.now() - t)));
      }
    })();
  }

  navigate(id) {
    const v = VIEWS.find((x) => x.id === id) ?? VIEWS[0];
    this.view = v;
    if (location.hash !== `#${v.id}`) history.replaceState(null, '', `#${v.id}`);
    this.renderView();
  }

  leaveView() {
    for (const fn of this.viewCleanups.splice(0)) {
      try {
        fn();
      } catch (e) {
        console.warn(e);
      }
    }
  }

  renderView() {
    this.leaveView();
    const host = clear(document.getElementById('view'));
    this.renderChrome();
    if (this.mode === 'idle' || this.mode === 'connecting') {
      if (this.view?.id === 'history' && this.mode === 'idle') {
        host.append(this.view.render(this));
      } else {
        host.append(this.welcome());
      }
      return;
    }
    if (!this.product && this.view.needsProduct !== false) {
      this.view = terminal;
    }
    if (this.snapshotInfo) host.append(this.snapshotBanner());
    try {
      host.append(this.view.render(this));
    } catch (err) {
      console.error(err);
      host.append(h('div.callout.danger', {}, icon('alert'), `This page failed to render: ${err.message}`));
    }
    host.scrollTop = 0;
  }

  snapshotBanner() {
    const s = this.snapshotInfo;
    const when = new Date(s.time).toLocaleString();
    const text = s.stored ? `Viewing a stored snapshot from ${when}${s.note ? ` (${s.note})` : ''}. Read only.` : s.lost ? `Connection lost at ${when}. Showing the last values read.` : `Disconnected. Showing the values read until ${when}.`;
    return h('div.banner', {}, icon(s.stored ? 'history' : 'unplug'), h('span', {}, text),
      this.port && !s.stored && h('button.btn.small', { onclick: () => this.connect(this.port) }, 'Reconnect'),
      h('button.btn.small.ghost', { onclick: () => { this.values = new Map(); this.snapshotInfo = null; this.setMode('idle'); this.renderView(); } }, 'Close'));
  }

  welcome() {
    const supported = webSerialSupported();
    const simSel = h('select.input', {}, Object.values(PRODUCTS).map((p) => h('option', { value: p.systemType }, p.name)));
    return h('div.welcome', {},
      h('div.hero', {},
        h('div.hero-art', {}, icon('wheel', 120)),
        h('h1', {}, 'Connect your wheel'),
        h('p.lead', {}, 'Plug the wheel into this computer with its USB service cable, switch it on and press Connect. Your browser will ask which serial port to use.'),
        this.mode === 'connecting'
          ? h('div.connecting', {}, spinner(), 'Connecting…')
          : h('div.hero-actions', {},
            h('button.btn.primary.big', { onclick: () => this.connectSerial(), disabled: !supported }, icon('plug'), 'Connect'),
            h('div.sim', {}, simSel, h('button.btn.big', { onclick: () => this.connectSimulator(Number(simSel.value)) }, icon('play'), 'Try the simulator'))),
        !supported && h('div.callout.warn', {}, icon('alert'), h('div', {}, h('strong', {}, 'Web Serial is not available in this browser. '), 'Use a current desktop Chrome, Edge, Opera or Firefox (version 151 or newer). The page must be opened over HTTPS or from localhost. The simulator works everywhere.')),
      ),
      h('div.welcome-grid', {},
        h('div.tile', {}, icon('history', 22), h('h3', {}, 'Earlier read-outs'), h('p', {}, 'Every connection stores a snapshot in this browser. Open one to look at it offline.'), h('button.btn.small', { onclick: () => this.navigate('history') }, 'Open history')),
        h('div.tile', {}, icon('upload', 22), h('h3', {}, 'Snapshot file'), h('p', {}, 'Open a snapshot that was exported on another computer.'), h('button.btn.small', { onclick: () => this.importSnapshot() }, 'Open file…')),
        h('div.tile', {}, icon('info', 22), h('h3', {}, 'About'), h('p', {}, 'An independent, non-commercial open-source tool for WheelDrive wheels, under the MIT licence. Not affiliated with or endorsed by the manufacturer. Changing settings is at your own risk. If your wheel was provided by your health insurer, ask them before changing it.'), h('a.btn.small', { href: 'https://github.com/Bouni/PowerHack2', target: '_blank', rel: 'noopener' }, 'Source code')),
      ));
  }

  renderChrome() {
    const nav = document.getElementById('nav');
    if (!nav) return;
    clear(nav);
    const connected = this.mode === 'live' || this.mode === 'snapshot';
    for (const v of VIEWS) {
      const disabled = this.mode === 'flashing' || (!connected && v.id !== 'history') || (!this.product && connected && v.needsProduct !== false) || (v.liveOnly && !this.isLive);
      nav.append(h('button.nav-item', { class: this.view?.id === v.id ? 'active' : '', disabled, onclick: () => this.navigate(v.id) }, icon(v.icon), h('span', {}, v.title)));
    }
    // top bar
    const title = document.getElementById('title');
    title.textContent = this.mode === 'idle' && this.view?.id !== 'history' ? 'Welcome' : this.view?.title ?? '';
    const dev = clear(document.getElementById('device'));
    if (connected && this.product) {
      dev.append(h('span.device-name', {}, this.product.name), h('span.device-id', {}, this.get('005') ?? ''));
    }
    const conn = clear(document.getElementById('conn'));
    const pill = h('span.pill', { class: this.mode }, h('span.dot'), {
      idle: 'Not connected', connecting: 'Connecting…', flashing: 'Updating firmware', live: this.port?.simulated ? 'Simulator' : 'Connected', snapshot: this.snapshotInfo?.stored ? 'Snapshot' : 'Offline',
    }[this.mode]);
    conn.append(pill);
    if (this.mode === 'live') {
      conn.append(h('button.btn.small', { onclick: () => this.disconnect() }, icon('unplug', 16), 'Disconnect'));
    } else if (this.mode !== 'connecting' && this.mode !== 'flashing') {
      conn.append(h('button.btn.small.primary', { onclick: () => this.connectSerial() }, icon('plug', 16), 'Connect'));
    }
    const report = document.getElementById('report');
    report.disabled = !connected || !this.product;
    // prefs
    document.getElementById('level').value = String(prefs.level);
    document.getElementById('advanced').checked = prefs.advanced;
  }

  init() {
    const levelSel = document.getElementById('level');
    for (const l of LEVELS) levelSel.append(h('option', { value: l.level }, `${l.label}`));
    levelSel.addEventListener('change', () => {
      savePrefs({ level: Number(levelSel.value) });
      this.renderView();
    });
    document.getElementById('advanced').addEventListener('change', (e) => {
      savePrefs({ advanced: e.target.checked });
      this.renderView();
    });
    document.getElementById('theme').addEventListener('click', () => {
      savePrefs({ theme: prefs.theme === 'dark' ? 'light' : 'dark' });
      this.applyTheme();
    });
    document.getElementById('report').addEventListener('click', () => this.report());
    document.getElementById('prefs').addEventListener('click', () => this.prefsDialog());
    this.applyTheme();

    const progress = document.getElementById('progress');
    this.addEventListener('progress', (e) => {
      progress.style.width = `${Math.round(e.detail * 100)}%`;
      progress.classList.toggle('done', e.detail >= 1);
    });

    if (webSerialSupported()) {
      navigator.serial.addEventListener('connect', () => this.autoConnect());
    }
    window.addEventListener('hashchange', () => {
      const id = location.hash.slice(1);
      if (id && id !== this.view?.id) this.navigate(id);
    });
    const start = location.hash.slice(1);
    this.view = VIEWS.find((v) => v.id === start) ?? overview;
    this.setMode('idle');
    this.renderView();
    const demo = new URLSearchParams(location.search).get('demo');
    if (demo) this.connectSimulator(Number(demo) || 200);
    else this.autoConnect().catch(() => {});
  }

  applyTheme() {
    document.documentElement.dataset.theme = prefs.theme;
    const btn = clear(document.getElementById('theme'));
    btn.append(icon(prefs.theme === 'dark' ? 'sun' : 'moon'));
    btn.title = prefs.theme === 'dark' ? 'Light theme' : 'Dark theme';
  }

  async prefsDialog() {
    const timeout = h('input.input', { type: 'number', min: 100, max: 5000, step: 50, value: prefs.timeout });
    const auto = h('input', { type: 'checkbox', checked: prefs.autoConnect });
    const any = h('input', { type: 'checkbox', checked: prefs.anyPort });
    const flash = h('input', { type: 'checkbox', checked: prefs.flashing });
    const ok = await modal({
      title: 'Preferences',
      body: h('div.form', {},
        h('label.check', {}, auto, h('span', {}, 'Connect automatically when a known wheel is plugged in')),
        h('label.check', {}, any, h('span', {}, 'Show all serial ports in the port chooser (not only Microchip and FTDI)')),
        h('label.check', {}, flash, h('span', {}, 'Allow experimental firmware updates (never tested on a real wheel)')),
        h('label.field', {}, h('span', {}, 'Reply timeout (ms)'), timeout, h('small', {}, 'The original tool waits 200 ms. Raise it if commands time out.'))),
      actions: [{ label: 'Cancel', value: null }, { label: 'Save', kind: 'primary', value: true }],
    });
    if (!ok) return;
    if (flash.checked && !prefs.flashing && !(await typedConfirm('Switch on firmware updates',
      'Firmware updates have only been tested against the simulator. An interrupted or wrong update can leave the controller unusable, and you may lose the manufacturer\'s warranty. You do this at your own risk.',
      'ENABLE'))) flash.checked = false;
    savePrefs({ autoConnect: auto.checked, anyPort: any.checked, flashing: flash.checked, timeout: Math.max(100, Number(timeout.value) || 400) });
    if (this.view?.id === 'firmware') this.renderView();
    if (this.client) this.client.timeout = prefs.timeout;
    toast('Preferences saved', 'success');
  }
}

export const app = new App();
window.app = app; // handy for debugging in the console
app.init();
export { confirmDialog };

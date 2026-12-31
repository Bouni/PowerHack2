import { h, card, icon, toast, pickFile, typedConfirm, badge, kv, fmtNumber, modal } from '../ui.js';
import { PRODUCTS } from '../registers.js';
import { prefs, savePrefs } from '../store.js';
import { verifyHex, selectSection, hexRecords, imageCrc, Bootloader } from '../bootloader.js';
import { requestPort, USB_FILTERS, webSerialSupported } from '../protocol.js';
import { bound, page } from './common.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function analyse(text) {
  const sections = [...text.matchAll(/#start\s+(\S+)/g)].map((m) => m[1]);
  const ok = verifyHex(text);
  let info = null, error = null;
  try {
    const recs = hexRecords(selectSection(text, sections[0] ?? ''));
    info = { records: recs.length, ...imageCrc(recs, 'dsPIC33') };
  } catch (e) {
    error = e.message;
  }
  return { ok, sections, info, error };
}

/** Find the port the wheel shows up on after it restarted into the bootloader. */
async function findPort(old) {
  if (old?.simulated || !webSerialSupported()) return old;
  const ports = await navigator.serial.getPorts();
  if (ports.includes(old)) return old;
  const info = old?.getInfo?.() ?? {};
  return ports.find((p) => {
    const i = p.getInfo();
    return i.usbVendorId === info.usbVendorId && i.usbProductId === info.usbProductId;
  }) ?? ports.find((p) => USB_FILTERS.some((f) => f.usbVendorId === p.getInfo().usbVendorId)) ?? null;
}

/*
 * Where WheelDrive controller firmware comes from: the manufacturer's update server, which the
 * original tool reads too. The server only speaks plain HTTP without CORS, so a page served over
 * HTTPS cannot read it. The deploy workflow fetches the version lists (scripts/fetch-firmware.mjs)
 * and publishes them next to the app as firmware.json. Without that file (self-hosted, offline),
 * the state last checked by hand is shown.
 */
const SERVER = 'http://powertalk.indes.eu/firmware/wd/main/';
const TEST_SERVER = 'http://powertalktest.indes.eu/firmware/wd/main/';
const KNOWN = (version, base, types) => types.map((systemType) => ({
  systemType, version, filename: 'Wheeldrive_4500.hex', url: base + 'Wheeldrive_4500.hex', notes: '', warning: false,
}));
const FALLBACK = {
  fetched: '2026-12-31T10:00:00Z',
  fallback: true,
  servers: [
    { id: 'release', label: 'Release server', list: SERVER + 'firmware_versions.xml', entries: KNOWN('4.500', SERVER, [200, 202]) },
    { id: 'test', label: 'Test server', list: TEST_SERVER + 'firmware_versions.xml', entries: KNOWN('4.500 test', TEST_SERVER, [200, 201, 202]) },
  ],
};

let published = null;
/** The published version lists, loaded once per page visit. */
export function loadPublished() {
  published ??= fetch('firmware.json', { cache: 'no-cache' })
    .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
    .then((d) => (Array.isArray(d?.servers) ? d : Promise.reject(new Error('bad data'))))
    .catch(() => FALLBACK);
  return published;
}

const entryFor = (data, server, type) => data.servers.find((s) => s.id === server)?.entries.find((e) => e.systemType === type);
// The original tool compares the wheel's reply with the listed version as plain text.
const same = (a, b) => String(a ?? '').trim().toLowerCase() === String(b ?? '').trim().toLowerCase();
const day = (iso) => new Date(iso).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
const external = (href, text) => h('a', { href, target: '_blank', rel: 'noopener noreferrer' }, text);
const productName = (type) => PRODUCTS[type]?.name ?? `System type ${type}`;

/** Compares the installed controller firmware with the latest published release. */
function releaseBadge(app, v) {
  const slot = h('span', {}, badge('updatable', 'ok'));
  let installed, release;
  const update = () => {
    if (!release || installed === undefined) return;
    slot.replaceChildren(same(installed, release.version) ? badge('latest release', 'ok') : badge(`${release.version} available`, 'warn'));
  };
  app.watch(v.fw.id, v.fw.sub, (raw) => {
    installed = raw;
    update();
  });
  loadPublished().then((data) => {
    release = entryFor(data, 'release', app.product.systemType);
    update();
  });
  return slot;
}

function downloadCallout(app) {
  const p = app.product;
  const text = h('div', {}, h('strong', {}, 'Where to get the file. '), h('span.muted', {}, 'Loading the published versions…'));
  loadPublished().then((data) => {
    const rel = entryFor(data, 'release', p.systemType);
    const test = entryFor(data, 'test', p.systemType);
    const when = data.fallback ? `last checked ${day(data.fetched)}` : `as of ${day(data.fetched)}`;
    text.replaceChildren(
      h('strong', {}, 'Where to get the file. '),
      'The manufacturer publishes WheelDrive controller firmware on its update server; the original tool downloads it from there. ',
      rel ? h('span', {}, `Latest release for the ${p.name} (${when}): version ${rel.version}, `, external(rel.url, rel.filename), '. ')
        : test ? h('span', {}, `For the ${p.name} only a test build is published (${when}): version ${test.version}, `, external(test.url, test.filename), '. ')
          : h('span', {}, `No firmware is published for the ${p.name} (${when}). `),
      'See ', h('a', { href: '#', onclick: (e) => {
        e.preventDefault();
        showVersionList(app, data);
      } }, 'all published versions'), '. ',
      h('span.muted', {}, 'The server only offers plain HTTP, so your browser may ask you to confirm the download. Save the file, then choose it below.'));
  });
  return h('div.callout', {}, icon('download'), text);
}

/** Shows the manufacturer's version lists. */
export function showVersionList(app, data) {
  const type = app.product?.systemType;
  const installed = app.get('000', 'MAIN');
  const server = (s) => h('section.fw-server', {},
    h('div.fw-server-head', {}, h('h3', {}, s.label), external(s.list, 'Original list')),
    s.error ? h('div.callout.warn', {}, icon('alert'), h('div', {}, `Could not be read when the list was fetched: ${s.error}`))
      : s.entries.length === 0 ? h('p.muted', {}, 'No firmware listed.')
        : h('div.table-wrap', {}, h('table.table.fw-list', {},
          h('thead', {}, h('tr', {}, h('th', {}, 'Product'), h('th', {}, 'Version'), h('th', {}, 'File'), h('th', {}, 'Notes'))),
          h('tbody', {}, s.entries.map((e) => h('tr', { class: e.systemType === type ? 'current' : '' },
            h('td', {}, h('div', {}, productName(e.systemType)), h('div.small.muted', {}, `System type ${e.systemType}`),
              e.systemType === type && badge('this wheel', 'ok')),
            h('td', {}, h('div.mono', {}, e.version),
              e.systemType === type && installed !== undefined && (same(installed, e.version) ? badge('installed', 'ok') : h('div.small.muted', {}, `installed: ${installed}`))),
            h('td', {}, e.url ? external(e.url, e.filename) : e.filename || '–'),
            h('td.notes', {}, e.warning && badge('read carefully', 'warn'), e.notes ? h('div', {}, e.notes) : h('span.muted', {}, data.fallback ? '–' : 'No notes'))))))));
  return modal({
    title: 'Published WheelDrive firmware',
    wide: true,
    body: h('div.fw-servers', {},
      h('p.muted', {}, data.fallback
        ? `The current lists could not be loaded, so this shows the state last checked by hand on ${day(data.fetched)}. Open the original lists for the latest information.`
        : `Fetched from the manufacturer's update server on ${new Date(data.fetched).toLocaleString()}. The hosted app refreshes this once a day.`),
      data.servers.map(server),
      h('p.small.muted', {}, 'The test server holds pre-release builds. Only use them if you know why.')),
    actions: [{ label: 'Close', value: true }],
  });
}

export default {
  id: 'firmware',
  title: 'Firmware',
  icon: 'firmware',
  render(app) {
    const p = app.product;
    const target = p.versions.find((v) => v.boot);
    let hex = null, fileName = '';

    const fileInfo = h('div.file-info', {}, h('p.muted', {}, 'No file selected.'));
    const steps = h('ol.steps');
    const bar = h('div.progress-bar', {}, h('div'));
    const statusLine = h('div.status-line', {}, '');
    const logBox = h('pre.console.small');
    const startBtn = h('button.btn.danger.big', { disabled: true, onclick: () => start() }, icon('firmware'), 'Update firmware');
    const choose = h('button.btn', { onclick: () => selectFile() }, icon('upload'), 'Choose .hex file…');

    const logLine = (t) => {
      logBox.append(`${new Date().toLocaleTimeString()}  ${t}\n`);
      logBox.scrollTop = logBox.scrollHeight;
    };
    const setProgress = (pct) => (bar.firstChild.style.width = `${pct}%`);
    const STEP_NAMES = ['Back up the current state', 'Switch the wheel to its bootloader', 'Wait for the bootloader', 'Erase, program and verify', 'Reconnect'];
    const setStep = (i, state = 'active') => {
      steps.replaceChildren(...STEP_NAMES.map((n, k) => h('li', { class: k < i ? 'done' : k === i ? state : '' }, n)));
    };

    async function selectFile() {
      const f = await pickFile('.hex,.HEX,text/plain');
      if (!f) return;
      const text = await f.text();
      const a = analyse(text);
      hex = a.ok && !a.error ? text : null;
      fileName = f.name;
      fileInfo.replaceChildren(
        kv([
          ['File', `${f.name} (${fmtNumber(f.size)} bytes)`],
          ['Checksums', a.ok ? badge('all records valid', 'ok') : badge('damaged file', 'error')],
          ['Images in file', a.sections.length ? a.sections.join(', ') : 'one (no sections)'],
          a.info && ['Records', fmtNumber(a.info.records)],
          a.info && ['Application range', `0x${a.info.start.toString(16)} – 0x${(a.info.start + a.info.size).toString(16)}`],
          a.info && ['Image CRC', `0x${a.info.crc.toString(16).padStart(4, '0')}`],
          a.error && ['Problem', badge(a.error, 'error')],
        ]));
      startBtn.disabled = !hex || !app.isLive;
    }

    async function flash(port, { ftdi = false } = {}) {
      setStep(3);
      const bl = new Bootloader(port, hex, { type: target?.bootType ?? 'dsPIC33', ftdi });
      bl.addEventListener('status', (e) => {
        statusLine.textContent = e.detail;
        logLine(e.detail);
      });
      bl.addEventListener('progress', (e) => setProgress(e.detail));
      // The bootloader needs a moment to come up; retry opening like the original.
      let lastErr;
      for (let i = 0; i < 20; i++) {
        try {
          return await bl.run();
        } catch (e) {
          lastErr = e;
          if (!/open|not present|lost|NetworkError|InvalidState/i.test(e.message)) throw e;
          await sleep(500);
        }
      }
      throw lastErr;
    }

    async function start() {
      if (!hex || !app.isLive) return;
      const soc = Number(app.get('074'));
      const ok = await typedConfirm('Update the controller firmware?',
        h('div', {}, h('p', {}, `The controller firmware of this ${p.name} is replaced with ${fileName}.`),
          h('ul', {}, h('li', {}, 'This is experimental. The update procedure was reverse engineered and has only been tested against the simulator.'),
            h('li', {}, 'An interrupted or wrong update can leave the wheel unusable until it is repaired.'),
            h('li', {}, 'Do not unplug the cable, close this tab or let the computer sleep until the update is finished.'),
            Number.isFinite(soc) && soc < 50 && h('li', {}, h('strong', {}, `The battery is at ${soc} %. Charge it first.`)))), 'FLASH');
      if (!ok) return;
      startBtn.disabled = choose.disabled = true;
      logBox.replaceChildren();
      app.flashing = true;
      try {
        setStep(0);
        await app.saveSnapshot(`Before firmware update to ${fileName}`);
        logLine('Snapshot of all values saved to History.');

        setStep(1);
        const portBefore = app.port;
        const r = await app.command(`AT+SP${target.boot.id}=${target.boot.sub}`);
        if (!r.ok) throw new Error('The wheel refused to switch to its bootloader.');
        logLine('The wheel is restarting into the bootloader.');
        await app.releaseForFlash();

        setStep(2);
        for (let i = 0; i <= 30; i++) {
          setProgress((i / 30) * 100);
          await sleep(100);
        }
        let port = await findPort(portBefore);
        if (!port) {
          logLine('The bootloader port was not found automatically.');
          statusLine.replaceChildren('Select the wheel’s serial port again: ', h('button.btn.small.primary', { onclick: async () => {
            try {
              port = await requestPort();
              statusLine.textContent = '';
              finish(port);
            } catch {
              /* cancelled */
            }
          } }, 'Select port'));
          return;
        }
        await finish(port);
      } catch (e) {
        fail(e);
      }
    }

    async function finish(port) {
      try {
        const ftdi = port.getInfo?.().usbVendorId === 0x0403;
        if (ftdi) logLine('FTDI cable: switch the wheel off and on if the bootloader does not answer.');
        const res = await flash(port, { ftdi });
        logLine(`Done. Bootloader ${res.bootloader}${res.device ? `, ${res.device}` : ''}, ${res.records} records, CRC 0x${res.crc.toString(16)} verified.`);
        setStep(4);
        statusLine.textContent = 'Waiting for the wheel to restart…';
        app.flashing = false;
        app.port = port;
        if (await app.reconnect(3000)) toast('Firmware updated and the wheel is connected again', 'success', 8000);
        else toast('Firmware updated. Reconnect the wheel manually.', 'success', 8000);
      } catch (e) {
        fail(e);
      }
    }

    function fail(e) {
      app.flashing = false;
      setStep(Math.max(0, [...steps.children].findIndex((li) => li.classList.contains('active'))), 'failed');
      statusLine.textContent = e.message;
      logLine(`FAILED: ${e.message}`);
      toast(`Firmware update failed: ${e.message}`, 'error', 10000);
      choose.disabled = false;
      startBtn.disabled = !hex || !app.isLive;
      app.setMode(app.isLive ? 'live' : 'idle');
    }

    async function recover() {
      if (!hex) {
        toast('Choose the .hex file first', 'error');
        return;
      }
      const ok = await typedConfirm('Flash a wheel that is stuck in its bootloader?', 'Use this only if a previous update was interrupted and the wheel no longer starts normally. Select its serial port in the next step.', 'FLASH');
      if (!ok) return;
      let port;
      try {
        port = await requestPort({ any: true });
      } catch {
        return;
      }
      await app.disconnect({ quiet: true });
      app.flashing = true;
      logBox.replaceChildren();
      await finish(port);
    }

    setStep(-1);
    return page(
      h('div.grid.cols-2', {},
        card('Installed versions', { icon: 'chip' },
          h('table.table', {}, h('tbody', {}, p.versions.map((v) => h('tr', {}, h('td', {}, v.label), h('td.mono', {}, v.fw ? bound(app, v.fw.id, v.fw.sub) : '–'), h('td.right', {}, v.boot ? releaseBadge(app, v) : '')))))),
        card('Before you start', { icon: 'alert' },
          h('ul.checklist', {},
            h('li', {}, 'Charge the battery (above 50 %).'),
            h('li', {}, 'The wheel must stand still, with nobody in the chair.'),
            h('li', {}, 'Use a firmware file that is meant for this exact product.'),
            h('li', {}, 'If the wheel was provided by your health insurer, it may belong to them: ask them before changing it.'),
            h('li', {}, 'A snapshot of all values is stored automatically before the update.')))),
      card('Controller firmware update', { icon: 'firmware', class: 'firmware' },
        h('div.callout.danger', {}, icon('alert'), h('div', {}, h('strong', {}, 'Experimental. '), 'The update protocol was reverse engineered from the original tool and has not been tested on a real wheel yet. A failed update can make the wheel unusable.')),
        downloadCallout(app),
        prefs.flashing
          ? [h('div.fw-row', {}, choose, startBtn),
            fileInfo,
            h('div.fw-progress', {}, steps, bar, statusLine),
            logBox,
            h('p.small.muted', {}, 'Wheel stuck in the bootloader after an interrupted update? ', h('a', { href: '#', onclick: (e) => {
              e.preventDefault();
              recover();
            } }, 'Recover it here'), '. ', h('a', { href: '#', onclick: (e) => {
              e.preventDefault();
              savePrefs({ flashing: false });
              app.renderView();
            } }, 'Switch firmware updates off'), '.')]
          : h('div.fw-off', {},
            h('h4', {}, 'Firmware updates are switched off'),
            h('p.muted', {}, 'Updating is the only feature that can make the wheel unusable, and it has never been run on a real wheel. It stays off until you switch it on. You can still read the installed versions and see what the manufacturer publishes.'),
            h('button.btn.danger', { type: 'button', onclick: async () => {
              const ok = await typedConfirm('Switch on firmware updates',
                'Firmware updates have only been tested against the simulator. An interrupted or wrong update can leave the controller unusable, and you may lose the manufacturer\'s warranty. You do this at your own risk.',
                'ENABLE');
              if (!ok) return;
              savePrefs({ flashing: true });
              app.renderView();
            } }, icon('unlock'), 'Switch on firmware updates…'))));
  },
};

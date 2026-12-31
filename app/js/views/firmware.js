import { h, card, icon, toast, pickFile, typedConfirm, badge, kv, fmtNumber } from '../ui.js';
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

/**
 * Where the manufacturer publishes WheelDrive controller firmware. The original tool reads the
 * version list and downloads the file from here. Last checked 2026-12-31. The server only
 * speaks plain HTTP without CORS, so the browser cannot fetch it for us: the user downloads it.
 */
export const FIRMWARE_SOURCE = {
  checked: '2026-12-31',
  folder: 'http://powertalk.indes.eu/firmware/wd/main/',
  list: 'http://powertalk.indes.eu/firmware/wd/main/firmware_versions.xml',
  testList: 'http://powertalktest.indes.eu/firmware/wd/main/firmware_versions.xml',
  version: '4.500',
  file: 'Wheeldrive_4500.hex',
  systemTypes: [200, 202], // 201 (OEM) is only listed on the test server
};

/** Compares the installed controller firmware with the latest published release. */
function releaseBadge(app, v) {
  const slot = h('span', {}, badge('updatable', 'ok'));
  if (!FIRMWARE_SOURCE.systemTypes.includes(app.product.systemType)) return slot;
  app.watch(v.fw.id, v.fw.sub, (raw) => {
    const installed = String(raw).trim().split(/\s+/)[0];
    slot.replaceChildren(installed.toLowerCase() === FIRMWARE_SOURCE.version
      ? badge('latest release', 'ok')
      : badge(`${FIRMWARE_SOURCE.version} available`, 'warn'));
  });
  return slot;
}

function downloadCallout(p) {
  const listed = FIRMWARE_SOURCE.systemTypes.includes(p.systemType);
  const link = (href, text) => h('a', { href, target: '_blank', rel: 'noopener noreferrer' }, text);
  return h('div.callout', {}, icon('download'), h('div', {},
    h('strong', {}, 'Where to get the file. '),
    'The manufacturer publishes WheelDrive controller firmware on its update server; the original tool downloads it from there. ',
    listed
      ? h('span', {}, `Latest release when last checked (${FIRMWARE_SOURCE.checked}): version ${FIRMWARE_SOURCE.version}, `, link(FIRMWARE_SOURCE.folder + FIRMWARE_SOURCE.file, FIRMWARE_SOURCE.file), '. ')
      : h('span', {}, `For the ${p.name} the server only lists a test build (`, link(FIRMWARE_SOURCE.testList, 'test version list'), '). '),
    'Check the ', link(FIRMWARE_SOURCE.list, 'current version list'), ' for newer files. ',
    h('span.muted', {}, 'The server only offers plain HTTP, so your browser may ask you to confirm the download. Save the file, then choose it below.')));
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
            h('li', {}, 'A snapshot of all values is stored automatically before the update.')))),
      card('Controller firmware update', { icon: 'firmware', class: 'firmware' },
        h('div.callout.danger', {}, icon('alert'), h('div', {}, h('strong', {}, 'Experimental. '), 'The update protocol was reverse engineered from the original tool and has not been tested on a real wheel yet. A failed update can make the wheel unusable.')),
        downloadCallout(p),
        h('div.fw-row', {}, choose, startBtn),
        fileInfo,
        h('div.fw-progress', {}, steps, bar, statusLine),
        logBox,
        h('p.small.muted', {}, 'Wheel stuck in the bootloader after an interrupted update? ', h('a', { href: '#', onclick: (e) => {
          e.preventDefault();
          recover();
        } }, 'Recover it here'), '.')));
  },
};

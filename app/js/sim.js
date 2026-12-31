// A simulated WheelDrive wheel behind a fake Web Serial port.
// It follows the protocol as documented in PROTOCOL.md, so the whole app
// (including firmware updates) can be tried without hardware.

import { PASSWORD, decodeBytes, encodeText } from './protocol.js';
import { Deframer, frame, imageCrc, CMD } from './bootloader.js';
import { PRODUCTS } from './registers.js';

const pad = (n) => String(n).padStart(2, '0');
const stamp = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;

const LOG_SAMPLE = [
  ['042', 'CONNECTED TO POWERTALK'], ['036', 'LEVEL 1'], ['038', 'LEVEL 2'], ['040', 'LEVEL 3'],
  ['009', 'CHARGER CONNECTED'], ['058', 'CHARGING'], ['020', 'CHARGER DISCONNECTED'], ['052', 'WHEELDRIVE STOPPED'],
  ['010', 'RELEASE HANDLE OPEN'], ['016', 'LOW POWER /> 50C'], ['067', 'INPUT ON BOTH RIMS'], ['019', 'ABRUPT SHUTDOWN'],
  ['061', 'DRIVE RIM BLOCKED'],
];

class SimWheel {
  constructor(systemType = 200) {
    this.systemType = systemType;
    this.mode = 'app';
    this.loggedIn = false;
    this.line = '';
    this.t0 = Date.now();
    this.clockOffset = -37_000; // the wheel's clock runs a little behind
    this.reset();
    this.makeLog();
  }

  reset(scope = 'all') {
    const keep = this.regs;
    this.regs = new Map();
    const set = (id, v, sub = '') => this.regs.set(`${id}?${sub}`, String(v));
    // Identity
    set('030', this.systemType);
    set('005', 'WD-2041-0193');
    set('110', PRODUCTS[this.systemType]?.name ?? 'WheelDrive');
    set('111', 'SN24A0193');
    set('115', '2024-03-18');
    set('114', '2026-03-18');
    set('009', 'Sunrise Care Home', 'FACILITY');
    set('009', 'Room 12', 'LOCATION');
    set('001', '2024-01-22 10:14:03');
    set('298', 'M-77812-0193');
    set('112', '04D8-000A-7F31C0D2');
    set('000', '1.08.02 WHEELDRIVE', 'MAIN');
    set('008', 'PCA0290 rev C', 'MAIN');
    set('000', '1.03.00 UI', 'UI');
    set('008', 'PCA0310 rev A', 'UI');
    set('085', '1.02.04');
    // Battery
    for (const [id, v] of Object.entries({ '084': 'PCA032 BMS', '083': 'CellTec', '082': 'BMS-55120', '081': '2023-11-02', '079': 6800, '080': 25200, '076': 6450, '086': 28800, '087': 21000, '088': 20000, '098': 22000, '089': 34000, '090': 30000, '091': 3500, '092': 22000, '099': 1800, '093': 3280, '094': 3180, '096': 412, '050': 3, '097': '2,0,0,5,0,0,0,0,0,0' }))
      set(id, v);
    // General settings
    set('215', 30); set('216', 1); set('218', 6); set('222', 'LEFT');
    // Drive settings (all variants; unknown ones simply are not asked for)
    set('236', 2); set('262', 100); set('271', 1); set('270', 0); set('370', 40); set('272', 60); set('372', 60);
    for (let i = 0; i < 3; i++) {
      set(200 + i, 2 + i); set(203 + i, 3); set(209 + i, this.systemType === 200 ? 2 + i : 25 + i * 10);
      set(212 + i, 15 + i * 5); set(250 + i, 80 + i * 30); set(253 + i, 50 + i * 10); set(256 + i, 25 + i * 10);
      set(259 + i, 15 + i * 5); set(264 + i, 40 + i * 10); set(267 + i, 50 + i * 10); set(309 + i, 25 + i * 10);
      set(312 + i, 15 + i * 5); set(364 + i, 40 + i * 10); set(367 + i, 50 + i * 10);
    }
    // Counters (raw: distances in metres, speed in 0.1 km/h)
    const counters = { '224': 71, '226': 4, '242': 1, '243': 0, '238': 118_204, '239': 52_771, '225': 1_734_550, '240': 1_102_300, '241': 632_250 };
    for (const [id, v] of Object.entries(counters)) set(id, v);
    for (const [n, f] of [['11', 0.5], ['22', 0.3], ['33', 0.2]]) for (const id of ['225', '240', '241']) set(id, Math.round(counters[id] * f), n);
    // Activity: charge cycles per month
    let total = 0;
    for (let m = 1; m <= 12; m++) {
      const v = Math.round(8 + 10 * Math.abs(Math.sin(m * 1.7)));
      total += v;
      set('078', v, `M${m}`);
    }
    set('078', total, 'T');
    set('078', total);
    if (scope === 'driving' && keep) {
      for (const [k, v] of keep) if (!/^(2[0-6]\d|3[0-7]\d)\?/.test(k)) this.regs.set(k, v);
    }
  }

  makeLog() {
    this.log = [];
    const N = 137;
    const gaps = Array.from({ length: N }, (_, i) => 3_600_000 * (2 + (i * 7) % 19));
    let t = Date.now() - gaps.reduce((a, b) => a + b, 0);
    for (let i = 0; i < N; i++) {
      t += gaps[i];
      const [nr, text] = LOG_SAMPLE[(i * 5 + (i >> 3)) % LOG_SAMPLE.length];
      this.log.push(`${stamp(new Date(t))} ${i % 4} ${(i * 3) % 7} ${nr} ${text}`);
    }
    this.logMax = 100; // ring buffer smaller than the count: exercises the wrap-around path
  }

  live(id) {
    const s = (Date.now() - this.t0) / 1000;
    switch (id) {
      case '235': return Math.max(0, Math.round(32 + 28 * Math.sin(s / 3) + 6 * Math.sin(s * 1.3)));
      case '237': return ['L1', 'L2', 'L3'][this.regs.get('236?') % 3];
      case '228': return Math.sin(s / 5) > -0.6 ? 1 : 0;
      case '229': return Math.round(31 + 3 * Math.sin(s / 20));
      case '232': return Math.round(25400 - 300 * Math.sin(s / 3));
      case '233': return Math.round(Math.max(0, 2600 + 2400 * Math.sin(s / 3)));
      case '227': return Math.round(3010 + 15 * Math.sin(s / 9));
      case '231': return 1;
      case '074': return Math.round(78 - (s / 60) % 20);
      case '072': return Math.round(25550 - 320 * Math.sin(s / 3));
      case '073': return Math.round(-2600 - 2400 * Math.sin(s / 3));
      case '071': return Math.round(2985 + 18 * Math.sin(s / 30));
      case '075': return Math.round(5030 - (s / 60) * 20);
      case '077': return 2;
      case '002': return stamp(new Date(Date.now() + this.clockOffset));
      default: return null;
    }
  }

  // ------------------------------------------------------------ text mode

  input(bytes) {
    if (this.mode === 'boot') return this.bootInput(bytes);
    for (const b of bytes) {
      if (b === 0x04) {
        this.loggedIn = false;
        this.line = '';
        continue;
      }
      if (b === 0x0a) continue;
      if (b !== 0x0d) {
        this.line += String.fromCharCode(b);
        continue;
      }
      const line = this.line;
      this.line = '';
      if (!this.loggedIn) {
        if (line === PASSWORD) {
          this.loggedIn = true;
          this.reply('\r\nOK\r\n', 30);
        }
        continue;
      }
      this.handle(line);
    }
  }

  handle(line) {
    const m = /^AT\+SP(\d{3}|---)([?=])(.*)$/.exec(line);
    const ok = (value = '') => this.reply(`${line}${value}\r\nOK\r\n`);
    const err = () => this.reply(`${line}\r\nERROR\r\n`);
    if (!m) return err();
    const [, id, op, rest] = m;
    if (id === '---') return err();
    if (op === '?') {
      if (id === '047') return ok(this.log.length);
      if (id === '060') return ok(this.logMax);
      if (id === '062') {
        const n = Number(rest);
        const count = this.log.length;
        // Stored slot n holds the entry whose absolute index is congruent to n.
        const newest = count - 1;
        let abs = newest - ((newest - n) % this.logMax + this.logMax) % this.logMax;
        if (count <= this.logMax) abs = n;
        return abs >= 0 && abs < count ? ok(this.log[abs]) : err();
      }
      if (id === '019') return ok(rest === '1' ? (this.charging ? 'Charger connected' : '') : '');
      const live = this.live(id);
      if (live != null && !rest) return ok(live);
      const v = this.regs.get(`${id}?${rest}`);
      return v == null ? err() : ok(v);
    }
    // writes
    let sub = '', value = rest;
    const eq = rest.indexOf('=');
    if (eq !== -1) {
      sub = rest.slice(0, eq);
      value = rest.slice(eq + 1);
    }
    if (id === '002') {
      this.clockOffset = new Date(value.replace(' ', 'T')).getTime() - Date.now();
      return ok();
    }
    if (id === '003' && value === 'MAIN') {
      ok();
      setTimeout(() => this.enterBootloader(), 300);
      return;
    }
    if (id === '004') {
      if (!['RESET_DRIVING', 'FACTORY_RESET', 'RESTORE'].includes(value)) return err();
      this.reset(value === 'RESET_DRIVING' ? 'driving' : 'all');
      return ok();
    }
    if (id === '007' && value === 'RESET') return ok();
    if (id === '030' && sub === 'ID') {
      this.systemType = Number(value);
      this.regs.set('030?', value);
      return ok();
    }
    const key = `${id}?${sub}`;
    if (!this.regs.has(key) || ['001', '298', '112', '079', '080', '083', '084', '085', '000', '008'].includes(id)) return err();
    this.regs.set(key, value);
    return ok();
  }

  reply(text, delay = 8 + Math.random() * 12) {
    setTimeout(() => this.port?.push(encodeText(text)), delay);
  }

  // ------------------------------------------------------------ bootloader

  enterBootloader() {
    this.mode = 'boot';
    this.deframer = new Deframer();
    this.records = [];
    this.port?.drop(1200); // the USB device disappears while it restarts
  }

  bootInput(bytes) {
    for (const f of this.deframer.feed(bytes)) {
      const cmd = f[0];
      const send = (payload, delay = 5) => setTimeout(() => this.port?.push(frame(Uint8Array.from(payload))), delay);
      if (cmd === CMD.READ_BOOT_INFO) send([1, 2, 7, 0x22, 0x0b, 0, 0, 0, 0]);
      else if (cmd === CMD.READ_ADDITIONAL_INFO) send([6, 0x39, 0x05, ...[1073879154 & 0xff, (1073879154 >> 8) & 0xff, (1073879154 >> 16) & 0xff, (1073879154 >>> 24) & 0xff]]);
      else if (cmd === CMD.ERASE_FLASH) {
        this.records = [];
        send([2], 1500);
      } else if (cmd === CMD.PROGRAM_FLASH) {
        const rec = f.slice(1, f.length - 2);
        this.records.push(':' + Array.from(rec, (b) => b.toString(16).padStart(2, '0')).join('').toUpperCase());
        send([3], 1);
      } else if (cmd === CMD.READ_CRC) {
        let crc = 0;
        try {
          crc = imageCrc(this.records, 'dsPIC33').crc;
        } catch {
          /* empty image */
        }
        send([4, crc & 0xff, crc >> 8], 300);
      } else if (cmd === CMD.JUMP_TO_APP && this.mode === 'boot') {
        this.mode = 'app';
        this.loggedIn = false;
        const ver = '1.08.03 WHEELDRIVE';
        this.regs.set('000?MAIN', ver);
        this.port?.drop(800);
      }
    }
  }
}

/** Looks like a Web Serial SerialPort. */
export class SimPort {
  constructor(systemType = 200) {
    this.simulated = true;
    this.device = new SimWheel(systemType);
    this.device.port = this;
    this.isOpen = false;
    this.goneUntil = 0;
  }

  getInfo() {
    return { usbVendorId: 0x04d8, usbProductId: 0x000a };
  }

  async open() {
    if (this.isOpen) throw new Error('Port already open');
    if (Date.now() < this.goneUntil) throw new Error('Device not present');
    this.isOpen = true;
    this.device.line = '';
    this.readable = new ReadableStream({ start: (c) => (this.ctrl = c) });
    this.writable = new WritableStream({
      write: (chunk) => {
        if (!this.isOpen) throw new Error('Port closed');
        this.device.input(chunk);
      },
    });
  }

  async setSignals() {}

  push(bytes) {
    if (!this.isOpen) return;
    try {
      this.ctrl.enqueue(bytes);
    } catch {
      /* stream closed */
    }
  }

  /** Simulate the USB device going away for a while. */
  drop(ms) {
    this.goneUntil = Date.now() + ms;
    if (!this.isOpen) return;
    try {
      this.ctrl.error(new Error('The device has been lost.'));
    } catch {
      /* ignore */
    }
    this.isOpen = false;
  }

  async close() {
    if (!this.isOpen) return;
    this.isOpen = false;
    try {
      this.ctrl.close();
    } catch {
      /* ignore */
    }
  }
}

export const simText = (bytes) => decodeBytes(bytes);

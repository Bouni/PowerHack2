// Serial bootloader client (Microchip style framing), used for firmware updates.
//
// Frame: SOH(0x01) payload CRC16(lo,hi) EOT(0x04); 0x01/0x04/0x10 inside are
// escaped with DLE(0x10). CRC-16/XMODEM (poly 0x1021, init 0) over the payload.
// The flow and the image CRC mirror the original tool exactly; see PROTOCOL.md.

import { BAUD } from './protocol.js';

export const CMD = { READ_BOOT_INFO: 1, ERASE_FLASH: 2, PROGRAM_FLASH: 3, READ_CRC: 4, JUMP_TO_APP: 5, READ_ADDITIONAL_INFO: 6 };
const SOH = 0x01, EOT = 0x04, DLE = 0x10;

export const DEVICES = {
  1073879138: 'dsPIC33EP256MU810',
  1073879154: 'dsPIC33EP512MU810',
  111235155: 'PIC32MX550F256L',
  111366227: 'PIC32MX570F512L',
};

const CRC_TABLE = [0, 4129, 8258, 12387, 16516, 20645, 24774, 28903, 33032, 37161, 41290, 45419, 49548, 53677, 57806, 61935];

export function crc16(data, pos = 0, len = data.length - pos) {
  let crc = 0;
  for (let i = pos; i < pos + len; i++) {
    let t = (crc >> 12) ^ (data[i] >> 4);
    crc = (CRC_TABLE[t & 0xf] ^ (crc << 4)) & 0xffff;
    t = (crc >> 12) ^ data[i];
    crc = (CRC_TABLE[t & 0xf] ^ (crc << 4)) & 0xffff;
  }
  return crc;
}

export function frame(payload) {
  const body = new Uint8Array(payload.length + 2);
  body.set(payload);
  const crc = crc16(payload);
  body[payload.length] = crc & 0xff;
  body[payload.length + 1] = crc >> 8;
  const out = [SOH];
  for (const b of body) {
    if (b === SOH || b === EOT || b === DLE) out.push(DLE);
    out.push(b);
  }
  out.push(EOT);
  return new Uint8Array(out);
}

/** Incremental de-framer: feed bytes, get complete frames (payload + CRC bytes). */
export class Deframer {
  constructor() {
    this.buf = [];
    this.escape = false;
  }
  feed(bytes) {
    const frames = [];
    for (const b of bytes) {
      if (this.escape) {
        this.buf.push(b);
        this.escape = false;
      } else if (b === SOH) {
        this.buf = [];
      } else if (b === EOT) {
        frames.push(new Uint8Array(this.buf));
        this.buf = [];
      } else if (b === DLE) {
        this.escape = true;
      } else {
        this.buf.push(b);
      }
    }
    return frames;
  }
}

// ------------------------------------------------------------------ hex files

/** Every record's bytes must sum to 0 (mod 256). */
export function verifyHex(text) {
  let records = 0;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line.startsWith(':')) continue;
    if ((line.length - 1) % 2 || !/^:[0-9A-Fa-f]+$/.test(line)) return false;
    let sum = 0;
    for (let i = 1; i < line.length; i += 2) sum += parseInt(line.substr(i, 2), 16);
    if ((sum & 0xff) !== 0) return false;
    records++;
  }
  return records > 0;
}

/** A hex file may hold several images between "#start <device>" / "#end <device>". */
export function selectSection(text, deviceName) {
  const lines = text.split(/\r?\n/);
  if (!lines.some((l) => l.includes('#'))) return lines;
  const start = deviceName ? `#start ${deviceName}` : '#start';
  const end = deviceName ? `#end ${deviceName}` : '#end';
  const out = [];
  let inside = false, finished = false;
  for (const l of lines) {
    const isStart = l.includes(start), isEnd = l.includes(end);
    if (isStart) inside = true;
    if (isEnd) finished = true;
    if (inside && !finished && !isStart && !isEnd) out.push(l);
  }
  return out;
}

export const hexRecords = (lines) => lines.map((l) => l.trim()).filter((l) => l.startsWith(':'));

export const recordBytes = (line) => {
  const out = new Uint8Array((line.length - 1) / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(line.substr(1 + i * 2, 2), 16);
  return out;
};

const IMAGE = {
  dsPIC33: {
    bootStart: 8372224,
    create() {
      const img = new Uint8Array(4194304);
      for (let i = 0; i < img.length; i += 4) {
        img[i] = 0xff;
        img[i + 1] = 0xff;
        img[i + 2] = 0xff;
        img[i + 3] = 0;
      }
      return img;
    },
    vfa: (a) => a,
    kva0: (a) => a,
    accept: (a) => a < 32505856 && (a < 8372224 || a > 8388607) && (a < 16252928 || a > 16252946),
  },
  PIC32: {
    bootStart: 2680160256,
    create: () => new Uint8Array(4194304).fill(0xff),
    vfa: (a) => a - 2634022912,
    kva0: (a) => (a | 0x80000000) >>> 0,
    accept: (a) => a < 2680160256,
  },
};

/** Start, size and CRC of the application image, computed like the original tool. */
export function imageCrc(records, type = 'dsPIC33') {
  const t = IMAGE[type];
  const image = t.create();
  let lo = 0xffffffff, hi = 0, linear = 0, segment = 0;
  for (const rec of records) {
    const n = parseInt(rec.substr(1, 2), 16);
    const kind = parseInt(rec.substr(7, 2), 16);
    const data = [];
    for (let j = 0; j < n; j++) data.push(parseInt(rec.substr(9 + j * 2, 2), 16));
    if (kind === 0) {
      const addr = ((0 << 16) + parseInt(rec.substr(3, 4), 16) + linear + segment) >>> 0;
      const a = t.kva0(addr);
      if (t.accept(a)) {
        if (hi < a + n) hi = a + n;
        if (lo > a) lo = a;
        const off = t.vfa(a);
        if (off < 0 || off + n > image.length) throw new Error(`Hex address 0x${a.toString(16)} is outside the image`);
        image.set(data, off);
      }
    } else if (kind === 2) {
      segment = ((data[0] << 16) & 0xff0000) | ((data[1] << 8) & 0xff00);
      linear = 0;
    } else if (kind === 4) {
      linear = (((data[0] << 24) >>> 0) & 0xff000000) | ((data[1] << 16) & 0xff0000);
      segment = 0;
    } else {
      segment = 0;
      linear = 0;
    }
  }
  if (lo === 0xffffffff) throw new Error('The hex file contains no application data');
  lo -= lo % 4;
  hi += hi % 4; // sic: the original rounds this way
  const size = hi - lo;
  return { start: lo >>> 0, size: size >>> 0, crc: crc16(image, t.vfa(lo), size) };
}

const le32 = (v) => [v & 0xff, (v >>> 8) & 0xff, (v >>> 16) & 0xff, (v >>> 24) & 0xff];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ------------------------------------------------------------------ flasher

export class Bootloader extends EventTarget {
  constructor(port, hexText, { type = 'dsPIC33', ftdi = false } = {}) {
    super();
    this.port = port;
    this.hexText = hexText;
    this.type = type;
    this.ftdi = ftdi;
    this.deframer = new Deframer();
    this.frames = [];
    this.waiter = null;
    this.aborted = false;
  }

  emit(type, detail) {
    this.dispatchEvent(new CustomEvent(type, { detail }));
  }
  status(text) {
    this.emit('status', text);
  }
  progress(pct) {
    this.emit('progress', Math.max(0, Math.min(100, Math.round(pct))));
  }

  async open() {
    await this.port.open({ baudRate: BAUD, dataBits: 8, stopBits: 1, parity: 'none', flowControl: 'none' });
    try {
      await this.port.setSignals?.({ requestToSend: true, dataTerminalReady: true });
    } catch {
      /* ignore */
    }
    this.writer = this.port.writable.getWriter();
    this.reader = this.port.readable.getReader();
    this.loop = (async () => {
      try {
        for (;;) {
          const { value, done } = await this.reader.read();
          if (done) break;
          for (const f of this.deframer.feed(value)) this.frames.push(f);
          const w = this.waiter;
          this.waiter = null;
          w?.();
        }
      } catch {
        /* closed */
      }
    })();
    await this.writer.write(new Uint8Array([0x0d, 0x0a]));
    await sleep(250);
    this.frames = [];
  }

  async close() {
    try {
      await this.reader?.cancel();
    } catch {
      /* ignore */
    }
    await this.loop?.catch(() => {});
    try {
      this.reader?.releaseLock();
      this.writer?.releaseLock();
    } catch {
      /* ignore */
    }
    try {
      await this.port.close();
    } catch {
      /* ignore */
    }
  }

  async request(payload, timeout = 3000) {
    if (this.aborted) throw new Error('Aborted');
    this.frames = [];
    await this.writer.write(frame(Uint8Array.from(payload)));
    const until = performance.now() + timeout;
    for (;;) {
      const f = this.frames.find((x) => x[0] === payload[0]);
      if (f) return f;
      const left = until - performance.now();
      if (left <= 0) throw new Error(`Bootloader did not answer command ${payload[0]}`);
      await new Promise((res) => {
        const t = setTimeout(res, left);
        this.waiter = () => {
          clearTimeout(t);
          res();
        };
      });
    }
  }

  async send(payload) {
    await this.writer.write(frame(Uint8Array.from(payload)));
  }

  abort() {
    this.aborted = true;
  }

  /** Full update. Resolves with a summary; throws on any failure. */
  async run() {
    if (!verifyHex(this.hexText)) throw new Error('The hex file is damaged (checksum error).');
    await this.open();
    try {
      this.status('Reading bootloader information');
      const info = await this.request([CMD.READ_BOOT_INFO]);
      if (info.length < 3) throw new Error('No bootloader found');
      const summary = { bootloader: `v${info[1]}.${info[2]}` };
      if (info.length - 3 >= 6) summary.pca = (info[3] | (info[4] << 8)) / 10;
      this.status(`Bootloader ${summary.bootloader}${summary.pca ? `, PCA0${Math.floor(summary.pca)}` : ''}`);

      let deviceName = '';
      if (!this.ftdi) {
        const add = await this.request([CMD.READ_ADDITIONAL_INFO]);
        if (add.length - 3 >= 2) summary.svn = (add[2] << 8) | add[1];
        if (add.length - 3 >= 6) {
          const id = (add[3] | (add[4] << 8) | (add[5] << 16) | (add[6] << 24)) >>> 0;
          deviceName = DEVICES[id] ?? '';
          summary.device = deviceName || `unknown (${id})`;
        }
        this.status(`Processor: ${summary.device ?? 'not reported'}`);
      }

      const records = hexRecords(selectSection(this.hexText, deviceName));
      if (!records.length) throw new Error(`The hex file has no image for ${deviceName || 'this device'}`);
      const crc = imageCrc(records, this.type);

      this.status('Erasing flash');
      let erased = 0;
      const eraseTick = setInterval(() => this.progress(Math.min(99, (erased += 2))), 200);
      try {
        await this.request([CMD.ERASE_FLASH], 60000);
      } finally {
        clearInterval(eraseTick);
      }

      this.status('Programming flash');
      for (let i = 0; i < records.length; i++) {
        await this.request([CMD.PROGRAM_FLASH, ...recordBytes(records[i])], 5000);
        if (i % 16 === 0 || i === records.length - 1) this.progress(((i + 1) / records.length) * 100);
      }

      this.status('Verifying');
      const v = await this.request([CMD.READ_CRC, ...le32(crc.start), ...le32(crc.size), crc.crc & 0xff, crc.crc >> 8], 20000);
      const deviceCrc = (v[1] | (v[2] << 8)) & 0xffff;
      // Sent twice like the original. The wheel may already be gone after the first.
      for (let i = 0; i < 2; i++) {
        try {
          await this.send([CMD.JUMP_TO_APP]);
        } catch {
          break;
        }
        await sleep(100);
      }
      if (deviceCrc !== crc.crc) throw new Error(`CRC mismatch: wheel 0x${deviceCrc.toString(16)}, file 0x${crc.crc.toString(16)}`);
      this.progress(100);
      this.status('Firmware updated, the wheel is restarting');
      return { ...summary, records: records.length, crc: crc.crc };
    } finally {
      await sleep(250);
      await this.close();
    }
  }
}

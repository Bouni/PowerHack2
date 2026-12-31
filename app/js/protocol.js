// AT-command client for the wheel's USB serial interface.
// Protocol notes: ../../PROTOCOL.md
//
// Works with any object that looks like a Web Serial SerialPort
// (open/close/readable/writable/setSignals), so the simulator in sim.js and a
// real navigator.serial port can be used interchangeably.

export const BAUD = 115200;
export const PASSWORD = 'WmRjKvs8';
export const OK_TAIL = '\r\nOK\r\n';
export const ERROR_TAIL = '\r\nERROR\r\n';

export const PRIORITY = { HIGH: 0, NORMAL: 1, LOW: 2 };

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// The wheel talks plain ASCII. Map bytes 1:1 so nothing is lost.
export const decodeBytes = (bytes) => {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return s;
};
export const encodeText = (text) => {
  const out = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) out[i] = text.charCodeAt(i) & 0xff;
  return out;
};

/**
 * Parse one reply as the original tool does.
 * Returns null while the reply is incomplete, otherwise
 * { ok, value, echo } (ok=false for ERROR) or { mismatch, echo }.
 */
export function parseReply(command, buffer) {
  const prefix = command.slice(0, 8);
  // Skip anything in front of the echo (stray CR/LF, leftovers).
  const start = buffer.indexOf(prefix);
  const text = start > 0 ? buffer.slice(start) : buffer;
  const nl = text.indexOf('\r\n');
  if (nl === -1 || text.length < 8) return null;
  const tail = text.slice(nl);
  let ok;
  if (tail === OK_TAIL) ok = true;
  else if (tail === ERROR_TAIL) ok = false;
  else if (OK_TAIL.startsWith(tail) || ERROR_TAIL.startsWith(tail)) return null; // still arriving
  else return { mismatch: true, echo: text.slice(0, nl) };
  const line = text.slice(0, nl);
  if (line.slice(0, 8) !== prefix) return { mismatch: true, echo: line };
  if (line.length < command.length) return { ok: false, value: '', echo: line };
  return { ok, value: line.slice(command.length), echo: line };
}

export class DisconnectedError extends Error {}
export class TimeoutError extends Error {}

export class PtClient extends EventTarget {
  constructor(port, { timeout = 400, retries = 2 } = {}) {
    super();
    this.port = port;
    this.timeout = timeout;
    this.retries = retries;
    this.buffer = '';
    this.queue = [];
    this.busy = false;
    this.connected = false;
    this.reader = null;
    this.writer = null;
    this.waiter = null; // resolves when new data arrives
    this.readLoopDone = null;
  }

  // ------------------------------------------------------------ transport

  emit(type, detail) {
    this.dispatchEvent(new CustomEvent(type, { detail }));
  }

  async openPort() {
    await this.port.open({ baudRate: BAUD, dataBits: 8, stopBits: 1, parity: 'none', flowControl: 'none', bufferSize: 4096 });
    try {
      await this.port.setSignals?.({ requestToSend: true, dataTerminalReady: true });
    } catch {
      /* not every driver supports it */
    }
    this.writer = this.port.writable.getWriter();
    this.reader = this.port.readable.getReader();
    this.readLoopDone = this.readLoop();
  }

  async readLoop() {
    try {
      for (;;) {
        const { value, done } = await this.reader.read();
        if (done) break;
        if (value?.length) {
          const text = decodeBytes(value);
          this.buffer += text;
          if (this.buffer.length > 16384) this.buffer = this.buffer.slice(-8192);
          this.emit('traffic', { dir: 'rx', text });
          const w = this.waiter;
          this.waiter = null;
          w?.();
        }
      }
    } catch (err) {
      this.emit('log', { level: 'warn', text: `Serial read stopped: ${err.message}` });
    } finally {
      try {
        this.reader.releaseLock();
      } catch {
        /* already released */
      }
      if (this.connected) {
        this.connected = false;
        this.failQueue(new DisconnectedError('Connection lost'));
        this.emit('disconnect');
      }
      const w = this.waiter;
      this.waiter = null;
      w?.();
    }
  }

  async closePort() {
    try {
      await this.reader?.cancel();
    } catch {
      /* ignore */
    }
    await this.readLoopDone?.catch(() => {});
    try {
      this.writer?.releaseLock();
    } catch {
      /* ignore */
    }
    try {
      await this.port.close();
    } catch {
      /* ignore */
    }
    this.reader = this.writer = null;
  }

  async writeRaw(data) {
    const bytes = typeof data === 'string' ? encodeText(data) : data;
    this.emit('traffic', { dir: 'tx', text: typeof data === 'string' ? data : decodeBytes(data) });
    await this.writer.write(bytes);
  }

  waitData(ms) {
    return new Promise((resolve) => {
      const t = setTimeout(() => {
        if (this.waiter === done) this.waiter = null;
        resolve(false);
      }, ms);
      const done = () => {
        clearTimeout(t);
        resolve(true);
      };
      this.waiter = done;
    });
  }

  async waitFor(predicate, ms) {
    const until = performance.now() + ms;
    while (!predicate(this.buffer)) {
      const left = until - performance.now();
      if (left <= 0 || !this.reader) return false;
      await this.waitData(left);
    }
    return true;
  }

  // ---------------------------------------------------------------- session

  async connect({ password = PASSWORD } = {}) {
    await this.openPort();
    // Throw away whatever is still in the pipe.
    await sleep(150);
    this.buffer = '';
    let ok = await this.login(password);
    if (!ok) {
      // The original tool closes and reopens the port before logging in.
      this.emit('log', { level: 'info', text: 'No login reply, reopening the port and trying again.' });
      await this.closePort();
      await sleep(250);
      await this.openPort();
      await sleep(250);
      this.buffer = '';
      ok = await this.login(password);
    }
    if (!ok) {
      await this.closePort();
      throw new Error('The wheel did not accept the login. Is it switched on and connected?');
    }
    this.connected = true;
    this.emit('connect');
    return true;
  }

  async login(password) {
    await this.writeRaw(new Uint8Array([0x04])); // EOT: attention
    await sleep(100);
    this.buffer = '';
    await this.writeRaw(`${password}\r`);
    const ok = await this.waitFor((b) => b.endsWith(OK_TAIL), 1500);
    this.buffer = '';
    return ok;
  }

  async disconnect() {
    const wasConnected = this.connected;
    this.connected = false;
    this.failQueue(new DisconnectedError('Disconnected'));
    await this.closePort();
    if (wasConnected) this.emit('disconnect');
  }

  // ----------------------------------------------------------------- queue

  failQueue(err) {
    const q = this.queue;
    this.queue = [];
    for (const job of q) job.reject(err);
  }

  /**
   * Send one AT command. Resolves to { ok, value, echo }.
   * Requests with the same text and priority LOW share one round trip.
   */
  send(command, { priority = PRIORITY.NORMAL, timeout = this.timeout, retries = this.retries } = {}) {
    if (!this.connected) return Promise.reject(new DisconnectedError('Not connected'));
    if (priority === PRIORITY.LOW) {
      const dup = this.queue.find((j) => j.command === command && j.priority === PRIORITY.LOW);
      if (dup) return dup.promise;
    }
    let resolve, reject;
    const promise = new Promise((res, rej) => {
      resolve = res;
      reject = rej;
    });
    const job = { command, priority, timeout, retries, resolve, reject, promise };
    // Stable insert: after every job with the same or higher priority.
    let i = this.queue.length;
    while (i > 0 && this.queue[i - 1].priority > priority) i--;
    this.queue.splice(i, 0, job);
    this.pump();
    return promise;
  }

  async pump() {
    if (this.busy) return;
    this.busy = true;
    try {
      while (this.queue.length && this.connected) {
        const job = this.queue.shift();
        try {
          job.resolve(await this.transact(job));
        } catch (err) {
          job.reject(err);
        }
      }
    } finally {
      this.busy = false;
    }
  }

  async transact(job) {
    for (let attempt = 0; ; attempt++) {
      if (!this.connected) throw new DisconnectedError('Not connected');
      this.buffer = '';
      await this.writeRaw(`${job.command}\r`);
      let result = null;
      const got = await this.waitFor((b) => (result = parseReply(job.command, b)) !== null, job.timeout);
      this.buffer = '';
      if (got && result && !result.mismatch) return result;
      const why = got ? `unexpected reply "${result.echo}"` : 'timeout';
      if (attempt >= job.retries) {
        this.emit('log', { level: 'warn', text: `${job.command}: ${why}` });
        throw new TimeoutError(`${job.command}: ${why}`);
      }
      await sleep(30);
    }
  }

  // ------------------------------------------------------------ convenience

  async read(id, sub = '', opts) {
    const r = await this.send(`AT+SP${id}?${sub}`, opts);
    return r.ok ? r.value : null;
  }

  async write(id, sub, raw, opts = {}) {
    const cmd = `AT+SP${id}=${sub ? `${sub}=` : ''}${raw}`;
    const r = await this.send(cmd, { priority: PRIORITY.HIGH, ...opts });
    return r.ok;
  }

  async command(text, opts = {}) {
    return this.send(text, { priority: PRIORITY.HIGH, ...opts });
  }

  /** Hand the open port over (for the bootloader). The client is unusable afterwards. */
  async release() {
    this.connected = false;
    this.failQueue(new DisconnectedError('Port released'));
    await this.closePort();
    return this.port;
  }
}

// ----------------------------------------------------------- Web Serial helpers

export const USB_FILTERS = [
  { usbVendorId: 0x04d8, usbProductId: 0x000a }, // Microchip CDC (current interface)
  { usbVendorId: 0x0403, usbProductId: 0x6001 }, // FTDI cable (older interface)
];

export const webSerialSupported = () => typeof navigator !== 'undefined' && 'serial' in navigator;

export async function requestPort({ any = false } = {}) {
  return navigator.serial.requestPort(any ? {} : { filters: USB_FILTERS });
}

export function describePort(port) {
  const info = port.getInfo?.() ?? {};
  const hex = (n) => (n == null ? '????' : n.toString(16).padStart(4, '0'));
  const name = info.usbVendorId === 0x04d8 ? 'Microchip CDC' : info.usbVendorId === 0x0403 ? 'FTDI' : port.simulated ? 'Simulator' : 'Serial port';
  return `${name} ${hex(info.usbVendorId)}:${hex(info.usbProductId)}`;
}

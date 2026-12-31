// Run with: node --test app/tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PtClient, parseReply } from '../js/protocol.js';
import { SimPort } from '../js/sim.js';
import { Bootloader, crc16, frame, Deframer, verifyHex, imageCrc, hexRecords, selectSection } from '../js/bootloader.js';
import { PRODUCTS, toDisplay, toRaw, validate } from '../js/registers.js';

test('parseReply follows the original rules', () => {
  assert.equal(parseReply('AT+SP235?', 'AT+SP235?5'), null);
  assert.equal(parseReply('AT+SP235?', 'AT+SP235?57\r\nO'), null);
  assert.deepEqual(parseReply('AT+SP235?', 'AT+SP235?57\r\nOK\r\n'), { ok: true, value: '57', echo: 'AT+SP235?57' });
  assert.deepEqual(parseReply('AT+SP235?', 'AT+SP235?\r\nERROR\r\n'), { ok: false, value: '', echo: 'AT+SP235?' });
  assert.equal(parseReply('AT+SP235?', 'AT+SP236?1\r\nOK\r\n').mismatch, true);
  assert.equal(parseReply('AT+SP009?FACILITY', '\r\nAT+SP009?FACILITYHome\r\nOK\r\n').value, 'Home');
});

test('CRC-16/XMODEM and framing', () => {
  assert.equal(crc16(new TextEncoder().encode('123456789')), 0x31c3);
  const f = frame(Uint8Array.from([1, 4, 16, 7]));
  const out = new Deframer().feed(f);
  assert.equal(out.length, 1);
  assert.deepEqual(Array.from(out[0].slice(0, 4)), [1, 4, 16, 7]);
});

test('scaling and validation', () => {
  const speed = { kind: 'number', mult: 10, min: 1, max: 6 };
  assert.equal(toDisplay(speed, '57'), '5.7');
  assert.equal(toRaw(speed, '2,5'), '25');
  assert.equal(validate(speed, '7'), 'Maximum is 6');
  assert.equal(validate(speed, '3'), null);
});

test('login, read, write against the simulator', async () => {
  const port = new SimPort(201);
  const c = new PtClient(port);
  await c.connect();
  assert.equal(await c.read('030'), '201');
  assert.equal(await c.read('000', 'MAIN'), '1.08.02 WHEELDRIVE');
  assert.equal(await c.read('999'), null);
  assert.equal(await c.write('215', '', '45'), true);
  assert.equal(await c.read('215'), '45');
  assert.equal(await c.write('009', 'FACILITY', 'Test site'), true);
  assert.equal(await c.read('009', 'FACILITY'), 'Test site');
  // every register of every product answers
  for (const p of Object.values(PRODUCTS)) {
    for (const sec of p.settings) for (const g of sec.groups) for (const r of g.items) {
      const v = await c.read(r.id, r.sub);
      assert.notEqual(v, null, `${p.name} ${r.id}?${r.sub}`);
    }
  }
  await c.disconnect();
});

test('event log wrap-around reads newest first', async () => {
  const port = new SimPort(200);
  const c = new PtClient(port);
  await c.connect();
  const count = Number(await c.read('047'));
  const max = Number(await c.read('060'));
  const first = await c.read('062', String((count - 1) % max));
  assert.equal(first, port.device.log[count - 1]);
  await c.disconnect();
});

test('firmware update through the simulated bootloader', async () => {
  // Build a small valid hex image.
  const lines = [':020000040000FA'];
  for (let a = 0; a < 0x400; a += 16) {
    const bytes = [16, (a >> 8) & 0xff, a & 0xff, 0, ...Array.from({ length: 16 }, (_, i) => (a + i * 7) & 0xff)];
    const sum = bytes.reduce((s, b) => s + b, 0);
    bytes.push((0x100 - (sum & 0xff)) & 0xff);
    lines.push(':' + bytes.map((b) => b.toString(16).padStart(2, '0')).join('').toUpperCase());
  }
  lines.push(':00000001FF');
  const hex = lines.join('\n');
  assert.ok(verifyHex(hex));
  assert.ok(imageCrc(hexRecords(selectSection(hex, ''))).size > 0);

  const port = new SimPort(200);
  const c = new PtClient(port);
  await c.connect();
  assert.equal((await c.command('AT+SP003=MAIN')).ok, true);
  await c.release();
  // Wait for the simulated device to come back as a bootloader.
  let bl;
  for (let i = 0; i < 40; i++) {
    await new Promise((r) => setTimeout(r, 100));
    if (port.device.mode === 'boot' && Date.now() > port.goneUntil) break;
  }
  bl = new Bootloader(port, hex);
  const res = await bl.run();
  assert.equal(res.device, 'dsPIC33EP512MU810');
  assert.equal(res.records, lines.length);
  // Back in the application.
  await new Promise((r) => setTimeout(r, 1000));
  const c2 = new PtClient(port);
  await c2.connect();
  assert.equal(await c2.read('000', 'MAIN'), '1.08.03 WHEELDRIVE');
  await c2.disconnect();
});

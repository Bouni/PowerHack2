#!/usr/bin/env node
// Fetches the manufacturer's WheelDrive firmware version lists and writes them as JSON,
// so the web app can show them. The update server only speaks plain HTTP without CORS,
// which a page served over HTTPS cannot read, so this runs at deploy time instead.
//
//   node scripts/fetch-firmware.mjs app/firmware.json
//
// The output is published with the site but never committed.

import { writeFileSync } from 'node:fs';

const FOLDER = 'firmware/wd/main/';
const SERVERS = [
  { id: 'release', label: 'Release server', base: 'http://powertalk.indes.eu/' },
  { id: 'test', label: 'Test server', base: 'http://powertalktest.indes.eu/' },
];

const decode = (s) => s
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'")
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n))
  .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
  .replace(/&amp;/g, '&');

const field = (block, name) => {
  const m = block.match(new RegExp(`<${name}>([\\s\\S]*?)</${name}>`));
  return m ? decode(m[1]).trim() : '';
};

export function parseList(xml, folderUrl) {
  return [...xml.matchAll(/<firmwareDeviceVersion>([\s\S]*?)<\/firmwareDeviceVersion>/g)].map(([, b]) => {
    const filename = field(b, 'filename');
    // The original tool formats the notes with string.Format(notes, "\n").
    const notes = field(b, 'notes').replace(/\{0\}/g, '\n').trim();
    return {
      systemType: Number(field(b, 'dipSwitchSetting')),
      version: field(b, 'version'),
      filename,
      url: filename ? folderUrl + filename : '',
      notes,
      warning: /before accepting this update|warning:/i.test(notes),
    };
  });
}

async function fetchServer(s) {
  const list = s.base + FOLDER + 'firmware_versions.xml';
  try {
    const res = await fetch(list, { signal: AbortSignal.timeout(20_000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return { ...s, list, entries: parseList(await res.text(), s.base + FOLDER) };
  } catch (e) {
    return { ...s, list, entries: [], error: String(e.message ?? e) };
  }
}

const out = process.argv[2] ?? 'firmware.json';
const servers = await Promise.all(SERVERS.map(fetchServer));
writeFileSync(out, JSON.stringify({ fetched: new Date().toISOString(), servers }, null, 2) + '\n');
for (const s of servers) console.log(`${s.label}: ${s.error ? `failed (${s.error})` : `${s.entries.length} entries`}`);

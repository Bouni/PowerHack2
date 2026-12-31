#!/usr/bin/env node
// Writes the register reference in PROTOCOL.md from the app's register map (app/js/registers.js),
// so the document and the app always agree.
//
//   node scripts/register-table.mjs            print the tables
//   node scripts/register-table.mjs --write    replace them in PROTOCOL.md

import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const { PRODUCTS, IDENTITY } = await import(new URL('../app/js/registers.js', import.meta.url));

const TYPES = Object.keys(PRODUCTS).map(Number);
const SHORT = { 200: 'WD', 201: 'OEM', 202: 'Pro' };
const AREAS = [
  ['live', 'Live values', 'Read repeatedly while the live page is open.'],
  ['settings', 'Settings', 'Ranges are display values, before the multiplier. "Write: no" means the app only reads it.'],
  ['counters', 'Counters', 'Read; each can be reset by writing `0`.'],
  ['usage', 'Service life', 'Read. The maximum is the expected service life used for the usage bars.'],
];

/** Every register use of one area, for every product: [{ type, item, group }]. */
function collect(area) {
  const out = [];
  for (const type of TYPES) {
    const p = PRODUCTS[type];
    const visit = (items, group) => items.forEach((item) => out.push({ type, item, group }));
    if (area === 'settings') for (const s of p.settings) for (const g of s.groups) visit(g.items, g.title);
    else for (const g of p[area] ?? []) g.items ? visit(g.items, g.title) : visit([g], '');
  }
  return out;
}

const cell = (s) => String(s ?? '').replace(/\|/g, '\\|');
const range = (i) => (i.min == null && i.max == null ? '' : `${i.min ?? ''}–${i.max ?? ''}`);
const reg = (i) => `\`${i.id}\`${i.sub ? ` \`${i.sub}\`` : ''}`;
const products = (types) => (types.length === TYPES.length ? 'all' : types.map((t) => SHORT[t]).join(', '));

function table(area) {
  const rows = new Map();
  for (const { type, item: i, group } of collect(area)) {
    const key = [i.id, i.sub ?? '', i.label, i.unit ?? '', i.mult ?? 1, range(i), i.level ?? '', i.ro ?? '', group].join('\u0000');
    const row = rows.get(key) ?? { i, group, types: [] };
    if (!row.types.includes(type)) row.types.push(type);
    rows.set(key, row);
  }
  const head = area === 'settings'
    ? ['Register', 'Group', 'Name', 'Unit', 'Range', 'Raw = value ×', 'Write', 'Level', 'Products']
    : ['Register', 'Group', 'Name', 'Unit', area === 'usage' ? 'Maximum' : 'Range', 'Raw = value ×', 'Products'];
  const lines = [`| ${head.join(' | ')} |`, `|${head.map(() => '---').join('|')}|`];
  const sorted = [...rows.values()].sort((a, b) => a.i.id.localeCompare(b.i.id) || String(a.i.sub ?? '').localeCompare(String(b.i.sub ?? '')));
  for (const { i, group, types } of sorted) {
    const r = area === 'usage' ? (i.max ?? '') : range(i);
    const cols = [reg(i), group, i.label, i.unit ?? '', r, i.mult && i.mult !== 1 ? i.mult : '', ...(area === 'settings' ? [i.ro ? 'no' : 'yes', i.level ?? ''] : []), products(types)];
    lines.push(`| ${cols.map(cell).join(' | ')} |`);
  }
  return lines.join('\n');
}

function identity() {
  const lines = ['| Register | Name | Length or format |', '|---|---|---|'];
  for (const f of IDENTITY) lines.push(`| ${reg(f)} | ${cell(f.label)} | ${f.kind === 'date' ? 'date' : `${f.min ?? 0}–${f.max} characters`} |`);
  return lines.join('\n');
}

const body = [
  'Generated from `app/js/registers.js` by `scripts/register-table.mjs`; do not edit by hand.',
  'Names are this project\'s own. Products: WD = WheelDrive (200), OEM = WheelDrive OEM (201),',
  'Pro = WheelDrive Pro (202). Level is the lowest access level that shows the setting',
  '(1 end user, 2 dealer, 3 service, 4 factory).',
  '',
  '### Identity',
  '',
  'Read and write, all products.',
  '',
  identity(),
  ...AREAS.flatMap(([area, title, note]) => ['', `### ${title}`, '', note, '', table(area)]),
  '',
  '### Activity',
  '',
  '`078` with sub-command `M1`…`M12` returns the charge cycles counted in that calendar month',
  '(`M1` = January) over the last twelve months; `T` returns the lifetime total.',
].join('\n');

const START = '<!-- register-table:start -->', END = '<!-- register-table:end -->';
if (process.argv.includes('--write')) {
  const path = root + 'PROTOCOL.md';
  const doc = readFileSync(path, 'utf8');
  const a = doc.indexOf(START), b = doc.indexOf(END);
  if (a < 0 || b < 0) throw new Error('markers not found in PROTOCOL.md');
  writeFileSync(path, doc.slice(0, a + START.length) + '\n' + body + '\n' + doc.slice(b));
  console.log('PROTOCOL.md updated');
} else {
  console.log(body);
}

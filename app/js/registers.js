// Register map for the WheelDrive family.
//
// Register numbers, units, ranges and scaling were worked out by reverse
// engineering (see ../../PROTOCOL.md). Labels and hints are our own.
//
// Field reference for one register:
//   id     3-digit register number, as in AT+SP<id>
//   sub    optional sub-command that follows the "?" (or "=") on the wire
//   label  short name shown in the UI
//   kind   number | bool | text | date | datetime | enum
//   unit   display unit
//   mult   raw value on the wire = display value * mult (default 1)
//   min/max  allowed range, in display units
//   level  access level needed to see it: 1 end user, 2 dealer, 3 producer, 4 factory
//   adv    only shown with "Advanced view" switched on
//   ro     read only
//   hint   short explanation (our own words)

const r = (id, label, o = {}) => ({ id, sub: '', kind: 'number', mult: 1, level: 1, ...o, label });

// ---------------------------------------------------------------- shared parts

const GENERAL = {
  title: 'General',
  items: [
    r('215', 'Automatic switch-off', { unit: 'min', min: 1, max: 200, hint: 'Minutes of inactivity before the wheel turns itself off.' }),
    r('216', 'Beeps', { kind: 'bool', min: 0, max: 1, hint: 'Acoustic feedback on or off.' }),
    r('218', 'Speed limit', { unit: 'km/h', min: 1, max: 15, level: 2, hint: 'Upper speed limit of the system.' }),
    r('222', 'Wheel side (left/right)', { kind: 'text', level: 3, hint: 'Which side of the chair this wheel is mounted on.' }),
  ],
};

const SYSTEM_INFO = {
  title: 'System information',
  items: [
    r('001', 'Firmware build date', { kind: 'datetime', ro: true, level: 4 }),
    r('298', 'Manufacturer serial number', { kind: 'text', ro: true, level: 4 }),
    r('112', 'Unique device identifier', { kind: 'text', ro: true }),
  ],
};

const BATTERY_INFO = {
  title: 'Battery information',
  items: [
    r('084', 'BMS device name', { kind: 'text', ro: true, level: 4 }),
    r('083', 'Battery manufacturer', { kind: 'text', ro: true, level: 4, adv: true }),
    r('082', 'BMS serial number', { kind: 'text', level: 4, adv: true }),
    r('081', 'Battery manufacture date', { kind: 'date', level: 4, adv: true }),
    r('079', 'Design capacity', { unit: 'mAh', ro: true, level: 4 }),
    r('080', 'Design voltage', { unit: 'mV', ro: true, level: 4 }),
  ],
};

const BATTERY_LIMITS = {
  title: 'Battery protection',
  items: [
    r('076', 'Full charge capacity', { unit: 'mAh', min: 3000, max: 10000, level: 4, adv: true }),
    r('086', 'Battery full voltage', { unit: 'mV', min: 15000, max: 45000, level: 4, adv: true }),
    r('087', 'Battery empty voltage', { unit: 'mV', min: 15000, max: 45000, level: 4, adv: true }),
    r('088', 'Low-voltage cut-off', { unit: 'mV', min: 15000, max: 45000, level: 4, adv: true }),
    r('098', 'Low-voltage cut-off release', { unit: 'mV', min: 15000, max: 45000, level: 4, adv: true }),
    r('089', 'Charge over-voltage cut-off', { unit: 'mV', min: 15000, max: 45000, level: 4, adv: true }),
    r('090', 'Charge over-voltage release', { unit: 'mV', min: 15000, max: 45000, level: 4, adv: true }),
    r('091', 'Charge over-current cut-off', { unit: 'mA', min: 2000, max: 5000, level: 4, adv: true }),
    r('092', 'Discharge over-current cut-off', { unit: 'mA', min: 10000, max: 25000, level: 4, adv: true }),
    r('099', 'Discharge over-current release', { unit: 'mA', min: 0, max: 23000, level: 4, adv: true }),
    r('093', 'Over-temperature cut-off', { unit: 'K', mult: 10, min: 308, max: 338, level: 4, adv: true }),
    r('094', 'Over-temperature release', { unit: 'K', mult: 10, min: 298, max: 328, level: 4, adv: true }),
  ],
};

const LIVE_DRIVE = {
  title: 'Drive',
  items: [
    r('235', 'Current speed', { unit: 'km/h', mult: 10, level: 4, chart: true }),
    r('237', 'Active speed mode', { kind: 'text', level: 4 }),
    r('228', 'Handle detection', { level: 4 }),
    r('229', 'System temperature', { unit: '°C', level: 4, chart: true }),
  ],
};

const LIVE_POWER = {
  title: 'Power',
  items: [
    r('232', 'Controller battery voltage', { unit: 'mV', level: 4, chart: true }),
    r('233', 'Controller battery current', { unit: 'mA', level: 4, chart: true }),
    r('227', 'Sensor box battery voltage', { unit: 'mV', level: 4, chart: true }),
    r('231', 'BMS communication status', { level: 4 }),
  ],
};

const LIVE_BATTERY = {
  title: 'Battery',
  items: [
    r('074', 'State of charge', { unit: '%', level: 4, chart: true }),
    r('072', 'Battery voltage', { unit: 'mV', level: 4, chart: true }),
    r('073', 'Battery current', { unit: 'mA', level: 4, chart: true }),
    r('071', 'Battery temperature', { unit: 'K', mult: 10, level: 4, chart: true }),
    r('075', 'Remaining capacity', { unit: 'mAh', level: 4, adv: true, chart: true }),
    r('097', 'Last 10 cut-off reasons', { kind: 'text', level: 3, adv: true }),
  ],
};

const km = (id, label, sub = '', level = 3) => r(id, label, { sub, unit: 'km', mult: 1000, level });

const COUNTERS = [
  {
    title: 'Distance',
    items: [km('225', 'Total distance', '', 4), km('240', 'Assist-rim distance'), km('241', 'Drive-rim distance')],
  },
  ...[1, 2, 3].map((n) => ({
    title: `Support level ${n}`,
    items: [km('225', 'Total distance', `${n}${n}`, 4), km('240', 'Assist-rim distance', `${n}${n}`), km('241', 'Drive-rim distance', `${n}${n}`)],
  })),
  {
    title: 'Use and faults',
    items: [
      r('238', 'Assist-rim pushes', { level: 3 }),
      r('239', 'Drive-rim pushes', { level: 3 }),
      r('224', 'Highest speed reached', { unit: 'km/h', mult: 10, level: 3 }),
      r('226', 'Unexpected power-offs', { level: 2 }),
      r('242', 'Foil sensor errors', { level: 3 }),
      r('243', 'Hall sensor errors', { level: 4 }),
    ],
  },
  {
    title: 'Battery',
    items: [r('096', 'Charge events', { level: 3 }), r('050', 'BMS communication errors', { level: 3 })],
  },
];

// Usage = counters compared against a service-life maximum.
const USAGE = [
  r('225', 'Total distance', { unit: 'km', mult: 1000, max: 25000, warn: 65, error: 90 }),
  r('238', 'Assist-rim pushes', { max: 300000, warn: 65, error: 90 }),
  r('239', 'Drive-rim pushes', { max: 300000, warn: 65, error: 90 }),
];

const VERSIONS = [
  { label: 'Controller', fw: { id: '000', sub: 'MAIN' }, hw: { id: '008', sub: 'MAIN' }, boot: { id: '003', sub: 'MAIN' }, bootType: 'dsPIC33' },
  { label: 'User interface', fw: { id: '000', sub: 'UI' }, hw: { id: '008', sub: 'UI' } },
  { label: 'Battery (BMS)', fw: { id: '085', sub: '' } },
];

const RESETS = [
  { sub: 'RESET_DRIVING', label: 'Reset driving settings', level: 2, hint: 'Driving settings go back to their defaults.' },
  { sub: 'FACTORY_RESET', label: 'Factory reset', level: 3, hint: 'Every setting goes back to the factory state.' },
  { sub: 'RESTORE', label: 'Restore all settings', level: 4, hint: 'Restores the stored settings backup inside the wheel.' },
];

// ---------------------------------------------------------- drive settings

const levelGroups = (build) => [1, 2, 3].map((n) => ({ title: `Custom support level ${n}`, items: build(n - 1) }));

const DRIVE_STANDARD = [
  { title: 'Driving', items: [r('236', 'Driving mode', { min: 1, max: 4, hint: 'Selects the active support mode.' })] },
  ...levelGroups((i) => [
    r(String(200 + i), 'Motor power', { min: 1, max: 6, level: 2 }),
    r(String(203 + i), 'Assist-rim sensitivity', { min: 1, max: 6, level: 2 }),
    r(String(209 + i), 'Max. forward speed (step)', { min: 1, max: 6, level: 2 }),
  ]),
];

const speed = (id, label) => r(id, label, { unit: 'km/h', mult: 10, min: 1, max: 6, level: 3 });
const pct = (id, label, min = 1, max = 100, level = 3) => r(id, label, { unit: '%', min, max, level });

const DRIVE_OEM = [
  {
    title: 'Driving',
    items: [r('236', 'Driving mode', { min: 1, max: 4 }), pct('262', 'Brake factor', 0, 200)],
  },
  ...levelGroups((i) => [
    r(String(250 + i), 'Max. motor current', { min: 20, max: 167, level: 3 }),
    pct(String(253 + i), 'Assist gain'),
    speed(String(256 + i), 'Max. forward speed'),
    speed(String(259 + i), 'Max. backward speed'),
    pct(String(264 + i), 'Acceleration'),
  ]),
];

const DRIVE_PRO = [
  {
    title: 'Driving',
    items: [
      r('236', 'Driving mode', { min: 1, max: 4 }),
      r('271', 'Remember support level', { kind: 'bool', min: 0, max: 1, level: 2 }),
      r('270', 'Roll-out', { kind: 'bool', min: 0, max: 1, level: 2 }),
      pct('370', 'Roll-out intensity', 1, 100, 2),
      pct('272', 'Assist-rim travel', 10, 100, 2),
      pct('372', 'Drive-rim travel', 10, 100, 2),
    ],
  },
  ...levelGroups((i) => [
    speed(String(309 + i), 'Drive rim: max. forward speed'),
    speed(String(312 + i), 'Drive rim: max. reverse speed'),
    pct(String(364 + i), 'Drive rim: max. acceleration'),
    pct(String(367 + i), 'Drive rim: max. deceleration'),
    speed(String(209 + i), 'Assist rim: max. forward speed'),
    speed(String(212 + i), 'Assist rim: max. reverse speed'),
    pct(String(264 + i), 'Assist rim: max. acceleration'),
    pct(String(267 + i), 'Assist rim: max. deceleration'),
  ]),
];

// ------------------------------------------------------------------ products

const product = (systemType, name, drive) => ({
  systemType,
  name,
  settings: [
    { title: 'Driving behaviour', groups: drive },
    { title: 'General settings', groups: [GENERAL] },
    { title: 'Battery', groups: [BATTERY_INFO, BATTERY_LIMITS] },
    { title: 'System', groups: [SYSTEM_INFO] },
  ],
  live: [LIVE_DRIVE, LIVE_POWER, LIVE_BATTERY],
  counters: COUNTERS,
  usage: USAGE,
  activity: [{ id: '078', label: 'Charge cycles', unit: 'cycles' }],
  versions: VERSIONS,
  resets: RESETS,
  health: [{ id: '019', sub: '1', label: 'Battery status', match: [{ text: 'charger connected', status: 'attention', message: 'Charger connected' }] }],
});

export const PRODUCTS = {
  200: product(200, 'WheelDrive', DRIVE_STANDARD),
  201: product(201, 'WheelDrive OEM', DRIVE_OEM),
  202: product(202, 'WheelDrive Pro', DRIVE_PRO),
};

// Identity fields (Tools > System identity). Lengths are what the original
// tool enforces for WheelDrive.
export const IDENTITY = [
  { key: 'serviceId', id: '005', sub: '', label: 'Service ID', min: 1, max: 32 },
  { key: 'productType', id: '110', sub: '', label: 'Product type', min: 1, max: 32 },
  { key: 'serial', id: '111', sub: '', label: 'Product serial number', min: 1, max: 16 },
  { key: 'productionDate', id: '115', sub: '', label: 'Production date', kind: 'date' },
  { key: 'facility', id: '009', sub: 'FACILITY', label: 'Facility', min: 0, max: 30 },
  { key: 'location', id: '009', sub: 'LOCATION', label: 'Location', min: 0, max: 31 },
];

export const BATTERY_STATE = ['Idle', 'Charger connected', 'Discharging', 'Charging']; // AT+SP077

// Event log message numbers and how serious they are (1 info, 2 attention, 3 fault).
// The wheel sends the message text itself; these names are only a fallback.
export const LOG_CODES = {
  '002': [2, 'Battery communication error'], '003': [3, 'Drive rim not zero at start'],
  '004': [3, 'Assist rim not zero at start'], '005': [3, 'Drive-rim sensor resistance error'],
  '007': [2, 'Assist rim error'], '008': [2, 'Assist-rim battery empty'], '009': [1, 'Charger connected'],
  '010': [2, 'Release handle open'], '012': [2, 'Input on both rims'], '015': [2, 'Motor sensor error'],
  '016': [2, 'Reduced power, above 50 °C'], '017': [3, 'Assist rim stuck'], '019': [2, 'Abrupt shutdown'],
  '020': [1, 'Charger disconnected'], '021': [2, 'User interface communication error'],
  '022': [2, 'Wiper off error'], '023': [2, 'Voltage above 30 V'], '024': [2, 'Reduced power, below 0 °C'],
  '034': [2, 'Voltage high'], '036': [1, 'Support level 1'], '038': [1, 'Support level 2'], '040': [1, 'Support level 3'],
  '042': [1, 'Connected to service tool'], '052': [1, 'Wheel stopped'], '054': [2, 'Drive rim toggling'],
  '055': [3, 'Drive-rim foil error'], '056': [2, 'BMS error'], '057': [3, 'BMS defect'], '058': [1, 'Charging'],
  '059': [3, 'Motor error'], '060': [3, 'Drive-rim sensor reference error'], '061': [3, 'Drive rim blocked'],
  '062': [3, 'Abrupt power-off'], '064': [3, 'User interface error'], '065': [3, 'Assist rim blocked'],
  '066': [3, 'Wiper error'], '067': [2, 'Input on both rims'], '068': [1, 'Firmware changed'], '069': [1, 'Device type changed'],
};

export const LEVELS = [
  { level: 1, label: 'End user' },
  { level: 2, label: 'Dealer' },
  { level: 3, label: 'Producer' },
  { level: 4, label: 'Factory' },
];

// ------------------------------------------------------------------ helpers

export const cmdKey = (id, sub = '') => `${id}?${sub}`;
export const readCmd = (id, sub = '') => `AT+SP${id}?${sub}`;
export const writeCmd = (id, sub, value) => `AT+SP${id}=${sub ? `${sub}=` : ''}${value}`;

export function toDisplay(reg, raw) {
  if (raw == null || raw === '') return '';
  if (reg.kind === 'number' || reg.kind === 'bool') {
    const n = Number(raw);
    if (!Number.isFinite(n)) return raw;
    return reg.mult > 1 ? String(+(n / reg.mult).toFixed(3)) : String(n);
  }
  return raw;
}

export function toRaw(reg, display) {
  if (reg.kind === 'number' || reg.kind === 'bool') {
    const n = Number(String(display).replace(',', '.'));
    return String(reg.mult > 1 ? Math.round(n * reg.mult) : Math.round(n));
  }
  return String(display);
}

export function validate(reg, display) {
  if (reg.kind === 'number' || reg.kind === 'bool') {
    const n = Number(String(display).replace(',', '.'));
    if (String(display).trim() === '' || !Number.isFinite(n)) return 'Enter a number';
    if (reg.min != null && n < reg.min) return `Minimum is ${reg.min}`;
    if (reg.max != null && n > reg.max) return `Maximum is ${reg.max}`;
    return null;
  }
  if (reg.kind === 'date' && display && !/^\d{4}-\d{2}-\d{2}$/.test(display)) return 'Use YYYY-MM-DD';
  return null;
}

export const kelvinToC = (k) => (Number.isFinite(+k) ? (+k - 273.15).toFixed(1) : '');

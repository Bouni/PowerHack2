# PowerHack

An independent, browser-based service tool for WheelDrive power-assist wheels.
It talks to the wheel over USB using [Web Serial](https://developer.mozilla.org/en-US/docs/Web/API/Web_Serial_API),
so there is nothing to install: open the page, plug in the wheel, press **Connect**.

> **Not affiliated with or endorsed by the manufacturer.** The protocol was worked out
> independently (see [`PROTOCOL.md`](https://github.com/Bouni/PowerHack2/blob/main/PROTOCOL.md)). It has only been tested against the
> built-in simulator so far. Changing settings of a mobility device is at your own risk.

## Features

| Section | What it does |
|---|---|
| Overview | Product, identity, battery state, clock, component versions, health |
| Live values | Speed gauge, support level, battery and controller values with sparklines; record to CSV |
| Settings | All driving and general settings, validated against their ranges, written and read back; backup/restore to JSON |
| Counters | Distances per support level, push counts, error counters; reset individual counters |
| Usage | Service-life bars for distance and push counts |
| Activity | Charge cycles per month for the last 12 months |
| Event log | Full log with severity filter, search and CSV export |
| Terminal | Raw `AT+SP…` console with shorthand (`235` → `AT+SP235?`) |
| Firmware | Installed and published versions; controller update from an Intel HEX file, with recovery for a wheel stuck in the bootloader (**experimental, off until switched on** on the page or in Preferences) |
| Tools | Identity, clock sync, next periodic check, system type, resets |
| History | Snapshots stored in the browser; open offline, export, import, compare two |
| Report | Printable service report of everything read |

The **access level** in the sidebar hides settings meant for dealers or the factory.
**Advanced view** shows extra technical settings.

Supported products: WheelDrive (system type 200), WheelDrive OEM (201) and WheelDrive Pro (202).

## Browser support

Web Serial works in desktop Chrome, Edge, Opera and **Firefox 151+**. Safari and mobile browsers do not
support it. The page must be served over **HTTPS** or from **localhost**.

## Running it

Hosted version: **https://bouni.github.io/PowerHack2/** (deployed from `main` by `.github/workflows/pages.yml`).

It is a static site with no build step and no dependencies. To run it yourself, any web server will do:

```sh
cd app
python3 -m http.server 8000
# open http://localhost:8000
```

For other machines, put the `app/` folder behind any HTTPS server (nginx, Caddy, GitHub Pages, …).

### Firmware version lists

The firmware page shows which firmware the manufacturer publishes. Their update server only
speaks plain HTTP without CORS, so the browser cannot read it from an HTTPS page. Instead
`scripts/fetch-firmware.mjs` fetches the lists and writes `firmware.json` next to the app. The
GitHub Pages workflow runs it on every deploy and once a day. When self-hosting, run it yourself
(for example from cron):

```sh
node scripts/fetch-firmware.mjs app/firmware.json
```

Without the file the page falls back to the state last checked by hand. `app/firmware.json` is
ignored by git, since it contains the manufacturer's data.

### Simulator

Without a wheel, pick a product on the welcome page and press **Try the simulator**, or open
`?demo=200`, `?demo=201` or `?demo=202`. The simulator answers like a real wheel, including the
event log and firmware updates. Snapshots are not saved automatically in simulator mode.

### Linux permissions

Your user needs access to `/dev/ttyACM*` (group `uucp` on Arch, `dialout` on Debian/Ubuntu):

```sh
sudo usermod -aG uucp "$USER"   # log out and in again
```

If ModemManager grabs the port right after plugging in, add a udev rule:

```
# /etc/udev/rules.d/99-wheeldrive.rules
ATTRS{idVendor}=="04d8", ATTRS{idProduct}=="000a", ENV{ID_MM_DEVICE_IGNORE}="1"
```

## Tests

```sh
node --test app/tests/*.test.mjs
```

The tests cover reply parsing, value scaling, the bootloader framing and CRC, and full sessions
against the simulator (every register of every product, log wrap-around, a complete firmware update).

## Not included

- Cloud, licensing and remote-service features of the original software.
- Battery (BMS) event and cut-off logs: the original only offers them for other product lines.
- Translations: the interface is English only.

## Code layout

```
index.html          page shell
css/app.css         styles (dark and light theme)
js/app.js           app state, connection handling, navigation
js/protocol.js      Web Serial client: login, command queue, retries
js/registers.js     register map for each product
js/bootloader.js    firmware update protocol
js/sim.js           simulated wheel and serial port
js/store.js         snapshots (IndexedDB) and preferences
js/report.js        printable report
js/ui.js            DOM helpers, dialogs, charts
js/views/*.js       one module per section
tests/              Node tests
```

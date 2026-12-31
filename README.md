# PowerHack2

**▶ Open the app: [bouni.github.io/PowerHack2](https://bouni.github.io/PowerHack2/)** · [Try it with the simulator](https://bouni.github.io/PowerHack2/?demo=200)

An open, browser-based service tool for **WheelDrive power-assist wheelchair wheels**.
It connects to the wheel over USB straight from the browser using Web Serial: no installer,
no Windows, no account.

As requested here: [We built a wheelchair out of scraps and spite (40C3)](https://media.ccc.de/v/40c3-3107-we-built-a-wheelchair-out-of-scraps-and-spite)

![Overview page](docs/screenshots/overview.png)

> [!WARNING]
> This project is **not affiliated with or endorsed by the manufacturer**. The protocol was worked out
> independently and the app has so far **only been tested against its built-in simulator**, not a real
> wheel. You change the settings of a mobility device at your own risk. Firmware updates are
> experimental and can leave the wheel unusable.

## What's in this repository

| Path | Contents |
|---|---|
| [`PROTOCOL.md`](PROTOCOL.md) | The USB protocol: connection, login, `AT+SP…` commands, register tables, bootloader |
| [`app/`](app/) | The web app (plain HTML, CSS and JavaScript, no build step) |
| [`docs/screenshots/`](docs/screenshots/) | The screenshots below |

## Features

- **Connect and read everything** from WheelDrive, WheelDrive OEM and WheelDrive Pro wheels.
- **Watch live values**: speed, support level, battery and controller readings.
- **Change settings** with range checks, a review of every change before writing, and read-back to confirm.
- **Back up and restore** settings as JSON.
- **Service data**: counters, service-life usage, monthly activity and the full event log.
- **Maintenance**: owner details, clock sync, next service date, resets and firmware updates.
- **History**: every read-out can be stored in the browser, opened offline later and compared.
- **Printable service report.**
- **Simulator** to try every feature without a wheel.
- Access levels (end user to factory), an advanced view, and dark and light themes.

## Screenshots

All screenshots show the built-in simulator.

### Welcome

Connect a wheel, start the simulator, or open an earlier read-out.

![Welcome page](docs/screenshots/welcome.png)

### Overview

Identity, battery, clock, firmware versions and health at a glance (shown above in dark mode).

![Overview in light mode](docs/screenshots/overview-light.png)

### Live values

Speed gauge and live readings with sparklines; can be recorded to CSV.

![Live values page](docs/screenshots/live.png)

### Settings

Every driving and general setting, with its register number and allowed range.

![Settings page](docs/screenshots/settings.png)

### Counters

Distances per support level, push counts and error counters, each resettable.

![Counters page](docs/screenshots/counters.png)

### Usage

How much of the expected service life has been used.

![Usage page](docs/screenshots/usage.png)

### Activity

Charge cycles for each of the last twelve months.

![Activity page](docs/screenshots/activity.png)

### Event log

The wheel's event log with severity filter, search and CSV export.

![Event log page](docs/screenshots/log.png)

### Terminal

Send raw `AT+SP…` commands and see the wheel's replies.

![Terminal page](docs/screenshots/terminal.png)

### Firmware

Controller firmware update from an Intel HEX file, with recovery for a wheel stuck in the bootloader.

![Firmware page](docs/screenshots/firmware.png)

### Tools

Owner details, clock, next periodic check, system type and resets.

![Tools page](docs/screenshots/tools.png)

### History

Stored read-outs, grouped by wheel; open, export, import or compare them.

![History page](docs/screenshots/history.png)

## Getting started

1. Open **[bouni.github.io/PowerHack2](https://bouni.github.io/PowerHack2/)** in a desktop browser with
   Web Serial: **Chrome, Edge, Opera or Firefox 151+** (not Safari, not mobile).
2. Plug the wheel into the computer with its USB service cable and switch it on.
3. Press **Connect** and pick the wheel's serial port.

On Linux your user needs access to the serial port (group `uucp` on Arch, `dialout` on Debian/Ubuntu).
See [`app/README.md`](app/README.md) for details, for running the app on your own server, and for the tests.

## Not included

- The original software's cloud, licensing and remote-service features.
- Battery (BMS) event logs, which the original only offers for other product lines.
- Translations: the app is English only.

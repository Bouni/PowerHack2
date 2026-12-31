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
> experimental, can leave the wheel unusable, and are switched off until you switch them on.
>
> If your wheel was provided by your health insurer (Krankenkasse), it may belong to them.
> Ask them before changing settings or firmware.

## What's in this repository

| Path | Contents |
|---|---|
| [`PROTOCOL.md`](PROTOCOL.md) | The USB protocol: connection, login, `AT+SP…` commands, register reference, bootloader, verification status |
| [`app/`](app/) | The web app (plain HTML, CSS and JavaScript, no build step) |
| [`scripts/`](scripts/) | Fetching the published firmware lists; generating the register reference |
| [`docs/screenshots/`](docs/screenshots/) | The screenshots below |

## Features

- **Connect and read everything** from WheelDrive, WheelDrive OEM and WheelDrive Pro wheels.
- **Watch live values**: speed, support level, battery and controller readings.
- **Change settings** with range checks, a review of every change before writing, and read-back to confirm.
- **Back up and restore** settings as JSON.
- **Service data**: counters, service-life usage, monthly activity and the full event log.
- **Maintenance**: owner details, clock sync, next service date and resets.
- **Firmware**: installed versions, the versions the manufacturer publishes, and (off by default,
  experimental) controller firmware updates.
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

Installed versions, where to get the firmware and what the manufacturer publishes. Updating from an
Intel HEX file is switched off until you enable it, because it has never been tested on a real wheel.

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

## Help wanted: verify the protocol

Nothing has been checked against a real wheel yet. If you have one, a recorded session helps most:
see [How to verify](PROTOCOL.md#how-to-verify) in `PROTOCOL.md`, and open an issue with what you
find (without your wheel's serial numbers).

## Legal notes

- **Licence:** [MIT](LICENSE). The software comes without any warranty.
- **Non-commercial:** this is a free hobby project. Nothing is sold, and there is no paid support
  or service. It is not a medical device and not meant for professional care providers; they are
  bound by the operator rules for medical devices (MPBetreibV).
- **Independent:** not affiliated with, authorised or endorsed by the manufacturer. Product names are
  used only to say which devices the tool works with.
- **No vendor material:** the repository contains no code, binaries, documentation, texts or data
  files of the original software, and no firmware. The protocol was worked out for interoperability
  (§ 69e UrhG); all names and descriptions are this project's own. The hosted app links to firmware
  on the manufacturer's server and shows its published version list, but never hosts firmware.
- **Your data:** everything the app reads stays in your browser. Nothing is sent anywhere.

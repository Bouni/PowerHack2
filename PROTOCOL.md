# USB protocol of WheelDrive power-assist wheels

This document describes how a computer talks to a WheelDrive wheel over USB. It exists so that
independent software, such as the PowerHack web app in this repository, can work with the wheels.

It was worked out from the manufacturer's PowerTalk 1.1.5.2 Windows program, for interoperability
only (§ 69e UrhG, Art. 6 of Directive 2009/24/EC). No code, texts or data files of that program
are part of this repository. All names and descriptions here are this project's own.

> [!IMPORTANT]
> **Not yet verified on a real wheel.** Everything below is inferred from how the original program
> behaves. See [section 8](#8-verification-status) for what still needs to be confirmed and how to
> check it by recording USB traffic.

## 1. Transport

The wheel appears as a **USB CDC virtual serial port** (`/dev/ttyACM*` or `/dev/ttyUSB*` on Linux,
a COM port on Windows). Two USB IDs are used:

| Interface | VID:PID | Notes |
|---|---|---|
| Microchip CDC | `04D8:000A` | Current hardware |
| FTDI FT232 | `0403:6001` | Older USB cable |

Serial settings: **115200 baud, 8N1, no flow control, RTS on**. Commands and replies are plain
ASCII text.

The original program discards anything already waiting on the port, and closes and reopens the
port twice with 250 ms pauses before logging in. Whether the wheel needs this is not known.

## 2. Login

1. Send one byte, `0x04`.
2. Wait about 100 ms.
3. Send the password **`WmRjKvs8\r`**. It is the same for every wheel.
4. The wheel answers with data ending in `\r\nOK\r\n`, within about 1.5 s.

After that the wheel accepts commands.

## 3. Commands and replies

Each request is one line ending in a carriage return only (no line feed):

```
AT+SPnnn?[sub]\r           read
AT+SPnnn=[sub=]value\r     write
```

- `nnn` is a three-digit register number with leading zeros, such as `000`, `030` or `235`.
- `sub` is an optional sub-command or index, such as `MAIN`, `UI`, `M1`…`M12`, `T`, `FACILITY`,
  `RESET_DRIVING` or `11`.
- The first 8 characters (`AT+SPnnn`) identify the command and are used to match a reply to its
  request.

The wheel echoes the command, then the value, then a status line:

```
AT+SPnnn?<value>\r\nOK\r\n
AT+SPnnn?\r\nERROR\r\n
```

- A reply is complete when `\r\n` is followed by `OK\r\n` or `ERROR\r\n`.
- The value is everything after the echoed command. A reply shorter than the command counts as an
  error. An empty value means "no value".
- Whether the 9th character of the echo is `?` or something else is not known; it does not matter
  for parsing because only the length is used.

**Timing:** one command at a time. The original program waits **200 ms** for a reply and repeats
the command on a timeout or `ERROR`. Values that change quickly are polled every
`max(250 ms, 30 ms × number of values)`, slower status values every 5 s.

## 4. Values

- **Writing:** replace the `?` of the read command with `=`. `AT+SP236?` becomes `AT+SP236=3`;
  `AT+SP009?FACILITY` becomes `AT+SP009=FACILITY=<text>`.
- **Scaling:** raw value on the wire = displayed value × multiplier. For example, current speed
  (`235`) has multiplier 10, so a raw `57` is 5.7 km/h. Distances have multiplier 1000, so they are
  sent in metres. Battery temperature has multiplier 10 and is in kelvin.
- Times are sent as `h:m:s`, dates as `yyyy-MM-dd`.

## 5. Common commands (all products)

| Command | Purpose |
|---|---|
| `AT+SP000?MAIN` / `AT+SP000?UI` | Firmware version of the controller or the user interface |
| `AT+SP001?` | Firmware build date |
| `AT+SP002?` / `AT+SP002=yyyy-MM-dd HH:mm:ss` | Read or set the wheel's clock |
| `AT+SP003=MAIN` | Restart the controller into its bootloader (section 6) |
| `AT+SP004=RESET_DRIVING`, `=FACTORY_RESET`, `=RESTORE` | Reset driving settings, reset everything to factory state, or restore the settings backup stored in the wheel |
| `AT+SP007=RESET` | Restart (used after changing the system type) |
| `AT+SP008?MAIN` / `AT+SP008?UI` | Hardware revision of the controller or the user interface |
| `AT+SP019?1` | Battery status text; contains "charger connected" while charging |
| `AT+SP030?` | **System type:** `200` WheelDrive, `201` WheelDrive OEM, `202` WheelDrive Pro |
| `AT+SP030=ID=<n>` | Change the system type, then `AT+SP007=RESET` |
| `AT+SP047?` | Number of event log entries written so far |
| `AT+SP060?` | Number of entries the log can hold (it is a ring buffer) |
| `AT+SP062?<n>` | Log entry in slot `n`: `<date> <time> <info> <code> <message number, 3 digits> <text>` |
| `AT+SP085?` | Battery (BMS) firmware version |
| `AT+SP112?` | Unique device identifier |
| `AT+SP114?` / `=` | Date of the next periodic check |
| `AT+SP298?` | Manufacturer serial number |

**Reading the log:** with `count` = `047` and `max` = `060`, the k-th newest entry (k = 0, 1, …) is
number `count − 1 − k`. Its slot is that number if `count ≤ max`, otherwise that number modulo `max`.

### Example session

```
→ 04
→ WmRjKvs8\r
← \r\nOK\r\n
→ AT+SP030?\r
← AT+SP030?200\r\nOK\r\n          WheelDrive
→ AT+SP000?MAIN\r
← AT+SP000?MAIN4.500\r\nOK\r\n
→ AT+SP235?\r
← AT+SP235?57\r\nOK\r\n           5.7 km/h
→ AT+SP218=10\r                   set the speed limit to 10 km/h
← AT+SP218=10\r\nOK\r\n
```

The replies are inferred, not recorded from a wheel. The version format `4.500` is inferred from
the manufacturer's firmware version list, which the original program compares with this reply.

## 6. Firmware update (bootloader)

Only the controller can be updated; the user interface and the battery report their versions but
have no update path.

1. Send `AT+SP003=MAIN`. The controller restarts into a serial bootloader on the same port, still
   at 115200 8N1.
2. Send `\r\n` and discard whatever comes back.
3. From then on the link uses binary frames:
   `SOH (0x01) <payload> <CRC lo> <CRC hi> EOT (0x04)`.
   Any `0x01`, `0x04` or `0x10` inside the payload or the CRC is preceded by `DLE (0x10)`.
4. The CRC is CRC-16/XMODEM (polynomial 0x1021, start value 0, not reflected), computed over the
   payload before escaping.
5. The first payload byte is the command:

   | Byte | Command |
   |---|---|
   | 1 | Read boot info (bootloader version, device) |
   | 2 | Erase flash |
   | 3 | Program flash (one Intel HEX record per frame, as raw bytes) |
   | 4 | Read CRC (start address u32 LE, size u32 LE; reply CRC u16 LE) |
   | 5 | Jump to the application |
   | 6 | Read additional info |

6. Firmware comes as Intel HEX. A file may contain several images marked `#start <chip>` …
   `#end <chip>` for different controller chips (`dsPIC33EP256MU810`, `dsPIC33EP512MU810`,
   `PIC32MX550F256L`, `PIC32MX570F512L`); only the image for the chip that "Read boot info" reports is
   flashed. WheelDrive controllers use the dsPIC33 variant.

The manufacturer publishes the files under `http://powertalk.indes.eu/firmware/wd/main/`, with the
list in `firmware_versions.xml`. Flashing can make the controller unusable. Treat this section as
reference only.

## 7. Register reference

<!-- register-table:start -->
Generated from `app/js/registers.js` by `scripts/register-table.mjs`; do not edit by hand.
Names are this project's own. Products: WD = WheelDrive (200), OEM = WheelDrive OEM (201),
Pro = WheelDrive Pro (202). Level is the lowest access level that shows the setting
(1 end user, 2 dealer, 3 service, 4 factory).

### Identity

Read and write, all products.

| Register | Name | Length or format |
|---|---|---|
| `005` | Service ID | 1–32 characters |
| `110` | Product type | 1–32 characters |
| `111` | Product serial number | 1–16 characters |
| `115` | Production date | date |
| `009` `FACILITY` | Facility | 0–30 characters |
| `009` `LOCATION` | Location | 0–31 characters |

### Live values

Read repeatedly while the live page is open.

| Register | Group | Name | Unit | Range | Raw = value × | Products |
|---|---|---|---|---|---|---|
| `071` | Battery | Battery temperature | K |  | 10 | all |
| `072` | Battery | Battery voltage | mV |  |  | all |
| `073` | Battery | Battery current | mA |  |  | all |
| `074` | Battery | State of charge | % |  |  | all |
| `075` | Battery | Remaining capacity | mAh |  |  | all |
| `097` | Battery | Last 10 cut-off reasons |  |  |  | all |
| `227` | Power | Sensor box battery voltage | mV |  |  | all |
| `228` | Drive | Handle detection |  |  |  | all |
| `229` | Drive | System temperature | °C |  |  | all |
| `231` | Power | BMS communication status |  |  |  | all |
| `232` | Power | Controller battery voltage | mV |  |  | all |
| `233` | Power | Controller battery current | mA |  |  | all |
| `235` | Drive | Current speed | km/h |  | 10 | all |
| `237` | Drive | Active speed mode |  |  |  | all |

### Settings

Ranges are display values, before the multiplier. "Write: no" means the app only reads it.

| Register | Group | Name | Unit | Range | Raw = value × | Write | Level | Products |
|---|---|---|---|---|---|---|---|---|
| `001` | System information | Firmware build date |  |  |  | no | 4 | all |
| `076` | Battery protection | Full charge capacity | mAh | 3000–10000 |  | yes | 4 | all |
| `079` | Battery information | Design capacity | mAh |  |  | no | 4 | all |
| `080` | Battery information | Design voltage | mV |  |  | no | 4 | all |
| `081` | Battery information | Battery manufacture date |  |  |  | yes | 4 | all |
| `082` | Battery information | BMS serial number |  |  |  | yes | 4 | all |
| `083` | Battery information | Battery manufacturer |  |  |  | no | 4 | all |
| `084` | Battery information | BMS device name |  |  |  | no | 4 | all |
| `086` | Battery protection | Battery full voltage | mV | 15000–45000 |  | yes | 4 | all |
| `087` | Battery protection | Battery empty voltage | mV | 15000–45000 |  | yes | 4 | all |
| `088` | Battery protection | Low-voltage cut-off | mV | 15000–45000 |  | yes | 4 | all |
| `089` | Battery protection | Charge over-voltage cut-off | mV | 15000–45000 |  | yes | 4 | all |
| `090` | Battery protection | Charge over-voltage release | mV | 15000–45000 |  | yes | 4 | all |
| `091` | Battery protection | Charge over-current cut-off | mA | 2000–5000 |  | yes | 4 | all |
| `092` | Battery protection | Discharge over-current cut-off | mA | 10000–25000 |  | yes | 4 | all |
| `093` | Battery protection | Over-temperature cut-off | K | 308–338 | 10 | yes | 4 | all |
| `094` | Battery protection | Over-temperature release | K | 298–328 | 10 | yes | 4 | all |
| `098` | Battery protection | Low-voltage cut-off release | mV | 15000–45000 |  | yes | 4 | all |
| `099` | Battery protection | Discharge over-current release | mA | 0–23000 |  | yes | 4 | all |
| `112` | System information | Unique device identifier |  |  |  | no | 1 | all |
| `200` | Custom support level 1 | Motor power |  | 1–6 |  | yes | 2 | WD |
| `201` | Custom support level 2 | Motor power |  | 1–6 |  | yes | 2 | WD |
| `202` | Custom support level 3 | Motor power |  | 1–6 |  | yes | 2 | WD |
| `203` | Custom support level 1 | Assist-rim sensitivity |  | 1–6 |  | yes | 2 | WD |
| `204` | Custom support level 2 | Assist-rim sensitivity |  | 1–6 |  | yes | 2 | WD |
| `205` | Custom support level 3 | Assist-rim sensitivity |  | 1–6 |  | yes | 2 | WD |
| `209` | Custom support level 1 | Max. forward speed (step) |  | 1–6 |  | yes | 2 | WD |
| `209` | Custom support level 1 | Assist rim: max. forward speed | km/h | 1–6 | 10 | yes | 3 | Pro |
| `210` | Custom support level 2 | Max. forward speed (step) |  | 1–6 |  | yes | 2 | WD |
| `210` | Custom support level 2 | Assist rim: max. forward speed | km/h | 1–6 | 10 | yes | 3 | Pro |
| `211` | Custom support level 3 | Max. forward speed (step) |  | 1–6 |  | yes | 2 | WD |
| `211` | Custom support level 3 | Assist rim: max. forward speed | km/h | 1–6 | 10 | yes | 3 | Pro |
| `212` | Custom support level 1 | Assist rim: max. reverse speed | km/h | 1–6 | 10 | yes | 3 | Pro |
| `213` | Custom support level 2 | Assist rim: max. reverse speed | km/h | 1–6 | 10 | yes | 3 | Pro |
| `214` | Custom support level 3 | Assist rim: max. reverse speed | km/h | 1–6 | 10 | yes | 3 | Pro |
| `215` | General | Automatic switch-off | min | 1–200 |  | yes | 1 | all |
| `216` | General | Beeps |  | 0–1 |  | yes | 1 | all |
| `218` | General | Speed limit | km/h | 1–15 |  | yes | 2 | all |
| `222` | General | Wheel side (left/right) |  |  |  | yes | 3 | all |
| `236` | Driving | Driving mode |  | 1–4 |  | yes | 1 | all |
| `250` | Custom support level 1 | Max. motor current |  | 20–167 |  | yes | 3 | OEM |
| `251` | Custom support level 2 | Max. motor current |  | 20–167 |  | yes | 3 | OEM |
| `252` | Custom support level 3 | Max. motor current |  | 20–167 |  | yes | 3 | OEM |
| `253` | Custom support level 1 | Assist gain | % | 1–100 |  | yes | 3 | OEM |
| `254` | Custom support level 2 | Assist gain | % | 1–100 |  | yes | 3 | OEM |
| `255` | Custom support level 3 | Assist gain | % | 1–100 |  | yes | 3 | OEM |
| `256` | Custom support level 1 | Max. forward speed | km/h | 1–6 | 10 | yes | 3 | OEM |
| `257` | Custom support level 2 | Max. forward speed | km/h | 1–6 | 10 | yes | 3 | OEM |
| `258` | Custom support level 3 | Max. forward speed | km/h | 1–6 | 10 | yes | 3 | OEM |
| `259` | Custom support level 1 | Max. backward speed | km/h | 1–6 | 10 | yes | 3 | OEM |
| `260` | Custom support level 2 | Max. backward speed | km/h | 1–6 | 10 | yes | 3 | OEM |
| `261` | Custom support level 3 | Max. backward speed | km/h | 1–6 | 10 | yes | 3 | OEM |
| `262` | Driving | Brake factor | % | 0–200 |  | yes | 3 | OEM |
| `264` | Custom support level 1 | Acceleration | % | 1–100 |  | yes | 3 | OEM |
| `264` | Custom support level 1 | Assist rim: max. acceleration | % | 1–100 |  | yes | 3 | Pro |
| `265` | Custom support level 2 | Acceleration | % | 1–100 |  | yes | 3 | OEM |
| `265` | Custom support level 2 | Assist rim: max. acceleration | % | 1–100 |  | yes | 3 | Pro |
| `266` | Custom support level 3 | Acceleration | % | 1–100 |  | yes | 3 | OEM |
| `266` | Custom support level 3 | Assist rim: max. acceleration | % | 1–100 |  | yes | 3 | Pro |
| `267` | Custom support level 1 | Assist rim: max. deceleration | % | 1–100 |  | yes | 3 | Pro |
| `268` | Custom support level 2 | Assist rim: max. deceleration | % | 1–100 |  | yes | 3 | Pro |
| `269` | Custom support level 3 | Assist rim: max. deceleration | % | 1–100 |  | yes | 3 | Pro |
| `270` | Driving | Roll-out |  | 0–1 |  | yes | 2 | Pro |
| `271` | Driving | Remember support level |  | 0–1 |  | yes | 2 | Pro |
| `272` | Driving | Assist-rim travel | % | 10–100 |  | yes | 2 | Pro |
| `298` | System information | Manufacturer serial number |  |  |  | no | 4 | all |
| `309` | Custom support level 1 | Drive rim: max. forward speed | km/h | 1–6 | 10 | yes | 3 | Pro |
| `310` | Custom support level 2 | Drive rim: max. forward speed | km/h | 1–6 | 10 | yes | 3 | Pro |
| `311` | Custom support level 3 | Drive rim: max. forward speed | km/h | 1–6 | 10 | yes | 3 | Pro |
| `312` | Custom support level 1 | Drive rim: max. reverse speed | km/h | 1–6 | 10 | yes | 3 | Pro |
| `313` | Custom support level 2 | Drive rim: max. reverse speed | km/h | 1–6 | 10 | yes | 3 | Pro |
| `314` | Custom support level 3 | Drive rim: max. reverse speed | km/h | 1–6 | 10 | yes | 3 | Pro |
| `364` | Custom support level 1 | Drive rim: max. acceleration | % | 1–100 |  | yes | 3 | Pro |
| `365` | Custom support level 2 | Drive rim: max. acceleration | % | 1–100 |  | yes | 3 | Pro |
| `366` | Custom support level 3 | Drive rim: max. acceleration | % | 1–100 |  | yes | 3 | Pro |
| `367` | Custom support level 1 | Drive rim: max. deceleration | % | 1–100 |  | yes | 3 | Pro |
| `368` | Custom support level 2 | Drive rim: max. deceleration | % | 1–100 |  | yes | 3 | Pro |
| `369` | Custom support level 3 | Drive rim: max. deceleration | % | 1–100 |  | yes | 3 | Pro |
| `370` | Driving | Roll-out intensity | % | 1–100 |  | yes | 2 | Pro |
| `372` | Driving | Drive-rim travel | % | 10–100 |  | yes | 2 | Pro |

### Counters

Read; each can be reset by writing `0`.

| Register | Group | Name | Unit | Range | Raw = value × | Products |
|---|---|---|---|---|---|---|
| `050` | Battery | BMS communication errors |  |  |  | all |
| `096` | Battery | Charge events |  |  |  | all |
| `224` | Use and faults | Highest speed reached | km/h |  | 10 | all |
| `225` | Distance | Total distance | km |  | 1000 | all |
| `225` `11` | Support level 1 | Total distance | km |  | 1000 | all |
| `225` `22` | Support level 2 | Total distance | km |  | 1000 | all |
| `225` `33` | Support level 3 | Total distance | km |  | 1000 | all |
| `226` | Use and faults | Unexpected power-offs |  |  |  | all |
| `238` | Use and faults | Assist-rim pushes |  |  |  | all |
| `239` | Use and faults | Drive-rim pushes |  |  |  | all |
| `240` | Distance | Assist-rim distance | km |  | 1000 | all |
| `240` `11` | Support level 1 | Assist-rim distance | km |  | 1000 | all |
| `240` `22` | Support level 2 | Assist-rim distance | km |  | 1000 | all |
| `240` `33` | Support level 3 | Assist-rim distance | km |  | 1000 | all |
| `241` | Distance | Drive-rim distance | km |  | 1000 | all |
| `241` `11` | Support level 1 | Drive-rim distance | km |  | 1000 | all |
| `241` `22` | Support level 2 | Drive-rim distance | km |  | 1000 | all |
| `241` `33` | Support level 3 | Drive-rim distance | km |  | 1000 | all |
| `242` | Use and faults | Foil sensor errors |  |  |  | all |
| `243` | Use and faults | Hall sensor errors |  |  |  | all |

### Service life

Read. The maximum is the expected service life used for the usage bars.

| Register | Group | Name | Unit | Maximum | Raw = value × | Products |
|---|---|---|---|---|---|---|
| `225` |  | Total distance | km | 25000 | 1000 | all |
| `238` |  | Assist-rim pushes |  | 300000 |  | all |
| `239` |  | Drive-rim pushes |  | 300000 |  | all |

### Activity

`078` with sub-command `M1`…`M12` returns the charge cycles counted in that calendar month
(`M1` = January) over the last twelve months; `T` returns the lifetime total.
<!-- register-table:end -->

## 8. Verification status

| Topic | Status |
|---|---|
| USB IDs, serial settings | Inferred |
| Login sequence and password | Inferred |
| Reply format, echo, `OK` / `ERROR` | Inferred; the 9th character of the echo is unknown |
| Controller firmware version format (`4.500`) | Inferred from the published version list |
| User interface and battery version formats | Unknown |
| Register numbers, units, multipliers, ranges | Inferred |
| Event log line format | Inferred |
| Bootloader frames and commands | Inferred; never run against a real controller |

### How to verify

The safest way to confirm the protocol is to watch the traffic of a real session. Recording USB
traffic is observation of a program's behaviour, which § 69d (3) UrhG allows to every lawful user.

**With PowerHack:** open **Terminal**, switch on *Show all traffic*, use the app for a while
(connect, open each page), then press **Save**. The saved log shows every command and the exact
reply bytes, with control characters made visible.

**With the original program, on Linux:** run it in a Windows VM with the wheel passed through, and
record on the host with Wireshark:

```sh
sudo modprobe usbmon
lsusb | grep -iE '04d8:000a|0403:6001'      # note the bus number, e.g. Bus 003
sudo wireshark -k -i usbmon3                 # usbmon<bus number>
```

Filter on `usb.capdata` to see the serial data. Please open an issue with anything that differs from
this document. Leave out the serial numbers and the identity fields of your wheel.

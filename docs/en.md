# CNCjs

Follow from Gladys the CNC mills, routers and lasers driven by
[CNCjs](https://cnc.js.org/): machine state, positions, job progress, time
left, and scene triggers when a job starts, pauses, ends or when the machine
goes into alarm. Grbl, Smoothieware, TinyG, g2core and Marlin
controllers, as CNCjs drives them.

Developed without the hardware: feedback welcome. It was tested against a real
CNCjs 1.14.2 driving a simulated Grbl 1.1.

> **Safety.** A CNC machine or a laser can hurt, start a fire or break itself.
> Gladys never starts a job. Remote control (pause, resume, stop) is off by
> default: allow it only if nobody can be hurt when the spindle or the laser
> starts again, and never rely on Gladys as an emergency stop: use the
> machine's own.

## Prerequisites

- A recent CNCjs (tested with 1.14.2; the API it uses exists since 2019), reachable from Gladys on your network (port 8000 by
  default).
- The serial port of your machine **open in CNCjs** (Connection widget, then
  Open). It stays open when you close the browser. The integration only reads
  the ports CNCjs has open: it never opens nor closes one.
- If CNCjs has user accounts (Settings, User Accounts), a user name and its
  password. Without any account, nothing is needed.

## Configuration

| Field                        | Role                                                                                                                                            |
| ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| CNCjs address                | The address you open CNCjs with: `192.168.1.20` (port 8000 is added), `192.168.1.20:8080`, or a full `http://…` address behind a reverse proxy. |
| User name, password          | Only when CNCjs has user accounts.                                                                                                              |
| Allow pause, resume and stop | Off by default (read only). On: the device pause button, the widget buttons and the scene action.                                               |
| Language                     | Language of the feature names (set when a device is added) and of the texts created by the integration.                                         |

**Test the connection** lists the machines connected in CNCjs, their state and
their job.

The integration reads CNCjs every 2 seconds (a few kilobytes on your network)
while it answers, every 10 seconds otherwise. CNCjs has no quota.

## The machine device

Each serial port open in CNCjs becomes a device in the Discovery tab, named
after the port (`CNCjs ttyUSB0`). A machine switched off (port closed) keeps
its device: it shows Disconnected. Use the `/dev/serial/by-id/…` path of the
port in CNCjs if your machine sometimes changes from `ttyUSB0` to `ttyUSB1`:
the device follows the port path.

| Feature                      | Content                                                                                 |
| ---------------------------- | --------------------------------------------------------------------------------------- |
| State                        | Idle, Running, Hold, Jogging, Alarm, Door open, Homing, Check mode, Sleep, Disconnected |
| G-code file                  | Name of the loaded file                                                                 |
| Connected to CNCjs           | 1 while CNCjs has the port open                                                         |
| Job progress                 | Percentage of lines acknowledged by the controller; 100 % once completed                |
| Lines sent, Lines in the job | Lines sent by CNCjs and size of the job                                                 |
| Elapsed time, Time left      | In minutes; time left as estimated by CNCjs                                             |
| Machine position X, Y, Z     | In millimetres (converted when Grbl reports inches)                                     |
| Work position X, Y, Z        | In millimetres                                                                          |
| Pause                        | Only with remote control allowed: pauses the running job                                |

While the machine moves, the positions and the line counter are sent every 15
seconds at most (Gladys takes 300 states a minute); they are sent at once when
it stops.

## Dashboard widget

**CNCjs machine** shows the job progress, the time left and the work position
as live tiles, the state, the file, why the job is paused (program pause M0,
tool change M6, error, door), the lines, the elapsed time and when the job
should end. With remote control allowed, it offers the buttons that fit:
Pause and Stop while running, Resume and Stop while paused. Resume and Stop ask
for a confirmation. The position tiles and the buttons can be hidden in the
widget settings.

## Scene triggers

| Trigger          | When                                       | Filters                                                   | Variables                                             |
| ---------------- | ------------------------------------------ | --------------------------------------------------------- | ----------------------------------------------------- |
| Job started      | A job starts                               | Machine                                                   | machine, file                                         |
| Job finished     | A job ends                                 | Machine, outcome (completed, stopped, interrupted)        | machine, file, outcome, duration, duration_minutes    |
| Job paused       | A job is paused, or held by the controller | Machine, reason (user, program, tool change, error, door) | machine, file, reason, message (G-code line or error) |
| Machine in alarm | The controller goes into alarm             | Machine                                                   | machine, file                                         |

"Interrupted" means the serial port closed during the job (machine switched
off, cable unplugged). A short network outage between Gladys and CNCjs is not
an event: the job is compared again when CNCjs answers.

## Scene actions

**Pause, resume or stop a CNC job** (remote control allowed only): pause is
the Pause button of CNCjs (a feed hold), resume its Resume button (a cycle
start), stop its Stop button (feed hold, then a soft reset). The action fails,
with a message, when there is nothing to pause, resume or stop, when the
machine is in alarm or its door is open, or when CNCjs does not show the
result within 5 seconds.

## Scene examples

- Job started: switch on the dust extractor and the workshop lights. Job
  finished: switch them off two minutes later.
- Job paused with the reason "tool change": send a message "Change the tool
  on {{machine}}".
- Machine in alarm: send a message, and switch off the plug of the laser
  air assist.

## Troubleshooting

- **CNCjs does not answer**: check the address in a browser from the Gladys
  host. CNCjs listens on all addresses when started with `--host 0.0.0.0`.
- **CNCjs refused the address of Gladys**: CNCjs only accepts private network
  addresses unless remote access is allowed in its settings.
- **CNCjs refused the user name or the password**: the account must be enabled
  in CNCjs (Settings, User Accounts).
- **No device**: open the serial port of the machine in CNCjs, then run a scan
  in the Discovery tab.
- **A command fails with "CNCjs did not confirm"**: look at the machine and at
  the CNCjs console before trying again.
- Logs: in Gladys, Integrations, CNCjs, Logs. `LOG_LEVEL=debug` shows every
  read.

## Limits

- No job start, no jog, no homing, no G-code from Gladys, on purpose.
- X, Y and Z only (no rotary A, B, C axes).
- Pause and stop act like the CNCjs buttons, which depend on the controller:
  Grbl and TinyG hold the motion at once (stop then resets the controller);
  Smoothieware suspends on pause, but its stop lets the moves already sent
  finish; Marlin only stops sending lines, the moves already sent finish,
  spindle or laser on.
- A stop during the very last moves of a job can be reported as completed:
  CNCjs counts a job done once the controller acknowledged its last line.
- Marlin reports no machine state nor machine position: its state comes from
  the job.
- The integration polls CNCjs: an event shorter than 2 seconds (a pause
  immediately resumed) can be missed.
- Tested with a simulated Grbl, not with a real machine: feedback welcome.

Not affiliated with the CNCjs project.

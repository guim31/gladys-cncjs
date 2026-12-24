# CNCjs for Gladys Assistant

An external integration for [Gladys Assistant](https://gladysassistant.com)
that follows the CNC mills, routers and lasers driven by
[CNCjs](https://cnc.js.org/) (Grbl, Smoothieware, TinyG, g2core, Marlin), on
your local network.

**Developed without the hardware: feedback welcome.** It was tested against a
real CNCjs 1.14.2 driving the Grbl 1.1 simulator of the CNCjs repository, not
against a real machine.

> **Safety.** Gladys never starts a job, never jogs, never sends G-code.
> Remote control (pause, resume, stop) is off by default. Never rely on Gladys
> as an emergency stop.

## Features

- One device per serial port open in CNCjs: machine state (Idle, Running,
  Hold, Alarm, Door open, Homing...), connected to CNCjs, G-code file, job
  progress, lines sent and in the job, elapsed time, time left, machine and
  work positions X, Y, Z in millimetres. A machine switched off keeps its
  device (Disconnected).
- Scene triggers: **job started**, **job finished** (completed, stopped or
  interrupted), **job paused** (by a user, the program M0/M1, a tool change M6,
  a controller error, the safety door) and **machine in alarm**.
- Remote control, off by default: a pause button on the device, a scene action
  to pause, resume or stop a job, never to start one.
- A dashboard widget: progress, time left, work position, why the job is
  paused, when it should end, and pause, resume and stop buttons (resume and
  stop confirmed) when remote control is allowed.
- CNCjs user accounts supported; "Test the connection" lists the machines.
- English, French, German and Spanish.

## Requirements

- Gladys Assistant 5.1.0 or later.
- A recent CNCjs (tested with 1.14.2), reachable from Gladys (port 8000 by default), with the
  serial port of the machine open (the integration never opens nor closes a
  port).

## Installation

In Gladys: **Integrations → Install from GitHub**, then enter
`https://github.com/guim31/gladys-cncjs`. Enter the address of CNCjs, and a
user name and password if CNCjs has user accounts. The machines appear in the
Discovery tab. See [`docs/en.md`](docs/en.md) for every setting, feature,
trigger and action.

## How it works

The integration reads `GET /api/controllers` of CNCjs every 2 seconds: the
open serial ports with the controller state, the job sender and the workflow.
Reading it never touches a port. Pushes over Socket.IO would need to join the
room of a port, which older CNCjs only allow through `open`, a command that
opens a closed port (and resets a Grbl board). The access token comes from
`POST /api/signin` and is renewed when CNCjs refuses it.

The commands go through Socket.IO, like the CNCjs web interface:
`gcode:pause`, `gcode:resume`, `gcode:stop` (forced: feed hold, then soft
reset), `feedhold` and `cyclestart` for a move outside a job. The integration
speaks Engine.IO 3 itself over the WebSocket of Node.js (no dependency), and
reads CNCjs again until the result shows, or reports a failure.

## Limitations

- No job start, jog, homing nor G-code, on purpose.
- X, Y and Z only; Marlin gives no machine state nor machine position.
- Polling: an event shorter than 2 seconds can be missed.
- Pause and stop are the CNCjs buttons: on Marlin they only stop sending
  lines, and the Smoothieware stop lets the moves already sent finish.
- On the Grbl simulator, a feed hold keeps reporting `Run`: the state shown
  comes from the CNCjs workflow then (Hold). A real Grbl reports `Hold`.

## Development

Node.js 22+, ESM, no build step. The only runtime dependency is
[`@gladysassistant/integration-sdk`](https://github.com/GladysAssistant/integration-sdk-js).

```bash
npm install
npm test              # node --test: unit tests + a fake CNCjs replaying real answers
npm run lint
npm run format:check
npx github:GladysAssistant/integration-store .   # store validator
```

```
index.js                  SDK wiring (src/app.js registers the handlers)
src/hub.js                reading CNCjs, devices, states, status, scene events, commands
src/devices.js            CNCjs machine -> Gladys device, snapshot -> states
src/cncjs/client.js       REST API: sign-in, open ports; commands
src/cncjs/socketio.js     minimal Socket.IO 2 / Engine.IO 3 client on the built-in WebSocket
src/cncjs/model.js        CNCjs status -> snapshot, scene events between two snapshots
src/widgets.js            "CNCjs machine" dashboard widget
src/scenes.js             scene action
src/texts.js              every text, in four languages
tools/live-cncjs.mjs      live session against a real CNCjs (not part of npm test)
test/fixtures/cncjs/      real CNCjs 1.14.2 answers (simulated Grbl), port renamed
```

`test/gladys-rules.test.js` checks every discovered device against the
category/type table extracted from the Gladys core.

To try it against a real CNCjs and a simulated Grbl: run CNCjs with the
[Grbl simulator](https://github.com/cncjs/cncjs/tree/master/grbl-simulator)
bridged to a pseudo-terminal by `socat`, open the port and start a job from the
CNCjs interface, then `CNCJS_URL=http://<cncjs>:8000 node tools/live-cncjs.mjs`
and type `pause`, `resume`, `stop`, `widget`, `test` or `quit`.

Releases are made by the **Release** workflow (Actions → Release); never edit
the versions by hand. See [`CLAUDE.md`](CLAUDE.md) for the project rules.

## Credits

- [CNCjs](https://github.com/cncjs/cncjs) by Cheton Wu and contributors (MIT):
  its REST and Socket.IO API, read in its source, and its Grbl simulator, on
  which the test fixtures were recorded. The cover uses the CNCjs application
  icon (`src/app/images/icon-512.png` of the CNCjs repository).
- No Home Assistant integration was used: none ships with Home Assistant.

## Disclaimer

Not affiliated with the CNCjs project. Licensed under the Apache License 2.0
(see [`LICENSE`](LICENSE)).

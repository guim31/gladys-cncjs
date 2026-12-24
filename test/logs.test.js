// What reaches `docker logs` at the default level (info): the lifecycle only.
// A normal cycle (reads of CNCjs, published states) writes nothing at info, a
// repeated failure logs one line, and its recovery one more. Never a token or
// a password.
//
// The SDK logger writes through console.log (debug, info) and console.error
// (warn, error), re-reading LOG_LEVEL on every call: the tests capture both.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createCncjs, settle } from './helpers/fakeCncjs.js';
import { HOST, createWorld } from './helpers/world.js';

function captureLogs(t) {
  const previous = process.env.LOG_LEVEL;
  // Debug lines are produced too (they must not break anything), then filtered.
  process.env.LOG_LEVEL = 'debug';
  const captured = [];
  const record = (...args) => captured.push(args.map(String).join(' '));
  t.mock.method(console, 'log', record);
  t.mock.method(console, 'error', record);
  t.after(() => {
    if (previous === undefined) {
      delete process.env.LOG_LEVEL;
    } else {
      process.env.LOG_LEVEL = previous;
    }
  });
  return {
    all: () => [...captured],
    lines: () => captured.filter((line) => !line.includes('[DEBUG]')),
    reset: () => captured.splice(0),
  };
}

test('a normal cycle writes nothing at info: reads, moves, progress, states', async (t) => {
  const logs = captureLogs(t);
  const cncjs = createCncjs({ users: [{ name: 'shop', password: 'hunter2-secret' }] });
  cncjs.server.set('running');
  const world = await createWorld({
    cncjs,
    config: { url: HOST, username: 'shop', password: 'hunter2-secret' },
  });
  t.after(() => world.app.stop());
  const start = logs.lines().filter((line) => line.includes('[cncjs-'));
  assert.deepEqual(
    start.map((line) => line.replace(/^.*\[cncjs-hub\] /, '')),
    [
      'Reading CNCjs at http://192.0.2.20:8000',
      'Connected to CNCjs (1 open port(s))',
      'Machine /dev/ttyUSB0 (Grbl) connected in CNCjs',
    ],
  );
  logs.reset();
  const before = world.fake.states.length;
  const status = world.server.status();
  for (let i = 0; i < 10; i += 1) {
    status.sender.received = i;
    status.sender.remainingTime = 600_000 - i * 60_000;
    status.controller.state.status.wpos.x = String(i);
    await settle(30);
  }
  await world.fake.poll(world.fake.discoveredDevices[0]);
  assert.ok(world.fake.states.length > before, 'states were published');
  assert.deepEqual(logs.lines(), [], 'nothing at info or above');
  const everything = logs.all().join('\n');
  assert.doesNotMatch(everything, /hunter2|token-\d/);
});

test('CNCjs down: one warning, nothing per attempt, one line when it is back', async (t) => {
  const logs = captureLogs(t);
  const world = await createWorld();
  t.after(() => world.app.stop());
  logs.reset();
  world.server.down = true;
  await settle(300); // a retry every 40 ms: several attempts
  const down = logs.lines().filter((line) => line.includes('[cncjs-'));
  assert.equal(down.length, 1, down.join('\n'));
  assert.match(down[0], /\[WARN\].*CNCjs at http:\/\/192\.0\.2\.20:8000: ECONNREFUSED/);
  logs.reset();
  world.server.down = false;
  await settle(120);
  const back = logs.lines().filter((line) => line.includes('[cncjs-'));
  assert.equal(back.length, 1, back.join('\n'));
  assert.match(back[0], /\[INFO\].*CNCjs answers again/);
});

test('a user action writes one line', async (t) => {
  const logs = captureLogs(t);
  const cncjs = createCncjs();
  cncjs.server.set('running');
  const world = await createWorld({ cncjs, config: { url: HOST, allow_control: true } });
  t.after(() => world.app.stop());
  logs.reset();
  const ack = await world.fake.sceneAction('control_job', {
    device: 'ext:test-integration:machine:ttyUSB0',
    command: 'pause',
  });
  assert.equal(ack.success, true);
  await settle(60);
  const lines = logs.lines().filter((line) => line.includes('[cncjs-'));
  assert.deepEqual(
    lines.map((line) => line.replace(/^.*\[cncjs-hub\] /, '')),
    ['/dev/ttyUSB0: pause requested (gcode:pause)', '/dev/ttyUSB0: job paused (user)'],
  );
});

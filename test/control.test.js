// Remote control: the scene action, the pause button, the widget buttons and
// "Test the connection". Every refusal fails (red in Gladys, ack.success
// false with the four languages), only a real success resolves.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createCncjs, settle } from './helpers/fakeCncjs.js';
import { HOST, createWorld, deviceId, featureId } from './helpers/world.js';

const ON = { url: HOST, allow_control: true };
const run = (world, command) =>
  world.fake.sceneAction('control_job', { device: deviceId(), command });
const commandsOf = (world) => world.server.commands.map((c) => [c.port, c.name, ...c.args]);

async function worldIn(name, config = ON) {
  const cncjs = createCncjs();
  cncjs.server.set(name);
  return createWorld({ cncjs, config });
}

test('control_job: off by default, nothing sent to CNCjs', async (t) => {
  const world = await worldIn('running', { url: HOST });
  t.after(() => world.app.stop());
  const ack = await run(world, 'pause');
  assert.equal(ack.success, false);
  assert.match(ack.error.fr, /Autoriser pause, reprise et arrêt/);
  assert.match(ack.error.de, /Fernsteuerung ist aus/);
  assert.deepEqual(world.server.commands, []);
});

test('control_job pause: the CNCjs pause of the job, confirmed', async (t) => {
  const world = await worldIn('running');
  t.after(() => world.app.stop());
  const ack = await run(world, 'pause');
  assert.equal(ack.success, true, JSON.stringify(ack));
  assert.deepEqual(commandsOf(world), [['/dev/ttyUSB0', 'gcode:pause']]);
  await settle(60);
  assert.equal(world.fake.lastState(featureId('state')), 'En pause');
  // Paused already: nothing to pause.
  const again = await run(world, 'pause');
  assert.equal(again.success, false);
  assert.equal(again.error.fr, 'Aucun travail en cours : rien à mettre en pause.');
});

test('control_job resume and stop: the CNCjs resume, the CNCjs Stop button (forced)', async (t) => {
  const world = await worldIn('paused-m6');
  t.after(() => world.app.stop());
  assert.equal((await run(world, 'resume')).success, true);
  assert.equal((await run(world, 'stop')).success, true);
  assert.deepEqual(commandsOf(world), [
    ['/dev/ttyUSB0', 'gcode:resume'],
    ['/dev/ttyUSB0', 'gcode:stop', { force: true }],
  ]);
  const nothing = await run(world, 'stop');
  assert.equal(nothing.success, false);
  assert.equal(nothing.error.en, 'No job is running or paused: nothing to stop.');
});

test('a feed hold outside a CNCjs pause is resumed by a cycle start', async (t) => {
  const world = await worldIn('running');
  t.after(() => world.app.stop());
  world.server.status().controller.state.status.activeState = 'Hold:0';
  assert.equal((await run(world, 'resume')).success, true);
  assert.deepEqual(commandsOf(world), [['/dev/ttyUSB0', 'cyclestart']]);
});

test('refusals: alarm, open door, nothing paused, unknown machine, closed port', async (t) => {
  const world = await worldIn('alarm');
  t.after(() => world.app.stop());
  let ack = await run(world, 'resume');
  assert.equal(ack.success, false);
  assert.equal(ack.error.es, 'La máquina está en alarma: elimine primero la alarma en la máquina.');
  world.server.set('idle');
  ack = await run(world, 'resume');
  assert.equal(ack.error.en, 'Nothing is paused: nothing to resume.');
  Object.assign(world.server.status().controller.state.status, {
    activeState: 'Door',
    subState: 1,
  });
  ack = await run(world, 'resume');
  assert.equal(ack.error.en, 'The safety door is open: close it before resuming.');
  ack = await world.fake.sceneAction('control_job', {
    device: deviceId('ttyACM9'),
    command: 'pause',
  });
  assert.equal(ack.error.en, 'This machine is not known by the CNCjs integration.');
  world.server.set(null);
  ack = await run(world, 'stop');
  assert.match(ack.error.en, /not connected in CNCjs/);
  ack = await run(world, 'start');
  assert.equal(ack.success, false, 'starting a job is never offered');
  assert.deepEqual(world.server.commands, []);
});

test('a command CNCjs does not apply is not reported as done', async (t) => {
  const world = await worldIn('running');
  t.after(() => world.app.stop());
  // A CNCjs that ignores the command: the state never changes.
  const original = world.cncjs.createSocket;
  world.hub.client.createSocket = (url) => {
    const socket = original(url);
    socket.send = () => {};
    return socket;
  };
  const ack = await run(world, 'pause');
  assert.equal(ack.success, false);
  assert.equal(ack.error.fr, "CNCjs n'a pas confirmé la commande : vérifiez la machine.");
});

test('CNCjs unreachable or refusing the token at command time', async (t) => {
  const world = await worldIn('running');
  t.after(() => world.app.stop());
  world.server.down = true;
  let ack = await run(world, 'pause');
  assert.equal(ack.success, false);
  assert.match(ack.error.en, /CNCjs does not answer/);
  world.server.down = false;
  await settle(80);
  // Socket.IO refusing the token (44 frame): a clear failure.
  world.hub.client.createSocket = (url) =>
    world.cncjs.createSocket(url.replace(/token=[^&]+/, 'token=bad'));
  ack = await run(world, 'pause');
  assert.equal(ack.success, false);
  assert.equal(ack.error.en, 'CNCjs refused the user name or the password.');
});

test('the pause button of the device (only when remote control is allowed)', async (t) => {
  const world = await worldIn('running');
  t.after(() => world.app.stop());
  const device = world.fake.discoveredDevices[0];
  const pause = device.features.find((f) => f.external_id === featureId('pause'));
  assert.ok(pause, 'pause button published');
  const ack = await world.fake.setValue(device, pause, 1);
  assert.equal(ack.success, true, JSON.stringify(ack));
  assert.deepEqual(commandsOf(world), [['/dev/ttyUSB0', 'gcode:pause']]);
  const state = device.features.find((f) => f.external_id === featureId('state'));
  assert.equal((await world.fake.setValue(device, state, 1)).success, false);
});

test('a move outside a job (MDI, jog) is paused by a feed hold', async (t) => {
  const world = await worldIn('idle');
  t.after(() => world.app.stop());
  world.server.status().controller.state.status.activeState = 'Jog';
  assert.equal((await run(world, 'pause')).success, true);
  assert.deepEqual(commandsOf(world), [['/dev/ttyUSB0', 'feedhold']]);
});

test('Test the connection: each machine, its job, the control mode; failures in red', async (t) => {
  const world = await worldIn('paused-m0', { url: HOST, language: 'en' });
  t.after(() => world.app.stop());
  let ack = await world.fake.action('test_connection', {});
  assert.equal(ack.success, true);
  assert.equal(
    ack.data.message.en,
    'CNCjs answers: 1 machine(s) connected.\n/dev/ttyUSB0 (Grbl): Hold\n  job pocket-6mm.nc, 41 %\nRemote control: off (read only).',
  );
  assert.match(ack.data.message.fr, /En pause/);
  world.server.set(null);
  ack = await world.fake.action('test_connection', {});
  assert.equal(ack.success, false);
  assert.match(ack.error.fr, /Aucune machine n'est connectée/);
  world.server.down = true;
  ack = await world.fake.action('test_connection', {});
  assert.equal(ack.success, false);
  assert.match(ack.error.de, /CNCjs antwortet nicht/);
  const none = await createWorld({ config: {} });
  t.after(() => none.app.stop());
  ack = await none.fake.action('test_connection', {});
  assert.equal(ack.success, false);
  assert.equal(ack.error.en, 'Enter the address of CNCjs in the integration settings.');
});

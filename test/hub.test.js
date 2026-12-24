// The integration end to end, on the SDK's fake Gladys and a fake CNCjs:
// devices, states, scene events, connection status, accounts and tokens,
// outages, closed ports, persistence, throttled positions.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { HOST, createCncjs, settle, wait } from './helpers/fakeCncjs.js';
import { createWorld, deviceId, featureId } from './helpers/world.js';

const keys = (device) => device.features.map((f) => f.external_id.split(':').at(-1));
const eventsOf = (fake, key) => fake.sceneEvents.filter((e) => e.key === key).map((e) => e.data);

test('one device per open serial port, its states, and nothing polled by Gladys', async (t) => {
  const world = await createWorld();
  t.after(() => world.app.stop());
  const { fake } = world;
  const [device] = fake.discoveredDevices;
  assert.equal(device.external_id, deviceId());
  assert.equal(device.name, 'CNCjs ttyUSB0');
  assert.equal(device.model, 'Grbl 1.1h');
  assert.equal(device.should_poll, false);
  assert.equal(device.poll_frequency, undefined);
  assert.deepEqual(device.params, [{ name: 'CNCJS_PORT', value: '/dev/ttyUSB0' }]);
  assert.deepEqual(keys(device), [
    'state',
    'file',
    'connected',
    'progress',
    'lines_sent',
    'lines_total',
    'time_elapsed',
    'time_left',
    'mpos_x',
    'mpos_y',
    'mpos_z',
    'wpos_x',
    'wpos_y',
    'wpos_z',
  ]);
  assert.ok(
    device.features.every((f) => f.read_only),
    'read only while remote control is off',
  );
  assert.equal(fake.lastState(featureId('state')), 'Au repos');
  assert.equal(fake.lastState(featureId('connected')), 1);
  assert.equal(fake.lastState(featureId('file')), 'pocket-6mm.nc');
  assert.equal(fake.lastState(featureId('progress')), 0);
  assert.equal(fake.lastState(featureId('lines_total')), 12);
  assert.equal(typeof fake.lastState(featureId('wpos_x')), 'number');
  assert.deepEqual(fake.connectionStatus, { connected: true });
});

test('a job: started, paused (program), resumed, completed — states and scene events', async (t) => {
  const world = await createWorld();
  t.after(() => world.app.stop());
  const { fake, server } = world;
  const poll = t.mock.method(world.hub, 'poll');
  server.set('running');
  await settle(80);
  assert.equal(fake.lastState(featureId('state')), 'En marche');
  assert.deepEqual(eventsOf(fake, 'job_started'), [
    { device: deviceId(), machine: 'Shapeoko', file: 'pocket-6mm.nc' },
  ]);
  server.set('paused-m0');
  await settle(80);
  assert.equal(fake.lastState(featureId('state')), 'En pause');
  assert.deepEqual(eventsOf(fake, 'job_paused'), [
    {
      device: deviceId(),
      machine: 'Shapeoko',
      file: 'pocket-6mm.nc',
      reason: 'program',
      message: 'M0 (check the clamps)',
    },
  ]);
  server.set('running');
  await settle(80);
  server.set('completed');
  await settle(80);
  const [finished] = eventsOf(fake, 'job_finished');
  assert.equal(finished.outcome, 'completed');
  assert.equal(finished.file, 'pocket-6mm.nc');
  assert.equal(finished.duration_minutes, 0);
  assert.equal(finished.duration, '0 min');
  assert.equal(fake.lastState(featureId('progress')), 100);
  assert.equal(fake.lastState(featureId('lines_sent')), 9);
  assert.equal(eventsOf(fake, 'job_started').length, 1, 'a resume is not a new start');
  assert.equal(poll.mock.callCount(), 0, 'refreshed without a single onPoll');
  // A Gladys that polls anyway gets the states again.
  const before = fake.states.length;
  world.gladys.forgetPublishedStates();
  assert.equal((await fake.poll(fake.discoveredDevices[0])).success, true);
  assert.ok(fake.states.length > before);
});

test('an alarm during a job: the job ends (stopped) and the alarm fires', async (t) => {
  const cncjs = createCncjs();
  cncjs.server.set('paused-user');
  const world = await createWorld({ cncjs });
  t.after(() => world.app.stop());
  world.server.set('alarm');
  await settle(80);
  assert.equal(world.fake.lastState(featureId('state')), 'Alarme');
  assert.equal(eventsOf(world.fake, 'job_finished')[0].outcome, 'stopped');
  assert.deepEqual(eventsOf(world.fake, 'machine_alarm'), [
    { device: deviceId(), machine: 'Shapeoko', file: 'pocket-6mm.nc' },
  ]);
});

test('a port closed in CNCjs: device kept, disconnected, job interrupted; then back', async (t) => {
  const cncjs = createCncjs();
  cncjs.server.set('running');
  const world = await createWorld({ cncjs });
  t.after(() => world.app.stop());
  const { fake, server } = world;
  server.set(null);
  await settle(80);
  assert.equal(fake.lastState(featureId('state')), 'Déconnectée');
  assert.equal(fake.lastState(featureId('connected')), 0);
  assert.equal(eventsOf(fake, 'job_finished')[0].outcome, 'interrupted');
  assert.equal(fake.discoveredDevices.length, 1, 'still in the Discovery tab');
  assert.deepEqual(fake.connectionStatus, { connected: true }, 'CNCjs itself answers');
  server.set('idle');
  await settle(80);
  assert.equal(fake.lastState(featureId('connected')), 1);
  assert.equal(fake.lastState(featureId('state')), 'Au repos');
  assert.equal(eventsOf(fake, 'machine_alarm').length, 0);
});

test('two ports: two devices, keyed by the port path', async (t) => {
  const cncjs = createCncjs();
  cncjs.server.set('idle', '/dev/serial/by-id/usb-1a86_USB2.0-Serial-if00-port0');
  const world = await createWorld({ cncjs });
  t.after(() => world.app.stop());
  assert.deepEqual(
    world.fake.discoveredDevices.map((d) => d.external_id),
    [deviceId('serial_by-id_usb-1a86_USB2_0-Serial-if00-port0'), deviceId()],
  );
  assert.equal(world.fake.discoveredDevices[0].name, 'CNCjs usb-1a86_USB2.0-Serial-if00-port0');
});

test('CNCjs down: status and states say so once; a blip is not the end of a job', async (t) => {
  const cncjs = createCncjs();
  cncjs.server.set('running');
  const world = await createWorld({ cncjs });
  t.after(() => world.app.stop());
  const { fake, server } = world;
  server.down = true;
  await settle(100);
  assert.equal(fake.connectionStatus.connected, false);
  assert.deepEqual(fake.connectionStatus.message, {
    en: 'CNCjs does not answer.',
    fr: 'CNCjs ne répond pas.',
    de: 'CNCjs antwortet nicht.',
    es: 'CNCjs no responde.',
  });
  assert.equal(fake.lastState(featureId('state')), 'CNCjs injoignable');
  assert.equal(fake.lastState(featureId('connected')), 0);
  const statuses = fake.connectionStatuses.length;
  await settle(100);
  assert.equal(fake.connectionStatuses.length, statuses, 'not repeated at each retry');
  server.down = false;
  await settle(100);
  assert.deepEqual(fake.connectionStatus, { connected: true });
  assert.equal(fake.lastState(featureId('state')), 'En marche');
  assert.equal(eventsOf(fake, 'job_finished').length, 0);
  assert.equal(eventsOf(fake, 'job_started').length, 0);
});

test('user accounts: the password is checked, an expired token is renewed silently', async (t) => {
  const cncjs = createCncjs({ users: [{ name: 'shop', password: 's3cret' }] });
  const bad = await createWorld({ cncjs, config: { url: HOST, username: 'shop', password: 'x' } });
  t.after(() => bad.app.stop());
  assert.equal(bad.fake.connectionStatus.connected, false);
  assert.equal(
    bad.fake.connectionStatus.message.fr,
    "CNCjs a refusé le nom d'utilisateur ou le mot de passe.",
  );
  assert.equal(bad.fake.lastState(featureId('state')), undefined, 'nothing known yet');
  await bad.app.stop();

  const world = await createWorld({
    cncjs,
    config: { url: HOST, username: 'shop', password: 's3cret' },
  });
  t.after(() => world.app.stop());
  assert.deepEqual(world.fake.connectionStatus, { connected: true });
  const signins = () => cncjs.server.requests.filter((r) => r.path === '/api/signin').length;
  const before = signins();
  cncjs.server.forgetTokens(); // CNCjs restarted with a new secret
  await settle(80);
  assert.equal(signins(), before + 1);
  assert.deepEqual(world.fake.connectionStatus, { connected: true });
  // The token never travels in a URL of the REST API.
  assert.ok(cncjs.server.requests.every((r) => !r.path.includes('token')));
});

test('no address, an invalid address: said in the connection status', async (t) => {
  const none = await createWorld({ config: {} });
  t.after(() => none.app.stop());
  assert.equal(none.fake.connectionStatus.connected, false);
  assert.equal(none.fake.connectionStatus.message.en, 'Enter the address of CNCjs.');
  assert.deepEqual(none.fake.discoveredDevices, []);
  const invalid = await createWorld({ config: { url: 'ftp://cnc.local' } });
  t.after(() => invalid.app.stop());
  assert.equal(invalid.fake.connectionStatus.message.en, 'The address of CNCjs is not valid.');
});

test('the known ports survive a restart while CNCjs is off', async (t) => {
  const first = await createWorld();
  await first.app.stop();
  const cncjs = createCncjs();
  cncjs.server.down = true;
  const world = await createWorld({ cncjs, dataDir: first.dataDir });
  t.after(() => world.app.stop());
  assert.equal(world.fake.discoveredDevices.length, 1);
  assert.equal(world.fake.discoveredDevices[0].model, 'Grbl 1.1h');
  assert.equal(world.fake.lastState(featureId('state')), 'CNCjs injoignable');
});

test('states wait for the device to be added, then are all sent', async (t) => {
  const world = await createWorld({ created: false });
  t.after(() => world.app.stop());
  const { fake } = world;
  assert.equal(fake.states.length, 0, 'the core would drop them');
  await fake.deviceCreated({ ...fake.discoveredDevices[0], name: 'Shapeoko' });
  await settle();
  assert.equal(fake.lastState(featureId('state')), 'Au repos');
  assert.equal(typeof fake.lastState(featureId('mpos_z')), 'number');
  assert.ok(fake.widgetRefreshes.includes('machine'));
});

test('positions are throttled while the machine moves, sent at once when it stops', async (t) => {
  let clock = 1_000_000;
  const cncjs = createCncjs();
  cncjs.server.set('running');
  const world = await createWorld({ cncjs, now: () => clock });
  t.after(() => world.app.stop());
  const { fake, server } = world;
  const first = fake.lastState(featureId('wpos_y'));
  server.status().controller.state.status.wpos.y = '42.000';
  await settle(80);
  assert.equal(fake.lastState(featureId('wpos_y')), first, 'held back while running');
  clock += 60_000;
  await settle(80);
  assert.equal(fake.lastState(featureId('wpos_y')), 42, 'sent after the throttle window');
  server.status().controller.state.status.wpos.y = '43.000';
  server.status().controller.state.status.activeState = 'Idle';
  await settle(80);
  assert.equal(fake.lastState(featureId('wpos_y')), 43, 'sent at once at rest');
});

test('language and remote control changes republish the devices and the texts', async (t) => {
  const world = await createWorld();
  t.after(() => world.app.stop());
  const { fake } = world;
  await fake.configUpdated({ url: HOST, language: 'de', allow_control: true });
  await settle(60);
  assert.equal(fake.lastState(featureId('state')), 'Bereit');
  const [device] = fake.discoveredDevices;
  const pause = device.features.find((f) => f.external_id === featureId('pause'));
  assert.equal(pause.name, 'Pause');
  assert.equal(pause.read_only, false);
  assert.equal(
    device.features.find((f) => f.external_id === featureId('wpos_x')).name,
    'Werkstückposition X',
  );
});

test('a reconnection of Gladys republishes everything', async (t) => {
  const world = await createWorld();
  t.after(() => world.app.stop());
  const { fake } = world;
  const before = fake.states.length;
  await world.gladys.disconnect();
  await world.gladys.connect();
  await wait(60);
  assert.ok(fake.states.length > before, 'the states again');
  assert.deepEqual(fake.connectionStatus, { connected: true });
});

test('the address removed: the machines show CNCjs unreachable, no stale Running', async (t) => {
  const cncjs = createCncjs();
  cncjs.server.set('running');
  const world = await createWorld({ cncjs, config: { url: HOST, allow_control: true } });
  t.after(() => world.app.stop());
  await world.fake.configUpdated({ url: '', allow_control: true });
  await settle(60);
  assert.equal(world.fake.lastState(featureId('state')), 'CNCjs injoignable');
  assert.equal(world.fake.lastState(featureId('connected')), 0);
  assert.equal(world.fake.connectionStatus.message.en, 'Enter the address of CNCjs.');
});

test('CNCjs refusing the address of Gladys (403 on sign-in): said as such', async (t) => {
  const cncjs = createCncjs();
  const fetch = cncjs.fetch;
  cncjs.fetch = async (url, init) =>
    new URL(url).pathname === '/api/signin'
      ? new Response('Forbidden Access', { status: 403 })
      : fetch(url, init);
  const world = await createWorld({ cncjs });
  t.after(() => world.app.stop());
  assert.equal(
    world.fake.connectionStatus.message.en,
    'CNCjs refused the address of Gladys (remote access).',
  );
});

test('an outage nudges the widget once, not at every retry', async (t) => {
  let clock = 1_000_000;
  const world = await createWorld({ now: () => clock });
  t.after(() => world.app.stop());
  clock += 60_000;
  const before = world.fake.widgetRefreshes.length;
  world.server.down = true;
  for (let i = 0; i < 5; i += 1) {
    await settle(50);
    clock += 60_000;
  }
  assert.equal(world.fake.widgetRefreshes.length, before + 1);
});

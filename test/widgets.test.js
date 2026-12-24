// The `machine` widget: content rendered exactly as sent (SDK validator, core
// budget), live tiles bound to features that exist, buttons by state, the
// settings that hide them, and its actions.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateWidgetContent } from '@gladysassistant/integration-sdk';
import { createCncjs, settle } from './helpers/fakeCncjs.js';
import { HOST, createWorld, deviceId } from './helpers/world.js';

const ON = { url: HOST, allow_control: true };

async function worldIn(name, config = ON) {
  const cncjs = createCncjs();
  cncjs.server.set(name);
  return createWorld({ cncjs, config });
}

async function content(world, settings = {}, language = 'fr') {
  const ack = await world.fake.widgetGet('machine', {
    settings: { device: deviceId(), ...settings },
    language,
  });
  assert.equal(ack.success, true, JSON.stringify(ack));
  const value = ack.data.content ?? ack.data;
  assert.deepEqual(validateWidgetContent(value), [], 'rendered exactly as sent');
  // Every live tile points at a feature of the published device.
  const features = new Set(world.fake.discoveredDevices[0].features.map((f) => f.external_id));
  for (const component of value.components) {
    if (component.device_feature) {
      assert.ok(features.has(component.device_feature), component.device_feature);
    }
  }
  return value;
}

const buttons = (value) =>
  value.components
    .filter((c) => c.type === 'button')
    .map((c) => [c.action.key, !!c.action.confirm]);
const status = (value) =>
  Object.fromEntries(
    value.components.find((c) => c.type === 'status').items.map((i) => [i.label, i.value]),
  );

test('a running job: progress, time left, work position, lines; pause and stop', async (t) => {
  const world = await worldIn('running');
  t.after(() => world.app.stop());
  const value = await content(world);
  assert.equal(value.ttl_seconds, 30);
  assert.deepEqual(
    value.components.filter((c) => c.type !== 'status' && c.type !== 'button').map((c) => c.label),
    ['Progression', 'Restant', 'X Travail', 'Y Travail', 'Z Travail'],
  );
  const rows = status(value);
  assert.equal(rows['État'], 'En marche');
  assert.equal(rows.Fichier, 'pocket-6mm.nc');
  assert.equal(rows.Lignes, '9 / 9');
  assert.deepEqual(buttons(value), [
    ['pause', false],
    ['stop', true],
  ]);
});

test('a paused job: why, resume and stop both confirmed', async (t) => {
  const world = await worldIn('paused-m6');
  t.after(() => world.app.stop());
  const value = await content(world, {}, 'en');
  assert.equal(status(value).Paused, 'Tool change (M6): M6 T2');
  assert.deepEqual(buttons(value), [
    ['resume', true],
    ['stop', true],
  ]);
});

test('at rest, read only, or hidden: no button', async (t) => {
  const world = await worldIn('completed');
  t.after(() => world.app.stop());
  let value = await content(world);
  assert.deepEqual(buttons(value), []);
  assert.equal(value.ttl_seconds, 300);
  assert.equal(status(value)['État'], 'Au repos');
  world.server.set('running');
  await settle(60);
  value = await content(world, { show_buttons: false, show_positions: false });
  assert.deepEqual(buttons(value), []);
  assert.equal(value.components.filter((c) => c.type === 'value').length, 1);
  const readOnly = await worldIn('running', { url: HOST });
  t.after(() => readOnly.app.stop());
  assert.deepEqual(buttons(await content(readOnly)), []);
});

test('no machine chosen, an unknown one, CNCjs down', async (t) => {
  const world = await worldIn('idle');
  t.after(() => world.app.stop());
  let ack = await world.fake.widgetGet('machine', { settings: {}, language: 'de' });
  assert.match(JSON.stringify(ack.data), /Wähle eine CNCjs-Maschine/);
  ack = await world.fake.widgetGet('machine', {
    settings: { device: deviceId('ttyS9') },
    language: 'es',
  });
  assert.match(JSON.stringify(ack.data), /ya no conoce esta máquina/);
  world.server.down = true;
  await settle(80);
  const value = await content(world);
  assert.equal(status(value)['État'], 'CNCjs injoignable');
  assert.deepEqual(buttons(value), []);
});

test('widget actions: green on success, red on refusal', async (t) => {
  const world = await worldIn('running');
  t.after(() => world.app.stop());
  const settings = { device: deviceId() };
  let ack = await world.fake.widgetAction('machine', 'pause', {}, { settings });
  assert.equal(ack.success, true);
  assert.equal(ack.data.message.fr, 'Travail mis en pause.');
  ack = await world.fake.widgetAction('machine', 'pause', {}, { settings });
  assert.equal(ack.success, false);
  assert.equal(ack.error.fr, 'Aucun travail en cours : rien à mettre en pause.');
  ack = await world.fake.widgetAction('machine', 'stop', {}, { settings });
  assert.equal(ack.success, true);
  assert.equal(ack.data.message.es, 'Trabajo detenido.');
});

test('the widget is refreshed on a state change, not on every read', async (t) => {
  const world = await worldIn('idle');
  t.after(() => world.app.stop());
  const before = world.fake.widgetRefreshes.length;
  await settle(120);
  assert.equal(world.fake.widgetRefreshes.length, before, 'nothing changed');
  world.hub.widgetRefreshAt = 0;
  world.server.set('running');
  await settle(60);
  assert.equal(world.fake.widgetRefreshes.length, before + 1);
});

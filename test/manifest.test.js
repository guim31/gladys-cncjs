// -----------------------------------------------------------------------------
// Consistency checks between `gladys-assistant-integration.json` and the code.
// The manifest is validated by the store indexer, but nothing there can know
// which handlers the code actually registers — these tests keep both in sync.
// -----------------------------------------------------------------------------

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { DEFAULT_CONFIG, LANGUAGES } from '../src/config.js';
import { COMMANDS, TRIGGERS, WIDGET_KEY } from '../src/hub.js';
import { SCENE_ACTIONS } from '../src/scenes.js';
import { WIDGETS, WIDGET_ACTIONS, WIDGET_DEFAULTS } from '../src/widgets.js';
import { createCncjs, settle } from './helpers/fakeCncjs.js';
import { HOST, createWorld, deviceId } from './helpers/world.js';

const manifest = JSON.parse(
  await readFile(new URL('../gladys-assistant-integration.json', import.meta.url), 'utf8'),
);
const pkg = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));

// Every list of form fields the manifest can declare (same field grammar).
const allFields = [
  ...(manifest.config_schema ?? []),
  ...[
    ...(manifest.actions ?? []),
    ...(manifest.scene_triggers ?? []),
    ...(manifest.scene_actions ?? []),
  ].flatMap((item) => item.fields ?? []),
  ...(manifest.widgets ?? []).flatMap((widget) => widget.settings ?? []),
];

const keysOf = (list) => (list ?? []).map((entry) => entry.key);

function minGladysVersion() {
  const match = manifest.gladys_version.match(/>=\s*(\d+)\.(\d+)\.(\d+)/);
  assert.ok(match, 'gladys_version must declare a minimum version');
  return match.slice(1).map(Number);
}

function isAtLeast(version, required) {
  for (let i = 0; i < required.length; i += 1) {
    if (version[i] !== required[i]) {
      return version[i] > required[i];
    }
  }
  return true;
}

test('identity: name, image, local transport, appliances category', () => {
  assert.equal(manifest.name, 'CNCjs');
  assert.equal(manifest.type, 'device');
  assert.match(manifest.docker_image, /^ghcr\.io\/guim31\/gladys-cncjs:/);
  assert.equal(
    manifest.cover_image,
    'https://raw.githubusercontent.com/guim31/gladys-cncjs/main/cover.png',
  );
  assert.deepEqual(manifest.transports, ['local']);
  assert.deepEqual(manifest.categories, ['appliances']);
});

test('the manifest version is the package version, and the image is tagged with it', () => {
  assert.equal(manifest.version, pkg.version, 'manifest version must match package.json');
  assert.ok(
    manifest.docker_image.endsWith(`:${manifest.version}`),
    `docker_image must be tagged :${manifest.version}, got "${manifest.docker_image}"`,
  );
});

test('scene triggers, scene actions and widgets require Gladys >= 5.1.0', () => {
  assert.ok(isAtLeast(minGladysVersion(), [5, 1, 0]), manifest.gladys_version);
  // No widget button opens a form, no countries/keywords: 5.2.0 is not needed.
  assert.ok(!isAtLeast(minGladysVersion(), [5, 2, 0]), 'keep 5.1 users');
});

test('config_schema: the defaults and options of the code; control off by default', () => {
  const keys = manifest.config_schema.filter((f) => f.type !== 'section').map((f) => f.key);
  assert.deepEqual([...keys].sort(), Object.keys(DEFAULT_CONFIG).sort());
  for (const field of manifest.config_schema) {
    if (field.default !== undefined) {
      assert.equal(DEFAULT_CONFIG[field.key], field.default, `default of ${field.key}`);
    }
  }
  const field = (key) => manifest.config_schema.find((f) => f.key === key);
  assert.equal(field('password').type, 'secret');
  assert.equal(field('password').required, false, 'CNCjs without accounts needs none');
  assert.equal(field('allow_control').type, 'boolean');
  assert.equal(field('allow_control').default, false, 'a CNC is dangerous: read only first');
  assert.deepEqual(
    field('language').options.map((o) => o.value),
    LANGUAGES,
  );
  assert.equal(field('language').default, 'fr');
});

test('section fields are purely presentational', () => {
  const sections = manifest.config_schema.filter((f) => f.type === 'section');
  assert.ok(sections.length > 0);
  for (const section of sections) {
    assert.equal(section.required, undefined);
    assert.equal(section.default, undefined);
    assert.equal(section.placeholder, undefined);
  }
});

test('every manifest action, scene action and widget has a handler, and vice versa', async (t) => {
  const world = await createWorld({ config: { url: HOST, allow_control: true } });
  t.after(() => world.app.stop());
  const { fake } = world;
  assert.match((await fake.action('nope')).error, /not implemented/i);
  for (const action of manifest.actions) {
    const ack = await fake.action(action.key, {});
    assert.equal(ack.success, true, `action ${action.key}: ${JSON.stringify(ack.error)}`);
  }
  assert.deepEqual(keysOf(manifest.scene_actions).sort(), Object.keys(SCENE_ACTIONS).sort());
  for (const action of manifest.scene_actions) {
    const ack = await fake.sceneAction(action.key, { device: 'unknown', command: 'pause' });
    assert.doesNotMatch(JSON.stringify(ack.error ?? ''), /not implemented/i, action.key);
  }
  assert.deepEqual(keysOf(manifest.widgets), [WIDGET_KEY]);
  assert.deepEqual(Object.keys(WIDGETS), [WIDGET_KEY]);
  assert.equal((await fake.widgetGet(WIDGET_KEY, { settings: {} })).success, true);
});

test('control_job: the commands of the code, never a start, no outputs', async (t) => {
  const control = manifest.scene_actions.find((a) => a.key === 'control_job');
  const options = control.fields.find((f) => f.key === 'command').options.map((o) => o.value);
  assert.deepEqual(options, COMMANDS);
  assert.deepEqual(WIDGET_ACTIONS, COMMANDS);
  assert.ok(!options.some((o) => /start|run|load/.test(o)));
  assert.equal(control.outputs, undefined);
  const cncjs = createCncjs();
  cncjs.server.set('running');
  const world = await createWorld({ cncjs, config: { url: HOST, allow_control: true } });
  t.after(() => world.app.stop());
  const ack = await world.fake.sceneAction('control_job', { device: deviceId(), command: 'pause' });
  assert.equal(ack.success, true, JSON.stringify(ack.error));
});

test('the scene triggers the hub fires are declared, with their filters and variables', async (t) => {
  assert.deepEqual(keysOf(manifest.scene_triggers).sort(), Object.values(TRIGGERS).sort());
  const world = await createWorld();
  t.after(() => world.app.stop());
  for (const step of ['running', 'paused-m6', 'running', 'completed', 'running', 'alarm']) {
    world.server.set(step);
    await settle(70);
  }
  const events = world.fake.sceneEvents;
  assert.deepEqual(
    events.map((e) => e.key),
    ['job_started', 'job_paused', 'job_finished', 'job_started', 'job_finished', 'machine_alarm'],
  );
  for (const trigger of manifest.scene_triggers) {
    const event = events.find((e) => e.key === trigger.key);
    assert.ok(event, `${trigger.key} fired`);
    for (const key of [...keysOf(trigger.fields), ...keysOf(trigger.variables)]) {
      assert.ok(key in event.data, `${trigger.key}: "${key}" is in the event data`);
    }
    for (const variable of trigger.variables) {
      const value = event.data[variable.key];
      assert.equal(typeof value, variable.type === 'number' ? 'number' : 'string', variable.key);
    }
    const declared = new Set([...keysOf(trigger.fields), ...keysOf(trigger.variables)]);
    for (const key of Object.keys(event.data)) {
      assert.ok(declared.has(key), `${trigger.key}: "${key}" is not declared`);
    }
  }
  const outcomes = manifest.scene_triggers
    .find((t) => t.key === 'job_finished')
    .fields.find((f) => f.key === 'outcome')
    .options.map((o) => o.value);
  assert.deepEqual(outcomes, ['completed', 'stopped', 'interrupted']);
});

test('the widget settings match the code defaults', () => {
  const settings = manifest.widgets[0].settings;
  assert.equal(settings.find((s) => s.key === 'device').source, 'devices');
  for (const [key, value] of Object.entries(WIDGET_DEFAULTS)) {
    assert.equal(settings.find((s) => s.key === key).default, value, key);
  }
});

test('dynamic selects declare a source and no static options', () => {
  const dynamicSelects = allFields.filter((f) => f.source !== undefined);
  assert.ok(dynamicSelects.length > 0);
  for (const field of dynamicSelects) {
    assert.equal(field.source, 'devices');
    assert.equal(field.options, undefined, `field "${field.key}": source and options together`);
  }
});

test('actions declare no secret field, no required field (Gladys#3154/#3155)', () => {
  for (const action of manifest.actions ?? []) {
    for (const field of action.fields ?? []) {
      assert.notEqual(field.type, 'secret', `${action.key}.${field.key}`);
      assert.notEqual(field.required, true, `${action.key}.${field.key}`);
    }
  }
});

test('the catalog description holds 10 to 100 characters per language', () => {
  for (const [lang, text] of Object.entries(manifest.description)) {
    assert.ok(text.length >= 10 && text.length <= 100, `description.${lang}: ${text.length}`);
  }
});

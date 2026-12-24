// -----------------------------------------------------------------------------
// Conformity with the Gladys core, on every device discovered from realistic
// fixtures (real answers of CNCjs 1.14.2 driving a simulated Grbl): a running
// machine, a paused one, one in alarm, one whose serial port was closed, with
// and without remote control — in every feature-name language.
//
// The table (test/fixtures/gladys-feature-table.json) is extracted from the
// core code: a category/type couple missing there shows as "undefined" or
// without icon in Gladys, a poll frequency outside its list is a 400 on
// discovery, a feature without min/max is a 422 on "Add to Gladys".
// Do not loosen this test to make it pass: fix the integration.
// -----------------------------------------------------------------------------

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { HOST, createCncjs, settle } from './helpers/fakeCncjs.js';
import { createWorld } from './helpers/world.js';

const table = JSON.parse(
  await readFile(new URL('./fixtures/gladys-feature-table.json', import.meta.url), 'utf8'),
);

const PORTS = ['/dev/ttyUSB0', '/dev/ttyACM0', 'COM3', '/dev/serial/by-id/usb-Arduino-if00'];

async function fourMachines(config) {
  const cncjs = createCncjs({ controllers: [] });
  cncjs.server.set('running', PORTS[0]);
  cncjs.server.set('paused-m6', PORTS[1]);
  cncjs.server.set('alarm', PORTS[2]);
  cncjs.server.set('idle', PORTS[3]);
  const world = await createWorld({ cncjs, config });
  // The fourth one is switched off: its device stays, disconnected.
  cncjs.server.set(null, PORTS[3]);
  await settle(60);
  return world;
}

const scenarios = [
  { label: 'default language (French), read only', config: { url: HOST } },
  {
    label: 'English names, remote control',
    config: { url: HOST, language: 'en', allow_control: true },
  },
  { label: 'German names', config: { url: HOST, language: 'de', allow_control: true } },
  { label: 'Spanish names', config: { url: HOST, language: 'es' } },
];

for (const scenario of scenarios) {
  test(`every discovered device follows the Gladys rules (${scenario.label})`, async () => {
    const { gladys, app } = await fourMachines(scenario.config);
    try {
      const devices = gladys.fake.discoveredDevices;
      assert.equal(devices.length, 4, 'one device per serial port, closed ones included');
      const withButton = devices.filter((d) => d.features.some((f) => !f.read_only));
      assert.equal(withButton.length, scenario.config.allow_control ? 4 : 0);

      for (const device of devices) {
        const where = device.name;

        // should_poll: true if and only if poll_frequency is provided, in ms.
        if (device.poll_frequency === undefined) {
          assert.notEqual(device.should_poll, true, `${where}: should_poll without poll_frequency`);
        } else {
          assert.equal(device.should_poll, true, `${where}: poll_frequency without should_poll`);
          assert.ok(
            table.poll_frequencies_ms.includes(device.poll_frequency),
            `${where}: poll_frequency ${device.poll_frequency} is not one of ${table.poll_frequencies_ms}`,
          );
        }

        assert.ok(device.features.length > 0, `${where}: no feature`);
        const externalIds = new Set();
        const names = new Set();
        for (const feature of device.features) {
          const at = `${where} / ${feature.name}`;
          const pair = table.pairs[`${feature.category}/${feature.type}`];
          assert.ok(
            pair,
            `${at}: ${feature.category}/${feature.type} is not a couple Gladys knows`,
          );
          assert.ok(
            pair.label_en && pair.label_fr && pair.icon,
            `${at}: couple without label or icon`,
          );

          assert.equal(typeof feature.min, 'number', `${at}: min must be a number`);
          assert.equal(typeof feature.max, 'number', `${at}: max must be a number`);
          assert.ok(
            Number.isFinite(feature.min) && Number.isFinite(feature.max),
            `${at}: finite min/max`,
          );
          assert.ok(feature.min <= feature.max, `${at}: min > max`);
          assert.equal(typeof feature.read_only, 'boolean', `${at}: read_only must be a boolean`);
          assert.equal(
            typeof feature.has_feedback,
            'boolean',
            `${at}: has_feedback must be a boolean`,
          );
          if (feature.unit !== undefined) {
            assert.ok(table.units.includes(feature.unit), `${at}: unknown unit ${feature.unit}`);
          }

          assert.ok(!externalIds.has(feature.external_id), `${at}: duplicate external_id`);
          externalIds.add(feature.external_id);
          assert.ok(!names.has(feature.name), `${at}: duplicate feature name on the device`);
          names.add(feature.name);
        }
      }
    } finally {
      await app.stop();
    }
  });
}

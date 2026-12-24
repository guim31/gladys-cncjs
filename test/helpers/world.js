// -----------------------------------------------------------------------------
// A complete test world: the SDK's fake Gladys (a real GladysIntegration on an
// in-memory transport), the integration wired on it by registerHandlers, and
// a fake CNCjs. Store under a temporary folder. Fast timings.
// -----------------------------------------------------------------------------

import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import { registerHandlers } from '../../src/app.js';
import { Store } from '../../src/store.js';
import { HOST, PORT, createCncjs, settle } from './fakeCncjs.js';

export const FAST_TIMINGS = {
  interval: 25,
  retry: 40,
  positions: 60_000,
  confirm: 300,
  confirmStep: 10,
};

export const deviceId = (key = 'ttyUSB0') => `ext:test-integration:machine:${key}`;
export const featureId = (feature, key = 'ttyUSB0') => `${deviceId(key)}:${feature}`;

/**
 * @param {object} [options]
 * @param {ReturnType<typeof createCncjs>} [options.cncjs]
 * @param {object} [options.config]
 * @param {boolean} [options.created] the device of /dev/ttyUSB0 added to Gladys
 */
export async function createWorld({
  cncjs = createCncjs(),
  config = { url: HOST },
  created = true,
  devices,
  connect = true,
  dataDir = mkdtempSync(join(tmpdir(), 'cncjs-test-')),
  timings = FAST_TIMINGS,
  now,
} = {}) {
  const gladys = createFakeGladys({
    config,
    devices:
      devices ?? (created ? [{ name: 'Shapeoko', external_id: deviceId(), features: [] }] : []),
  });
  const app = registerHandlers(gladys, {
    store: new Store(dataDir),
    fetch: cncjs.fetch,
    createSocket: cncjs.createSocket,
    timings,
    now,
  });
  if (connect) {
    await gladys.connect();
    await settle(60);
  }
  return { gladys, fake: gladys.fake, app, hub: app.hub, cncjs, server: cncjs.server, dataDir };
}

export { HOST, PORT };

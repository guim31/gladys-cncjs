// Live check against a real CNCjs driving a simulated Grbl (not part of `npm test`:
// it needs the network). Plays a whole session and prints what Gladys receives.
//   CNCJS_URL=http://<cncjs>:8000 node tools/live-cncjs.mjs
// The serial port must be open in CNCjs with a job loaded by the caller
// (the README tells how). Steps are driven by the caller through stdin:
// pause | resume | stop | widget | test | quit
import readline from 'node:readline';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import { registerHandlers } from '../src/app.js';
import { Store } from '../src/store.js';

const url = process.env.CNCJS_URL;
const gladys = createFakeGladys({
  config: { url, allow_control: true, language: process.env.LANGUAGE ?? 'en' },
});
// In the integration image the rootfs is read only: the store goes to /data.
const app = registerHandlers(gladys, {
  store: new Store(process.env.CNCJS_DATA_DIR || mkdtempSync(join(tmpdir(), 'cncjs-live-'))),
});
await gladys.connect();
await app.ready;
const fake = gladys.fake;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
await wait(2500);
const [device] = fake.discoveredDevices;
console.log(
  'DEVICE',
  JSON.stringify({
    ...device,
    features: device?.features.map((f) => f.external_id.split(':').at(-1)),
  }),
);
await fake.deviceCreated(device);
let seenStates = 0;
let seenEvents = 0;
const show = () => {
  for (const s of fake.states.slice(seenStates)) {
    console.log('STATE', s.device_feature_external_id.split(':').at(-1), s.text ?? s.state);
  }
  seenStates = fake.states.length;
  for (const e of fake.sceneEvents.slice(seenEvents)) {
    console.log('EVENT', JSON.stringify(e));
  }
  seenEvents = fake.sceneEvents.length;
};
const timer = setInterval(show, 500);
const rl = readline.createInterface({ input: process.stdin });
for await (const line of rl) {
  const [cmd] = line.trim().split(' ');
  if (['pause', 'resume', 'stop'].includes(cmd)) {
    console.log(
      'ACK',
      cmd,
      JSON.stringify(
        await fake.sceneAction('control_job', { device: device.external_id, command: cmd }),
      ),
    );
  } else if (cmd === 'button') {
    const feature = device.features.find((f) => f.external_id.endsWith(':pause'));
    console.log('ACK button', JSON.stringify(await fake.setValue(device, feature, 1)));
  } else if (cmd === 'widget') {
    console.log(
      'WIDGET',
      JSON.stringify(
        await fake.widgetGet('machine', {
          settings: { device: device.external_id },
          language: 'fr',
        }),
      ),
    );
  } else if (['wpause', 'wresume', 'wstop'].includes(cmd)) {
    console.log(
      'ACK widget',
      JSON.stringify(
        await fake.widgetAction(
          'machine',
          cmd.slice(1),
          {},
          { settings: { device: device.external_id } },
        ),
      ),
    );
  } else if (cmd === 'test') {
    console.log('TEST', JSON.stringify(await fake.action('test_connection', {})));
  } else if (cmd === 'status') {
    console.log('STATUS', JSON.stringify(fake.connectionStatuses));
  } else if (cmd === 'sleep') {
    await wait(Number(line.split(' ')[1]) * 1000);
  } else if (cmd === 'quit') {
    break;
  }
}
show();
clearInterval(timer);
await app.stop();
await gladys.disconnect();

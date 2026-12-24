// CNCjs answers -> snapshots and scene events. The Grbl fixtures are real
// answers of CNCjs 1.14.2 driving a simulated Grbl; the TinyG, Marlin and
// Smoothieware statuses follow the runner states of the CNCjs source.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  diffEvents,
  jobHeld,
  normalizeStatus,
  offlineSnapshot,
  progress,
} from '../src/cncjs/model.js';
import { fixture } from './helpers/fakeCncjs.js';

const snap = (name) => normalizeStatus(fixture(name)[0]);

test('a running Grbl job: state, file, lines, positions in mm', () => {
  const s = snap('running');
  assert.equal(s.port, '/dev/ttyUSB0');
  assert.equal(s.type, 'Grbl');
  assert.equal(s.state, 'run');
  assert.equal(s.workflow, 'running');
  assert.equal(s.file, 'pocket-6mm.nc');
  assert.equal(s.total, 9);
  assert.equal(s.connected, true);
  assert.equal(s.finished, false);
  assert.equal(jobHeld(s), false, 'the %wait hold of the sender is not a pause');
  assert.equal(s.pauseReason, null);
  assert.equal(typeof s.mpos.x, 'number');
  assert.deepEqual(Object.keys(s.wpos), ['x', 'y', 'z']);
});

test('a completed job stays at 100 % until the next one starts', () => {
  const s = snap('completed');
  assert.equal(s.workflow, 'idle');
  assert.equal(s.state, 'idle');
  assert.equal(s.finished, true);
  assert.equal(s.sent, 0, 'CNCjs rewinds the sender');
  assert.equal(progress(s), 100);
  assert.ok(s.elapsedMs > 0);
});

test('a stopped job is not finished', () => {
  const s = snap('after-stop');
  assert.equal(s.finished, false);
  assert.equal(progress(s), 0);
});

test('pauses: user, program (M0), tool change (M6), with the G-code line', () => {
  const user = snap('paused-user');
  assert.equal(user.state, 'hold', 'paused by CNCjs while Grbl still reports Run');
  assert.equal(user.pauseReason, 'user');
  assert.equal(user.pauseMessage, null);
  const m0 = snap('paused-m0');
  assert.equal(m0.state, 'hold', 'paused by CNCjs while Grbl reports Idle');
  assert.equal(m0.pauseReason, 'program');
  assert.equal(m0.pauseMessage, 'M0 (check the clamps)');
  assert.ok(progress(m0) > 0 && progress(m0) < 100);
  const m6 = snap('paused-m6');
  assert.equal(m6.pauseReason, 'tool_change');
  assert.equal(m6.pauseMessage, 'M6 T2');
});

test('an error pause and an open door', () => {
  const [status] = fixture('paused-m0');
  status.sender.holdReason = { err: true, msg: 'error:20 (Unsupported command)' };
  assert.equal(normalizeStatus(status).pauseReason, 'error');
  const [door] = fixture('running');
  Object.assign(door.controller.state.status, { activeState: 'Door', subState: 1 });
  const s = normalizeStatus(door);
  assert.equal(s.state, 'door');
  assert.equal(jobHeld(s), true);
  assert.equal(s.pauseReason, 'door');
});

test('alarm, and Grbl reporting in inches ($13=1)', () => {
  assert.equal(snap('alarm').state, 'alarm');
  const [status] = fixture('idle');
  status.controller.settings.settings.$13 = '1';
  status.controller.state.status.wpos = { x: '1.000', y: '-2.000', z: '0.500' };
  const s = normalizeStatus(status);
  assert.deepEqual(s.wpos, { x: 25.4, y: -50.8, z: 12.7 });
});

test('TinyG / g2core: numeric machine state, work position in G20', () => {
  const status = {
    port: '/dev/ttyACM0',
    ready: true,
    controller: {
      type: 'TinyG',
      settings: {},
      state: {
        sr: {
          machineState: 6,
          mpos: { x: '10.000', y: '20.000', z: '-5.000' },
          wpos: { x: '0.100', y: '0.200', z: '0.000' },
          modal: { units: 'G20' },
        },
      },
    },
    sender: { name: 'part.nc', total: 100, sent: 40, received: 38 },
    workflow: { state: 'running' },
  };
  const s = normalizeStatus(status);
  assert.equal(s.state, 'hold');
  assert.equal(jobHeld(s), true, 'a feed hold during a job is a pause');
  assert.deepEqual(s.mpos, { x: 10, y: 20, z: -5 });
  assert.ok(Math.abs(s.wpos.x - 2.54) < 1e-9);
  assert.equal(progress(s), 38);
  status.controller.state.sr.machineState = 13;
  assert.equal(normalizeStatus(status).state, 'alarm', 'panic');
});

test('Marlin: no machine state, the job tells; one position', () => {
  const status = {
    port: 'COM3',
    controller: {
      type: 'Marlin',
      settings: {},
      state: { pos: { x: '1', y: '2', z: '3', e: '0' } },
    },
    sender: {},
    workflow: { state: 'paused' },
  };
  const s = normalizeStatus(status);
  assert.equal(s.state, 'hold');
  assert.equal(s.mpos, null);
  assert.deepEqual(s.wpos, { x: 1, y: 2, z: 3 });
  status.workflow.state = 'idle';
  assert.equal(normalizeStatus(status).state, 'idle');
});

test('Smoothieware and a controller that has not reported yet', () => {
  const [status] = fixture('idle');
  status.controller.type = 'Smoothie';
  status.controller.state.status.activeState = 'Home';
  assert.equal(normalizeStatus(status).state, 'home');
  status.controller.state.status.activeState = '';
  status.ready = false;
  assert.equal(normalizeStatus(status).state, 'connecting');
});

test('events: started, paused, finished (completed), nothing on the first snapshot', () => {
  assert.deepEqual(diffEvents(null, snap('running')), []);
  assert.deepEqual(diffEvents(snap('idle'), snap('running')), [
    { type: 'started', file: 'pocket-6mm.nc' },
  ]);
  assert.deepEqual(diffEvents(snap('running'), snap('paused-m0')), [
    {
      type: 'paused',
      file: 'pocket-6mm.nc',
      reason: 'program',
      message: 'M0 (check the clamps)',
    },
  ]);
  // Still paused, another reason: not a new event.
  assert.deepEqual(diffEvents(snap('paused-m0'), snap('paused-user')), []);
  const [done] = diffEvents(snap('running'), snap('completed'));
  assert.equal(done.type, 'finished');
  assert.equal(done.outcome, 'completed');
  assert.ok(done.elapsedMs > 0);
});

test('events: stopped, interrupted by a closed port, alarm', () => {
  assert.equal(diffEvents(snap('paused-m6'), snap('after-stop'))[0].outcome, 'stopped');
  const closed = offlineSnapshot('/dev/ttyUSB0', 'disconnected', snap('running'));
  const [interrupted] = diffEvents(snap('running'), closed);
  assert.equal(interrupted.outcome, 'interrupted');
  assert.equal(interrupted.file, 'pocket-6mm.nc');
  const events = diffEvents(snap('paused-user'), snap('alarm'));
  assert.deepEqual(
    events.map((e) => e.type),
    ['finished', 'alarm'],
  );
  assert.equal(events[1].file, 'pocket-6mm.nc');
  // An alarm seen when the port opens is not an event; one after idle is.
  assert.deepEqual(diffEvents(closed, snap('alarm')), []);
  assert.deepEqual(
    diffEvents(snap('idle'), snap('alarm')).map((e) => e.type),
    ['alarm'],
  );
});

test('Grbl 1.1 door substates: 0 closed and resumable, 3 resuming; Grbl 0.9 has none', () => {
  const [status] = fixture('running');
  const at = (subState, version = '1.1h') => {
    Object.assign(status.controller.state.status, { activeState: 'Door', subState });
    status.controller.settings.version = version;
    return normalizeStatus(status).state;
  };
  assert.equal(at(0), 'hold');
  assert.equal(at(1), 'door');
  assert.equal(at(2), 'door');
  assert.equal(at(3), 'run');
  assert.equal(at(0, '0.9j'), 'door');
});

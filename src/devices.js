// -----------------------------------------------------------------------------
// CNCjs machine (one open serial port) -> Gladys device, and snapshot ->
// feature states.
//
// Couples chosen among those the Gladys front knows (test/gladys-rules.test.js):
// - state, file: text/text (two of them: the dashboard then shows their names);
// - connected: input/binary, 1 while CNCjs has the serial port open;
// - progress: level-sensor/liquid-level-percent, the read-only percent couple
//   with a label (the precedent of gladys-moonraker and gladys-ipp);
// - lines sent, lines of the job: counter-sensor/integer;
// - elapsed, left: duration/integer in minutes (duration/decimal is a slider);
// - machine and work positions X, Y, Z: distance-sensor/decimal in mm, signed
//   (Grbl machine coordinates are negative after homing): the bounds only
//   size the display, the core never enforces them;
// - pause: button/push, only when remote control is allowed. It is a feed
//   hold, the safe direction. Resume and stop are not one-tap device buttons:
//   restarting a spindle or ruining a job from a dashboard tile is too easy.
//   They are offered by the widget (with a confirmation) and the scenes.
//
// Feature keys are forever: `mpos_x`, `wpos_z`... The device key comes from
// the serial port path (`/dev/ttyUSB0` -> `ttyUSB0`).
// -----------------------------------------------------------------------------

import {
  DEVICE_FEATURE_CATEGORIES as CAT,
  DEVICE_FEATURE_TYPES as TYPE,
  DEVICE_FEATURE_UNITS as UNIT,
} from '@gladysassistant/integration-sdk';
import { MOVING_STATES, progress } from './cncjs/model.js';
import { NAMES, NO_FILE, STATE_LABELS } from './texts.js';

export const DEVICE_TYPE = 'machine';
export const AXES = ['x', 'y', 'z'];

const MAX_MINUTES = 100_000; // about 70 days
const MAX_LINES = 10_000_000;
const MAX_TRAVEL_MM = 10_000; // 10 m: larger than any hobby or shop machine

/** `/dev/ttyUSB0` -> `ttyUSB0`, `/dev/serial/by-id/usb-1a86:7523` -> `serial_by-id_usb-1a86_7523`. */
export function portKey(port) {
  return (
    String(port)
      .replace(/^\/dev\//, '')
      .replace(/[^A-Za-z0-9_-]/g, '_')
      .replace(/^_+/, '')
      .slice(0, 80) || 'port'
  );
}

export function deviceIds(gladys, port) {
  return gladys.externalIds(DEVICE_TYPE, portKey(port));
}

/** `/dev/ttyUSB0` -> `CNCjs ttyUSB0`. */
export function defaultName(port) {
  const base = String(port).split(/[\\/]/).filter(Boolean).at(-1) ?? String(port);
  return `CNCjs ${base}`.slice(0, 60);
}

/**
 * @param {object} gladys
 * @param {{ port: string, type?: string|null, version?: string|null }} machine
 * @param {{ language: string, allowControl: boolean }} options
 */
export function buildDevice(gladys, machine, { language, allowControl }) {
  const names = NAMES[language] ?? NAMES.en;
  const ids = deviceIds(gladys, machine.port);
  const feature = (key, name, fields) => ({
    name,
    external_id: ids.feature(key),
    read_only: true,
    has_feedback: false,
    ...fields,
  });
  const text = { category: CAT.TEXT, type: TYPE.TEXT.TEXT, min: 0, max: 0 };
  const minutes = {
    category: CAT.DURATION,
    type: TYPE.DURATION.INTEGER,
    unit: UNIT.MINUTES,
    min: 0,
    max: MAX_MINUTES,
  };
  const lines = {
    category: CAT.COUNTER_SENSOR,
    type: TYPE.SENSOR.INTEGER,
    min: 0,
    max: MAX_LINES,
  };
  const distance = {
    category: CAT.DISTANCE_SENSOR,
    type: TYPE.SENSOR.DECIMAL,
    unit: UNIT.MM,
    min: -MAX_TRAVEL_MM,
    max: MAX_TRAVEL_MM,
  };

  const features = [
    feature('state', names.state, text),
    feature('file', names.file, text),
    feature('connected', names.connected, {
      category: CAT.INPUT,
      type: TYPE.SENSOR.BINARY,
      min: 0,
      max: 1,
    }),
    feature('progress', names.progress, {
      category: CAT.LEVEL_SENSOR,
      type: TYPE.LEVEL_SENSOR.LIQUID_LEVEL_PERCENT,
      unit: UNIT.PERCENT,
      min: 0,
      max: 100,
    }),
    feature('lines_sent', names.lines_sent, lines),
    feature('lines_total', names.lines_total, lines),
    feature('time_elapsed', names.time_elapsed, minutes),
    feature('time_left', names.time_left, minutes),
  ];
  for (const axis of AXES) {
    features.push(feature(`mpos_${axis}`, `${names.mpos} ${axis.toUpperCase()}`, distance));
  }
  for (const axis of AXES) {
    features.push(feature(`wpos_${axis}`, `${names.wpos} ${axis.toUpperCase()}`, distance));
  }
  if (allowControl) {
    features.push(
      feature('pause', names.pause, {
        category: CAT.BUTTON,
        type: TYPE.BUTTON.PUSH,
        min: 0,
        max: 1,
        read_only: false,
      }),
    );
  }

  const model = machine.type
    ? `${machine.type}${machine.version ? ` ${machine.version}` : ''}`.slice(0, 60)
    : 'CNCjs';
  return {
    name: defaultName(machine.port),
    external_id: ids.device,
    model,
    should_poll: false,
    features,
    params: [{ name: 'CNCJS_PORT', value: String(machine.port).slice(0, 200) }],
  };
}

const round1 = (value) => Math.round(value * 10) / 10;
const minutesOf = (ms) => Math.round(ms / 60_000);

/**
 * Feature states of a snapshot, in the publishStates format.
 * @param {{ positions?: boolean }} [options] false leaves the positions and
 *   the line counter out (throttled while the machine moves)
 */
export function buildStates(gladys, port, snapshot, language, { positions = true } = {}) {
  const ids = deviceIds(gladys, port);
  const states = [];
  const add = (key, value) => {
    if (typeof value === 'number' && Number.isFinite(value)) {
      states.push({ device_feature_external_id: ids.feature(key), state: value });
    }
  };
  const addText = (key, value) => {
    states.push({
      device_feature_external_id: ids.feature(key),
      text: String(value).slice(0, 200),
    });
  };
  const labels = STATE_LABELS[language] ?? STATE_LABELS.en;

  addText('state', labels[snapshot.state] ?? labels.idle);
  add('connected', snapshot.connected ? 1 : 0);
  if (!snapshot.connected) {
    // Port closed or CNCjs silent: the job values keep their last value.
    return states;
  }
  addText('file', snapshot.file ?? NO_FILE[language] ?? NO_FILE.en);
  add('progress', progress(snapshot));
  add('lines_total', snapshot.total);
  const active = snapshot.workflow !== 'idle';
  add('time_elapsed', active || snapshot.finished ? minutesOf(snapshot.elapsedMs) : 0);
  add('time_left', active ? minutesOf(snapshot.remainingMs) : 0);
  if (positions) {
    add('lines_sent', snapshot.finished ? snapshot.total : snapshot.sent);
    for (const [prefix, point] of [
      ['mpos', snapshot.mpos],
      ['wpos', snapshot.wpos],
    ]) {
      if (point) {
        for (const axis of AXES) {
          add(`${prefix}_${axis}`, round1(point[axis]));
        }
      }
    }
  }
  return states;
}

/** True when positions may wait for the next throttle window. */
export const throttled = (snapshot) => MOVING_STATES.has(snapshot.state);

/** The device key of a device external id (`ext:...:machine:ttyUSB0` -> `ttyUSB0`). */
export function keyOf(gladys, externalId) {
  const prefix = gladys.externalId(`${DEVICE_TYPE}:`);
  if (typeof externalId !== 'string' || !externalId.startsWith(prefix)) {
    return null;
  }
  return externalId.slice(prefix.length).split(':')[0] || null;
}

/** The feature key of a feature external id (`...:machine:ttyUSB0:pause` -> `pause`). */
export function featureKeyOf(externalId) {
  return typeof externalId === 'string' ? externalId.split(':').at(-1) : '';
}

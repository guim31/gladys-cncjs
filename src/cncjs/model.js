// -----------------------------------------------------------------------------
// What CNCjs says of a machine (one entry of GET /api/controllers, i.e. the
// `status` of an open serial port) -> a flat snapshot, the same for the four
// controllers CNCjs drives (Grbl, Smoothieware, TinyG/g2core, Marlin), and the
// scene events between two snapshots.
//
// Facts from the CNCjs source (src/server/controllers, lib/Sender.js):
// - `workflow.state` is the job: `idle`, `running`, `paused`. A job that ends
//   normally goes back to `idle` with `sender.finishTime > 0`; a stopped job
//   goes back to `idle` with `finishTime === 0`. Both rewind `sent` and
//   `received` to 0, `total`, `name` and `elapsedTime` stay.
// - `sender.hold` is also true during a normal run (`%wait`, the planner
//   being emptied): only `workflow.state` says the job is paused, and
//   `sender.holdReason` why (M0/M1, M6 tool change, a controller error).
// - Grbl and Smoothieware report `status.activeState` (`Idle`, `Run`,
//   `Hold:0`, `Alarm`...), TinyG a numeric `sr.machineState`, Marlin nothing:
//   its state is the job's.
// - Positions are strings, in the controller units: Grbl reports inches when
//   its `$13` setting is 1, TinyG its work position in the G20/G21 mode.
//   The snapshot is always in millimetres.
// -----------------------------------------------------------------------------

/** Machine states, as the integration names them (feature text, widget, scenes). */
export const STATES = [
  'idle',
  'run',
  'hold',
  'jog',
  'alarm',
  'door',
  'check',
  'home',
  'sleep',
  'connecting',
  'disconnected',
  'unreachable',
  'unauthorized',
];

/** The machine moves (or is about to): positions are throttled. */
export const MOVING_STATES = new Set(['run', 'jog', 'home']);

/** A state from which a new alarm is an event (not the first report of a port). */
const KNOWN_STATES = new Set(['idle', 'run', 'hold', 'jog', 'door', 'check', 'home', 'sleep']);

export const WORKFLOW = { idle: 'idle', running: 'running', paused: 'paused' };

const GRBL_STATES = {
  idle: 'idle',
  run: 'run',
  hold: 'hold',
  jog: 'jog',
  alarm: 'alarm',
  door: 'door',
  check: 'check',
  home: 'home',
  sleep: 'sleep',
};

// TinyG/g2core `stat` (TINYG_MACHINE_STATE_* in CNCjs).
const TINYG_STATES = {
  0: 'connecting',
  1: 'idle',
  2: 'alarm',
  3: 'idle',
  4: 'idle',
  5: 'run',
  6: 'hold',
  7: 'run',
  8: 'run',
  9: 'home',
  10: 'jog',
  11: 'door',
  12: 'alarm',
  13: 'alarm',
};

const INCH = 25.4;
const AXES = ['x', 'y', 'z'];

const number = (value) => {
  const n = typeof value === 'string' ? Number(value) : value;
  return typeof n === 'number' && Number.isFinite(n) ? n : null;
};

const text = (value, max = 200) =>
  typeof value === 'string' && value.trim() !== '' ? value.trim().slice(0, max) : null;

function position(raw, factor) {
  if (!raw || typeof raw !== 'object') {
    return null;
  }
  const result = {};
  for (const axis of AXES) {
    const value = number(raw[axis]);
    if (value === null) {
      return null;
    }
    result[axis] = value * factor;
  }
  return result;
}

/**
 * `Hold` -> `hold`; unknown words -> null. CNCjs splits Grbl's `Door:1` into
 * `activeState: 'Door'` and `subState: 1`. Grbl 1.1: Door:0 is "door closed,
 * ready to resume" (a hold), Door:3 "closed and resuming" (running); 1 and 2
 * mean the door is open. Grbl 0.9 has no substate (CNCjs reports 0): its Door
 * stays a door.
 */
function grblState(status, version) {
  const activeState = status?.activeState;
  if (typeof activeState !== 'string') {
    return null;
  }
  const state = GRBL_STATES[activeState.split(':')[0].trim().toLowerCase()] ?? null;
  if (state === 'door' && /^1\./.test(version ?? '')) {
    const sub = Number(status.subState ?? activeState.split(':')[1]);
    if (sub === 0) {
      return 'hold';
    }
    if (sub === 3) {
      return 'run';
    }
  }
  return state;
}

function machineState(type, controllerState, workflow, ready, version) {
  let state = null;
  if (type === 'TinyG' || type === 'g2core') {
    state = TINYG_STATES[controllerState?.sr?.machineState] ?? null;
  } else if (type !== 'Marlin') {
    state = grblState(controllerState?.status, version);
  }
  if (state) {
    return state;
  }
  // Marlin, or a controller that has not reported yet: the job tells.
  if (workflow === WORKFLOW.running) {
    return 'run';
  }
  if (workflow === WORKFLOW.paused) {
    return 'hold';
  }
  return ready ? 'idle' : 'connecting';
}

function positions(type, controller) {
  const state = controller?.state ?? {};
  if (type === 'TinyG' || type === 'g2core') {
    // mpos is always in millimetres; the work position follows G20/G21.
    const inches = state.sr?.modal?.units === 'G20';
    return { mpos: position(state.sr?.mpos, 1), wpos: position(state.sr?.wpos, inches ? INCH : 1) };
  }
  if (type === 'Marlin') {
    // M114 reports one position, the work one.
    return { mpos: null, wpos: position(state.pos, 1) };
  }
  const inches = String(controller?.settings?.settings?.$13 ?? '0') === '1';
  const factor = inches ? INCH : 1;
  return { mpos: position(state.status?.mpos, factor), wpos: position(state.status?.wpos, factor) };
}

/** Why a paused job is paused, from the sender hold reason. */
export function pauseReason(holdReason, state) {
  if (state === 'door') {
    return 'door';
  }
  if (!holdReason || typeof holdReason !== 'object') {
    return 'user';
  }
  if (holdReason.err) {
    return 'error';
  }
  const data = typeof holdReason.data === 'string' ? holdReason.data.toUpperCase() : '';
  if (data === 'M6') {
    return 'tool_change';
  }
  if (data === 'M0' || data === 'M1') {
    return 'program';
  }
  return 'user';
}

/**
 * One controller status -> snapshot.
 * @param {object} status an entry of GET /api/controllers
 */
export function normalizeStatus(status) {
  const type = text(status?.controller?.type, 40) ?? 'Grbl';
  const workflowRaw = status?.workflow?.state;
  const workflow = Object.values(WORKFLOW).includes(workflowRaw) ? workflowRaw : WORKFLOW.idle;
  const ready = status?.ready !== false;
  const version = text(status?.controller?.settings?.version, 40);
  const reported = machineState(type, status?.controller?.state, workflow, ready, version);
  // A job paused by CNCjs is "on hold" for the user, whatever the controller
  // still reports: Run while it decelerates, Idle once an M0 emptied the
  // planner.
  const state =
    workflow === WORKFLOW.paused && (reported === 'run' || reported === 'idle') ? 'hold' : reported;
  const sender = status?.sender ?? {};
  const total = Math.max(0, Math.round(number(sender.total) ?? 0));
  const sent = Math.max(0, Math.round(number(sender.sent) ?? 0));
  const received = Math.max(0, Math.round(number(sender.received) ?? 0));
  const finishTime = number(sender.finishTime) ?? 0;
  const paused = workflow === WORKFLOW.paused;
  // `%wait` is the sender waiting for the planner, not a reason given by anyone.
  const holdReason = paused && sender.holdReason?.data !== '%wait' ? sender.holdReason : null;
  return {
    port: String(status?.port ?? ''),
    type,
    version,
    connected: true,
    state,
    workflow,
    file: text(sender.name),
    total,
    sent: Math.min(sent, total),
    received: Math.min(received, total),
    finished: workflow === WORKFLOW.idle && finishTime > 0 && total > 0,
    elapsedMs: Math.max(0, number(sender.elapsedTime) ?? 0),
    remainingMs: Math.max(0, number(sender.remainingTime) ?? 0),
    pauseReason: paused ? pauseReason(holdReason, state) : state === 'door' ? 'door' : null,
    pauseMessage: paused ? text(holdReason?.msg) : null,
    ...positions(type, status?.controller),
  };
}

/** A machine CNCjs does not list (port closed) or cannot tell about. */
export function offlineSnapshot(port, state, previous) {
  return {
    port,
    type: previous?.type ?? null,
    version: previous?.version ?? null,
    connected: false,
    state,
    workflow: WORKFLOW.idle,
    file: previous?.file ?? null,
    total: 0,
    sent: 0,
    received: 0,
    finished: false,
    elapsedMs: 0,
    remainingMs: 0,
    pauseReason: null,
    pauseMessage: null,
    mpos: null,
    wpos: null,
  };
}

/** The job is running or paused. */
export const jobActive = (snapshot) => snapshot.workflow !== WORKFLOW.idle;

/** The job is held: paused by CNCjs, or the controller in feed hold or door open. */
export const jobHeld = (snapshot) =>
  snapshot.workflow === WORKFLOW.paused ||
  (snapshot.workflow === WORKFLOW.running &&
    (snapshot.state === 'hold' || snapshot.state === 'door'));

/** Progress of the job in percent: lines acknowledged by the controller. */
export function progress(snapshot) {
  if (snapshot.finished) {
    return 100;
  }
  if (!jobActive(snapshot) || snapshot.total === 0) {
    return 0;
  }
  return Math.min(100, Math.floor((snapshot.received / snapshot.total) * 100));
}

/**
 * Scene events between two snapshots of the same machine. Nothing on the
 * first snapshot (a restart of the integration is not an event).
 * @returns {{ type: string, [key: string]: unknown }[]}
 */
export function diffEvents(previous, next) {
  if (!previous) {
    return [];
  }
  const events = [];
  const wasActive = previous.connected && jobActive(previous);
  const isActive = next.connected && jobActive(next);
  if (!wasActive && isActive) {
    events.push({ type: 'started', file: next.file });
  }
  if (wasActive && !isActive) {
    let outcome = 'stopped';
    if (!next.connected) {
      outcome = 'interrupted';
    } else if (next.finished) {
      outcome = 'completed';
    }
    events.push({
      type: 'finished',
      outcome,
      file: next.connected ? (next.file ?? previous.file) : previous.file,
      elapsedMs: next.connected && next.elapsedMs > 0 ? next.elapsedMs : previous.elapsedMs,
    });
  }
  if (isActive && jobHeld(next) && !(wasActive && jobHeld(previous))) {
    events.push({
      type: 'paused',
      file: next.file,
      reason: next.pauseReason ?? 'user',
      message: next.pauseMessage,
    });
  }
  if (next.state === 'alarm' && KNOWN_STATES.has(previous.state)) {
    events.push({ type: 'alarm', file: isActive || wasActive ? next.file : null });
  }
  return events;
}

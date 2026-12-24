// -----------------------------------------------------------------------------
// The hub: reads CNCjs on a timer, and turns what it says into everything
// Gladys sees — devices, states, connection status, scene events — and runs
// the commands (pause, resume, stop) when remote control is allowed.
//
// Why a timer and not the Socket.IO push of CNCjs: to receive the pushes of a
// machine, a client must join the room of its serial port, and the only way
// to do so before CNCjs 1.14.3 is the `open` command, which opens the port
// when it is closed (and resets a Grbl board). GET /api/controllers reads the
// open ports without touching any. Every 2 s by default (a LAN request of a
// few kilobytes): enough to catch a job start, end, pause or alarm, which
// last much longer. The devices are published with should_poll: false.
// -----------------------------------------------------------------------------

import { createLogger } from '@gladysassistant/integration-sdk';
import { CncjsClient } from './cncjs/client.js';
import {
  WORKFLOW,
  diffEvents,
  jobHeld,
  normalizeStatus,
  offlineSnapshot,
  progress,
} from './cncjs/model.js';
import {
  buildDevice,
  buildStates,
  defaultName,
  deviceIds,
  featureKeyOf,
  keyOf,
  portKey,
  throttled,
} from './devices.js';
import {
  ActionFailure,
  STATE_LABELS,
  TEST_TEXT,
  failure,
  formatDuration,
  statusMessage,
} from './texts.js';

const logger = createLogger({ name: 'cncjs-hub' });

export const WIDGET_KEY = 'machine';

// Scene trigger keys (manifest `scene_triggers`), by event type.
export const TRIGGERS = {
  started: 'job_started',
  finished: 'job_finished',
  paused: 'job_paused',
  alarm: 'machine_alarm',
};

export const COMMANDS = ['pause', 'resume', 'stop'];

export const DEFAULT_TIMINGS = {
  interval: 2000, // reading CNCjs while it answers
  retry: 10_000, // and while it does not
  positions: 15_000, // positions and line counter while the machine moves
  confirm: 5000, // a command must show in CNCjs within this delay
  confirmStep: 300,
};

// The front shows "no recent value" after 48 h without a state.
const HEARTBEAT_MS = 6 * 60 * 60 * 1000;
// requestWidgetRefresh is dropped by the core beyond one call per 10 s.
const WIDGET_REFRESH_GAP_MS = 10_500;

export class Hub {
  constructor({ gladys, store, fetch, createSocket, timings, now = Date.now }) {
    this.gladys = gladys;
    this.store = store;
    this.fetch = fetch;
    this.createSocket = createSocket;
    this.timings = { ...DEFAULT_TIMINGS, ...timings };
    this.now = now;
    this.config = { url: null, invalidUrl: false, allowControl: false, language: 'fr' };
    this.client = null;
    // port -> { port, type, version, seen, current, positionsAt, publishFailing }
    this.machines = new Map();
    this.reachable = null; // null: no answer yet
    this.error = null; // code of the last failure
    this.lastStatus = '';
    this.timer = null;
    this.chain = Promise.resolve();
    this.generation = 0;
    this.widgetRefreshAt = 0;
    this.widgetTimer = null;
    this.stopped = false;
    this.statusFailing = false;
    this.readFailing = null;
  }

  get language() {
    return this.config.language;
  }

  async start(config) {
    const saved = await this.store.load();
    for (const [port, info] of Object.entries(saved?.machines ?? {})) {
      if (typeof port === 'string' && port !== '') {
        this.#machine(port, info);
      }
    }
    await this.reconfigure(config);
  }

  /** New configuration: a new client when the address or the account changed. */
  async reconfigure(config) {
    const previous = this.config;
    this.config = config;
    const linkChanged =
      !this.client ||
      config.url !== previous.url ||
      config.username !== previous.username ||
      config.password !== previous.password;
    await this.publishDevices();
    if (config.language !== previous.language) {
      await this.publishAllStates();
    }
    this.refreshWidget();
    if (config.url !== previous.url) {
      // Another CNCjs: its jobs are not the ones of the previous one.
      for (const machine of this.machines.values()) {
        machine.seen = null;
      }
    }
    if (linkChanged) {
      this.#restart();
    }
  }

  /** Gladys reconnected (it may have restarted): send everything again. */
  async resync(config) {
    this.gladys.forgetPublishedStates?.();
    this.lastStatus = '';
    await this.reconfigure(config);
    await this.publishAllStates();
    await this.updateConnectionStatus();
  }

  stop() {
    this.stopped = true;
    clearTimeout(this.timer);
    clearTimeout(this.widgetTimer);
    return this.chain.then(() => this.store.flush());
  }

  #restart() {
    clearTimeout(this.timer);
    this.generation += 1;
    this.reachable = null;
    this.error = null;
    this.client = this.config.url
      ? new CncjsClient({
          url: this.config.url,
          username: this.config.username,
          password: this.config.password,
          fetch: this.fetch,
          createSocket: this.createSocket,
        })
      : null;
    if (this.client) {
      logger.info(`Reading CNCjs at ${this.config.url}`);
      this.#schedule(0);
      return;
    }
    // No address any more: nothing is known of the machines.
    for (const machine of this.machines.values()) {
      machine.current = offlineSnapshot(machine.port, 'unreachable', machine.seen);
      this.#publishStates(machine).catch(() => {});
    }
    this.refreshWidget();
    this.updateConnectionStatus();
  }

  #schedule(delay) {
    if (this.stopped || !this.client) {
      return;
    }
    clearTimeout(this.timer);
    const generation = this.generation;
    this.timer = setTimeout(async () => {
      if (generation !== this.generation) {
        return;
      }
      let ok = false;
      try {
        ok = await this.read();
      } catch (err) {
        // An unexpected answer must not stop the loop (nor the container).
        if (this.readFailing === err.message) {
          logger.debug(`Reading CNCjs failed: ${err.message}`);
        } else {
          logger.warn(`Reading CNCjs failed: ${err.message}`);
        }
        this.readFailing = err.message;
      }
      if (ok) {
        this.readFailing = null;
      }
      if (generation === this.generation) {
        this.#schedule(ok ? this.timings.interval : this.timings.retry);
      }
    }, delay);
    this.timer.unref?.();
  }

  #machine(port, info = {}) {
    let machine = this.machines.get(port);
    if (!machine) {
      machine = {
        port,
        type: typeof info.type === 'string' ? info.type : null,
        version: typeof info.version === 'string' ? info.version : null,
        seen: null,
        current: null,
        positionsAt: 0,
        publishFailing: false,
      };
      this.machines.set(port, machine);
    }
    return machine;
  }

  #save() {
    const machines = {};
    for (const machine of this.machines.values()) {
      machines[machine.port] = { type: machine.type, version: machine.version };
    }
    this.store.save({ machines });
  }

  // --- Reading CNCjs --------------------------------------------------------

  /** One read of CNCjs, serialized with the others. Resolves true when CNCjs answered. */
  read() {
    const run = this.chain.then(() => this.#read());
    this.chain = run.catch(() => {});
    return run;
  }

  async #read() {
    const client = this.client;
    if (!client || this.stopped) {
      return false;
    }
    let list;
    try {
      list = await client.controllers();
    } catch (err) {
      if (client !== this.client) {
        return false;
      }
      await this.#onFailure(err);
      return false;
    }
    if (client !== this.client || this.stopped) {
      return false;
    }
    if (this.reachable !== true) {
      if (this.reachable === false) {
        logger.info(`CNCjs answers again (${list.length} open port(s))`);
      } else {
        logger.info(`Connected to CNCjs (${list.length} open port(s))`);
      }
    }
    this.reachable = true;
    this.error = null;

    let structure = false;
    const listed = new Set();
    for (const status of list) {
      const snapshot = normalizeStatus(status);
      listed.add(snapshot.port);
      const isNew = !this.machines.has(snapshot.port);
      const machine = this.#machine(snapshot.port);
      if (isNew || machine.type !== snapshot.type || machine.version !== snapshot.version) {
        machine.type = snapshot.type;
        machine.version = snapshot.version;
        structure = true;
      }
      if (!machine.seen?.connected) {
        logger.info(`Machine ${snapshot.port} (${snapshot.type}) connected in CNCjs`);
      }
      await this.#update(machine, snapshot);
    }
    for (const machine of this.machines.values()) {
      if (!listed.has(machine.port)) {
        if (machine.seen?.connected) {
          logger.info(`Machine ${machine.port} disconnected in CNCjs (serial port closed)`);
        }
        await this.#update(machine, offlineSnapshot(machine.port, 'disconnected', machine.seen));
      }
    }
    if (structure) {
      this.#save();
      await this.publishDevices();
    }
    await this.updateConnectionStatus();
    return true;
  }

  async #onFailure(err) {
    const code = ['unauthorized', 'forbidden', 'bad_answer'].includes(err?.code)
      ? err.code
      : 'unreachable';
    const changed = this.reachable !== false || this.error !== code;
    if (changed) {
      logger.warn(`CNCjs: ${err.message}`);
    } else {
      logger.debug(`CNCjs still failing: ${err.message}`);
    }
    this.reachable = false;
    this.error = code;
    const state = code === 'unauthorized' || code === 'forbidden' ? 'unauthorized' : 'unreachable';
    for (const machine of this.machines.values()) {
      // Shown, but not a base for the events: a network blip is not the end
      // of a job. The next answer is compared with the last real one.
      machine.current = offlineSnapshot(machine.port, state, machine.seen);
      await this.#publishStates(machine);
    }
    if (changed) {
      // Once per outage: the open dashboards need nothing more until it ends.
      this.refreshWidget();
    }
    await this.updateConnectionStatus();
  }

  async #update(machine, snapshot) {
    const previous = machine.seen;
    machine.seen = snapshot;
    machine.current = snapshot;
    await this.#publishStates(machine);
    const events = diffEvents(previous, snapshot);
    for (const event of events) {
      await this.#fire(machine, event);
    }
    if (
      events.length > 0 ||
      !previous ||
      previous.state !== snapshot.state ||
      previous.workflow !== snapshot.workflow ||
      previous.file !== snapshot.file ||
      previous.connected !== snapshot.connected
    ) {
      this.refreshWidget();
    }
  }

  // --- Devices and states ---------------------------------------------------

  buildDevices() {
    return [...this.machines.values()]
      .sort((a, b) => a.port.localeCompare(b.port))
      .map((machine) =>
        buildDevice(this.gladys, machine, {
          language: this.language,
          allowControl: this.config.allowControl,
        }),
      );
  }

  async publishDevices() {
    try {
      await this.gladys.publishDiscoveredDevices(this.buildDevices());
    } catch (err) {
      logger.error('Cannot publish the devices', err);
    }
  }

  #created(machine) {
    const id = deviceIds(this.gladys, machine.port).device;
    return (this.gladys.devices ?? []).find((device) => device.external_id === id) ?? null;
  }

  async #publishStates(machine, { force = false } = {}) {
    const snapshot = machine.current;
    if (!snapshot || this.stopped || !this.#created(machine)) {
      // States of a device not added to Gladys are dropped by the core.
      return;
    }
    const now = this.now();
    const positions =
      force || !throttled(snapshot) || now - machine.positionsAt >= this.timings.positions;
    if (positions) {
      machine.positionsAt = now;
    }
    const states = buildStates(this.gladys, machine.port, snapshot, this.language, { positions });
    try {
      await this.gladys.publishChangedStates(states, { heartbeat: HEARTBEAT_MS });
    } catch (err) {
      // Once per outage (warn), not once per read.
      if (machine.publishFailing) {
        logger.debug(`Cannot publish the states of ${machine.port}: ${err.message}`);
      } else {
        logger.warn(`Cannot publish the states of ${machine.port}: ${err.message}`);
      }
      machine.publishFailing = true;
      return;
    }
    if (machine.publishFailing) {
      machine.publishFailing = false;
      logger.info(`States of ${machine.port} published again`);
    }
  }

  async publishAllStates() {
    for (const machine of this.machines.values()) {
      await this.#publishStates(machine, { force: true });
    }
  }

  /** The user added a device: the states sent before were dropped by Gladys. */
  async onDeviceCreated(device) {
    const machine = this.#machineOfId(device?.external_id);
    if (!machine) {
      return;
    }
    this.gladys.forgetPublishedStates?.(device.external_id);
    await this.#publishStates(machine, { force: true });
    this.refreshWidget();
  }

  /** onPoll (devices are not polled, the hub reads CNCjs itself): the states again. */
  async poll(device) {
    const machine = this.#machineOfId(device?.external_id);
    if (machine) {
      await this.#publishStates(machine, { force: true });
    }
  }

  #machineOfId(externalId) {
    const key = keyOf(this.gladys, externalId);
    if (!key) {
      return null;
    }
    return [...this.machines.values()].find((m) => portKey(m.port) === key) ?? null;
  }

  // --- Scene events ---------------------------------------------------------

  deviceName(machine) {
    return this.#created(machine)?.name ?? defaultName(machine.port);
  }

  async #fire(machine, event) {
    const key = TRIGGERS[event.type];
    const data = {
      device: deviceIds(this.gladys, machine.port).device,
      machine: this.deviceName(machine),
      file: event.file ?? '',
    };
    if (event.type === 'finished') {
      const seconds = event.elapsedMs > 0 ? event.elapsedMs / 1000 : null;
      data.outcome = event.outcome;
      data.duration = formatDuration(seconds, this.language);
      data.duration_minutes = seconds === null ? null : Math.round(seconds / 60);
    }
    if (event.type === 'paused') {
      data.reason = event.reason;
      data.message = event.message ?? '';
    }
    const detail = event.outcome ?? event.reason ?? '';
    const what = event.type === 'alarm' ? 'machine in alarm' : `job ${event.type}`;
    logger.info(`${machine.port}: ${what}${detail ? ` (${detail})` : ''}`);
    try {
      await this.gladys.publishSceneEvent(key, data);
    } catch (err) {
      logger.warn(`Cannot fire ${key}: ${err.message}`);
    }
  }

  // --- Widget ---------------------------------------------------------------

  /** Nudge the open dashboards, with a trailing call inside the core's 10 s gap. */
  refreshWidget() {
    if (this.stopped) {
      return;
    }
    const wait = this.widgetRefreshAt + WIDGET_REFRESH_GAP_MS - this.now();
    if (wait <= 0) {
      this.widgetRefreshAt = this.now();
      this.gladys.requestWidgetRefresh(WIDGET_KEY);
      return;
    }
    if (!this.widgetTimer) {
      this.widgetTimer = setTimeout(() => {
        this.widgetTimer = null;
        this.refreshWidget();
      }, wait);
      this.widgetTimer.unref?.();
    }
  }

  // --- Connection status ----------------------------------------------------

  #statusCode() {
    if (this.config.invalidUrl) {
      return 'invalid_url';
    }
    if (!this.config.url) {
      return 'no_url';
    }
    return this.reachable === false ? this.error : null;
  }

  async updateConnectionStatus() {
    if (this.stopped) {
      return;
    }
    const code = this.#statusCode();
    if (code === null && this.reachable === null) {
      return; // first read still running: nothing to say yet
    }
    const connected = code === null;
    const fingerprint = JSON.stringify({ connected, code });
    if (fingerprint === this.lastStatus) {
      return;
    }
    this.lastStatus = fingerprint;
    try {
      await this.gladys.setConnectionStatus(connected, connected ? undefined : statusMessage(code));
    } catch (err) {
      // Tried again at the next read; logged once per outage.
      this.lastStatus = '';
      if (this.statusFailing) {
        logger.debug(`Cannot set the connection status: ${err.message}`);
      } else {
        logger.warn(`Cannot set the connection status: ${err.message}`);
      }
      this.statusFailing = true;
      return;
    }
    if (this.statusFailing) {
      this.statusFailing = false;
      logger.info('Connection status set again');
    }
  }

  // --- Commands -------------------------------------------------------------

  /** The client, or the reason there is none. */
  #client() {
    if (this.config.invalidUrl) {
      throw new ActionFailure(failure('invalid_url'));
    }
    if (!this.client) {
      throw new ActionFailure(failure('no_url'));
    }
    return this.client;
  }

  /** A fresh read; the machine's snapshot, or an ActionFailure. */
  async #fresh(machine) {
    const ok = await this.read();
    if (!ok) {
      throw new ActionFailure(failure(this.error ?? 'unreachable'));
    }
    return machine.seen;
  }

  /**
   * Pause, resume or stop the job of a machine (device external id). Resolves
   * once CNCjs shows the result; throws an ActionFailure otherwise.
   */
  async control(deviceExternalId, command) {
    if (!COMMANDS.includes(command)) {
      throw new ActionFailure(failure('unknown_command'));
    }
    if (!this.config.allowControl) {
      throw new ActionFailure(failure('control_disabled'));
    }
    const client = this.#client();
    const machine = this.#machineOfId(deviceExternalId);
    if (!machine) {
      throw new ActionFailure(failure('unknown_device'));
    }
    const snapshot = await this.#fresh(machine);
    if (!snapshot?.connected) {
      throw new ActionFailure(failure('disconnected'));
    }
    const plan = planCommand(command, snapshot);
    if (plan.failure) {
      throw new ActionFailure(failure(plan.failure));
    }
    logger.info(`${machine.port}: ${command} requested (${plan.name})`);
    try {
      await client.command(machine.port, plan.name, ...plan.args);
    } catch (err) {
      throw new ActionFailure(
        failure(err.code === 'unauthorized' ? 'unauthorized' : 'unreachable'),
      );
    }
    const deadline = this.now() + this.timings.confirm;
    for (;;) {
      await new Promise((resolve) => setTimeout(resolve, this.timings.confirmStep));
      const after = await this.#fresh(machine).catch(() => null);
      if (after && plan.done(after)) {
        return;
      }
      if (this.now() >= deadline) {
        throw new ActionFailure(failure('not_confirmed'));
      }
    }
  }

  /** onSetValue: the pause button (every other feature is read only). */
  async setValue(device, feature) {
    const key = featureKeyOf(feature?.external_id);
    if (key !== 'pause') {
      throw new ActionFailure(failure('unknown_command'));
    }
    await this.control(device?.external_id, 'pause');
  }

  // --- "Test the connection" -------------------------------------------------

  async testReport() {
    const client = this.#client();
    let list;
    try {
      list = await client.controllers();
    } catch (err) {
      throw new ActionFailure(
        failure(
          ['unauthorized', 'forbidden', 'bad_answer'].includes(err.code) ? err.code : 'unreachable',
        ),
      );
    }
    if (list.length === 0) {
      throw new ActionFailure(failure('no_machine'));
    }
    const snapshots = list.map(normalizeStatus).sort((a, b) => a.port.localeCompare(b.port));
    return Object.fromEntries(
      Object.entries(TEST_TEXT).map(([language, table]) => {
        const lines = [table.ok(snapshots.length)];
        for (const s of snapshots) {
          lines.push(table.machine(s.port, s.type, STATE_LABELS[language][s.state]));
          if (s.workflow !== WORKFLOW.idle && s.file) {
            lines.push(table.job(s.file.slice(0, 60), progress(s)));
          }
        }
        lines.push(table.control(this.config.allowControl));
        // Line breaks are honored by Gladys under the action button.
        return [language, lines.join('\n').slice(0, 3000)];
      }),
    );
  }
}

/**
 * The CNCjs command for a request, from the state of the machine:
 * `{ name, args, done(snapshot) }`, or `{ failure: code }`.
 */
export function planCommand(command, snapshot) {
  const { workflow, state } = snapshot;
  if (command === 'pause') {
    if (workflow === WORKFLOW.running && !jobHeld(snapshot)) {
      return {
        name: 'gcode:pause',
        args: [],
        done: (s) => s.workflow !== WORKFLOW.running || jobHeld(s),
      };
    }
    if (workflow === WORKFLOW.idle && ['run', 'jog', 'home'].includes(state)) {
      // A move outside a job (MDI, macro): a feed hold, like the "!" key.
      return { name: 'feedhold', args: [], done: (s) => s.state !== state };
    }
    return { failure: 'nothing_to_pause' };
  }
  if (command === 'resume') {
    if (state === 'alarm') {
      return { failure: 'alarm' };
    }
    if (state === 'door') {
      return { failure: 'door' };
    }
    if (workflow === WORKFLOW.paused) {
      return {
        name: 'gcode:resume',
        args: [],
        done: (s) => s.workflow !== WORKFLOW.paused && s.state !== 'hold',
      };
    }
    if (state === 'hold') {
      // Feed hold outside a CNCjs pause: a cycle start, like the "~" key.
      return { name: 'cyclestart', args: [], done: (s) => s.state !== 'hold' };
    }
    return { failure: 'nothing_to_resume' };
  }
  if (workflow !== WORKFLOW.idle) {
    // The Stop button of CNCjs: feed hold, then a soft reset once held.
    return {
      name: 'gcode:stop',
      args: [{ force: true }],
      done: (s) => s.workflow === WORKFLOW.idle,
    };
  }
  return { failure: 'nothing_to_stop' };
}

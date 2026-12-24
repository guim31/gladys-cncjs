// -----------------------------------------------------------------------------
// A fake CNCjs on a fake network, for the tests (they never touch the
// network): POST /api/signin, GET /api/controllers and the Socket.IO
// (Engine.IO 3) frames of a `command`, with the behaviour of CNCjs 1.14 seen
// on a real instance driving a simulated Grbl (test/fixtures/cncjs/*.json are
// its real answers, the serial port renamed).
// -----------------------------------------------------------------------------

import { readFileSync } from 'node:fs';
import { decodeFrame } from '../../src/cncjs/socketio.js';

export const HOST = '192.0.2.20:8000';
export const URL_BASE = `http://${HOST}`;
export const PORT = '/dev/ttyUSB0';

/** A real answer of GET /api/controllers (one open port), deep-copied. */
export function fixture(name, port = PORT) {
  const list = JSON.parse(
    readFileSync(new URL(`../fixtures/cncjs/${name}.json`, import.meta.url), 'utf8'),
  );
  return list.map((status) => ({ ...status, port }));
}

export const settle = (ms = 20) => new Promise((resolve) => setTimeout(resolve, ms));

export function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

const json = (status, body) =>
  new Response(typeof body === 'string' ? body : JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });

/**
 * @param {{ controllers?: object[], users?: {name: string, password: string}[] }} [options]
 */
export function createCncjs({ controllers = fixture('idle'), users = [] } = {}) {
  let tokenCount = 0;
  const server = {
    controllers,
    users,
    tokens: new Set(),
    down: false,
    requests: [],
    commands: [],
    sockets: 0,
    /** CNCjs restarted with a new secret: every token issued so far is refused. */
    forgetTokens() {
      server.tokens.clear();
    },
    status(port = PORT) {
      return server.controllers.find((c) => c.port === port);
    },
    /** Replace the status of a port by a fixture (or remove it with null). */
    set(name, port = PORT) {
      server.controllers = server.controllers.filter((c) => c.port !== port);
      if (name) {
        server.controllers.push(...fixture(name, port));
      }
    },
  };

  const issue = (name) => {
    tokenCount += 1;
    const token = `token-${tokenCount}-${name}`;
    server.tokens.add(token);
    return token;
  };

  // What CNCjs does on a command (src/server/controllers/Grbl/GrblController.js).
  function apply(port, name, ...args) {
    server.commands.push({ port, name, args });
    const status = server.status(port);
    if (!status) {
      return;
    }
    const grbl = status.controller.state.status;
    if (name === 'gcode:pause') {
      status.workflow.state = 'paused';
      status.sender.hold = true;
    } else if (name === 'gcode:resume') {
      status.workflow.state = 'running';
      status.sender.hold = false;
      status.sender.holdReason = null;
      grbl.activeState = 'Run';
    } else if (name === 'gcode:stop') {
      status.workflow.state = 'idle';
      status.sender.sent = 0;
      status.sender.received = 0;
      status.sender.hold = false;
      status.sender.holdReason = null;
      grbl.activeState = 'Idle';
    } else if (name === 'feedhold') {
      grbl.activeState = 'Hold:0';
    } else if (name === 'cyclestart') {
      grbl.activeState = 'Run';
    }
  }

  async function fetch(url, init = {}) {
    const { host, pathname } = new URL(url);
    server.requests.push({ method: init.method ?? 'GET', path: pathname, init });
    if (server.down || host !== HOST) {
      const err = new TypeError('fetch failed');
      err.cause = { code: 'ECONNREFUSED' };
      throw err;
    }
    if (pathname === '/api/signin' && init.method === 'POST') {
      const { name = '', password = '' } = JSON.parse(init.body ?? '{}');
      if (server.users.length === 0) {
        return json(200, { enabled: false, token: issue(''), name: '' });
      }
      const user = server.users.find((u) => u.name === name && u.password === password);
      if (!user) {
        return json(401, { msg: 'Authentication failed' });
      }
      return json(200, { enabled: true, token: issue(name), name });
    }
    const auth = init.headers?.authorization ?? '';
    if (!server.tokens.has(auth.replace(/^Bearer /, ''))) {
      return new Response('Forbidden Access', { status: 403 });
    }
    if (pathname === '/api/controllers') {
      return json(200, server.controllers);
    }
    return new Response('Not found', { status: 404 });
  }

  /** A WebSocket as Node's: addEventListener, send, close. */
  function createSocket(url) {
    const { host, searchParams } = new URL(url);
    const listeners = { message: [], error: [], close: [], open: [] };
    const emit = (type, event) => listeners[type].forEach((fn) => fn(event));
    let closed = false;
    const socket = {
      addEventListener: (type, fn) => listeners[type].push(fn),
      send(frame) {
        const decoded = decodeFrame(frame);
        if (decoded.kind === 'event' && decoded.name === 'command') {
          apply(...decoded.args);
        }
      },
      close() {
        if (!closed) {
          closed = true;
          setTimeout(() => emit('close', {}), 0);
        }
      },
    };
    server.sockets += 1;
    setTimeout(() => {
      if (server.down || host !== HOST) {
        emit('error', {});
        socket.close();
        return;
      }
      emit('message', {
        data: '0{"sid":"x","upgrades":[],"pingInterval":25000,"pingTimeout":5000}',
      });
      if (!server.tokens.has(searchParams.get('token'))) {
        emit('message', { data: '44"jwt expired"' });
        return;
      }
      emit('message', { data: '40' });
      emit('message', {
        data: '42["startup",{"loadedControllers":["Grbl"],"baudrates":[],"ports":[]}]',
      });
    }, 1);
    return socket;
  }

  return { server, fetch, createSocket };
}

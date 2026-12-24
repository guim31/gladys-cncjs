// -----------------------------------------------------------------------------
// CNCjs API client: sign in, read the open serial ports, send a command.
//
// - POST /api/signin `{ name, password }` returns a JWT signed with the
//   `secret` of the CNCjs configuration (~/.cncrc). Without any user account
//   in CNCjs, it returns one for an empty name and password. The token lives
//   30 days by default (`accessTokenLifetime`): it is kept in memory only and
//   renewed when CNCjs refuses it (HTTP 401 or 403).
// - GET /api/controllers (Authorization: Bearer) lists the serial ports CNCjs
//   has open, with the controller state, the job sender and the workflow.
//   Reading it never opens, closes or touches a port.
// - Commands go through Socket.IO (src/cncjs/socketio.js): `command` with the
//   port and a CNCjs command name (`gcode:pause`...), like the web interface.
// -----------------------------------------------------------------------------

import { emitOnce } from './socketio.js';

export class CncjsError extends Error {
  /** @param {'unreachable'|'unauthorized'|'forbidden'|'bad_answer'|'timeout'} code */
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

export class CncjsClient {
  /**
   * @param {{ url: string, username?: string, password?: string, fetch?: typeof fetch,
   *   createSocket?: Function, timeout?: number }} options
   */
  constructor({ url, username = '', password = '', fetch, createSocket, timeout = 5000 }) {
    this.url = url;
    this.username = username;
    this.password = password;
    this.fetch = fetch ?? globalThis.fetch;
    this.createSocket = createSocket;
    this.timeout = timeout;
    this.token = null;
  }

  async #request(path, init = {}) {
    let response;
    try {
      response = await this.fetch(`${this.url}${path}`, {
        ...init,
        signal: AbortSignal.timeout(this.timeout),
      });
    } catch (err) {
      const code = err?.name === 'TimeoutError' ? 'timeout' : 'unreachable';
      // The message never holds the token: it is sent in a header.
      throw new CncjsError(code, `CNCjs at ${this.url}: ${err?.cause?.code ?? err.message}`);
    }
    return response;
  }

  async signIn() {
    const response = await this.#request('/api/signin', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: this.username, password: this.password }),
    });
    if (response.status === 401) {
      await response.body?.cancel();
      throw new CncjsError('unauthorized', 'CNCjs refused the user name or the password');
    }
    if (response.status === 403) {
      // The only 403 of sign-in: the IP address filter of CNCjs.
      await response.body?.cancel();
      throw new CncjsError('forbidden', 'CNCjs refused the address of Gladys (remote access)');
    }
    const body = await response.json().catch(() => null);
    if (!response.ok || typeof body?.token !== 'string' || body.token === '') {
      throw new CncjsError('bad_answer', `CNCjs sign-in answered HTTP ${response.status}`);
    }
    this.token = body.token;
    return this.token;
  }

  async #authorized(path) {
    for (let attempt = 0; attempt < 2; attempt += 1) {
      if (!this.token) {
        await this.signIn();
      }
      const response = await this.#request(path, {
        headers: { authorization: `Bearer ${this.token}` },
      });
      if (response.status === 401 || response.status === 403) {
        // Expired, or signed with a secret CNCjs no longer has: sign in again.
        await response.body?.cancel();
        this.token = null;
        continue;
      }
      if (!response.ok) {
        await response.body?.cancel();
        throw new CncjsError('bad_answer', `CNCjs ${path} answered HTTP ${response.status}`);
      }
      try {
        return await response.json();
      } catch {
        throw new CncjsError('bad_answer', `CNCjs ${path} did not answer JSON`);
      }
    }
    throw new CncjsError('unauthorized', 'CNCjs refused the access token');
  }

  /** The open serial ports (raw `status` objects of CNCjs). */
  async controllers() {
    const list = await this.#authorized('/api/controllers');
    if (!Array.isArray(list)) {
      throw new CncjsError('bad_answer', 'CNCjs /api/controllers is not a list');
    }
    return list.filter((entry) => entry && typeof entry.port === 'string' && entry.port !== '');
  }

  /** Sends a CNCjs command to a port, as the web interface does. */
  async command(port, name, ...args) {
    if (!this.token) {
      await this.signIn();
    }
    try {
      await emitOnce({
        baseUrl: this.url,
        token: this.token,
        event: 'command',
        args: [port, name, ...args],
        createSocket: this.createSocket,
        timeout: this.timeout,
      });
    } catch (err) {
      if (err.code === 'unauthorized') {
        this.token = null;
      }
      throw new CncjsError(err.code ?? 'unreachable', err.message);
    }
  }
}

// -----------------------------------------------------------------------------
// The smallest Socket.IO client CNCjs needs, on the WebSocket built into
// Node.js (22+): no dependency.
//
// CNCjs (1.9 to 1.14) runs Socket.IO 2.x, that is Engine.IO protocol 3. Over
// the `websocket` transport (no long-polling handshake), the frames are:
//   0{json}    open (sid, pingInterval)        <- server
//   40         connected to the "/" namespace  <- server, once the JWT passed
//   44...      namespace error (token refused) <- server
//   42[...]    event ["name", ...args]         <-> both ways
//   2 / 3      ping (client) / pong (server)
// The JWT goes in the query string: CNCjs checks it with socketio-jwt
// (`handshake: true`), then its IP address rules.
//
// The integration only opens a socket to send one command, then closes it: it
// never joins the room of a serial port, never opens or closes a port.
// -----------------------------------------------------------------------------

export class SocketError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

/** `http://host:8000/cnc` -> `ws://host:8000/cnc/socket.io/?EIO=3&transport=websocket&token=...` */
export function socketUrl(baseUrl, token) {
  const url = new URL(baseUrl);
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
  url.pathname = `${url.pathname.replace(/\/+$/, '')}/socket.io/`;
  url.search = new URLSearchParams({ EIO: '3', transport: 'websocket', token }).toString();
  return url.toString();
}

/** Decodes one Engine.IO frame into `{ kind, data }`. */
export function decodeFrame(frame) {
  const text = typeof frame === 'string' ? frame : Buffer.from(frame).toString('utf8');
  if (text.startsWith('42')) {
    try {
      const [name, ...args] = JSON.parse(text.slice(2));
      return { kind: 'event', name, args };
    } catch {
      return { kind: 'unknown' };
    }
  }
  if (text.startsWith('40')) {
    return { kind: 'connect' };
  }
  if (text.startsWith('44')) {
    return { kind: 'refused', data: text.slice(2) };
  }
  if (text.startsWith('41') || text.startsWith('1')) {
    return { kind: 'close' };
  }
  if (text.startsWith('0')) {
    return { kind: 'open' };
  }
  if (text === '2') {
    return { kind: 'ping' };
  }
  return { kind: 'unknown' };
}

export const encodeEvent = (name, ...args) => `42${JSON.stringify([name, ...args])}`;

const defaultCreateSocket = (url) => new globalThis.WebSocket(url);

/**
 * Connects, waits for the `startup` event (CNCjs has registered its handlers
 * by then), emits one event, gives the frame time to leave, and closes.
 * @param {{ baseUrl: string, token: string, event: string, args: unknown[],
 *   createSocket?: (url: string) => WebSocket, timeout?: number, linger?: number }} options
 */
export function emitOnce({
  baseUrl,
  token,
  event,
  args = [],
  createSocket = defaultCreateSocket,
  timeout = 5000,
  linger = 150,
}) {
  return new Promise((resolve, reject) => {
    let socket;
    let done = false;
    const finish = (err) => {
      if (done) {
        return;
      }
      done = true;
      clearTimeout(timer);
      try {
        socket?.close();
      } catch {
        // already closed
      }
      if (err) {
        reject(err);
      } else {
        resolve();
      }
    };
    const timer = setTimeout(
      () => finish(new SocketError('timeout', 'CNCjs did not answer on its Socket.IO link')),
      timeout,
    );
    try {
      socket = createSocket(socketUrl(baseUrl, token));
    } catch (err) {
      finish(new SocketError('unreachable', err.message));
      return;
    }
    let sent = false;
    socket.addEventListener('message', (message) => {
      const frame = decodeFrame(message.data);
      if (frame.kind === 'ping') {
        socket.send('3');
      } else if (frame.kind === 'refused') {
        finish(new SocketError('unauthorized', 'CNCjs refused the Socket.IO connection'));
      } else if (frame.kind === 'event' && frame.name === 'startup' && !sent) {
        sent = true;
        socket.send(encodeEvent(event, ...args));
        // No acknowledgement exists for a command: leave the frame time to go.
        setTimeout(() => finish(), linger);
      }
    });
    socket.addEventListener('error', () => {
      finish(new SocketError('unreachable', 'CNCjs Socket.IO link failed'));
    });
    socket.addEventListener('close', () => {
      if (!sent) {
        finish(new SocketError('unreachable', 'CNCjs closed the Socket.IO link'));
      }
    });
  });
}

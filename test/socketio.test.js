// The Socket.IO (Engine.IO 3) frames CNCjs speaks, and one command sent on a
// fake socket: wait for `startup`, send, close; a refused token fails.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decodeFrame, emitOnce, encodeEvent, socketUrl } from '../src/cncjs/socketio.js';

test('the socket URL carries the token, under the base path', () => {
  assert.equal(
    socketUrl('http://192.0.2.20:8000', 'abc'),
    'ws://192.0.2.20:8000/socket.io/?EIO=3&transport=websocket&token=abc',
  );
  assert.equal(
    socketUrl('https://cnc.example/cncjs', 'a.b'),
    'wss://cnc.example/cncjs/socket.io/?EIO=3&transport=websocket&token=a.b',
  );
});

test('frames: open, connect, refused, event, ping', () => {
  assert.equal(decodeFrame('0{"sid":"x"}').kind, 'open');
  assert.equal(decodeFrame('40').kind, 'connect');
  assert.equal(decodeFrame('44"jwt expired"').kind, 'refused');
  assert.equal(decodeFrame('2').kind, 'ping');
  assert.deepEqual(decodeFrame('42["workflow:state","idle"]'), {
    kind: 'event',
    name: 'workflow:state',
    args: ['idle'],
  });
  assert.equal(decodeFrame('42[broken').kind, 'unknown');
  assert.equal(
    encodeEvent('command', '/dev/ttyUSB0', 'gcode:stop', { force: true }),
    '42["command","/dev/ttyUSB0","gcode:stop",{"force":true}]',
  );
});

function fakeSocket(frames) {
  const listeners = { message: [], error: [], close: [] };
  const socket = {
    sent: [],
    closed: false,
    addEventListener: (type, fn) => listeners[type]?.push(fn),
    send: (data) => socket.sent.push(data),
    close: () => {
      socket.closed = true;
    },
  };
  setTimeout(() => frames.forEach((data) => listeners.message.forEach((fn) => fn({ data }))), 1);
  return socket;
}

test('emitOnce waits for startup, answers a ping, sends once and closes', async () => {
  let socket;
  await emitOnce({
    baseUrl: 'http://192.0.2.20:8000',
    token: 't',
    event: 'command',
    args: ['/dev/ttyUSB0', 'gcode:pause'],
    linger: 1,
    createSocket: () => {
      socket = fakeSocket(['0{"sid":"x"}', '40', '2', '42["startup",{}]', '42["startup",{}]']);
      return socket;
    },
  });
  assert.deepEqual(socket.sent, ['3', '42["command","/dev/ttyUSB0","gcode:pause"]']);
  assert.equal(socket.closed, true);
});

test('emitOnce: a refused token and a silent server fail', async () => {
  await assert.rejects(
    emitOnce({
      baseUrl: 'http://192.0.2.20:8000',
      token: 't',
      event: 'command',
      createSocket: () => fakeSocket(['0{"sid":"x"}', '44"jwt expired"']),
    }),
    { code: 'unauthorized' },
  );
  await assert.rejects(
    emitOnce({
      baseUrl: 'http://192.0.2.20:8000',
      token: 't',
      event: 'command',
      timeout: 30,
      createSocket: () => fakeSocket(['0{"sid":"x"}']),
    }),
    { code: 'timeout' },
  );
});

import assert from 'node:assert/strict';
import { EventEmitter, once } from 'node:events';
import test from 'node:test';
import WebSocket from 'ws';
import type { HistoryData, HttpResult, ServerFrame } from '../../contracts/index.js';
import { Activity } from '../src/activity.js';
import { Connection } from '../src/realtime/connection.js';
import { memoryServices, messagePayload, origin, startFixture } from './fixture.js';

test('E22: uncertain room dispatch closes that room and HTTP recovers the commit', async t => {
  const send = Connection.prototype.send;
  const payload = messagePayload();
  t.mock.method(Connection.prototype, 'send', function(this: Connection, frame: ServerFrame) {
    if (frame.type === 'message:new' && frame.data.message.clientMessageId === payload.clientMessageId) {
      throw new Error('simulated room dispatch failure');
    }
    send.call(this, frame);
  });
  const fixture = await startFixture(t);
  const [first, observer, other] = await Promise.all([fixture.connect(), fixture.connect(), fixture.connect()]);
  await Promise.all([first.join(), observer.join(), other.join('web')]);
  const closed = [once(first.socket, 'close'), once(observer.socket, 'close')];
  const saved = await first.request('message:send', payload);
  assert.equal(saved.type, 'ack');
  assert.ok('message' in saved.data);
  assert.deepEqual((await Promise.all(closed)).map(([code]) => code), [1011, 1011]);
  assert.equal(observer.events().length, 0);
  assert.equal((await other.join('web')).type, 'ack');
  assert.equal(other.events().length, 0);

  const reconnect = await fixture.connect();
  await reconnect.join();
  const response = await fetch(`${fixture.http}/api/rooms/chung/messages?afterSeq=0`);
  assert.equal(response.status, 200);
  const recovered = await response.json() as HttpResult<HistoryData>;
  assert.equal(recovered.ok, true);
  assert.deepEqual(recovered.data.items, [saved.data.message]);
  const replay = await reconnect.request('message:send', payload);
  assert.equal(replay.type, 'ack');
  assert.deepEqual(replay.data, { message: saved.data.message, replayed: true });
  assert.equal(reconnect.events().length, 0);
});

test('E23: the 201st concurrent connection is rejected before upgrade', { timeout: 10_000 }, async t => {
  const fixture = await startFixture(t, undefined, { timing: { joinTimeoutMs: 30_000 } });
  const clients = await Promise.all(Array.from({ length: 200 }, () => fixture.connect()));
  const extra = new WebSocket(fixture.ws, { origin });
  extra.on('error', () => {});
  const [, denied] = await once(extra, 'unexpected-response');
  assert.equal(denied.statusCode, 503);
  denied.resume();
  extra.terminate();
  await clients[0]?.close();
  const replacement = await fixture.connect();
  assert.equal((await replacement.join()).type, 'ack');
});

test('E23: send over the socket buffer cap closes 1013 without a silent drop', () => {
  class Socket extends EventEmitter {
    readyState = WebSocket.OPEN;
    bufferedAmount = 0;
    sent: string[] = [];
    closedWith: number | undefined;
    send(frame: string): void { this.sent.push(frame); }
    close(code: number): void { this.closedWith = code; }
  }

  const socket = new Socket();
  const connection = new Connection(socket as unknown as WebSocket, {
    activity: new Activity(), joinTimeoutMs: 10_000, saveMessage: memoryServices().saveMessage,
    move: () => {}, disconnect: () => {}, broadcast: () => {},
  });
  connection.ready();
  assert.equal(socket.sent.length, 1);
  const bytes = Buffer.byteLength(socket.sent[0]!);
  socket.bufferedAmount = (1024 * 1024) - bytes;
  connection.ready();
  assert.equal(socket.sent.length, 2);
  socket.bufferedAmount++;
  connection.ready();
  assert.equal(socket.sent.length, 2);
  assert.equal(socket.closedWith, 1013);
});

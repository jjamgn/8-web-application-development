import assert from 'node:assert/strict';
import { once } from 'node:events';
import test from 'node:test';
import WebSocket from 'ws';
import { DomainError, LIMITS } from '../../contracts/index.js';
import type { HistoryData, HttpResult, ServerFrame } from '../../contracts/index.js';
import { memoryServices, messagePayload, origin, requestFrame, startFixture } from './fixture.js';

type Reply = Awaited<ReturnType<import('./fixture.js').Wire['request']>>;
function expectError(reply: Reply, code: string): void {
  assert.equal(reply.type, 'error');
  assert.equal(reply.error.code, code);
}

function expectSaved(reply: Reply) {
  assert.equal(reply.type, 'ack');
  assert.ok('message' in reply.data);
  return reply.data;
}

test('E02/E03: room isolation, invalid joins, name checks and idempotent leave', async t => {
  const store = memoryServices();
  let writes = 0;
  const fixture = await startFixture(t, { ...store, async saveMessage(input) { writes++; return store.saveMessage(input); } });
  const [sender, sameRoom, otherRoom] = await Promise.all([fixture.connect(), fixture.connect(), fixture.connect()]);
  expectError(await sender.request('message:send', messagePayload()), 'NOT_JOINED');
  assert.equal((await sender.join()).type, 'ack');
  await sameRoom.join();
  await otherRoom.join('web');
  expectError(await sender.request('room:join', { roomId: 'missing', displayName: 'An' }), 'ROOM_NOT_FOUND');
  expectError(await sender.request('room:join', { roomId: 'web', displayName: '\u200b' }), 'INVALID_REQUEST');
  expectError(await sender.request('message:send', messagePayload({ roomId: 'web' })), 'ROOM_MISMATCH');
  expectError(await sender.request('message:send', messagePayload({ displayName: 'Bình' })), 'DISPLAY_NAME_MISMATCH');
  expectError(await sender.request('message:send', { ...messagePayload(), extra: true }), 'INVALID_REQUEST');
  assert.equal(writes, 0);

  const saved = expectSaved(await sender.request('message:send', messagePayload()));
  for (const client of [sender, sameRoom]) {
    const event = await client.waitFor(frame => frame.type === 'message:new');
    assert.deepEqual(event.data.message, saved.message);
  }
  await otherRoom.join('web');
  assert.equal(otherRoom.events().length, 0);
  expectError(await sameRoom.request('room:leave', { roomId: 'web' }), 'ROOM_MISMATCH');
  assert.equal((await sameRoom.request('room:leave', { roomId: 'chung' })).type, 'ack');
  assert.equal((await sameRoom.request('room:leave', { roomId: 'chung' })).type, 'ack');
  expectError(await sameRoom.request('message:send', messagePayload()), 'NOT_JOINED');
  assert.equal(writes, 1);
});

test('E04/E08: wait for the write, keep join behind it, and contain DB errors', async t => {
  const store = memoryServices();
  const entered = Promise.withResolvers<void>();
  const write = Promise.withResolvers<void>();
  const fixture = await startFixture(t, {
    ...store,
    async saveMessage(input) {
      if (input.roomId === 'chung') { entered.resolve(); await write.promise; }
      return store.saveMessage(input);
    },
  });
  t.after(() => write.resolve());
  const [sender, observer] = await Promise.all([fixture.connect(), fixture.connect()]);
  await sender.join();
  await observer.join();
  const send = sender.request('message:send', messagePayload());
  void send.catch(() => {});
  await entered.promise;
  const switching = sender.join('web');
  void switching.catch(() => {});
  const checked = await observer.join();
  assert.equal(checked.type, 'ack');
  assert.equal(observer.events().length, 0);
  assert.equal(sender.frames.filter(frame => frame.type === 'ack').length, 1);
  write.reject(new DomainError('DATABASE_UNAVAILABLE', { cause: new Error('private diagnostic') }));
  const failure = await send;
  expectError(failure, 'DATABASE_UNAVAILABLE');
  assert.doesNotMatch(JSON.stringify(failure), /private diagnostic/);
  assert.equal((await switching).type, 'ack');
  const replies = sender.frames.filter(frame => frame.type === 'ack' || frame.type === 'error');
  assert.equal(replies[1]?.type, 'error');
  assert.equal(replies[2]?.type, 'ack');

  for (let index = 0; index < 6; index++) await sender.join(index % 2 ? 'web' : 'chung');
  expectSaved(await sender.request('message:send', messagePayload({ roomId: 'web' })));
  await observer.join();
  assert.equal(observer.events().length, 0);
  const data = await store.getHistory({ roomId: 'chung', mode: 'recent' });
  assert.deepEqual(data.items, []);
});

test('E05/E06: concurrent retry, lost ack after a disconnect, and conflict produce one event per commit', async t => {
  const store = memoryServices();
  const waiting = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  const frozen = messagePayload();
  const fixture = await startFixture(t, {
    ...store,
    async saveMessage(input) {
      if (input.clientMessageId === frozen.clientMessageId) { waiting.resolve(); await release.promise; }
      return store.saveMessage(input);
    },
  });
  t.after(() => release.resolve());
  const [sender, observer] = await Promise.all([fixture.connect(), fixture.connect()]);
  await sender.join();
  await observer.join();
  const lost = requestFrame('message:send', frozen);
  sender.socket.send(JSON.stringify(lost));
  await waiting.promise;
  await sender.close();
  release.resolve();
  const first = await observer.waitFor(frame => frame.type === 'message:new');
  assert.equal(sender.frames.some(frame => frame.type === 'ack' && frame.requestId === lost.requestId), false);

  const retrying = await fixture.connect();
  await retrying.join();
  const replay = expectSaved(await retrying.request('message:send', frozen));
  assert.equal(replay.replayed, true);
  assert.deepEqual(replay.message, first.data.message);
  const extraMarkup = { ...frozen, content: { ...frozen.content, body: '<p class="discarded">Xin chào</p>' } };
  expectError(await retrying.request('message:send', extraMarkup), 'MESSAGE_ID_CONFLICT');
  assert.equal(retrying.events().length, 0);

  const simultaneous = messagePayload();
  const pair = (await Promise.all([retrying.request('message:send', simultaneous), observer.request('message:send', simultaneous)]))
    .map(expectSaved);
  assert.deepEqual(pair.map(reply => reply.replayed).sort(), [false, true]);
  assert.equal(pair[0]?.message.id, pair[1]?.message.id);
  await observer.join();
  assert.equal(observer.events().length, 2);
  assert.deepEqual((await store.getHistory({ roomId: 'chung', mode: 'recent' })).items.map(item => item.seq), ['1', '2']);
});

test('E07/E10: concurrently committed messages can arrive out of order while history remains ordered', async t => {
  const store = memoryServices();
  const entered = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  t.after(() => release.resolve());
  const delayed = messagePayload();
  const fixture = await startFixture(t, {
    ...store,
    async saveMessage(input) {
      const result = await store.saveMessage(input);
      if (input.clientMessageId === delayed.clientMessageId) { entered.resolve(); await release.promise; }
      return result;
    },
  });
  const [first, second] = await Promise.all([fixture.connect(), fixture.connect()]);
  await Promise.all([first.join(), second.join()]);
  const sending = first.request('message:send', delayed);
  void sending.catch(() => {});
  await entered.promise;
  assert.equal(expectSaved(await second.request('message:send', messagePayload())).message.seq, '2');
  assert.equal((await second.waitFor(frame => frame.type === 'message:new')).data.message.seq, '2');
  release.resolve();
  assert.equal(expectSaved(await sending).message.seq, '1');
  const last = await second.waitFor(frame => frame.type === 'message:new', second.frames.indexOf(second.events()[0]!) + 1);
  assert.equal(last.data.message.seq, '1');
  const recent = await fetch(`${fixture.http}/api/rooms/chung/messages`);
  const data = await recent.json() as HttpResult<HistoryData>;
  assert.equal(data.ok, true);
  assert.deepEqual(data.data.items.map(message => message.seq), ['1', '2']);
});

test('E09/E22: reconnect catch-up crosses three pages and retains the first watermark', async t => {
  const store = memoryServices();
  const fixture = await startFixture(t, store);
  const [offline, first, second] = await Promise.all([fixture.connect(), fixture.connect(), fixture.connect()]);
  await Promise.all([offline.join(), first.join(), second.join()]);
  await offline.close();
  for (let index = 0; index < 60; index++) {
    (await Promise.all([first.request('message:send', messagePayload()), second.request('message:send', messagePayload())])).forEach(expectSaved);
  }
  const resumed = await fixture.connect();
  await resumed.join();
  const url = `${fixture.http}/api/rooms/chung/messages`;
  async function history(query: string): Promise<HistoryData> {
    const response = await fetch(url + query);
    assert.equal(response.status, 200);
    const body = await response.json() as HttpResult<HistoryData>;
    assert.equal(body.ok, true);
    return body.data;
  }
  const page1 = await history('?afterSeq=0');
  assert.equal(page1.highWaterSeq, '120');
  assert.equal(page1.nextCursor, '50');

  const newest = expectSaved(await resumed.request('message:send', messagePayload()));
  assert.equal(newest.message.seq, '121');
  await resumed.waitFor(frame => frame.type === 'message:new');
  const page2 = await history(`?afterSeq=${page1.nextCursor}&throughSeq=${page1.highWaterSeq}`);
  const page3 = await history(`?afterSeq=${page2.nextCursor}&throughSeq=${page1.highWaterSeq}`);
  assert.deepEqual([page1, page2, page3].map(page => page.items.length), [50, 50, 20]);
  assert.equal(page3.hasMore, false);
  assert.equal(page3.nextCursor, null);
  assert.equal(page3.highWaterSeq, '120');
  const items = [page1, page2, page3].flatMap(page => page.items);
  assert.deepEqual(items.map(item => item.seq), Array.from({ length: 120 }, (_, index) => String(index + 1)));
  assert.equal(new Set(items.map(item => item.id)).size, 120);

  // The fixture commits one entry at the service boundary without dispatching an event.
  const missed = await store.saveMessage({ ...messagePayload(), requestHash: 'fixture' });
  await resumed.join();
  assert.equal(resumed.events().length, 1);
  assert.deepEqual((await history('?afterSeq=121')).items, [missed.message]);
});

test('E12/E13: raw WS returns canonical content and enforces the exact reassembled UTF-8 frame limit', async t => {
  const fixture = await startFixture(t);
  const client = await fixture.connect();
  await client.join();
  const clean = expectSaved(await client.request('message:send', messagePayload({
    content: { format: 'html', version: 1, body: '<p style="color:red"><b>OK</b><script type="text/plain">discard</script></p>' },
  })));
  assert.equal(clean.message.content.body, '<p><strong>OK</strong></p>');
  expectError(await client.request('message:send', messagePayload({ content: { format: 'html', version: 1, body: '<p>&nbsp;</p>' } })), 'EMPTY_MESSAGE');
  expectError(await client.request('message:send', { ...messagePayload(), content: { format: 'html', version: 2, body: 'hello' } }), 'UNSUPPORTED_CONTENT_VERSION');
  const frame = requestFrame('message:send', messagePayload());
  frame.payload.content.body = '<p>ế</p>';
  const padding = LIMITS.frameBytes - Buffer.byteLength(JSON.stringify(frame));
  frame.payload.content.body = '<p>ế' + '\\'.repeat(Math.floor(padding / 2)) + 'x'.repeat(padding % 2) + '</p>';
  const exact = JSON.stringify(frame);
  assert.equal(Buffer.byteLength(exact), LIMITS.frameBytes);
  client.socket.send(exact.slice(0, 3000), { binary: false, fin: false });
  client.socket.send(exact.slice(3000), { binary: false });
  const boundary = await client.waitFor((message): message is Extract<ServerFrame, { type: 'ack' }> => message.type === 'ack' && message.requestId === frame.requestId);
  expectSaved(boundary);

  const closed = once(client.socket, 'close');
  client.socket.send(exact.slice(0, 3000), { binary: false, fin: false });
  client.socket.send(exact.slice(3000) + ' ', { binary: false });
  assert.equal((await closed)[0], 1009);
});

test('moderation rejects raw WS before persistence/broadcast and allows a corrected message', async t => {
  const store = memoryServices();
  let writes = 0;
  const fixture = await startFixture(t, { ...store, async saveMessage(input) { writes++; return store.saveMessage(input); } });
  const sender = await fixture.connect();
  const reader = await fixture.connect();
  await sender.join(); await reader.join();
  for (const body of ['địt mẹ', '<strong>tao se giet</strong> may', 'con mèo này đã giết hết mấy con cá', 'g.i.e.t']) {
    expectError(await sender.request('message:send', messagePayload({ content: { format: 'html', version: 1, body } })), 'CONTENT_BLOCKED');
  }
  assert.equal(writes, 0);
  assert.equal(reader.events().length, 0);
  const response = await fetch(fixture.http + '/api/rooms/chung/messages');
  const history = await response.json() as HttpResult<HistoryData>;
  assert.ok(history.ok); assert.equal(history.data.items.length, 0);
  const result = expectSaved(await sender.request('message:send', messagePayload({ content: { format: 'html', version: 1, body: '<p>Mình sửa lại lời nhắn nhé.</p>' } })));
  assert.equal(result.message.seq, '1');
  assert.equal(writes, 1);
});

test('E23: bad upgrade origins, binary and malformed envelopes are rejected', async t => {
  const fixture = await startFixture(t);
  for (const [address, browserOrigin, status] of [
    [fixture.ws, undefined, 403], [fixture.ws, 'https://wrong.example', 403], [`${fixture.ws}?extra=1`, origin, 404],
  ] as const) {
    const invalid = new WebSocket(address, { origin: browserOrigin });
    invalid.on('error', () => {});
    const [, response] = await once(invalid, 'unexpected-response');
    assert.equal(response.statusCode, status);
    response.resume();
    invalid.terminate();
  }

  const binary = await fixture.connect();
  const binaryClose = once(binary.socket, 'close');
  binary.socket.send(Buffer.from('abc'));
  assert.equal((await binaryClose)[0], 1003);
  const broken = await fixture.connect();
  const errorClose = once(broken.socket, 'close');
  const extra = requestFrame('room:join', { roomId: 'chung', displayName: 'An' });
  broken.socket.send(JSON.stringify({ ...extra, extra: true }));
  const error = await broken.waitFor(frame => frame.type === 'error');
  assert.equal(error.requestId, extra.requestId);
  expectError(error, 'INVALID_REQUEST');
  assert.equal((await errorClose)[0], 1007);
});

test('E23: join timeout, missing pong and shutdown have the specified close behavior', async t => {
  const joinFixture = await startFixture(t, undefined, { timing: { joinTimeoutMs: 120, heartbeatMs: 30_000 } });
  const idle = await joinFixture.connect();
  assert.equal((await once(idle.socket, 'close'))[0], 1008);
  const heartbeatFixture = await startFixture(t, undefined, { timing: { heartbeatMs: 60 } });
  const noPong = await heartbeatFixture.connect({ autoPong: false });
  const healthy = await heartbeatFixture.connect();
  await Promise.all([noPong.join(), healthy.join()]);
  assert.equal((await once(noPong.socket, 'close'))[0], 1006);
  assert.equal((await healthy.join()).type, 'ack');
  const closed = once(healthy.socket, 'close');
  const drained = heartbeatFixture.chat.close();
  assert.equal((await closed)[0], 1012);
  assert.equal(await drained, true);
});

test('E23: request budgets count attempts and a full queue closes only that connection', async t => {
  const memory = memoryServices();
  const entered = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  const blockedPayload = messagePayload();
  const fixture = await startFixture(t, {
    ...memory,
    async saveMessage(input) {
      if (input.clientMessageId === blockedPayload.clientMessageId) { entered.resolve(); await release.promise; }
      return memory.saveMessage(input);
    },
  });
  t.after(() => release.resolve());
  const active = await fixture.connect();
  for (let index = 0; index < 20; index++) assert.equal((await active.join()).type, 'ack');
  expectError(await active.join(), 'RATE_LIMITED');
  for (let index = 0; index < 60; index++) {
    expectError(await active.request('message:send', messagePayload({ displayName: 'Sai' })), 'DISPLAY_NAME_MISMATCH');
  }
  expectError(await active.request('message:send', messagePayload()), 'RATE_LIMITED');

  const flooded = await fixture.connect();
  await flooded.join();
  flooded.socket.send(JSON.stringify(requestFrame('message:send', blockedPayload)));
  await entered.promise;
  const closed = once(flooded.socket, 'close');
  for (let index = 0; index < 20; index++) flooded.socket.send(JSON.stringify(requestFrame('room:join', { roomId: 'web', displayName: 'An' })));
  const overflow = requestFrame('room:leave', { roomId: 'chung' });
  flooded.socket.send(JSON.stringify(overflow));
  const rejected = await flooded.waitFor((frame): frame is Extract<ServerFrame, { type: 'error' }> => frame.type === 'error' && frame.requestId === overflow.requestId);
  expectError(rejected, 'RATE_LIMITED');
  assert.equal((await closed)[0], 1013);
  release.resolve();
  assert.equal((await active.waitFor(frame => frame.type === 'message:new')).data.message.clientMessageId, blockedPayload.clientMessageId);
  assert.equal(flooded.frames.filter(frame => frame.type === 'ack').length, 1);
});

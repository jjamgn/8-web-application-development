import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import test from 'node:test';
import dotenv from 'dotenv';
import sharp from 'sharp';
import type { HistoryData, HttpResult, RoomDto, UploadData } from '../../contracts/index.js';
import { readConfig } from '../src/config/env.js';
import { startProductionServer } from '../src/server.js';
import { messagePayload, Wire } from './fixture.js';

async function json<T>(response: Response, status: number): Promise<T> {
  assert.equal(response.status, status);
  const body = await response.json() as HttpResult<T>;
  assert.equal(body.ok, true);
  return body.data;
}

// Use a dedicated seeded test database and bucket. This test retains one message and attached image.
test('live PostgreSQL and SeaweedFS via production HTTP/WS composition', { timeout: 45_000 }, async t => {
  dotenv.config({ quiet: true });
  const config = readConfig(process.env);
  const running = await startProductionServer({ ...config, host: '127.0.0.1' }, 0);
  t.after(() => running.close());
  const host = `127.0.0.1:${(running.server.address() as AddressInfo).port}`;
  const url = `http://${host}`;
  const { items: rooms } = await json<{ items: RoomDto[] }>(await fetch(`${url}/api/rooms`), 200);
  assert.deepEqual(rooms.map(room => room.id), ['chung', 'web']);

  const png = await sharp({ create: { width: 4, height: 3, channels: 4, background: '#3c6090' } }).png().toBuffer();
  const form = new FormData();
  form.append('image', new Blob([new Uint8Array(png)], { type: 'image/png' }), 'fixture.png');
  const upload = await json<UploadData>(await fetch(`${url}/api/images`, {
    method: 'POST', headers: { Origin: config.appOrigin }, body: form,
  }), 201);
  const media = url + upload.image.url;
  const unattached = await fetch(media);
  assert.equal(unattached.status, 404);
  await unattached.arrayBuffer();

  const first = new Wire(`ws://${host}/ws`, { origin: config.appOrigin });
  const second = new Wire(`ws://${host}/ws`, { origin: config.appOrigin });
  t.after(() => { first.socket.terminate(); second.socket.terminate(); });
  await Promise.all([first.waitFor(frame => frame.type === 'connection:ready'), second.waitFor(frame => frame.type === 'connection:ready')]);
  await Promise.all([first.join(), second.join()]);
  const payload = messagePayload({ imageId: upload.image.id, content: { format: 'html', version: 1, body: '<p><b>Block 12\0 live</b></p>' } });
  const acks = await Promise.all([first.request('message:send', payload), second.request('message:send', payload)]);
  const results = acks.map(ack => {
    assert.equal(ack.type, 'ack');
    assert.ok('message' in ack.data);
    return ack.data;
  });
  assert.deepEqual(results.map(result => result.replayed).sort(), [false, true]);
  const saved = results[0]!.message;
  assert.deepEqual(results[1]!.message, saved);
  assert.equal(saved.content.body, '<p><strong>Block 12 live</strong></p>');
  assert.deepEqual(saved.image, upload.image);
  for (const wire of [first, second]) {
    const event = await wire.waitFor(frame => frame.type === 'message:new');
    assert.deepEqual(event.data.message, saved);
    await wire.join();
    assert.equal(wire.events().length, 1);
  }
  const before = String(BigInt(saved.seq) - 1n);
  const history = await json<HistoryData>(await fetch(`${url}/api/rooms/chung/messages?afterSeq=${before}&throughSeq=${saved.seq}`), 200);
  assert.deepEqual(history.items, [saved]);

  const image = await fetch(media);
  const bytes = Buffer.from(await image.arrayBuffer());
  assert.equal(image.status, 200);
  assert.equal(image.headers.get('content-type'), 'image/webp');
  assert.equal(image.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(Number(image.headers.get('content-length')), bytes.length);
  assert.equal(image.headers.get('etag'), `"${createHash('sha256').update(bytes).digest('hex')}"`);
  assert.equal((await sharp(bytes).metadata()).format, 'webp');
  const head = await fetch(media, { method: 'HEAD' });
  assert.equal(head.status, 200);
  assert.equal(head.headers.get('etag'), image.headers.get('etag'));
  assert.equal((await head.arrayBuffer()).byteLength, 0);
});

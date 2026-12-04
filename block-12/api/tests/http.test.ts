import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtemp, rmdir, unlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import request from 'supertest';
import { DomainError, LIMITS } from '../../contracts/index.js';
import { createApp } from '../src/app.js';
import { readConfig } from '../src/config/env.js';
import { memoryServices, origin } from './fixture.js';

test('HTTP health, room listing and history validation preserve the wire contract', async () => {
  const received: unknown[] = [];
  const services = memoryServices();
  const http = request(createApp({
    ...services, async getHistory(input) { received.push(input); return services.getHistory(input); },
  }, { appOrigin: origin }));

  await http.get('/api/health').expect(200, { ok: true, data: { status: 'ok' } });
  await http.get('/api/rooms').expect('Cache-Control', 'no-store').expect(200, {
    ok: true, data: { items: [{ id: 'chung', name: 'Chung' }, { id: 'web', name: 'Web' }] },
  });
  for (const query of ['?limit=50', '?throughSeq=0', '?beforeSeq=1&afterSeq=0', '?afterSeq[]=0']) {
    const response = await http.get('/api/rooms/chung/messages' + query).expect(400);
    assert.equal(response.body.error.code, 'INVALID_QUERY');
  }
  for (const query of ['?beforeSeq=01', '?afterSeq=0&afterSeq=1', '?afterSeq=2&throughSeq=1', '?afterSeq=9223372036854775808']) {
    const response = await http.get('/api/rooms/chung/messages' + query).expect(400);
    assert.equal(response.body.error.code, 'INVALID_CURSOR');
  }
  assert.equal(received.length, 0);
  await http.get('/api/rooms/missing/messages').expect(404);
  for (const query of ['', '?beforeSeq=1', '?afterSeq=0&throughSeq=0']) {
    const response = await http.get('/api/rooms/chung/messages' + query).expect('Cache-Control', 'no-store').expect(200);
    assert.deepEqual(response.body.data.items, []);
    assert.equal(response.body.data.highWaterSeq, '0');
  }
  assert.deepEqual(received, [
    { roomId: 'chung', mode: 'recent' }, { roomId: 'chung', mode: 'older', beforeSeq: '1' },
    { roomId: 'chung', mode: 'after', afterSeq: '0', throughSeq: '0' },
  ]);
  await http.get('/api/rooms/chung/messages?afterSeq=1').expect(400);
});

test('E21/E25: media GET/HEAD, controlled errors and production deep links', async t => {
  const dist = await mkdtemp(join(tmpdir(), 'block12-spa-'));
  const index = join(dist, 'index.html');
  t.after(async () => { await unlink(index); await rmdir(dist); });
  await writeFile(index, '<!doctype html><title>Block 12 fixture</title>');
  const imageId = randomUUID();
  const corrupt = randomUUID();
  const unavailable = randomUUID();
  const bytes = Buffer.from('fixture WebP bytes');
  const immutable = 'public,max-age=31536000,immutable';
  const http = request(createApp(memoryServices({
    createImageMediaHandler: () => (req, res) => {
      assert.equal(req.params.imageId, req.params.imageId.toLowerCase());
      if (req.params.imageId === unavailable) throw new DomainError('STORAGE_UNAVAILABLE', { cause: new Error('private storage diagnostic') });
      if (req.params.imageId === corrupt) throw new DomainError('MEDIA_INTEGRITY_ERROR');
      if (req.params.imageId !== imageId) throw new DomainError('IMAGE_NOT_FOUND');
      res.set({ 'Cache-Control': immutable, 'Content-Length': String(bytes.length), 'Content-Type': 'image/webp', ETag: '"fixture-hash"' });
      res.end(req.method === 'HEAD' ? undefined : bytes);
    },
    async getHistory() { throw new Error('private database diagnostic'); },
  }), { appOrigin: origin, webDist: dist }));

  for (const path of ['/', '/rooms/chung', '/rooms/web']) await http.get(path).expect(200).expect(/Block 12 fixture/);
  for (const path of ['/rooms/unknown', '/api/unknown', '/media/unknown', '/ws']) {
    await http.get(path).expect('Content-Type', /json/).expect(404);
  }
  const failure = await http.get('/api/rooms/chung/messages').expect(500);
  assert.equal(failure.body.error.code, 'INTERNAL_ERROR');
  assert.doesNotMatch(failure.text, /private database diagnostic/);
  const media = (id: string) => `/media/images/${id}.webp`;
  await http.get(media(imageId)).expect(200).expect('X-Content-Type-Options', 'nosniff').expect('Content-Type', 'image/webp')
    .expect('Cache-Control', immutable).expect('ETag', '"fixture-hash"').expect('Content-Length', String(bytes.length));
  const head = await http.head(media(imageId.toUpperCase())).expect(200).expect('Content-Length', String(bytes.length));
  assert.equal(head.text, undefined);
  await http.get(media(imageId) + '?invalid=yes').expect(400);
  await http.get(media('bad-id')).expect(400);
  await http.get(media(randomUUID())).expect('Cache-Control', 'no-store').expect(404);
  await http.get(media(corrupt)).expect('Cache-Control', 'no-store').expect(502);
  const outage = await http.get(media(unavailable)).expect('Cache-Control', 'no-store').expect(503);
  assert.doesNotMatch(outage.text, /private storage diagnostic/);
});

test('upload requires the configured Origin and rejects the 31st attempt per IP', async () => {
  let calls = 0;
  const http = request(createApp(memoryServices({
    createImageUploadHandler: () => (_req, res) => { calls++; res.status(201).json({ ok: true, data: {} }); },
  }), { appOrigin: origin }));
  await http.post('/api/images').expect(403);
  await http.post('/api/images').set('Origin', 'https://other.example').expect(403);
  assert.equal(calls, 0);
  for (let index = 0; index < 30; index++) await http.post('/api/images').set('Origin', origin).expect(201);
  const rejected = await http.post('/api/images').set('Origin', origin).set('X-Forwarded-For', '203.0.113.10').expect(429);
  assert.ok(Number(rejected.get('Retry-After')) > 0);
  assert.equal(rejected.body.error.code, 'RATE_LIMITED');
  assert.equal(calls, 30);
});

test('upload pipeline caps active and queued work and releases a slot on failure', { timeout: 10_000 }, async t => {
  const ready = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  t.after(() => release.resolve());
  let active = 0;
  let peak = 0;
  let calls = 0;
  const app = createApp(memoryServices({
    createImageUploadHandler: () => async (_req, res) => {
      const id = ++calls;
      peak = Math.max(peak, ++active);
      if (calls === 2) ready.resolve();
      try {
        await release.promise;
        if (id === 1) throw new DomainError('STORAGE_UNAVAILABLE');
        res.status(201).end();
      } finally { active--; }
    },
  }), { appOrigin: origin });
  await request(app).post('/api/images').set('Origin', origin)
    .set('Content-Length', String(LIMITS.uploadBytes + 1)).expect(413);
  assert.equal(calls, 0);

  const pending = Array.from({ length: 7 }, () => request(app).post('/api/images').set('Origin', origin).then(response => response));
  await ready.promise;
  const firstFinished = await Promise.race(pending);
  assert.equal(firstFinished.status, 503);
  assert.equal(firstFinished.body.error.code, 'SERVER_BUSY');
  assert.equal(calls, 2);
  release.resolve();
  const statuses = (await Promise.all(pending)).map(response => response.status).sort();
  assert.deepEqual(statuses, [201, 201, 201, 201, 201, 503, 503]);
  assert.equal(peak, 2);
  assert.equal(calls, 6);
});

test('configuration restricts Origin and rejects public staging without exposing credentials', () => {
  const env = {
    DATABASE_URL: 'postgresql://demo:example@127.0.0.1:5432/block12_test', S3_ENDPOINT: 'http://127.0.0.1:8333',
    S3_BUCKET: 'block12-chat-test', S3_REGION: 'us-east-1', S3_ACCESS_KEY_ID: 'fixture', S3_SECRET_ACCESS_KEY: 'fixture-secret',
  };
  const config = readConfig(env);
  assert.equal(config.port, 3002);
  assert.equal(config.host, '127.0.0.1');
  assert.equal(config.s3.forcePathStyle, true);
  assert.throws(() => readConfig({ ...env, APP_ORIGIN: '*' }), /APP_ORIGIN/);
  assert.throws(() => readConfig({ ...env, APP_ORIGIN: 'http://localhost:5174/route' }), /APP_ORIGIN/);
  assert.throws(() => readConfig({ ...env, UPLOAD_TMP_DIR: '../web/dist/images' }), /UPLOAD_TMP_DIR/);
  assert.throws(() => readConfig({ ...env, DATABASE_URL: 'not-a-url-with-private-data' }),
    (error: Error) => error.message.includes('DATABASE_URL') && !error.message.includes('private-data'));
});

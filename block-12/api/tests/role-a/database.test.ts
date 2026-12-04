import { before, beforeEach, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtemp, rm, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { PrismaClient } from '@prisma/client';
import supertest from 'supertest';
import { seedRooms } from '../../prisma/seed.js';
import { createMessageServices } from '../../src/repositories/chat-repository.js';
import { createCleanupService } from '../../src/storage/cleanup.js';
import { StagingArea } from '../../src/storage/staging.js';
import { IMAGE_TTL_MS, FILE_BYTES, REQUEST_BYTES } from '../../src/services/types.js';
import { MemoryStorage, prepared, png, imageRow, imageApp, exactPng, multipart } from './helpers.js';

const db = new PrismaClient();
const services = createMessageServices(db);
let root: string;
before(async () => {
  const url = new URL(process.env.DATABASE_URL ?? '');
  if (process.env.BLOCK12_A_TEST_ISOLATED !== 'yes' || !/^\/block12_a_test_[a-z0-9]+$/.test(url.pathname)) throw new Error('Tests require a dedicated disposable Block 12 database');
  root = await mkdtemp(path.join(tmpdir(), 'block12-a-db-tests-'));
});
beforeEach(async () => {
  await db.message.deleteMany(); await db.image.deleteMany(); await db.room.deleteMany(); await seedRooms(db);
});
after(async () => { await db.$disconnect(); if (root && path.basename(root).startsWith('block12-a-db-tests-')) await rm(root, { recursive: true, force: true }); });

test('E01: real PostgreSQL migration/seed idempotency preserves messages and lastSeq', async () => {
  await services.saveMessage(prepared()); await seedRooms(db);
  assert.deepEqual(await services.listRooms(), [{ id: 'chung', name: 'Chung' }, { id: 'web', name: 'Web' }]);
  assert.equal(await db.message.count(), 1); assert.equal((await db.room.findUniqueOrThrow({ where: { id: 'chung' } })).lastSeq, 1n);
});
test('E05/E07: 20 simultaneous sends, concurrent duplicate, different payload conflict', async () => {
  const same = prepared();
  const replies = await Promise.all(Array.from({ length: 12 }, () => services.saveMessage(same)));
  assert.equal(new Set(replies.map(row => row.message.id)).size, 1); assert.equal(replies.filter(row => !row.replayed).length, 1);
  await assert.rejects(services.saveMessage(prepared({ ...same, requestHash: 'f'.repeat(64) })), { code: 'MESSAGE_ID_CONFLICT' });
  const rows = await Promise.all(Array.from({ length: 20 }, () => services.saveMessage(prepared())));
  assert.deepEqual(rows.map(row => BigInt(row.message.seq)).sort((a, b) => a < b ? -1 : 1), Array.from({ length: 20 }, (_, i) => BigInt(i + 2)));
  assert.equal(await db.message.count(), 21);
});
test('global UUID race across rooms returns one success and conflict, no consumed loser seq', async () => {
  const a = prepared(), b = prepared({ clientMessageId: a.clientMessageId, roomId: 'web' });
  const result = await Promise.allSettled([services.saveMessage(a), services.saveMessage(b)]);
  assert.equal(result.filter(row => row.status === 'fulfilled').length, 1);
  const rejected = result.find(row => row.status === 'rejected') as PromiseRejectedResult;
  assert.equal(rejected.reason.code, 'MESSAGE_ID_CONFLICT');
  assert.equal((await db.room.findMany()).reduce((sum, row) => sum + row.lastSeq, 0n), 1n);
});
test('E04: failed insert rolls back room counter and image claim; no success result', async () => {
  const row = await db.image.create({ data: imageRow(await png()) as never });
  await assert.rejects(services.saveMessage(prepared({ imageId: row.id, content: { format: 'html', version: 1, body: 'x'.repeat(10_241) } })), { code: 'DATABASE_UNAVAILABLE' });
  assert.equal((await db.room.findUniqueOrThrow({ where: { id: 'chung' } })).lastSeq, 0n);
  assert.equal((await db.image.findUniqueOrThrow({ where: { id: row.id } })).status, 'UNATTACHED'); assert.equal(await db.message.count(), 0);
});
test('E18: one image claimed by two rooms, replay skips claim, exact TTL expired', async () => {
  const row = await db.image.create({ data: imageRow(await png()) as never });
  const a = prepared({ imageId: row.id }), b = prepared({ imageId: row.id, roomId: 'web' });
  const result = await Promise.allSettled([services.saveMessage(a), services.saveMessage(b)]);
  assert.equal(result.filter(r => r.status === 'fulfilled').length, 1);
  assert.equal((result.find(r => r.status === 'rejected') as PromiseRejectedResult).reason.code, 'IMAGE_UNAVAILABLE');
  const winning = result[0]!.status === 'fulfilled' ? a : b;
  assert.equal((await services.saveMessage(winning)).replayed, true);
  const expired = await db.image.create({ data: imageRow(await png(), { createdAt: new Date(Date.now() - IMAGE_TTL_MS) }) as never });
  await assert.rejects(services.saveMessage(prepared({ imageId: expired.id })), { code: 'IMAGE_UNAVAILABLE' });
});
test('E09: 125 messages, older pages, catch-up through pinned watermark while new messages commit', async () => {
  for (let i = 0; i < 120; i++) await services.saveMessage(prepared());
  const first = await services.getHistory({ roomId: 'chung', mode: 'after', afterSeq: '0' });
  assert.equal(first.items.length, 50); assert.equal(first.highWaterSeq, '120'); assert.equal(first.nextCursor, '50');
  for (let i = 0; i < 5; i++) await services.saveMessage(prepared());
  const second = await services.getHistory({ roomId: 'chung', mode: 'after', afterSeq: first.nextCursor!, throughSeq: first.highWaterSeq });
  const third = await services.getHistory({ roomId: 'chung', mode: 'after', afterSeq: second.nextCursor!, throughSeq: first.highWaterSeq });
  assert.equal(third.hasMore, false); assert.equal(third.nextCursor, null); assert.equal(third.highWaterSeq, '120');
  assert.deepEqual([...first.items, ...second.items, ...third.items].map(r => r.seq), Array.from({ length: 120 }, (_, i) => String(i + 1)));
  const recent = await services.getHistory({ roomId: 'chung', mode: 'recent' });
  assert.equal(recent.items[0]!.seq, '76'); assert.equal(recent.items.at(-1)!.seq, '125'); assert.equal(recent.nextCursor, '76');
  const older = await services.getHistory({ roomId: 'chung', mode: 'older', beforeSeq: recent.nextCursor! });
  assert.equal(older.items[0]!.seq, '26'); assert.equal(older.items.at(-1)!.seq, '75');
  assert.equal((await services.getHistory({ roomId: 'web', mode: 'recent' })).items.length, 0);
});
test('cursor validation and BigInt serialization beyond Number.MAX_SAFE_INTEGER', async () => {
  for (const value of ['01', '-1', '1e3', '9223372036854775808', '']) await assert.rejects(services.getHistory({ roomId: 'chung', mode: 'after', afterSeq: value }), { code: 'INVALID_CURSOR' });
  await assert.rejects(services.getHistory({ roomId: 'chung', mode: 'after', afterSeq: '1' }), { code: 'INVALID_CURSOR' });
  await assert.rejects(services.getHistory({ roomId: 'chung', mode: 'older', beforeSeq: '1', afterSeq: '0' }), { code: 'INVALID_QUERY' });
  assert.equal((await services.getHistory({ roomId: 'chung', mode: 'older', beforeSeq: '1' })).items.length, 0);
  await db.room.update({ where: { id: 'chung' }, data: { lastSeq: 9_007_199_254_740_992n } });
  assert.equal((await services.saveMessage(prepared())).message.seq, '9007199254740993');
});

test('snapshot does not publish a room watermark from an uncommitted transaction', async () => {
  let ready!: () => void, finish!: () => void;
  const entered = new Promise<void>(resolve => { ready = resolve; });
  const pending = db.$transaction(async tx => {
    await tx.room.update({ where: { id: 'chung' }, data: { lastSeq: 1n } });
    const input = prepared();
    await tx.message.create({ data: { id: randomUUID(), roomId: 'chung', seq: 1n, clientMessageId: input.clientMessageId,
      displayName: input.displayName, format: 'html', version: 1, body: input.content.body, requestHash: input.requestHash } });
    ready(); await new Promise<void>(resolve => { finish = resolve; });
  });
  await entered;
  try {
    const before = await services.getHistory({ roomId: 'chung', mode: 'recent' });
    assert.equal(before.highWaterSeq, '0'); assert.equal(before.items.length, 0);
  } finally { finish(); await pending; }
  const after = await services.getHistory({ roomId: 'chung', mode: 'recent' });
  assert.equal(after.highWaterSeq, '1'); assert.equal(after.items[0]!.seq, '1');
});
test('E19: dry-run, delete retry/backoff, attached protection, old orphan cleanup', async () => {
  const clock = new Date(), storage = new MemoryStorage(), staging = new StagingArea(root);
  const attached = await db.image.create({ data: imageRow(await png()) as never }); await services.saveMessage(prepared({ imageId: attached.id }));
  const expired = await db.image.create({ data: imageRow(await png(), { createdAt: new Date(clock.getTime() - IMAGE_TTL_MS) }) as never });
  storage.objects.set(expired.storageKey, { data: await png(), modified: expired.createdAt, mime: 'image/webp' });
  const orphan = `images/${randomUUID()}.webp`, fresh = `images/${randomUUID()}.webp`;
  storage.objects.set(orphan, { data: await png(), modified: expired.createdAt, mime: 'image/webp' });
  storage.objects.set(fresh, { data: await png(), modified: clock, mime: 'image/webp' });
  const cleanup = createCleanupService(db, storage, staging, () => clock);
  const dry = await cleanup.cleanupImages({ dryRun: true }); assert.equal(dry.expired, 1); assert.equal(dry.orphaned, 1); assert.equal(await db.image.count(), 2);
  storage.failDelete = true;
  const failed = await cleanup.cleanupImages({ dryRun: false }); assert.equal(failed.failures.length, 2);
  const retry = await db.image.findUniqueOrThrow({ where: { id: expired.id } }); assert.equal(retry.status, 'DELETING'); assert.equal(retry.deleteAttempts, 1); assert.ok(retry.nextDeleteAt! > clock);
  storage.failDelete = false;
  const later = createCleanupService(db, storage, staging, () => new Date(clock.getTime() + 60_001));
  const done = await later.cleanupImages({ dryRun: false }); assert.equal(done.deleted, 1); assert.equal(done.orphanDeleted, 1);
  assert.equal((await db.image.findUniqueOrThrow({ where: { id: attached.id } })).status, 'ATTACHED'); assert.ok(storage.objects.has(fresh));
});
test('E19: CLI/worker advisory lock excludes concurrent cleanup', async () => {
  let unlock!: () => void, ready!: () => void;
  const entered = new Promise<void>(resolve => { ready = resolve; });
  const held = db.$transaction(async tx => { await tx.$queryRaw`SELECT pg_advisory_xact_lock(12012, 1)::text`; ready(); await new Promise<void>(resolve => { unlock = resolve; }); });
  await entered;
  try { assert.equal((await createCleanupService(db, new MemoryStorage(), new StagingArea(root)).cleanupImages({ dryRun: false })).locked, false); }
  finally { unlock(); await held; }
});
test('E19: attach/cleanup row claims are mutually exclusive under concurrent transactions', async () => {
  const storage = new MemoryStorage(), clock = new Date();
  const image = await db.image.create({ data: imageRow(await png(), { createdAt: new Date(clock.getTime() - IMAGE_TTL_MS + 5000) }) as never });
  storage.objects.set(image.storageKey, { data: await png(), modified: image.createdAt, mime: 'image/webp' });
  const [sent] = await Promise.allSettled([services.saveMessage(prepared({ imageId: image.id })),
    createCleanupService(db, storage, new StagingArea(root), () => new Date(clock.getTime() + 6000)).cleanupImages({ dryRun: false })]);
  const row = await db.image.findUnique({ where: { id: image.id } });
  if (sent.status === 'fulfilled') { assert.equal(row!.status, 'ATTACHED'); assert.ok(storage.objects.has(image.storageKey)); }
  else { assert.equal(sent.reason.code, 'IMAGE_UNAVAILABLE'); assert.equal(row, null); }
});

test('regression: a later staging failure cannot roll a committed delete claim back to attachable', async () => {
  const storage = new MemoryStorage(), clock = new Date();
  const image = await db.image.create({ data: imageRow(await png(), { createdAt: new Date(clock.getTime() - IMAGE_TTL_MS + 5000) }) as never });
  storage.objects.set(image.storageKey, { data: await png(), modified: image.createdAt, mime: 'image/webp' });
  const staging = new StagingArea(root); staging.cleanup = async () => { throw new Error('injected staging permission error'); };
  await assert.rejects(createCleanupService(db, storage, staging, () => new Date(clock.getTime() + 6000)).cleanupImages({ dryRun: false }));
  assert.equal(await db.image.findUnique({ where: { id: image.id } }), null, 'object deletion must stay committed despite later failure');
  await assert.rejects(services.saveMessage(prepared({ imageId: image.id })), { code: 'IMAGE_UNAVAILABLE' });
});
test('E14/E21: upload uses decoded format, media private until attached, HEAD/GET hash and corrupt storage', async () => {
  const storage = new MemoryStorage(), app = imageApp(db, storage, root);
  const upload = await supertest(app).post('/api/images').attach('image', await png(), { filename: 'fake.jpg', contentType: 'image/jpeg' });
  assert.equal(upload.status, 201, JSON.stringify(upload.body));
  const image = upload.body.data.image;
  assert.equal((await supertest(app).get(image.url)).status, 404); assert.equal(storage.getCalls, 0);
  const sent = await services.saveMessage(prepared({ imageId: image.id, content: { format: 'html', version: 1, body: '' } }));
  assert.equal(sent.message.image!.url, image.url);
  const response = await supertest(app).get(image.url).set('Range', 'bytes=0-3'); assert.equal(response.status, 200); assert.equal(response.headers['content-type'], 'image/webp');
  const head = await supertest(app).head(image.url); assert.equal(head.status, 200); assert.equal(head.headers['content-length'], String(image.bytes)); assert.equal(head.text, undefined);
  const row = await db.image.findUniqueOrThrow({ where: { id: image.id } });
  assert.equal(response.headers.etag, `"${row.sha256}"`); assert.equal(response.headers['x-content-type-options'], 'nosniff');
  storage.objects.get(row.storageKey)!.data.fill(0);
  assert.equal((await supertest(app).get(image.url)).status, 502);
  storage.failGet = true; assert.equal((await supertest(app).get(image.url)).status, 503);
  assert.equal((await supertest(app).get('/media/images/invalid.webp')).status, 404);
  assert.equal((await supertest(app).get(image.url + '?key=secret')).status, 400);
  assert.equal((await readdir(root)).filter(name => name.startsWith('request-')).length, 0);
});
test('E15/E16: multipart rejection, exact 5 MiB accepted and +1 rejected, staging/object compensation', async () => {
  const storage = new MemoryStorage(), app = imageApp(db, storage, root);
  for (const request of [supertest(app).post('/api/images').field('extra', 'no').attach('image', await png()),
    supertest(app).post('/api/images').attach('wrong', await png()),
    supertest(app).post('/api/images').attach('image', await png()).attach('image', await png()),
    supertest(app).post('/api/images').attach('image', Buffer.from('fake'), 'fake.jpg')]) {
    const result = await request; assert.ok([400, 415].includes(result.status), JSON.stringify(result.body));
  }
  assert.equal(await db.image.count(), 0); assert.equal(storage.objects.size, 0);
  const exact = await supertest(app).post('/api/images').attach('image', await exactPng(FILE_BYTES), 'exact.png'); assert.equal(exact.status, 201, JSON.stringify(exact.body));
  const over = await supertest(app).post('/api/images').attach('image', await exactPng(FILE_BYTES + 1), 'over.png'); assert.equal(over.status, 413); assert.equal(over.body.error.code, 'FILE_TOO_LARGE');
  assert.equal(await db.image.count(), 1);
});
test('E16: actual streaming request bytes at 6 MiB and +1 without Content-Length', async () => {
  const { request } = await import('node:http');
  const storage = new MemoryStorage(), app = imageApp(db, storage, root), server = app.listen(0, '127.0.0.1');
  await new Promise<void>(resolve => server.once('listening', resolve));
  const port = (server.address() as { port: number }).port;
  const file = await exactPng(FILE_BYTES), base = multipart(file);
  // RFC multipart permits a preamble; it adds real transport bytes without a second part.
  const send = async (size: number) => {
    const { boundary, body } = multipart(file, '', size - base.body.length);
    return new Promise<{ status: number; body: any }>((resolve, reject) => {
      const req = request({ host: '127.0.0.1', port, path: '/api/images', method: 'POST', headers: { 'Content-Type': `multipart/form-data; boundary=${boundary}` } }, res => {
        const chunks: Buffer[] = []; res.on('data', chunk => chunks.push(chunk)); res.on('end', () => resolve({ status: res.statusCode!, body: JSON.parse(Buffer.concat(chunks).toString()) }));
      }); req.on('error', reject);
      for (let offset = 0; offset < body.length; offset += 64 * 1024) req.write(body.subarray(offset, offset + 64 * 1024)); req.end();
    });
  };
  try {
    const exact = await send(REQUEST_BYTES); assert.equal(exact.status, 201, JSON.stringify(exact.body));
    const over = await send(REQUEST_BYTES + 1); assert.equal(over.status, 413); assert.equal(over.body.error.code, 'REQUEST_TOO_LARGE');
  } finally { await new Promise<void>(resolve => server.close(() => resolve())); }
});

test('upload compensation distinguishes confirmed failure from ambiguous DB commit', async () => {
  const storage = new MemoryStorage();
  const failedDb = { image: { create: async () => { throw new Error('insert failure'); }, findUnique: async () => null } } as unknown as PrismaClient;
  assert.equal((await supertest(imageApp(failedDb, storage, root)).post('/api/images').attach('image', await png(), 'a.png')).status, 503);
  assert.equal(storage.objects.size, 0);
  const uncertainDb = { image: { create: async (args: any) => { await db.image.create(args); throw new Error('lost commit response'); },
    findUnique: (args: any) => db.image.findUnique(args) } } as unknown as PrismaClient;
  const recovered = await supertest(imageApp(uncertainDb, storage, root)).post('/api/images').attach('image', await png(), 'b.png');
  assert.equal(recovered.status, 201); assert.equal(storage.objects.size, 1); assert.equal(await db.image.count(), 1);
  const unreadableDb = { image: { create: async () => { throw new Error('uncertain commit'); }, findUnique: async () => { throw new Error('DB unavailable'); } } } as unknown as PrismaClient;
  assert.equal((await supertest(imageApp(unreadableDb, storage, root)).post('/api/images').attach('image', await png(), 'c.png')).status, 503);
  assert.equal(storage.objects.size, 2, 'ambiguous DB state must retain the object for safe orphan cleanup');
});

test('aborted multipart leaves no published image/object or active staging', async () => {
  const { request } = await import('node:http');
  const storage = new MemoryStorage(), server = imageApp(db, storage, root).listen(0, '127.0.0.1');
  await new Promise<void>(resolve => server.once('listening', resolve));
  try {
    const port = (server.address() as { port: number }).port;
    await new Promise<void>(resolve => {
      const req = request({ host: '127.0.0.1', port, path: '/api/images', method: 'POST', headers: { 'Content-Type': 'multipart/form-data; boundary=abort-test' } });
      req.on('error', () => resolve());
      req.write('--abort-test\r\nContent-Disposition: form-data; name="image"; filename="a.png"\r\n\r\n');
      req.write(Buffer.alloc(1024)); setTimeout(() => { req.destroy(); resolve(); }, 50);
    });
    for (let i = 0; i < 100 && (await readdir(root)).some(name => name.startsWith('request-')); i++) await new Promise(resolve => setTimeout(resolve, 10));
    assert.equal((await readdir(root)).filter(name => name.startsWith('request-')).length, 0);
    assert.equal(await db.image.count(), 0); assert.equal(storage.objects.size, 0);
  } finally { await new Promise<void>(resolve => server.close(() => resolve())); }
});

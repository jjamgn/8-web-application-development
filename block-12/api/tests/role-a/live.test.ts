import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { writeFile, readFile } from 'node:fs/promises';
import { createHash, randomUUID } from 'node:crypto';
import { PrismaClient } from '@prisma/client';
import supertest from 'supertest';
import sharp from 'sharp';
import { createMessageServices } from '../../src/repositories/chat-repository.js';
import { S3ObjectStorage, storageConfigFromEnv } from '../../src/storage/s3-storage.js';
import { createCleanupService } from '../../src/storage/cleanup.js';
import { StagingArea } from '../../src/storage/staging.js';
import { imageApp, png, prepared } from './helpers.js';
import { hashFile } from '../../src/images/prepare-image.js';
import { IMAGE_TTL_MS } from '../../src/services/types.js';

if (process.env.BLOCK12_A_TEST_ISOLATED !== 'yes' || !process.env.BLOCK12_A_RESTART_STATE || !process.env.UPLOAD_TMP_DIR) throw new Error('Run through the isolated A harness');
const db = new PrismaClient(), storage = new S3ObjectStorage(storageConfigFromEnv());
after(async () => { storage.close(); await db.$disconnect(); });

test('REAL PostgreSQL + SeaweedFS: upload → attach → HTTP media/hash → private S3 → persistence fixture', async () => {
  const app = imageApp(db, storage, process.env.UPLOAD_TMP_DIR!);
  const upload = await supertest(app).post('/api/images').attach('image', await png(), 'alpha.png');
  assert.equal(upload.status, 201, JSON.stringify(upload.body));
  const image = upload.body.data.image;
  assert.equal((await supertest(app).get(image.url)).status, 404);
  const input = prepared({ roomId: 'web', imageId: image.id, content: { format: 'html', version: 1, body: '<p><strong>Persisted A fixture</strong></p>' } });
  const result = await createMessageServices(db).saveMessage(input);
  const media = await supertest(app).get(image.url);
  assert.equal(media.status, 200, JSON.stringify(media.body));
  const row = await db.image.findUniqueOrThrow({ where: { id: image.id } });
  const sha256 = createHash('sha256').update(media.body).digest('hex'); assert.equal(sha256, row.sha256);
  const metadata = await sharp(media.body).metadata(); assert.equal(metadata.format, 'webp'); assert.equal(metadata.exif, undefined); assert.equal(metadata.hasAlpha, true);
  const keys: string[] = []; for await (const object of storage.list()) keys.push(object.key);
  assert.deepEqual(keys, [row.storageKey]);
  const config = storageConfigFromEnv();
  const anonymous = await fetch(`${config.endpoint}/${config.bucket}/${row.storageKey}`); await anonymous.body?.cancel(); assert.equal(anonymous.status, 403);
  await writeFile(process.env.BLOCK12_A_RESTART_STATE!, JSON.stringify({ input, messageId: result.message.id, image, sha256, seq: result.message.seq }));
  const cleanup = await createCleanupService(db, storage, new StagingArea(process.env.UPLOAD_TMP_DIR!)).cleanupImages({ dryRun: true });
  assert.equal(cleanup.locked, true); assert.equal(cleanup.deleted, 0);
});

test('REAL SeaweedFS cleanup: TTL clock injection removes expired unattached/object orphan; attached image survives', async () => {
  const app = imageApp(db, storage, process.env.UPLOAD_TMP_DIR!);
  const upload = await supertest(app).post('/api/images').attach('image', await png(), 'expire.png'); assert.equal(upload.status, 201);
  const staging = new StagingArea(process.env.UPLOAD_TMP_DIR!), stage = await staging.create();
  const orphanKey = `images/${randomUUID()}.webp`;
  try {
    await sharp(await png()).webp({ quality: 80 }).toFile(stage.output);
    const object = await hashFile(stage.output); await storage.put(orphanKey, stage.output, object.bytes, object.sha256);
  } finally { await stage.dispose(); }
  const before = await createCleanupService(db, storage, staging).cleanupImages({ dryRun: true }); assert.equal(before.expired, 0); assert.equal(before.orphaned, 0);
  const cleanup = createCleanupService(db, storage, staging, () => new Date(Date.now() + IMAGE_TTL_MS + 60_000));
  const report = await cleanup.cleanupImages({ dryRun: false });
  assert.ok(report.deleted >= 1); assert.equal(report.orphanDeleted, 1); assert.equal(report.failures.length, 0);
  assert.equal(await db.image.findUnique({ where: { id: upload.body.data.image.id } }), null);
  const keys: string[] = []; for await (const object of storage.list()) keys.push(object.key);
  assert.equal(keys.includes(orphanKey), false);
  const state = JSON.parse(await readFile(process.env.BLOCK12_A_RESTART_STATE!, 'utf8'));
  assert.equal((await supertest(app).get(state.image.url)).status, 200);
});

test('REAL network fault: unavailable S3 yields 503/no-store without local fallback', async () => {
  const unavailable = new S3ObjectStorage({ ...storageConfigFromEnv(), endpoint: 'http://127.0.0.1:1' });
  try {
    const state = JSON.parse(await readFile(process.env.BLOCK12_A_RESTART_STATE!, 'utf8'));
    const response = await supertest(imageApp(db, unavailable, process.env.UPLOAD_TMP_DIR!)).get(state.image.url);
    assert.equal(response.status, 503); assert.equal(response.body.error.code, 'STORAGE_UNAVAILABLE'); assert.equal(response.headers['cache-control'], 'no-store');
  } finally { unavailable.close(); }
});

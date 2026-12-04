import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { PrismaClient } from '@prisma/client';
import supertest from 'supertest';
import { seedRooms } from '../../prisma/seed.js';
import { createMessageServices } from '../../src/repositories/chat-repository.js';
import { S3ObjectStorage, storageConfigFromEnv } from '../../src/storage/s3-storage.js';
import { imageApp } from './helpers.js';
if (process.env.BLOCK12_A_TEST_ISOLATED !== 'yes' || !process.env.BLOCK12_A_RESTART_STATE) throw new Error('Run isolated A harness');
const db = new PrismaClient(), storage = new S3ObjectStorage(storageConfigFromEnv());
after(async () => { storage.close(); await db.$disconnect(); });

test('REAL restart: same message ID/seq, image hash and UUID replay after DB/storage/application process restart', async () => {
  const state = JSON.parse(await readFile(process.env.BLOCK12_A_RESTART_STATE!, 'utf8'));
  const services = createMessageServices(db);
  const history = await services.getHistory({ roomId: 'web', mode: 'recent' });
  assert.ok(history.items.some(row => row.id === state.messageId && row.seq === state.seq && row.image?.id === state.image.id));
  const replay = await services.saveMessage(state.input); assert.equal(replay.replayed, true); assert.equal(replay.message.id, state.messageId);
  const app = imageApp(db, storage, process.env.UPLOAD_TMP_DIR!);
  const media = await supertest(app).get(state.image.url); assert.equal(media.status, 200, JSON.stringify(media.body));
  assert.equal(createHash('sha256').update(media.body).digest('hex'), state.sha256);
  await seedRooms(db); assert.equal((await services.getHistory({ roomId: 'web', mode: 'recent' })).highWaterSeq, state.seq);
});

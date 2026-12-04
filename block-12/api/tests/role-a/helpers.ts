import { randomUUID, createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { Readable } from 'node:stream';
import { crc32 } from 'node:zlib';
import express, { type ErrorRequestHandler } from 'express';
import type { PrismaClient } from '@prisma/client';
import sharp from 'sharp';
import type { ObjectStorage, ObjectEntry } from '../../src/storage/types.js';
import { DomainError } from '../../src/services/errors.js';
import { createImageServices } from '../../src/services/image-service.js';
import { StagingArea } from '../../src/storage/staging.js';
import type { PreparedMessage } from '../../src/services/types.js';

export class MemoryStorage implements ObjectStorage {
  readonly objects = new Map<string, { data: Buffer; modified: Date; mime: string }>();
  failDelete = false; failGet = false; failPut = false;
  getCalls = 0;
  async put(key: string, file: string) { if (this.failPut) throw new DomainError('STORAGE_UNAVAILABLE'); this.objects.set(key, { data: await readFile(file), modified: new Date(), mime: 'image/webp' }); }
  async get(key: string) {
    this.getCalls++;
    if (this.failGet) throw new DomainError('STORAGE_UNAVAILABLE');
    const object = this.objects.get(key);
    if (!object) throw new DomainError('MEDIA_INTEGRITY_ERROR');
    return { stream: Readable.from([object.data]), bytes: object.data.length, mimeType: object.mime, close() {} };
  }
  async delete(key: string) { if (this.failDelete) throw new DomainError('STORAGE_UNAVAILABLE'); this.objects.delete(key); }
  async *list(): AsyncIterable<ObjectEntry> { for (const [key, row] of this.objects) yield { key, lastModified: row.modified }; }
  async check() {} close() {}
}
export function prepared(overrides: Partial<PreparedMessage> = {}): PreparedMessage {
  const value: PreparedMessage = { roomId: 'chung', clientMessageId: randomUUID(), displayName: 'Người A',
    content: { format: 'html', version: 1, body: '<p>Xin chào</p>' }, imageId: null, requestHash: '', ...overrides };
  value.requestHash = overrides.requestHash ?? createHash('sha256').update(JSON.stringify([value.roomId, value.displayName,
    value.content.format, value.content.version, value.content.body, value.imageId])).digest('hex');
  return value;
}
export function imageRow(data: Buffer, overrides: Record<string, unknown> = {}) {
  const id = randomUUID();
  return { id, storageKey: `images/${id}.webp`, mimeType: 'image/webp', width: 16, height: 8,
    bytes: data.length, sha256: createHash('sha256').update(data).digest('hex'), createdAt: new Date(), status: 'UNATTACHED', ...overrides };
}
export async function png() { return sharp({ create: { width: 16, height: 8, channels: 4, background: { r: 10, g: 90, b: 180, alpha: 0.4 } } }).png().toBuffer(); }
export function pngChunk(type: string, data: Buffer) {
  const label = Buffer.from(type), length = Buffer.alloc(4), crc = Buffer.alloc(4);
  length.writeUInt32BE(data.length); crc.writeUInt32BE(crc32(Buffer.concat([label, data])));
  return Buffer.concat([length, label, data, crc]);
}
export async function exactPng(bytes: number) {
  const base = await png();
  const padding = Buffer.alloc(bytes - base.length - 12, 65); padding.write('Comment\0');
  return Buffer.concat([base.subarray(0, -12), pngChunk('tEXt', padding), base.subarray(-12)]);
}
export function multipart(file: Buffer, suffix = '', preamble = 0) {
  const boundary = 'block12-a-fixture';
  const prefix = preamble >= 2 ? Buffer.concat([Buffer.alloc(preamble - 2, 32), Buffer.from('\r\n')]) : Buffer.alloc(preamble, 32);
  return { boundary, body: Buffer.concat([prefix, Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="image"; filename="untrusted.bin"\r\nContent-Type: text/plain\r\n\r\n`), file,
    Buffer.from(`\r\n${suffix}--${boundary}--\r\n`)]) };
}
export function imageApp(db: PrismaClient, storage: ObjectStorage, root: string) {
  const app = express();
  const services = createImageServices(db, storage, new StagingArea(root));
  app.post('/api/images', services.createImageUploadHandler());
  // B must use this regex/param boundary or a wrapper: Express 5 does not support old inline param regex syntax.
  app.route('/media/images/:imageId.webp').get(services.createImageMediaHandler()).head(services.createImageMediaHandler());
  app.use(((error, _req, res, _next) => {
    const value = error instanceof DomainError ? error : new DomainError('INTERNAL_ERROR');
    res.status(value.status).set('Cache-Control', 'no-store').json({ ok: false, error: value.toJSON() });
  }) as ErrorRequestHandler);
  return app;
}

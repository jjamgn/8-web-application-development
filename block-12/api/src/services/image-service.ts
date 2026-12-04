import type { PrismaClient } from '@prisma/client';
import type { RequestHandler } from 'express';
import { randomUUID, createHash } from 'node:crypto';
import { createWriteStream, createReadStream } from 'node:fs';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { databaseCall, DomainError } from './errors.js';
import { UUID, IMAGE_TTL_MS } from './types.js';
import { imageDto } from '../repositories/chat-repository.js';
import { receiveImage } from '../images/multipart.js';
import { prepareImage } from '../images/prepare-image.js';
import { PipelineGate } from '../images/pipeline-gate.js';
import type { ObjectStorage, StoredObject } from '../storage/types.js';
import type { StagingArea } from '../storage/staging.js';

const processGate = new PipelineGate();
export function createImageServices(db: PrismaClient, storage: ObjectStorage, staging: StagingArea, gate = processGate) {
  return {
    createImageUploadHandler(): RequestHandler {
      return async (req, res, next) => {
        const controller = new AbortController();
        const abort = () => { if (!res.writableFinished) controller.abort(); };
        req.once('aborted', abort); res.once('close', abort);
        let release: (() => void) | undefined, stage: Awaited<ReturnType<StagingArea['create']>> | undefined;
        try {
          release = await gate.acquire(controller.signal);
          stage = await staging.create();
          await receiveImage(req, stage.input, controller.signal);
          const prepared = await prepareImage(stage.input, stage.output);
          controller.signal.throwIfAborted();
          const id = randomUUID(), storageKey = `images/${id}.webp`;
          let published = false;
          try {
            await storage.put(storageKey, stage.output, prepared.bytes, prepared.sha256, controller.signal);
            published = true;
          } catch (error) {
            // A PUT timeout can have written the object; no DB create has started yet.
            try { await storage.delete(storageKey); } catch { /* old orphan scan retries after TTL */ }
            throw error;
          }
          let row;
          try { row = await db.image.create({ data: { id, storageKey, ...prepared } }); }
          catch {
            // Ambiguous commit: failure to read must NEVER trigger a blind DeleteObject.
            let committed;
            try { committed = await db.image.findUnique({ where: { id } }); }
            catch { throw new DomainError('DATABASE_UNAVAILABLE'); }
            if (committed && committed.storageKey === storageKey && committed.sha256 === prepared.sha256) row = committed;
            else {
              if (!committed && published) { try { await storage.delete(storageKey); } catch { /* orphan scan */ } }
              throw new DomainError('DATABASE_UNAVAILABLE');
            }
          }
          if (!controller.signal.aborted) res.status(201).set('Cache-Control', 'no-store').json({ ok: true,
            data: { image: imageDto(row), expiresAt: new Date(row.createdAt.getTime() + IMAGE_TTL_MS).toISOString() } });
        } catch (error) { if (!controller.signal.aborted) next(error instanceof DomainError ? error : new DomainError('INTERNAL_ERROR')); }
        finally {
          req.off('aborted', abort); res.off('close', abort);
          try { await stage?.dispose(); } catch { /* stale staging remains private and is retried by cleanup */ }
          release?.();
        }
      };
    },
    createImageMediaHandler(): RequestHandler {
      return async (req, res, next) => {
        const controller = new AbortController();
        const abort = () => { if (!res.writableFinished) controller.abort(); };
        res.once('close', abort);
        let stage: Awaited<ReturnType<StagingArea['create']>> | undefined, object: StoredObject | undefined;
        try {
          const id = req.params.imageId;
          if (typeof id !== 'string' || !UUID.test(id)) throw new DomainError('IMAGE_NOT_FOUND');
          if (Object.keys(req.query).length) throw new DomainError('INVALID_QUERY');
          const row = await databaseCall(() => db.image.findFirst({ where: { id, status: 'ATTACHED', message: { isNot: null } } }));
          if (!row) throw new DomainError('IMAGE_NOT_FOUND');
          object = await storage.get(row.storageKey, controller.signal);
          if (object.bytes !== row.bytes || object.mimeType !== 'image/webp') throw new DomainError('MEDIA_INTEGRITY_ERROR');
          stage = await staging.create();
          const hash = createHash('sha256'); let bytes = 0;
          const verify = new Transform({ transform(chunk: Buffer, _encoding, callback) {
            bytes += chunk.length;
            if (bytes > row.bytes) { callback(new DomainError('MEDIA_INTEGRITY_ERROR')); return; }
            hash.update(chunk); callback(null, chunk);
          } });
          try { await pipeline(object.stream, verify, createWriteStream(stage.output, { flags: 'wx', mode: 0o600 }), { signal: controller.signal }); }
          catch (error) { if (error instanceof DomainError) throw error; throw new DomainError('STORAGE_UNAVAILABLE'); }
          if (bytes !== row.bytes || hash.digest('hex') !== row.sha256) throw new DomainError('MEDIA_INTEGRITY_ERROR');
          res.status(200).set({ 'Content-Type': 'image/webp', 'Content-Length': String(row.bytes),
            'X-Content-Type-Options': 'nosniff', ETag: `"${row.sha256}"`, 'Cache-Control': 'public, max-age=31536000, immutable', 'Accept-Ranges': 'none' });
          if (req.method === 'HEAD') res.end();
          else await pipeline(createReadStream(stage.output), res, { signal: controller.signal });
        } catch (error) {
          if (!res.headersSent && !controller.signal.aborted) { res.set('Cache-Control', 'no-store'); next(error instanceof DomainError ? error : new DomainError('INTERNAL_ERROR')); }
          else if (!res.writableEnded) res.destroy();
        } finally {
          res.off('close', abort); object?.close();
          try { await stage?.dispose(); } catch { /* cleanup worker handles old, ownerless staging */ }
        }
      };
    },
  };
}

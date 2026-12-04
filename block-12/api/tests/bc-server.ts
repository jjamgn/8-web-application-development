// Test-only A substitute. Never imported by src/server.ts or production startup.
import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import Busboy from 'busboy';
import sharp from 'sharp';
import { DomainError } from '../../contracts/index.js';
import type { ImageDto } from '../../contracts/index.js';
import { createChatServer } from '../src/server.js';
import { memoryServices } from './fixture.js';

const production = process.argv.includes('--production');
const images = new Map<string, { dto: ImageDto; attached: boolean }>();
const attachments = new Map<string, ImageDto>();
const imageBytes = await sharp({ create: { width: 2, height: 2, channels: 3, background: '#215640' } }).webp().toBuffer();
const base = memoryServices();
const services = {
  ...base,
  async saveMessage(input: Parameters<typeof base.saveMessage>[0]) {
    const image = input.imageId ? images.get(input.imageId) : undefined;
    const existing = attachments.get(input.clientMessageId);
    if (input.imageId && !existing && (!image || image.attached)) throw new DomainError('IMAGE_UNAVAILABLE');
    const result = await base.saveMessage(input);
    if (image && !result.replayed) { image.attached = true; attachments.set(input.clientMessageId, image.dto); }
    result.message.image = attachments.get(input.clientMessageId) ?? null;
    return result;
  },
  async getHistory(query: Parameters<typeof base.getHistory>[0]) {
    const result = await base.getHistory(query);
    result.items = result.items.map(m => ({ ...m, image: attachments.get(m.clientMessageId) ?? null }));
    return result;
  },
  createImageUploadHandler(): ReturnType<typeof base.createImageUploadHandler> {
    return (req, res, next) => {
      // Exercises real browser multipart and B's Origin/gate. No decoder/storage claim.
      let count = 0; let invalid = false;
      try {
        const parser = Busboy({ headers: req.headers, limits: { files: 1, fileSize: 5_242_880, fields: 0 } });
        parser.on('file', (name, stream) => { count++; invalid ||= name !== 'image'; stream.on('limit', () => { invalid = true; }); stream.resume(); });
        parser.on('filesLimit', () => { invalid = true; }); parser.on('fieldsLimit', () => { invalid = true; });
        parser.on('error', () => next(new DomainError('INVALID_MULTIPART')));
        parser.on('close', () => {
          if (invalid || count !== 1) return next(new DomainError('INVALID_MULTIPART'));
          const id = randomUUID();
          const dto: ImageDto = { id, url: `/media/images/${id}.webp`, mimeType: 'image/webp', width: 2, height: 2, bytes: imageBytes.length };
          images.set(id, { dto, attached: false });
          res.status(201).json({ ok: true, data: { image: dto, expiresAt: new Date(Date.now() + 86_400_000).toISOString() } });
        });
        req.pipe(parser);
      } catch { next(new DomainError('INVALID_MULTIPART')); }
    };
  },
  createImageMediaHandler(): ReturnType<typeof base.createImageMediaHandler> {
    return (req, res, next) => {
      const image = images.get(req.params.imageId);
      if (!image?.attached) return next(new DomainError('IMAGE_NOT_FOUND'));
      res.type('webp').set('Content-Length', String(imageBytes.length)).send(imageBytes);
    };
  },
};
const port = production ? 13003 : 13002;
const appOrigin = production ? 'http://127.0.0.1:13003' : 'http://localhost:15174';
const chat = createChatServer(services, { appOrigin, webDist: production ? resolve('../web/dist') : undefined });
chat.server.listen(port, '127.0.0.1', () => console.log(`B–C controlled integration: ${port}; A=memory fixture, not production`));
process.once('SIGTERM', () => void chat.close());
process.once('SIGINT', () => void chat.close());

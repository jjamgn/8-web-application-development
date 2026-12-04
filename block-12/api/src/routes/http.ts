import { Router } from 'express';
import type { RequestHandler, Response } from 'express';
import {
  DomainError, isUuid, LIMITS, readHistoryQuery, readRoomId, ROOMS,
} from '../../../contracts/index.js';
import type { HealthData, HttpResult, RoomsData } from '../../../contracts/index.js';
import type { Activity } from '../activity.js';
import { RateLimit } from '../rate-limit.js';
import type { RoleAServices } from '../role-a.js';
import type { UploadGate } from './upload-gate.js';

export const mediaPath = '/images/:imageId.webp';
export const notFound: RequestHandler = (_req, _res, next) => next(new DomainError('NOT_FOUND'));
const noStore: RequestHandler = (_req, res, next) => { res.set('Cache-Control', 'no-store'); next(); };
const noQuery: RequestHandler = (req, _res, next) => {
  if (Object.keys(req.query).length) throw new DomainError('INVALID_QUERY');
  next();
};

function ok<T>(res: Response<HttpResult<T>>, data: T): void {
  res.json({ ok: true, data });
}

export function apiRoutes(services: RoleAServices, appOrigin: string, activity: Activity, uploads: UploadGate) {
  const router = Router({ caseSensitive: true, strict: true });
  const uploadLimit = new RateLimit<string>(30, 60 * 60 * 1000);
  const upload = services.createImageUploadHandler();

  router.use(noStore);
  router.get('/health', noQuery, (_req, res) => ok<HealthData>(res, { status: 'ok' }));
  router.get('/rooms', noQuery, async (_req, res) => {
    const rooms = await activity.run(() => services.listRooms());
    const items = ROOMS.map(({ id }) => {
      const room = rooms.find(candidate => candidate.id === id);
      if (!room) throw new DomainError('INTERNAL_ERROR');
      return { id: room.id, name: room.name };
    });
    ok<RoomsData>(res, { items });
  });
  router.get('/rooms/:roomId/messages', async (req, res) => {
    const roomId = readRoomId(req.params.roomId);
    const query = readHistoryQuery(req.query);
    ok(res, await activity.run(() => services.getHistory({ roomId, ...query })));
  });
  router.post('/images', noQuery, async (req, res, next) => {
    if (req.get('origin') !== appOrigin) throw new DomainError('ORIGIN_NOT_ALLOWED');
    const retryAfter = uploadLimit.retryAfter(req.ip ?? req.socket.remoteAddress ?? 'unknown');
    if (retryAfter !== undefined) {
      res.set('Retry-After', String(retryAfter));
      throw new DomainError('RATE_LIMITED');
    }
    if (Number(req.get('content-length')) > LIMITS.uploadBytes) throw new DomainError('REQUEST_TOO_LARGE');
    await uploads.run(res, () => activity.run(() => upload(req, res, next)));
  });
  router.use(notFound);
  return router;
}

export function mediaRoutes(services: RoleAServices, activity: Activity) {
  const router = Router({ caseSensitive: true, strict: true });
  const media = services.createImageMediaHandler();
  const serve: RequestHandler<{ imageId: string }> = async (req, res, next) => {
    if (!isUuid(req.params.imageId)) throw new DomainError('INVALID_REQUEST');
    req.params.imageId = req.params.imageId.toLowerCase();
    await activity.run(() => media(req, res, next));
  };
  router.use(noStore);
  router.head(mediaPath, noQuery, serve);
  router.get(mediaPath, noQuery, serve);
  router.use(notFound);
  return router;
}

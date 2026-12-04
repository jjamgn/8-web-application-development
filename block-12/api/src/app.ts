import { resolve } from 'node:path';
import express from 'express';
import type { ErrorRequestHandler } from 'express';
import { DomainError } from '../../contracts/index.js';
import { Activity } from './activity.js';
import { asDomainError } from './errors.js';
import type { RoleAServices } from './role-a.js';
import { apiRoutes, mediaRoutes, notFound } from './routes/http.js';
import { UploadGate } from './routes/upload-gate.js';

export type AppOptions = { appOrigin: string; webDist?: string };

const errors: ErrorRequestHandler = (error, _req, res, _next) => {
  if (res.headersSent) { res.destroy(); return; }
  const failure = error instanceof URIError ? new DomainError('INVALID_REQUEST') : asDomainError(error);
  res.set('Cache-Control', 'no-store').status(failure.status).json({ ok: false, error: failure.toDto() });
};

export function createApp(
  services: RoleAServices, options: AppOptions, activity = new Activity(), uploads = new UploadGate(),
) {
  const app = express();
  app.disable('x-powered-by');
  app.enable('case sensitive routing');
  app.set('query parser', 'simple');
  app.use((_req, res, next) => { res.set('X-Content-Type-Options', 'nosniff'); next(); });
  app.use('/api', apiRoutes(services, options.appOrigin, activity, uploads));
  app.use('/media', mediaRoutes(services, activity));
  app.use('/ws', notFound);

  if (options.webDist) {
    const dist = resolve(options.webDist);
    app.use(express.static(dist, { index: false, redirect: false }));
    app.get(['/', '/rooms/chung', '/rooms/web'], (_req, res, next) => {
      res.sendFile(resolve(dist, 'index.html'), (error?: NodeJS.ErrnoException) => {
        if (error) next(error.code === 'ENOENT' ? new DomainError('NOT_FOUND') : error);
      });
    });
  }

  app.use(notFound);
  app.use(errors);
  return app;
}

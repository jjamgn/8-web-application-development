import busboy from 'busboy';
import { createWriteStream } from 'node:fs';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { Request } from 'express';
import { DomainError } from '../services/errors.js';
import { FILE_BYTES, REQUEST_BYTES } from '../services/types.js';

export async function receiveImage(req: Request, file: string, signal?: AbortSignal): Promise<void> {
  const length = req.headers['content-length'];
  if (length && (!/^\d+$/.test(length) || BigInt(length) > BigInt(REQUEST_BYTES))) { req.resume(); throw new DomainError('REQUEST_TOO_LARGE'); }
  let parser: ReturnType<typeof busboy>;
  try { parser = busboy({ headers: req.headers, limits: { fileSize: FILE_BYTES + 1, files: 2, fields: 1, parts: 2, headerPairs: 50 } }); }
  catch { req.resume(); throw new DomainError('INVALID_MULTIPART'); }
  let requestBytes = 0, fileCount = 0, failure: unknown;
  let fileTask: Promise<void> = Promise.resolve();
  const meter = new Transform({ transform(chunk: Buffer, _encoding, callback) {
    requestBytes += chunk.length;
    if (requestBytes > REQUEST_BYTES) { fail(new DomainError('REQUEST_TOO_LARGE')); callback(); } else callback(null, chunk);
  } });
  let rejectParser: (error: unknown) => void = () => {};
  const fail = (error: unknown) => {
    if (failure) return;
    failure = error;
    req.unpipe(meter); meter.unpipe(parser); parser.destroy(); meter.destroy(); req.resume();
    rejectParser(error);
  };
  parser.on('file', (name, stream) => {
    // busboy destroys its current FileStream when the parser is rejected. Even a
    // rejected/extra file needs an error listener, or malformed input can crash Node.
    stream.on('error', () => fail(new DomainError('INVALID_MULTIPART')));
    fileCount++;
    if (name !== 'image' || fileCount !== 1) { stream.resume(); fail(new DomainError('INVALID_MULTIPART')); return; }
    let bytes = 0;
    const limit = new Transform({ transform(chunk: Buffer, _encoding, callback) {
      bytes += chunk.length; callback(bytes > FILE_BYTES ? new DomainError('FILE_TOO_LARGE') : null, chunk);
    } });
    stream.on('limit', () => fail(new DomainError('FILE_TOO_LARGE')));
    fileTask = pipeline(stream, limit, createWriteStream(file, { flags: 'wx', mode: 0o600 }), { signal }).catch(error => { fail(error); });
  });
  parser.on('field', () => fail(new DomainError('INVALID_MULTIPART')));
  for (const event of ['filesLimit', 'fieldsLimit', 'partsLimit'] as const) parser.on(event, () => fail(new DomainError('INVALID_MULTIPART')));
  const aborted = () => fail(new DomainError('INVALID_MULTIPART'));
  const onError = () => fail(new DomainError('INVALID_MULTIPART'));
  req.once('aborted', aborted); req.once('error', onError); signal?.addEventListener('abort', aborted, { once: true });
  const timer = setTimeout(aborted, 30_000); timer.unref();
  try {
    await new Promise<void>((resolve, reject) => {
      rejectParser = reject;
      parser.once('error', onError);
      parser.once('close', resolve);
      if (signal?.aborted) { aborted(); return; }
      req.pipe(meter).pipe(parser);
    });
    await fileTask;
    if (failure) throw failure;
    if (fileCount !== 1) throw new DomainError('INVALID_MULTIPART');
  } catch (error) {
    await fileTask;
    if (error instanceof DomainError) throw error;
    throw new DomainError('INVALID_MULTIPART');
  } finally {
    clearTimeout(timer); req.off('aborted', aborted); req.off('error', onError); signal?.removeEventListener('abort', aborted);
    req.unpipe(meter); meter.unpipe(parser);
  }
}

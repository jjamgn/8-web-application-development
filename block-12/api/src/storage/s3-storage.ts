import { S3Client, PutObjectCommand, GetObjectCommand, DeleteObjectCommand, HeadBucketCommand, GetBucketVersioningCommand, ListObjectsV2Command } from '@aws-sdk/client-s3';
import { createReadStream } from 'node:fs';
import { DomainError } from '../services/errors.js';
import { IMAGE_KEY } from '../services/types.js';
import type { ObjectStorage, StoredObject, ObjectEntry } from './types.js';

export type S3Config = { endpoint: string; region: string; bucket: string; accessKeyId: string; secretAccessKey: string; forcePathStyle: boolean; connectTimeoutMs?: number; requestTimeoutMs?: number };
export function storageConfigFromEnv(env: NodeJS.ProcessEnv = process.env): S3Config {
  const required = (key: string) => { const value = env[key]?.trim(); if (!value || value === 'CHANGE_ME') throw new Error(`Configure ${key}`); return value; };
  const endpoint = required('S3_ENDPOINT'), url = new URL(endpoint);
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash || url.pathname !== '/') throw new Error('Invalid S3_ENDPOINT');
  if (url.protocol === 'http:' && !['localhost', '127.0.0.1', '[::1]', 'seaweedfs'].includes(url.hostname)) throw new Error('Remote S3 requires HTTPS');
  const bucket = required('S3_BUCKET');
  if (!/^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/.test(bucket) || bucket.includes('..')) throw new Error('Invalid S3_BUCKET');
  if (env.S3_FORCE_PATH_STYLE !== undefined && !['true', 'false'].includes(env.S3_FORCE_PATH_STYLE)) throw new Error('Invalid S3_FORCE_PATH_STYLE');
  return { endpoint, bucket, region: required('S3_REGION'), accessKeyId: required('S3_ACCESS_KEY_ID'), secretAccessKey: required('S3_SECRET_ACCESS_KEY'), forcePathStyle: env.S3_FORCE_PATH_STYLE !== 'false' };
}
function assertKey(key: string) { if (!IMAGE_KEY.test(key)) throw new DomainError('MEDIA_INTEGRITY_ERROR'); }
function missing(error: unknown) {
  const e = error as { name?: string; $metadata?: { httpStatusCode?: number } };
  return ['NoSuchKey', 'NotFound'].includes(e?.name ?? '') || e?.$metadata?.httpStatusCode === 404;
}
export class S3ObjectStorage implements ObjectStorage {
  private readonly client: S3Client;
  constructor(private readonly config: S3Config) {
    this.client = new S3Client({ ...config, credentials: { accessKeyId: config.accessKeyId, secretAccessKey: config.secretAccessKey },
      maxAttempts: 2, requestHandler: { connectionTimeout: config.connectTimeoutMs ?? 3000, requestTimeout: config.requestTimeoutMs ?? 15_000 },
      requestChecksumCalculation: 'WHEN_REQUIRED', responseChecksumValidation: 'WHEN_REQUIRED' });
  }
  async put(key: string, file: string, bytes: number, sha256: string, signal?: AbortSignal) {
    assertKey(key);
    const body = createReadStream(file);
    try { await this.client.send(new PutObjectCommand({ Bucket: this.config.bucket, Key: key, Body: body, ContentLength: bytes,
      ContentType: 'image/webp', Metadata: { sha256 } }), { abortSignal: signal }); }
    catch { throw new DomainError('STORAGE_UNAVAILABLE'); }
    finally { body.destroy(); }
  }
  async get(key: string, signal?: AbortSignal): Promise<StoredObject> {
    assertKey(key);
    try {
      const result = await this.client.send(new GetObjectCommand({ Bucket: this.config.bucket, Key: key }), { abortSignal: signal });
      const body = result.Body as (AsyncIterable<Uint8Array> & { destroy(): void }) | undefined;
      if (!body) throw new DomainError('MEDIA_INTEGRITY_ERROR');
      return { stream: body, bytes: result.ContentLength, mimeType: result.ContentType, close: () => body.destroy() };
    } catch (error) {
      if (error instanceof DomainError) throw error;
      throw new DomainError(missing(error) ? 'MEDIA_INTEGRITY_ERROR' : 'STORAGE_UNAVAILABLE');
    }
  }
  async delete(key: string) {
    assertKey(key);
    try { await this.client.send(new DeleteObjectCommand({ Bucket: this.config.bucket, Key: key })); }
    catch { throw new DomainError('STORAGE_UNAVAILABLE'); }
  }
  async *list(): AsyncIterable<ObjectEntry> {
    let token: string | undefined;
    do {
      let page;
      try { page = await this.client.send(new ListObjectsV2Command({ Bucket: this.config.bucket, Prefix: 'images/', ContinuationToken: token })); }
      catch { throw new DomainError('STORAGE_UNAVAILABLE'); }
      for (const row of page.Contents ?? []) if (row.Key && row.LastModified) yield { key: row.Key, lastModified: row.LastModified };
      if (page.IsTruncated && (!page.NextContinuationToken || page.NextContinuationToken === token)) throw new DomainError('STORAGE_UNAVAILABLE');
      token = page.IsTruncated ? page.NextContinuationToken : undefined;
    } while (token);
  }
  async check() {
    try {
      await this.client.send(new HeadBucketCommand({ Bucket: this.config.bucket }));
      const result = await this.client.send(new GetBucketVersioningCommand({ Bucket: this.config.bucket }));
      if (result.Status) throw new Error('Bucket must never have enabled versioning');
    } catch { throw new DomainError('STORAGE_UNAVAILABLE'); }
  }
  close() { this.client.destroy(); }
}

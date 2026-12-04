import 'dotenv/config';
import sharp from 'sharp';
import { randomUUID } from 'node:crypto';
import { StagingArea } from '../src/storage/staging.js';
import { hashFile } from '../src/images/prepare-image.js';
import { S3ObjectStorage, storageConfigFromEnv } from '../src/storage/s3-storage.js';
if (!process.env.UPLOAD_TMP_DIR) throw new Error('Configure UPLOAD_TMP_DIR');
const config = storageConfigFromEnv(), storage = new S3ObjectStorage(config);
const stage = await new StagingArea(process.env.UPLOAD_TMP_DIR).create(), key = `images/${randomUUID()}.webp`;
try {
  await storage.check();
  await sharp({ create: { width: 8, height: 8, channels: 3, background: '#259890' } }).webp({ quality: 80 }).toFile(stage.output);
  const expected = await hashFile(stage.output);
  await storage.put(key, stage.output, expected.bytes, expected.sha256);
  const object = await storage.get(key);
  try {
    const chunks: Buffer[] = []; for await (const chunk of object.stream) chunks.push(Buffer.from(chunk));
    const bytes = Buffer.concat(chunks);
    const { createHash } = await import('node:crypto');
    if (bytes.length !== expected.bytes || createHash('sha256').update(bytes).digest('hex') !== expected.sha256 || object.mimeType !== 'image/webp') throw new Error('Probe integrity failed');
  } finally { object.close(); }
  const anonymous = await fetch(`${config.endpoint.replace(/\/$/, '')}/${config.bucket}/${key}`, { redirect: 'manual', signal: AbortSignal.timeout(10_000) });
  await anonymous.body?.cancel();
  if (![401, 403].includes(anonymous.status)) throw new Error('Bucket anonymous access must be forbidden');
  console.log(JSON.stringify({ bucket: config.bucket, check: 'PASS', putGetHash: 'PASS', anonymous: anonymous.status }));
} catch { console.error('Storage check failed. Verify private bucket, versioning, credentials and S3 connectivity.'); process.exitCode = 1; }
finally {
  try { await storage.delete(key); } catch { console.error('Probe deletion failed; TTL orphan cleanup will retry.'); process.exitCode = 1; }
  storage.close(); await stage.dispose();
}

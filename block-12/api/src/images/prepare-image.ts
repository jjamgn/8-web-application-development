import sharp from 'sharp';
import { open } from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import { createHash } from 'node:crypto';
import { DomainError } from '../services/errors.js';
import { MAX_PIXELS } from '../services/types.js';

sharp.cache({ files: 0 });
async function staticPng(file: string) {
  const handle = await open(file, 'r');
  try {
    const size = (await handle.stat()).size;
    const header = Buffer.alloc(8);
    let offset = 8;
    while (offset + 12 <= size) {
      await handle.read(header, 0, 8, offset);
      const length = header.readUInt32BE(0), type = header.toString('ascii', 4);
      if (type === 'acTL') throw new DomainError('UNSUPPORTED_IMAGE_TYPE');
      if (offset + length + 12 > size) throw new DomainError('INVALID_IMAGE');
      offset += length + 12;
      if (type === 'IEND') { if (offset !== size) throw new DomainError('INVALID_IMAGE'); return; }
    }
    throw new DomainError('INVALID_IMAGE');
  } finally { await handle.close(); }
}
export async function hashFile(file: string): Promise<{ bytes: number; sha256: string }> {
  const hash = createHash('sha256'); let bytes = 0;
  for await (const chunk of createReadStream(file)) { bytes += chunk.length; hash.update(chunk); }
  return { bytes, sha256: hash.digest('hex') };
}
export async function prepareImage(input: string, output: string) {
  const handle = await open(input, 'r');
  const signature = Buffer.alloc(8);
  try { await handle.read(signature, 0, 8, 0); } finally { await handle.close(); }
  const jpeg = signature[0] === 0xff && signature[1] === 0xd8 && signature[2] === 0xff;
  const png = signature.equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  if (!jpeg && !png) throw new DomainError('UNSUPPORTED_IMAGE_TYPE');
  if (png) await staticPng(input);
  try {
    const meta = await sharp(input, { limitInputPixels: false, animated: true }).metadata();
    if (!meta.width || !meta.height || !['jpeg', 'png'].includes(meta.format ?? '')) throw new DomainError('INVALID_IMAGE');
    if ((meta.pages ?? 1) !== 1) throw new DomainError('UNSUPPORTED_IMAGE_TYPE');
    if (meta.width * meta.height > MAX_PIXELS) throw new DomainError('IMAGE_DIMENSIONS_EXCEEDED');
    // Full strict decode prevents shrink-on-load from hiding truncated/corrupt JPEG pixels.
    await sharp(input, { limitInputPixels: MAX_PIXELS, failOn: 'warning' }).stats();
    const result = await sharp(input, { limitInputPixels: MAX_PIXELS, failOn: 'warning' }).autoOrient()
      .resize({ width: 1920, height: 1920, fit: 'inside', withoutEnlargement: true }).webp({ quality: 80 }).toFile(output);
    return { width: result.width, height: result.height, ...(await hashFile(output)) };
  } catch (error) { if (error instanceof DomainError) throw error; throw new DomainError('INVALID_IMAGE'); }
}

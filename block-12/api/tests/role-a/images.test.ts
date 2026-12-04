import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { prepareImage } from '../../src/images/prepare-image.js';
import { PipelineGate } from '../../src/images/pipeline-gate.js';
import { StagingArea } from '../../src/storage/staging.js';
import { png, pngChunk } from './helpers.js';

let root: string;
before(async () => { root = await mkdtemp(path.join(tmpdir(), 'block12-a-image-tests-')); });
after(async () => { if (root && path.basename(root).startsWith('block12-a-image-tests-')) await rm(root, { recursive: true, force: true }); });

test('PNG alpha, no upscaling, a single metadata-free WebP with hash', async () => {
  const stage = await new StagingArea(root).create();
  try {
    await writeFile(stage.input, await png());
    const result = await prepareImage(stage.input, stage.output);
    assert.equal(result.width, 16); assert.equal(result.height, 8); assert.match(result.sha256, /^[0-9a-f]{64}$/);
    const metadata = await sharp(stage.output).metadata();
    assert.equal(metadata.format, 'webp'); assert.equal(metadata.hasAlpha, true); assert.equal(metadata.exif, undefined); assert.equal(metadata.icc, undefined);
    assert.deepEqual((await readdir(stage.directory)).sort(), ['input.bin', 'output.webp', 'owner.json']);
  } finally { await stage.dispose(); }
});

test('EXIF orientation is applied before fit-inside resize; GPS/metadata discarded', async () => {
  const stage = await new StagingArea(root).create();
  try {
    await sharp({ create: { width: 2400, height: 1200, channels: 3, background: '#338899' } })
      .withMetadata({ orientation: 6 }).withExif({ IFD0: { Artist: 'Remove me' } }).jpeg().toFile(stage.input);
    const result = await prepareImage(stage.input, stage.output);
    assert.deepEqual([result.width, result.height], [960, 1920]);
    const metadata = await sharp(stage.output).metadata(); assert.equal(metadata.exif, undefined); assert.equal(metadata.orientation, undefined);
  } finally { await stage.dispose(); }
});

test('40M pixels accepted, larger header rejected before full decode', async () => {
  const stage = await new StagingArea(root).create();
  try {
    await sharp({ create: { width: 8000, height: 5000, channels: 3, background: '#fff' } }).png().toFile(stage.input);
    assert.equal((await prepareImage(stage.input, stage.output)).width, 1920);
    await sharp({ create: { width: 8001, height: 5000, channels: 3, background: '#fff' } }).png().toFile(stage.input);
    await assert.rejects(prepareImage(stage.input, stage.output), { code: 'IMAGE_DIMENSIONS_EXCEEDED' });
  } finally { await stage.dispose(); }
});

test('fake signatures, unsupported formats, broken pixels and APNG are rejected', async () => {
  const source = await png();
  const inputs = [Buffer.from('text disguised as JPEG'), Buffer.from('<svg/>'), Buffer.from('GIF89a'),
    await sharp(source).webp().toBuffer(), Buffer.from([255, 216, 255, 0, 0]), source.subarray(0, -16)];
  for (const value of inputs) {
    const stage = await new StagingArea(root).create();
    try { await writeFile(stage.input, value); await assert.rejects(prepareImage(stage.input, stage.output)); }
    finally { await stage.dispose(); }
  }
  const stage = await new StagingArea(root).create();
  try {
    await writeFile(stage.input, Buffer.concat([source.subarray(0, 33), pngChunk('acTL', Buffer.from([0, 0, 0, 2, 0, 0, 0, 0])), source.subarray(33)]));
    await assert.rejects(prepareImage(stage.input, stage.output), { code: 'UNSUPPORTED_IMAGE_TYPE' });
  } finally { await stage.dispose(); }
});

test('pipeline semaphore: 2 running + 4 queued, aborted waiter removed, releases idempotent', async () => {
  const gate = new PipelineGate(), first = await gate.acquire(), second = await gate.acquire();
  const controller = new AbortController();
  const cancelled = assert.rejects(gate.acquire(controller.signal), { code: 'INVALID_REQUEST' });
  const pending = [gate.acquire(), gate.acquire(), gate.acquire()];
  await assert.rejects(gate.acquire(), { code: 'SERVER_BUSY' });
  controller.abort(); await cancelled;
  const fourth = gate.acquire(); first(); first(); second();
  const [thirdRelease, fourthRelease] = await Promise.all(pending.slice(0, 2)); thirdRelease!(); fourthRelease!();
  (await pending[2]!)(); (await fourth)();
  (await gate.acquire())();
});

test('staging cleanup removes only old ownerless folders, retains live request markers', async () => {
  const { mkdir, utimes } = await import('node:fs/promises');
  const staging = new StagingArea(root), active = await staging.create();
  const old = new Date(Date.now() - 2 * 86_400_000);
  const stale = path.join(root, 'request-dead'); await mkdir(stale); await writeFile(path.join(stale, 'owner.json'), '{"pid":2147483647}'); await utimes(stale, old, old);
  await utimes(active.directory, old, old);
  assert.equal(await staging.cleanup(new Date(Date.now() - 86_400_000), true), 1);
  assert.equal(await staging.cleanup(new Date(Date.now() - 86_400_000), false), 1);
  assert.ok((await readdir(root)).includes(path.basename(active.directory))); await active.dispose();
});

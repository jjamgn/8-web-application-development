import EmbeddedPostgres from 'embedded-postgres';
import { randomUUID } from 'node:crypto';
import { mkdtemp, mkdir, open } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { createRequire } from 'node:module';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const require = createRequire(import.meta.url);
const scratch = path.join(root, '.verification');
await mkdir(scratch, { recursive: true });
const data = await mkdtemp(path.join(scratch, 'postgres-'));
const database = `block12_a_test_${randomUUID().replaceAll('-', '')}`;
const password = randomUUID(), port = Number(process.env.BLOCK12_A_PG_PORT ?? 55432);
const pg = new EmbeddedPostgres({ databaseDir: data, user: 'block12_test', password, port, persistent: true,
  initdbFlags: ['--encoding=UTF8', '--locale=C'], postgresFlags: ['-h', '127.0.0.1'], onLog() {}, onError() {} });
const env = { ...process.env, DATABASE_URL: `postgresql://block12_test:${password}@127.0.0.1:${port}/${database}?schema=public&connection_limit=12`,
  BLOCK12_A_TEST_ISOLATED: 'yes', BLOCK12_A_RESTART_STATE: path.join(scratch, 'restart-state.json'),
  UPLOAD_TMP_DIR: path.join(scratch, 'staging'), APP_ORIGIN: 'http://localhost:5174', NODE_ENV: 'test',
};
const run = (args, cwd = root) => new Promise((resolve, reject) => {
  const child = spawn(process.execPath, args, { cwd, env, stdio: 'inherit', windowsHide: true });
  child.once('error', reject); child.once('exit', code => code === 0 ? resolve() : reject(new Error(`Verification subprocess exited ${code}`)));
});
let weed, weedLog;
const weedExe = process.env.BLOCK12_A_WEED_EXE;
async function startStorage() {
  if (!weedExe) return;
  const directory = path.join(scratch, 'seaweed-data'); await mkdir(directory, { recursive: true });
  weedLog = await open(path.join(scratch, 'seaweed.log'), 'a');
  weed = spawn(weedExe, ['mini', `-dir=${directory}`, '-ip=127.0.0.1', '-ip.bind=127.0.0.1', '-s3.port=18333', '-master.port=19333',
    '-volume.port=19340', '-filer.port=18888', '-admin.ui=false', '-webdav=false', '-s3.port.iceberg=0', '-s3.port.lance=0'],
    { env: { ...env, AWS_ACCESS_KEY_ID: env.S3_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY: env.S3_SECRET_ACCESS_KEY, S3_BUCKET: env.S3_BUCKET }, stdio: ['ignore', weedLog.fd, weedLog.fd], windowsHide: true, cwd: scratch });
  for (let i = 0; i < 100; i++) {
    if (weed.exitCode !== null) throw new Error('SeaweedFS failed to start; inspect private scratch log');
    try { const response = await fetch(env.S3_ENDPOINT, { signal: AbortSignal.timeout(1000) }); await response.body?.cancel(); if ([200, 403].includes(response.status)) return; } catch {}
    await new Promise(resolve => setTimeout(resolve, 300));
  }
  throw new Error('SeaweedFS startup timed out');
}
async function stopStorage() {
  if (weed && weed.exitCode === null) { const closed = new Promise(resolve => weed.once('exit', resolve)); weed.kill(); await closed; }
  await weedLog?.close(); weed = undefined; weedLog = undefined;
}
let initialized = false;
try {
  console.log('Starting isolated PostgreSQL 17.12 fixture (no existing DB credentials).');
  await pg.initialise(); await pg.start(); initialized = true; await pg.createDatabase(database);
  await run([require.resolve('typescript/bin/tsc'), '-p', 'api/tests/role-a/tsconfig.json']);
  await run([require.resolve('prisma/build/index.js'), 'validate', '--schema', 'api/prisma/schema.prisma']);
  await run([require.resolve('prisma/build/index.js'), 'migrate', 'deploy', '--schema', 'api/prisma/schema.prisma']);
  await run(['--import', 'tsx', '--test', '--test-concurrency=1', 'tests/role-a/images.test.ts', 'tests/role-a/database.test.ts'], path.join(root, 'api'));
  if (weedExe) {
    Object.assign(env, { S3_ENDPOINT: 'http://127.0.0.1:18333', S3_REGION: 'us-east-1', S3_BUCKET: `block12-test-${randomUUID()}`,
      S3_ACCESS_KEY_ID: `block12-${randomUUID()}`, S3_SECRET_ACCESS_KEY: randomUUID(), S3_FORCE_PATH_STYLE: 'true' });
    await startStorage();
    await run(['--import', 'tsx', 'scripts/role-a-storage-check.mts'], path.join(root, 'api'));
    await run(['--import', 'tsx', '--test', 'tests/role-a/live.test.ts'], path.join(root, 'api'));
    if (env.BLOCK12_AB_LIVE === '1') await run(['--import', 'tsx', '--test', 'tests/live.integration.ts'], path.join(root, 'api'));
    console.log('Restarting PostgreSQL and SeaweedFS on the same data directories.');
    await pg.stop(); initialized = false; await stopStorage();
    await pg.start(); initialized = true; await startStorage();
    await run(['--import', 'tsx', '--test', 'tests/role-a/live-restart.test.ts'], path.join(root, 'api'));
  } else console.log('NOT TESTED: real SeaweedFS/restart. Set BLOCK12_A_WEED_EXE for the native binary.');
  console.log('A verification completed. Disposable fixture data retained privately under .verification/.');
} finally {
  await stopStorage();
  if (initialized) await pg.stop();
}

import { spawnSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const api = fileURLToPath(new URL('../', import.meta.url));
const tests = readdirSync(resolve(api, 'tests'), { recursive: true })
  .filter(path => path.endsWith('.test.ts'))
  .sort()
  .map(path => resolve(api, 'tests', path));
if (!tests.length) throw new Error('Không tìm thấy test backend.');

const result = spawnSync(process.execPath, ['--import', 'tsx', '--test', ...tests], { cwd: api, stdio: 'inherit' });
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;

// Verification-only scratch install. Does not create/change B's backend package/lockfile.
import { readFile, writeFile, mkdir, symlink, lstat, access } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const root = fileURLToPath(new URL('../../../', import.meta.url));
const scratch = path.join(root, '.verification');
const dependencies = JSON.parse(await readFile(new URL('./dependencies.json', import.meta.url), 'utf8'));
await mkdir(scratch, { recursive: true });
await writeFile(path.join(scratch, 'package.json'), JSON.stringify({ private: true, type: 'module', dependencies }, null, 2));
const [major, minor] = process.versions.node.split('.').map(Number);
if (major < 22 || (major === 22 && minor < 12)) throw new Error('Use Node >=22.12 (verified on Node 24.22.3)');
let npmCli = process.env.npm_execpath;
for (const candidate of [path.join(path.dirname(process.execPath), 'node_modules/npm/bin/npm-cli.js'), path.resolve(path.dirname(process.execPath), '../lib/node_modules/npm/bin/npm-cli.js')]) {
  if (npmCli) break;
  try { await access(candidate); npmCli = candidate; } catch {}
}
if (!npmCli) throw new Error('Set npm_execpath to the absolute path of npm/bin/npm-cli.js for your Node installation');
const install = spawnSync(process.execPath, [npmCli, 'install', '--no-audit', '--no-fund'], { stdio: 'inherit', cwd: scratch,
  env: { ...process.env, PRISMA_SKIP_POSTINSTALL_GENERATE: 'true' } });
if (install.status) process.exit(install.status);
const link = path.join(root, 'api', 'node_modules');
try { await lstat(link); } catch { await symlink(path.join(scratch, 'node_modules'), link, process.platform === 'win32' ? 'junction' : 'dir'); }
const generated = spawnSync(process.execPath, [path.join(scratch, 'node_modules/prisma/build/index.js'), 'generate', '--schema', path.join(root, 'api/prisma/schema.prisma')],
  { stdio: 'inherit', cwd: root, env: { ...process.env, PRISMA_GENERATE_SKIP_AUTOINSTALL: 'true' } });
process.exitCode = generated.status ?? 1;

import { mkdir, mkdtemp, writeFile, rm, readdir, readFile, lstat } from 'node:fs/promises';
import path from 'node:path';

export type Stage = { directory: string; input: string; output: string; dispose(): Promise<void> };
export class StagingArea {
  private readonly active = new Set<string>();
  readonly root: string;
  constructor(root: string, private readonly now = () => new Date()) {
    if (!path.isAbsolute(root)) throw new Error('UPLOAD_TMP_DIR must be absolute and outside public');
    this.root = path.resolve(root);
  }
  private async initialize() {
    await mkdir(this.root, { recursive: true, mode: 0o700 });
    // Windows TEMP can use an 8.3 alias; a realpath string mismatch does not imply a symlink.
    if ((await lstat(this.root)).isSymbolicLink()) throw new Error('Staging root must not be a symlink');
  }
  private async remove(directory: string) {
    const relative = path.relative(this.root, path.resolve(directory));
    if (!/^request-[^/\\]+$/.test(relative) || (await lstat(directory)).isSymbolicLink()) throw new Error('Unsafe staging cleanup path');
    await rm(directory, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 });
  }
  async create(): Promise<Stage> {
    await this.initialize();
    const directory = await mkdtemp(path.join(this.root, 'request-'));
    this.active.add(directory);
    try { await writeFile(path.join(directory, 'owner.json'), JSON.stringify({ pid: process.pid, createdAt: this.now().toISOString() }), { mode: 0o600 }); }
    catch (error) { this.active.delete(directory); await this.remove(directory); throw error; }
    return { directory, input: path.join(directory, 'input.bin'), output: path.join(directory, 'output.webp'),
      dispose: async () => {
        try { await this.remove(directory); }
        catch (error) {
          // Mark a completed request ownerless if Windows temporarily refuses a locked file.
          try { await writeFile(path.join(directory, 'owner.json'), '{"pid":0,"ended":true}'); } catch { /* directory may already be gone */ }
          throw error;
        } finally { this.active.delete(directory); }
      } };
  }
  async cleanup(cutoff: Date, dryRun: boolean): Promise<number> {
    await this.initialize();
    let count = 0;
    for (const entry of await readdir(this.root, { withFileTypes: true })) {
      if (!entry.isDirectory() || !entry.name.startsWith('request-')) continue;
      const directory = path.join(this.root, entry.name);
      if (this.active.has(directory) || (await lstat(directory)).mtime > cutoff) continue;
      // A live PID is conservatively retained, including PID reuse. Never remove another request's files.
      let pid: number | undefined;
      try { const marker = JSON.parse(await readFile(path.join(directory, 'owner.json'), 'utf8')); if (Number.isSafeInteger(marker.pid) && marker.pid > 0) pid = marker.pid; } catch { /* interrupted marker write; old directory only */ }
      if (pid) { try { process.kill(pid, 0); continue; } catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ESRCH') continue; } }
      count++;
      if (!dryRun) await this.remove(directory);
    }
    return count;
  }
}

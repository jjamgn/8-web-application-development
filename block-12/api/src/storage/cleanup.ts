import { Prisma, type PrismaClient } from '@prisma/client';
import { IMAGE_KEY, IMAGE_TTL_MS } from '../services/types.js';
import { databaseCall } from '../services/errors.js';
import type { ObjectStorage } from './types.js';
import type { StagingArea } from './staging.js';

export type CleanupReport = {
  dryRun: boolean; locked: boolean; expired: number; retrying: number; deleted: number;
  orphaned: number; orphanDeleted: number; staging: number; deferred: boolean;
  failures: { id: string; code: 'STORAGE_UNAVAILABLE' }[];
};
export function createCleanupService(db: PrismaClient, storage: ObjectStorage, staging: StagingArea, now?: () => Date) {
  const cleanupImages = async ({ dryRun }: { dryRun: boolean }): Promise<CleanupReport> => databaseCall(() => db.$transaction(async tx => {
    const report: CleanupReport = { dryRun, locked: false, expired: 0, retrying: 0, deleted: 0, orphaned: 0, orphanDeleted: 0, staging: 0, deferred: false, failures: [] };
    // Same transaction-scoped advisory lock in CLI and worker, across processes and crashes.
    const result = await tx.$queryRaw<{ locked: boolean }[]>`SELECT pg_try_advisory_xact_lock(12012, 1) AS locked`;
    if (!result[0]?.locked) return report;
    report.locked = true;
    const clock = now?.() ?? (await tx.$queryRaw<{ now: Date }[]>`SELECT clock_timestamp() AS now`)[0]!.now;
    const cutoff = new Date(clock.getTime() - IMAGE_TTL_MS), deadline = Date.now() + 60_000;
    // The outer transaction owns ONLY the advisory lock. Each db write below commits
    // independently: a later S3/staging failure must never roll DELETING back to UNATTACHED.
    // Pool needs >=2 connections (one lock holder, one ordinary repository connection).
    const candidates = await db.image.findMany({ where: { OR: [
      { status: 'UNATTACHED', createdAt: { lte: cutoff } },
      { status: 'DELETING', OR: [{ nextDeleteAt: null }, { nextDeleteAt: { lte: clock } }] },
    ] }, orderBy: { createdAt: 'asc' }, take: 51 });
    report.deferred = candidates.length > 50;
    for (const row of candidates.slice(0, 50)) {
      if (Date.now() > deadline) { report.deferred = true; break; }
      if (row.status === 'UNATTACHED') report.expired++; else report.retrying++;
      if (dryRun) continue;
      const claim = await db.image.updateMany({ where: { id: row.id, message: { is: null }, OR: [
        { status: 'UNATTACHED', createdAt: { lte: cutoff } },
        { status: 'DELETING', OR: [{ nextDeleteAt: null }, { nextDeleteAt: { lte: clock } }] },
      ] }, data: { status: 'DELETING' } });
      if (!claim.count) continue;
      try {
        await storage.delete(row.storageKey);
        await db.image.delete({ where: { id: row.id } }); report.deleted++;
      } catch (error) {
        // A database failure is not a storage retry and must roll back this transaction.
        if (!(error instanceof Error) || !('code' in error) || error.code !== 'STORAGE_UNAVAILABLE') throw error;
        await db.image.update({ where: { id: row.id }, data: { deleteAttempts: { increment: 1 },
          nextDeleteAt: new Date(clock.getTime() + Math.min(3_600_000, 60_000 * 2 ** Math.min(row.deleteAttempts, 6))) } });
        report.failures.push({ id: row.id, code: 'STORAGE_UNAVAILABLE' });
      }
    }
    // ReadCommitted rechecks see uploads committed during the scan; new objects are below TTL anyway.
    for await (const object of storage.list()) {
      if (Date.now() > deadline) { report.deferred = true; break; }
      if (!IMAGE_KEY.test(object.key) || object.lastModified > cutoff) continue;
      if (await db.image.findUnique({ where: { storageKey: object.key }, select: { id: true } })) continue;
      report.orphaned++;
      if (!dryRun) {
        try { await storage.delete(object.key); report.orphanDeleted++; }
        catch { report.failures.push({ id: object.key, code: 'STORAGE_UNAVAILABLE' }); }
      }
    }
    report.staging = await staging.cleanup(cutoff, dryRun);
    return report;
  }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted, timeout: 120_000, maxWait: 5000 }));
  let stopWorker: (() => Promise<void>) | undefined;
  return { cleanupImages,
    startCleanupWorker(onReport: (report: CleanupReport | { code: 'CLEANUP_FAILED' }) => void) {
      if (stopWorker) return stopWorker;
      let current: Promise<void> | undefined;
      const notify = (report: CleanupReport | { code: 'CLEANUP_FAILED' }) => { try { onReport(report); } catch { /* a logger cannot crash the timer */ } };
      const timer = setInterval(() => {
        if (current) return;
        current = cleanupImages({ dryRun: false }).then(notify, () => notify({ code: 'CLEANUP_FAILED' })).finally(() => { current = undefined; });
      }, 600_000);
      timer.unref();
      stopWorker = async () => { clearInterval(timer); await current; stopWorker = undefined; };
      return stopWorker;
    },
  };
}

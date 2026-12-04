import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import { S3ObjectStorage, storageConfigFromEnv } from '../src/storage/s3-storage.js';
import { createRoleAServices } from '../src/services/index.js';
const args = process.argv.slice(2);
if (args.some(arg => arg !== '--dry-run')) throw new Error('Usage: storage:cleanup [--dry-run]');
if (!process.env.UPLOAD_TMP_DIR) throw new Error('Configure UPLOAD_TMP_DIR');
const db = new PrismaClient(), storage = new S3ObjectStorage(storageConfigFromEnv());
try {
  const report = await createRoleAServices({ db, storage, tmpDir: process.env.UPLOAD_TMP_DIR }).cleanupImages({ dryRun: args.includes('--dry-run') });
  console.log(JSON.stringify(report));
  if (!report.locked || report.failures.length || report.deferred) process.exitCode = 1;
} catch { console.error('Cleanup failed; inspect database/storage availability. No credentials logged.'); process.exitCode = 1; }
finally { storage.close(); await db.$disconnect(); }

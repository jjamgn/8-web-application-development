import { PrismaClient } from '@prisma/client';
import type { CreateRoleARuntime } from '../role-a.js';
import { S3ObjectStorage } from '../storage/s3-storage.js';
import { createRoleAServices } from './index.js';
import { DomainError } from './errors.js';

// B owns scheduling/shutdown; this composition creates data resources once, without a second worker.
export const createRoleARuntime: CreateRoleARuntime = async config => {
  const db = new PrismaClient({ datasources: { db: { url: config.databaseUrl } } });
  const storage = new S3ObjectStorage(config.s3);
  try { await db.$connect(); }
  catch {
    storage.close(); await db.$disconnect();
    throw new DomainError('DATABASE_UNAVAILABLE');
  }
  const services = createRoleAServices({ db, storage, tmpDir: config.uploadTmpDir });
  let closing: Promise<void> | undefined;
  return {
    ...services,
    disconnect() {
      closing ??= (async () => { storage.close(); await db.$disconnect(); })();
      return closing;
    },
  };
};

import type { PrismaClient } from '@prisma/client';
import { createMessageServices } from '../repositories/chat-repository.js';
import { createImageServices } from './image-service.js';
import { createCleanupService } from '../storage/cleanup.js';
import { StagingArea } from '../storage/staging.js';
import type { ObjectStorage } from '../storage/types.js';

// Called once by B's composition root. No sockets, raw-content parsing or hidden worker startup.
export function createRoleAServices(input: { db: PrismaClient; storage: ObjectStorage; tmpDir: string }) {
  const staging = new StagingArea(input.tmpDir);
  return { ...createMessageServices(input.db), ...createImageServices(input.db, input.storage, staging),
    ...createCleanupService(input.db, input.storage, staging) };
}

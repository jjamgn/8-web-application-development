import { PrismaClient } from '@prisma/client';

export async function seedRooms(db: PrismaClient): Promise<void> {
  await db.$transaction([
    db.room.upsert({ where: { id: 'chung' }, create: { id: 'chung', name: 'Chung' }, update: { name: 'Chung' } }),
    db.room.upsert({ where: { id: 'web' }, create: { id: 'web', name: 'Web' }, update: { name: 'Web' } }),
  ]);
}

import { Prisma, type PrismaClient } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { databaseCall, DomainError } from '../services/errors.js';
import { IMAGE_TTL_MS, type PreparedMessage, type MessageDto, type RoomId, type ImageDto, type HistoryInput, type HistoryData } from '../services/types.js';

type MessageRow = Prisma.MessageGetPayload<{ include: { image: true } }>;
export function imageDto(row: { id: string; width: number; height: number; bytes: number }): ImageDto {
  return { id: row.id, url: `/media/images/${row.id}.webp`, mimeType: 'image/webp', width: row.width, height: row.height, bytes: row.bytes };
}
function messageDto(row: MessageRow): MessageDto {
  return { id: row.id, roomId: row.roomId as RoomId, seq: row.seq.toString(), clientMessageId: row.clientMessageId,
    displayName: row.displayName, content: { format: 'html', version: 1, body: row.body },
    image: row.image ? imageDto(row.image) : null, createdAt: row.createdAt.toISOString() };
}
function replay(row: MessageRow, hash: string) {
  if (row.requestHash !== hash) throw new DomainError('MESSAGE_ID_CONFLICT');
  return { message: messageDto(row), replayed: true };
}
function cursor(value: string | undefined): bigint | undefined {
  if (value === undefined) return undefined;
  if (!/^(0|[1-9][0-9]{0,18})$/.test(value)) throw new DomainError('INVALID_CURSOR');
  const result = BigInt(value);
  if (result > 9_223_372_036_854_775_807n) throw new DomainError('INVALID_CURSOR');
  return result;
}

export function createMessageServices(db: PrismaClient) {
  return {
    async listRooms() {
      return databaseCall(async () => {
        const rows = await db.room.findMany({ where: { id: { in: ['chung', 'web'] } }, orderBy: { id: 'asc' }, select: { id: true, name: true } });
        return rows.map(row => ({ id: row.id as RoomId, name: row.name }));
      });
    },
    async saveMessage(input: PreparedMessage): Promise<{ message: MessageDto; replayed: boolean }> {
      // Trusted service boundary: B must validate/sanitize/fingerprint before calling.
      return databaseCall(async () => {
        const existing = await db.message.findUnique({ where: { clientMessageId: input.clientMessageId }, include: { image: true } });
        if (existing) return replay(existing, input.requestHash);
        try {
          return await db.$transaction(async tx => {
            const room = await tx.$queryRaw<{ id: string }[]>`SELECT "id" FROM "Room" WHERE "id" = ${input.roomId} FOR UPDATE`;
            if (!room.length) throw new DomainError('ROOM_NOT_FOUND');
            const raced = await tx.message.findUnique({ where: { clientMessageId: input.clientMessageId }, include: { image: true } });
            if (raced) return replay(raced, input.requestHash);
            const [{ now }] = await tx.$queryRaw<{ now: Date }[]>`SELECT clock_timestamp() AS now` as [{ now: Date }];
            if (input.imageId) {
              const claim = await tx.image.updateMany({ where: { id: input.imageId, status: 'UNATTACHED', createdAt: { gt: new Date(now.getTime() - IMAGE_TTL_MS) } }, data: { status: 'ATTACHED', attachedAt: now } });
              if (claim.count !== 1) throw new DomainError('IMAGE_UNAVAILABLE');
            }
            const next = await tx.room.update({ where: { id: input.roomId }, data: { lastSeq: { increment: 1 } }, select: { lastSeq: true } });
            const row = await tx.message.create({ data: { id: randomUUID(), roomId: input.roomId, seq: next.lastSeq,
              clientMessageId: input.clientMessageId, displayName: input.displayName, format: input.content.format,
              version: input.content.version, body: input.content.body, requestHash: input.requestHash, imageId: input.imageId }, include: { image: true } });
            return { message: messageDto(row), replayed: false };
          }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted, maxWait: 10_000, timeout: 15_000 });
        } catch (error) {
          // Only the idempotency constraint can become a replay. Never turn an arbitrary DB failure into success.
          if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002' &&
              Array.isArray(error.meta?.target) && error.meta.target.length === 1 && error.meta.target[0] === 'clientMessageId') {
            const winner = await db.message.findUnique({ where: { clientMessageId: input.clientMessageId }, include: { image: true } });
            if (winner) return replay(winner, input.requestHash);
          }
          throw error;
        }
      });
    },
    async getHistory(input: HistoryInput): Promise<HistoryData> {
      const { roomId, mode } = input;
      const before = cursor(input.beforeSeq), after = cursor(input.afterSeq), through = cursor(input.throughSeq);
      if (!['recent', 'older', 'after'].includes(mode) ||
          Object.keys(input).some(key => !['roomId', 'mode', 'beforeSeq', 'afterSeq', 'throughSeq'].includes(key)) ||
          (mode === 'recent' && [before, after, through].some(v => v !== undefined)) ||
          (mode === 'older' && (before === undefined || after !== undefined || through !== undefined)) ||
          (mode === 'after' && (after === undefined || before !== undefined))) throw new DomainError('INVALID_QUERY');
      return databaseCall(() => db.$transaction(async tx => {
        const room = await tx.room.findUnique({ where: { id: roomId } });
        if (!room) throw new DomainError('ROOM_NOT_FOUND');
        if ((after !== undefined && after > room.lastSeq) || (through !== undefined && (through > room.lastSeq || through < after!))) throw new DomainError('INVALID_CURSOR');
        const high = mode === 'after' ? through ?? room.lastSeq : room.lastSeq;
        const rows = await tx.message.findMany({ where: { roomId, seq: { lte: high, ...(mode === 'after' ? { gt: after! } : before !== undefined ? { lt: before } : {}) } },
          include: { image: true }, orderBy: { seq: mode === 'after' ? 'asc' : 'desc' }, take: 51 });
        const hasMore = rows.length > 50;
        const page = rows.slice(0, 50);
        if (mode !== 'after') page.reverse();
        return { roomId, mode, items: page.map(messageDto), highWaterSeq: high.toString(), hasMore,
          nextCursor: hasMore ? (mode === 'after' ? page.at(-1)! : page[0]!).seq.toString() : null };
      }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead }));
    },
  };
}

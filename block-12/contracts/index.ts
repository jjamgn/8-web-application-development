import { DomainError } from './errors.js';
import type { ErrorDto } from './errors.js';

export * from './errors.js';

export const ROOMS = [
  { id: 'chung', name: 'Chung' },
  { id: 'web', name: 'Web' },
] as const;
export const LIMITS = {
  displayName: 50,
  contentBytes: 10 * 1024,
  frameBytes: 16 * 1024,
  historyPageSize: 50,
  uploadBytes: 6 * 1024 * 1024,
  imageBytes: 5 * 1024 * 1024,
  imagePixels: 40_000_000,
  imageEdge: 1920,
  imageQuality: 80,
  imageTtlMs: 24 * 60 * 60 * 1000,
  cleanupIntervalMs: 10 * 60 * 1000,
} as const;

export type RoomId = (typeof ROOMS)[number]['id'];
export type Seq = string;
export type Content = { format: 'html'; version: 1; body: string };
export type RoomDto = { id: RoomId; name: string };
export type ImageDto = {
  id: string; url: string; mimeType: 'image/webp'; width: number; height: number; bytes: number;
};
export type MessageDto = {
  connectionId?: string; // server-only, transient presentation metadata; not account identity
  id: string; roomId: RoomId; seq: Seq; clientMessageId: string; displayName: string;
  content: Content; image: ImageDto | null; createdAt: string;
};
export type HistoryQuery =
  | { mode: 'recent' }
  | { mode: 'older'; beforeSeq: Seq }
  | { mode: 'after'; afterSeq: Seq; throughSeq?: Seq };
export type HistoryData = {
  roomId: string; mode: HistoryQuery['mode']; items: MessageDto[];
  highWaterSeq: Seq; hasMore: boolean; nextCursor: Seq | null;
};
export type UploadData = { image: ImageDto; expiresAt: string };
export type RoomsData = { items: RoomDto[] };
export type HealthData = { status: 'ok' };
export type HttpResult<T> = { ok: true; data: T } | { ok: false; error: ErrorDto };

export type JoinPayload = { roomId: RoomId; displayName: string };
export type LeavePayload = { roomId: RoomId };
export type SendPayload = JoinPayload & { clientMessageId: string; content: Content; imageId: string | null };
export type JoinData = { room: RoomDto; displayName: string; connectionId: string };
export type SendData = { message: MessageDto; replayed: boolean };

const requestTypes = ['room:join', 'room:leave', 'message:send'] as const;
type ClientRequestType = (typeof requestTypes)[number];
export type ClientFrame = { v: 1; type: ClientRequestType; requestId: string; payload: unknown };
export type ServerFrame =
  | { v: 1; type: 'ack'; requestId: string; data: JoinData | LeavePayload | SendData }
  | { v: 1; type: 'error'; requestId: string | null; error: ErrorDto }
  | { v: 1; type: 'connection:ready'; data: { connectionId: string; protocolVersion: 1 } }
  | { v: 1; type: 'message:new'; data: { message: MessageDto } };

const MAX_SEQ = '9223372036854775807';
const visibleText = /[^\p{White_Space}\p{Default_Ignorable_Code_Point}\p{Cc}]/u;

export function isUuid(value: unknown): value is string {
  return typeof value === 'string' && value.length === 36 && /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(value);
}

export function isSeq(value: unknown): value is Seq {
  return typeof value === 'string' && value.length <= MAX_SEQ.length && /^(?:0|[1-9][0-9]*)$/.test(value)
    && value === value.trim() && (value.length < MAX_SEQ.length || value <= MAX_SEQ);
}

export function hasVisibleText(value: string): boolean {
  return visibleText.test(value);
}

export function normalizeDisplayName(value: unknown): string {
  if (typeof value !== 'string' || /[\p{Cc}\p{Cs}]/u.test(value)) throw new DomainError('INVALID_REQUEST');
  const name = value.normalize('NFC').trim();
  if ([...name].length > LIMITS.displayName || !hasVisibleText(name)) throw new DomainError('INVALID_REQUEST');
  return name;
}

export function readRoomId(value: unknown): RoomId {
  if (value !== 'chung' && value !== 'web') throw new DomainError('ROOM_NOT_FOUND');
  return value;
}

function exactObject(value: unknown, keys: readonly string[]): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)
    || Object.keys(value).length !== keys.length || !keys.every(key => Object.hasOwn(value, key))) {
    throw new DomainError('INVALID_REQUEST');
  }
  return value as Record<string, unknown>;
}

function isRequestType(value: unknown): value is ClientRequestType {
  return requestTypes.some(type => type === value);
}

export function readClientFrame(value: unknown): ClientFrame {
  const { v, type, requestId, payload } = exactObject(value, ['v', 'type', 'requestId', 'payload']);
  if (v !== 1 || !isRequestType(type) || !isUuid(requestId)) throw new DomainError('INVALID_REQUEST');
  return { v, type, requestId, payload };
}

export function readJoinPayload(value: unknown): JoinPayload {
  const { roomId, displayName } = exactObject(value, ['roomId', 'displayName']);
  return { roomId: readRoomId(roomId), displayName: normalizeDisplayName(displayName) };
}

export function readLeavePayload(value: unknown): LeavePayload {
  const { roomId } = exactObject(value, ['roomId']);
  return { roomId: readRoomId(roomId) };
}

export function readSendPayload(value: unknown): SendPayload {
  const { roomId, clientMessageId, displayName, content, imageId } = exactObject(value, [
    'roomId', 'clientMessageId', 'displayName', 'content', 'imageId',
  ]);
  if (!isUuid(clientMessageId) || (imageId !== null && !isUuid(imageId))) throw new DomainError('INVALID_REQUEST');
  const { format, version, body } = exactObject(content, ['format', 'version', 'body']);
  if (typeof format !== 'string' || typeof version !== 'number' || typeof body !== 'string' || /\p{Cs}/u.test(body)) {
    throw new DomainError('INVALID_REQUEST');
  }
  if (format !== 'html' || version !== 1) throw new DomainError('UNSUPPORTED_CONTENT_VERSION');
  return {
    roomId: readRoomId(roomId), displayName: normalizeDisplayName(displayName),
    clientMessageId: clientMessageId.toLowerCase(), content: { format, version, body },
    imageId,
  };
}

export function readHistoryQuery(query: Record<string, unknown>): HistoryQuery {
  const { beforeSeq, afterSeq, throughSeq } = query;
  if (Object.keys(query).some(key => key !== 'beforeSeq' && key !== 'afterSeq' && key !== 'throughSeq')) {
    throw new DomainError('INVALID_QUERY');
  }
  if (beforeSeq !== undefined) {
    if (afterSeq !== undefined || throughSeq !== undefined) throw new DomainError('INVALID_QUERY');
    if (!isSeq(beforeSeq)) throw new DomainError('INVALID_CURSOR');
    return { mode: 'older', beforeSeq };
  }
  if (afterSeq !== undefined) {
    if (!isSeq(afterSeq)) throw new DomainError('INVALID_CURSOR');
    if (throughSeq === undefined) return { mode: 'after', afterSeq };
    if (!isSeq(throughSeq) || BigInt(throughSeq) < BigInt(afterSeq)) throw new DomainError('INVALID_CURSOR');
    return { mode: 'after', afterSeq, throughSeq };
  }
  if (throughSeq !== undefined) throw new DomainError('INVALID_QUERY');
  return { mode: 'recent' };
}

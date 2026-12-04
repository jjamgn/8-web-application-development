// Frontend-only wire boundary, transcribed from BLOCK12_CONTRACT §6–8.
// B owns shared contracts/. Replace this import boundary when B supplies that module.
export type RoomId = 'chung' | 'web';
export type Seq = string;
export type Content = { format: 'html'; version: 1; body: string };
export type ImageDto = { id: string; url: string; mimeType: 'image/webp'; width: number; height: number; bytes: number };
export type MessageDto = {
  id: string; roomId: RoomId; seq: Seq; clientMessageId: string; displayName: string;
  content: Content; image: ImageDto | null; createdAt: string;
};
export type RoomDto = { id: RoomId; name: string };
export type HistoryData = {
  roomId: RoomId; mode: 'recent' | 'older' | 'after'; items: MessageDto[];
  highWaterSeq: Seq; hasMore: boolean; nextCursor: Seq | null;
};
export type SendPayload = {
  roomId: RoomId; clientMessageId: string; displayName: string;
  content: Content; imageId: string | null;
};
export class ApiError extends Error {
  constructor(public code: string, message: string, public retryable = false) { super(message); }
}
export const BODY_LIMIT = 10_240;
export const FRAME_LIMIT = 16_384;
export const bytes = (value: string) => new TextEncoder().encode(value).length;
export const isRoom = (value: string): value is RoomId => value === 'chung' || value === 'web';
export function normalizeName(value: string): string {
  const name = value.normalize('NFC').trim();
  if (!name.replace(/[\s\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff]/gu, '') ||
      [...name].length > 50 || /[\u0000-\u001f\u007f-\u009f]/u.test(name)) {
    throw new Error('Tên hiển thị cần từ 1–50 ký tự, không chứa ký tự điều khiển.');
  }
  return name;
}
export function plainText(html: string): string {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  doc.querySelectorAll('script,style,iframe,object').forEach(node => node.remove());
  return (doc.body.textContent || '').replace(/[\u00a0\u200b-\u200f\u2060\ufeff]/gu, ' ').trim();
}
export function isMessage(value: unknown): value is MessageDto {
  if (!value || typeof value !== 'object') return false;
  const m = value as MessageDto;
  return typeof m.id === 'string' && isRoom(m.roomId) && typeof m.seq === 'string' &&
    /^[1-9]\d*$/.test(m.seq) && typeof m.clientMessageId === 'string' &&
    typeof m.displayName === 'string' && typeof m.createdAt === 'string' &&
    !!m.content && typeof m.content.body === 'string' &&
    (m.image === null || (!!m.image && typeof m.image.id === 'string' && typeof m.image.url === 'string'));
}
export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(path, { ...init, credentials: 'same-origin', cache: 'no-store' });
  let envelope;
  try { envelope = await response.json(); } catch { throw new ApiError('INVALID_RESPONSE', 'Máy chủ chưa trả dữ liệu JSON hợp lệ.'); }
  if (!response.ok || envelope.ok !== true) {
    throw new ApiError(envelope.error?.code || 'HTTP_ERROR', envelope.error?.message || 'Không thể tải dữ liệu.', envelope.error?.retryable === true);
  }
  return envelope.data as T;
}

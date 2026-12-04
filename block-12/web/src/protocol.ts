import { LIMITS, normalizeDisplayName, hasVisibleText, isSeq } from '../../contracts/index';
import type { MessageDto, RoomId } from '../../contracts/index';
export type { RoomId, Seq, Content, ImageDto, MessageDto, RoomDto, HistoryData, SendPayload } from '../../contracts/index';

export class ApiError extends Error {
  constructor(public code: string, message: string, public retryable = false) { super(message); }
}
export const BODY_LIMIT = LIMITS.contentBytes;
export const FRAME_LIMIT = LIMITS.frameBytes;
export const bytes = (value: string) => new TextEncoder().encode(value).length;
export const isRoom = (value: string): value is RoomId => value === 'chung' || value === 'web';
export function normalizeName(value: string): string {
  try { return normalizeDisplayName(value); }
  catch { throw new Error('Tên hiển thị cần từ 1–50 ký tự, không chứa ký tự điều khiển.'); }
}
export function plainText(html: string): string {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  doc.querySelectorAll('script,style,iframe,object').forEach(node => node.remove());
  const text = (doc.body.textContent || '').trim();
  return hasVisibleText(text) ? text : '';
}
export function isMessage(value: unknown): value is MessageDto {
  if (!value || typeof value !== 'object') return false;
  const m = value as MessageDto;
  return typeof m.id === 'string' && isRoom(m.roomId) && isSeq(m.seq) && m.seq !== '0' &&
    typeof m.clientMessageId === 'string' &&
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

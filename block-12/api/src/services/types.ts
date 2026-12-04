import { LIMITS, type RoomId, type Content } from '../../../contracts/index.js';
export type { RoomId, Content, ImageDto, MessageDto, RoomDto, HistoryData } from '../../../contracts/index.js';
export type PreparedMessage = {
  roomId: RoomId; clientMessageId: string; displayName: string; content: Content;
  imageId: string | null; requestHash: string;
};
export type HistoryInput = {
  roomId: string; mode: 'recent' | 'older' | 'after';
  beforeSeq?: string; afterSeq?: string; throughSeq?: string;
};
export const IMAGE_TTL_MS = LIMITS.imageTtlMs;
export const FILE_BYTES = LIMITS.imageBytes;
export const REQUEST_BYTES = LIMITS.uploadBytes;
export const MAX_PIXELS = LIMITS.imagePixels;
export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const IMAGE_KEY = /^images\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.webp$/;

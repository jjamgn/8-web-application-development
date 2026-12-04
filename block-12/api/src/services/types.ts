// A-owned structural boundary until B publishes executable contracts (contract §12).
// B can re-export/replace these type-only definitions without changing wire shapes.
export type RoomId = 'chung' | 'web';
export type Content = { format: 'html'; version: 1; body: string };
export type ImageDto = {
  id: string; url: string; mimeType: 'image/webp'; width: number; height: number; bytes: number;
};
export type MessageDto = {
  id: string; roomId: RoomId; seq: string; clientMessageId: string; displayName: string;
  content: Content; image: ImageDto | null; createdAt: string;
};
export type RoomDto = { id: RoomId; name: string };
export type PreparedMessage = {
  roomId: RoomId; clientMessageId: string; displayName: string; content: Content;
  imageId: string | null; requestHash: string;
};
export type HistoryInput = {
  roomId: string; mode: 'recent' | 'older' | 'after';
  beforeSeq?: string; afterSeq?: string; throughSeq?: string;
};
export type HistoryData = {
  roomId: string; mode: HistoryInput['mode']; items: MessageDto[];
  highWaterSeq: string; hasMore: boolean; nextCursor: string | null;
};
export const IMAGE_TTL_MS = 24 * 60 * 60 * 1000;
export const FILE_BYTES = 5_242_880;
export const REQUEST_BYTES = 6_291_456;
export const MAX_PIXELS = 40_000_000;
export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const IMAGE_KEY = /^images\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.webp$/;

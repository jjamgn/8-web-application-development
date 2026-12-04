import type { ImageDto, MessageDto, RoomId, SendPayload } from './protocol';
export type Attempt = {
  connectionId?: string;
  payload: SendPayload; text: string; status: 'sending' | 'uncertain' | 'error'; error?: string;
};
export type DraftImage = { image: ImageDto; preview: string; expiresAt: string };
export type RoomState = {
  messages: Map<string, MessageDto>; cursor: bigint; initialized: boolean;
  older: string | null; loadingOlder: boolean; draft: string; image: DraftImage | null;
  uploading: boolean; uploadError: string; attempt: Attempt | null; acknowledged: Set<string>;
};
export function makeRoom(): RoomState {
  return { messages: new Map(), cursor: 0n, initialized: false, older: null, loadingOlder: false,
    draft: '', image: null, uploading: false, uploadError: '', attempt: null, acknowledged: new Set() };
}
export function merge(room: RoomState, messages: MessageDto[], roomId: RoomId): void {
  for (const message of messages) {
    if (message.roomId !== roomId) throw new Error('Lịch sử trả về sai phòng.');
    const previous = room.messages.get(message.id);
    if (previous) {
      const { connectionId: oldConnection, ...oldData } = previous;
      const { connectionId: newConnection, ...newData } = message;
      if (JSON.stringify(oldData) !== JSON.stringify(newData) || (oldConnection && newConnection && oldConnection !== newConnection)) throw new Error('Máy chủ thay đổi tin nhắn đã lưu.');
    }
    for (const existing of room.messages.values()) {
      if (existing.id !== message.id && (existing.seq === message.seq || existing.clientMessageId === message.clientMessageId)) {
        throw new Error('Máy chủ trả về ID hoặc thứ tự tin nhắn mâu thuẫn.');
      }
    }
    room.messages.set(message.id, { ...message, ...(message.connectionId || previous?.connectionId ? { connectionId: message.connectionId || previous?.connectionId } : {}) });
  }
}
export function ordered(room: RoomState): MessageDto[] {
  return [...room.messages.values()].sort((a, b) => BigInt(a.seq) < BigInt(b.seq) ? -1 : 1);
}
export function advance(room: RoomState): void {
  if (!room.initialized) return;
  const seqs = new Set([...room.messages.values()].map(message => message.seq));
  while (seqs.has(String(room.cursor + 1n))) room.cursor++;
}
export function hasGap(room: RoomState): boolean {
  return room.initialized && [...room.messages.values()].some(message => BigInt(message.seq) > room.cursor);
}

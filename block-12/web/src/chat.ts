import { ApiError, BODY_LIMIT, FRAME_LIMIT, api, bytes, isMessage, plainText } from './protocol';
import type { HistoryData, ImageDto, MessageDto, RoomDto, RoomId, SendPayload } from './protocol';
import { advance, hasGap, makeRoom, merge } from './state';
import { LIMITS, isSeq } from '../../contracts/index';

type Phase = 'connecting' | 'joining' | 'syncing' | 'connected' | 'offline' | 'error';
type Pending = { resolve: (value: any) => void; reject: (error: Error) => void; timer: ReturnType<typeof setTimeout> };
export class ChatClient {
  rooms = { chung: makeRoom(), web: makeRoom() };
  roomId: RoomId;
  phase: Phase = 'connecting';
  error = '';
  connectionId = '';
  roomList: RoomDto[] = [];
  private socket: WebSocket | null = null;
  private listeners = new Set<() => void>();
  private pending = new Map<string, Pending>();
  private stopped = false;
  private generation = 0;
  private reconnectAttempt = 0;
  private reconnectTimer?: ReturnType<typeof setTimeout>;
  private interval?: ReturnType<typeof setInterval>;
  private abort = new AbortController();
  private tasks = new Map<number, Promise<void>>();
  private readyTimer?: ReturnType<typeof setTimeout>;
  constructor(public name: string, room: RoomId) { this.roomId = room; }
  subscribe = (listener: () => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; };
  notify = () => this.listeners.forEach(listener => listener());
  start() {
    this.stopped = false;
    void api<{ items: RoomDto[] }>('/api/rooms', { signal: this.abort.signal }).then(data => {
      if (data.items.length !== 2 || !data.items.some(r => r.id === 'chung') || !data.items.some(r => r.id === 'web')) throw new Error('Danh sách phòng không khớp contract.');
      this.roomList = data.items; this.notify();
    }).catch(error => { if (!this.stopped) { this.error = error.message; this.notify(); } });
    this.connect();
    this.interval = setInterval(() => { if (document.visibilityState === 'visible') void this.synchronize(); }, 15_000);
    document.addEventListener('visibilitychange', this.onVisible);
  }
  private onVisible = () => { if (document.visibilityState === 'visible') void this.synchronize(); };
  stop() {
    this.stopped = true; this.generation++; this.abort.abort();
    clearTimeout(this.reconnectTimer); clearTimeout(this.readyTimer); clearInterval(this.interval);
    document.removeEventListener('visibilitychange', this.onVisible);
    this.rejectPending();
    this.socket?.close(1000, 'Rời ứng dụng');
    for (const room of Object.values(this.rooms)) if (room.image) URL.revokeObjectURL(room.image.preview);
  }
  private rejectPending() {
    for (const pending of this.pending.values()) { clearTimeout(pending.timer); pending.reject(new ApiError('UNCONFIRMED', 'Mất kết nối trước khi nhận xác nhận.', true)); }
    this.pending.clear();
  }
  private connect() {
    if (this.stopped) return;
    this.phase = 'connecting'; this.connectionId = ''; this.notify();
    const url = new URL('/ws', location.href); url.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
    const socket = new WebSocket(url);
    this.socket = socket;
    this.readyTimer = setTimeout(() => { if (!this.connectionId) socket.close(1000, 'Ready timeout'); }, 10_000);
    socket.onmessage = event => {
      if (socket !== this.socket || this.stopped) return;
      try {
        const frame = JSON.parse(event.data);
        if (frame.v !== 1) throw new Error('Phiên bản giao thức chưa được hỗ trợ.');
        if (frame.type === 'connection:ready') {
          clearTimeout(this.readyTimer); this.connectionId = frame.data.connectionId;
          this.reconnectAttempt = 0; void this.join();
        } else if (frame.type === 'ack' || frame.type === 'error') {
          const pending = this.pending.get(frame.requestId);
          if (pending) {
            clearTimeout(pending.timer); this.pending.delete(frame.requestId);
            if (frame.type === 'ack') pending.resolve(frame.data);
            else pending.reject(new ApiError(frame.error.code, frame.error.message, frame.error.retryable));
          } else if (frame.type === 'error' && !frame.requestId) {
            this.error = frame.error.message; this.notify();
          }
        } else if (frame.type === 'message:new') {
          const message = frame.data.message;
          if (!isMessage(message)) throw new Error('Tin nhắn máy chủ không hợp lệ.');
          if (message.roomId !== this.roomId) return;
          const room = this.rooms[this.roomId]; merge(room, [message], this.roomId); advance(room); this.notify();
          if (hasGap(room) && this.phase === 'connected') void this.synchronize();
        }
      } catch (error) { this.error = (error as Error).message; this.phase = 'error'; this.notify(); }
    };
    socket.onerror = () => { this.error = 'Chưa kết nối được máy chủ chat. Đang thử kết nối lại.'; this.notify(); };
    socket.onclose = () => {
      if (socket !== this.socket || this.stopped) return;
      clearTimeout(this.readyTimer); this.connectionId = ''; this.phase = 'offline';
      this.abort.abort(); this.abort = new AbortController(); this.generation++;
      this.rejectPending(); this.notify();
      const delay = Math.min(15_000, 1000 * 2 ** this.reconnectAttempt++) * (0.8 + Math.random() * 0.4);
      this.reconnectTimer = setTimeout(() => this.connect(), delay);
    };
  }
  private request<T>(type: string, payload: unknown): Promise<T> {
    if (this.socket?.readyState !== WebSocket.OPEN) return Promise.reject(new ApiError('UNCONFIRMED', 'Kết nối chưa sẵn sàng.', true));
    const requestId = crypto.randomUUID();
    const encoded = JSON.stringify({ v: 1, type, requestId, payload });
    if (bytes(encoded) > FRAME_LIMIT) return Promise.reject(new ApiError('CONTENT_TOO_LARGE', 'Tin nhắn vượt giới hạn frame 16 KiB.'));
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { this.pending.delete(requestId); reject(new ApiError('UNCONFIRMED', 'Chưa nhận xác nhận từ máy chủ. Tin có thể đã được lưu.', true)); }, 10_000);
      this.pending.set(requestId, { resolve, reject, timer });
      try { this.socket!.send(encoded); } catch { clearTimeout(timer); this.pending.delete(requestId); reject(new ApiError('UNCONFIRMED', 'Không xác định được kết quả gửi.', true)); }
    });
  }
  selectRoom(roomId: RoomId, pushHistory = true) {
    if (roomId === this.roomId) return;
    this.abort.abort(); this.abort = new AbortController(); this.generation++;
    this.roomId = roomId; this.error = '';
    if (pushHistory) history.pushState(null, '', `/rooms/${roomId}`);
    if (this.connectionId) void this.join(); else this.notify();
  }
  async join() {
    if (!this.connectionId || this.stopped) return;
    const generation = ++this.generation; const roomId = this.roomId;
    this.abort.abort(); this.abort = new AbortController();
    this.phase = 'joining'; this.error = ''; this.notify();
    try {
      const joined = await this.request<{ room: RoomDto }>('room:join', { roomId, displayName: this.name });
      if (generation !== this.generation || this.stopped) return;
      if (joined.room.id !== roomId) throw new Error('Máy chủ xác nhận sai phòng.');
      this.phase = 'syncing'; this.notify();
      await this.synchronize(generation);
    } catch (error) { if (generation === this.generation && !this.stopped) { this.phase = 'error'; this.error = (error as Error).message; this.notify(); } }
  }
  synchronize(generation = this.generation): Promise<void> {
    if (this.stopped || !this.connectionId || !['syncing', 'connected', 'error'].includes(this.phase)) return Promise.resolve();
    const existing = this.tasks.get(generation); if (existing) return existing;
    const task = this.sync(generation).finally(() => this.tasks.delete(generation));
    this.tasks.set(generation, task); return task;
  }
  private async sync(generation: number) {
    const roomId = this.roomId; const room = this.rooms[roomId]; const signal = this.abort.signal;
    const current = () => generation === this.generation && !this.stopped && !signal.aborted;
    const get = async (query = '') => {
      const data = await api<HistoryData>(`/api/rooms/${roomId}/messages${query}`, { signal });
      if (data.roomId !== roomId || !isSeq(data.highWaterSeq) || !data.items.every(isMessage)) throw new Error('Lịch sử máy chủ không hợp lệ.');
      return data;
    };
    try {
      if (!room.initialized) {
        const recent = await get(); if (!current()) return;
        merge(room, recent.items, roomId); room.cursor = BigInt(recent.highWaterSeq);
        room.initialized = true; room.older = recent.hasMore ? recent.nextCursor : null; advance(room); this.notify();
      }
      let after = room.cursor; let through: string | undefined;
      for (;;) {
        const data = await get(`?afterSeq=${after}${through === undefined ? '' : `&throughSeq=${through}`}`);
        if (!current()) return;
        through ??= data.highWaterSeq;
        if (through !== data.highWaterSeq || BigInt(through) < after) throw new Error('Cursor đồng bộ không nhất quán.');
        let expected = after + 1n;
        for (const m of data.items) {
          if (BigInt(m.seq) !== expected || BigInt(m.seq) > BigInt(through)) throw new Error('Lịch sử đang thiếu khoảng tin nhắn.');
          expected++;
        }
        merge(room, data.items, roomId);
        after = expected - 1n;
        // Never promote to highWater until every sequence up to it has arrived.
        if (!data.hasMore && after !== BigInt(through)) throw new Error('Máy chủ chưa trả đủ phần lịch sử bị bỏ lỡ.');
        room.cursor = after; advance(room); this.notify();
        if (data.hasMore) {
          if (!data.items.length || data.nextCursor !== String(after)) throw new Error('Phân trang không tiến lên.');
          continue;
        }
        // Events beyond the fixed watermark may still expose a gap.
        if (hasGap(room)) { after = room.cursor; through = undefined; continue; }
        break;
      }
      if (current()) { this.phase = 'connected'; this.error = ''; this.notify(); }
    } catch (error) {
      if (current()) {
        this.phase = 'error'; this.error = (error as Error).message;
        if (error instanceof ApiError && error.code === 'INVALID_CURSOR') { room.initialized = false; room.messages.clear(); room.cursor = 0n; }
        this.notify();
      }
    }
  }
  async loadOlder() {
    const roomId = this.roomId; const room = this.rooms[roomId]; const generation = this.generation;
    if (!room.older || room.loadingOlder) return;
    room.loadingOlder = true; this.notify();
    try {
      const data = await api<HistoryData>(`/api/rooms/${roomId}/messages?beforeSeq=${room.older}`, { signal: this.abort.signal });
      if (generation !== this.generation) return;
      if (!data.items.every(isMessage)) throw new Error('Lịch sử máy chủ không hợp lệ.');
      merge(room, data.items, roomId); room.older = data.hasMore ? data.nextCursor : null;
    } catch (error) { if (generation === this.generation) this.error = (error as Error).message; }
    finally { room.loadingOlder = false; this.notify(); }
  }
  setDraft(roomId: RoomId, html: string) { this.rooms[roomId].draft = html; this.notify(); }
  removeImage(roomId: RoomId) {
    const room = this.rooms[roomId]; if (room.image) URL.revokeObjectURL(room.image.preview);
    room.image = null; room.uploadError = ''; this.notify();
  }
  async upload(roomId: RoomId, file: File) {
    const room = this.rooms[roomId]; if (room.uploading || room.attempt) return;
    room.uploadError = '';
    if (!['image/jpeg', 'image/png'].includes(file.type) || file.size > LIMITS.imageBytes) {
      room.uploadError = 'Chọn một ảnh JPEG/PNG không quá 5 MiB.'; this.notify(); return;
    }
    room.uploading = true; this.notify();
    const body = new FormData(); body.append('image', file);
    try {
      const data = await api<{ image: ImageDto; expiresAt: string }>('/api/images', { method: 'POST', body });
      if (this.stopped) return;
      this.removeImage(roomId);
      room.image = { image: data.image, expiresAt: data.expiresAt, preview: URL.createObjectURL(file) };
    } catch (error) { if (!this.stopped) room.uploadError = (error as Error).message; }
    finally { room.uploading = false; if (!this.stopped) this.notify(); }
  }
  async send(roomId: RoomId, retry = false) {
    const room = this.rooms[roomId];
    if (roomId !== this.roomId || this.phase !== 'connected' || room.uploading || room.attempt?.status === 'sending') return;
    if (!retry && room.attempt) return;
    if (retry && room.attempt?.status !== 'uncertain') return;
    if (!retry) {
      const text = plainText(room.draft);
      if ((!text && !room.image) || bytes(room.draft) > BODY_LIMIT) {
        this.error = !text && !room.image ? 'Nhập nội dung hoặc đính kèm một ảnh.' : 'Nội dung vượt giới hạn 10 KiB.'; this.notify(); return;
      }
      if (room.image && Date.parse(room.image.expiresAt) <= Date.now()) {
        room.uploadError = 'Ảnh đã hết hạn. Hãy chọn ảnh để tải lại.'; this.notify(); return;
      }
      const payload: SendPayload = { roomId, clientMessageId: crypto.randomUUID(), displayName: this.name,
        content: { format: 'html', version: 1, body: room.draft }, imageId: room.image?.image.id ?? null };
      room.attempt = { payload, text, status: 'sending', connectionId: this.connectionId };
    }
    const attempt = room.attempt!; attempt.status = 'sending'; attempt.error = undefined; this.error = ''; this.notify();
    try {
      const ack = await this.request<{ message: MessageDto; replayed: boolean }>('message:send', attempt.payload);
      if (this.stopped) return;
      if (!isMessage(ack.message) || ack.message.clientMessageId !== attempt.payload.clientMessageId || ack.message.roomId !== roomId) throw new Error('Xác nhận gửi không khớp tin nhắn.');
      merge(room, [ack.message], roomId); advance(room);
      room.acknowledged.add(ack.message.clientMessageId); room.attempt = null; room.draft = ''; this.removeImage(roomId);
      if (roomId === this.roomId && hasGap(room)) void this.synchronize();
    } catch (error) {
      attempt.status = error instanceof ApiError && error.code === 'UNCONFIRMED' ? 'uncertain' : 'error';
      attempt.error = (error as Error).message;
    } finally { if (!this.stopped) this.notify(); }
  }
  editFailed(roomId: RoomId) { if (this.rooms[roomId].attempt?.status === 'error') { this.rooms[roomId].attempt = null; this.notify(); } }
  discard(roomId: RoomId) {
    if (this.rooms[roomId].attempt?.status === 'sending') return;
    this.rooms[roomId].attempt = null; this.notify();
  }
}

// Controlled browser fixtures ONLY. No import from application source at runtime.
import { randomUUID } from 'node:crypto';
import type { Page, WebSocketRoute } from '@playwright/test';
import type { MessageDto, RoomId } from '../src/protocol';
export class MockChat {
  data: Record<RoomId, MessageDto[]> = { chung: [], web: [] };
  sockets = new Map<WebSocketRoute, RoomId | null>();
  frames: any[] = []; queries: string[] = []; dropAck = false; failUpload = false;
  failSend = false;
  add(roomId: RoomId, text: string, emit = true) {
    const message: MessageDto = { id: randomUUID(), clientMessageId: randomUUID(), roomId, seq: String(this.data[roomId].length + 1), displayName: 'Bình', content: { format: 'html', version: 1, body: `<p>${text}</p>` }, image: null, createdAt: new Date().toISOString() };
    this.data[roomId].push(message);
    if (emit) this.broadcast(message);
    return message;
  }
  broadcast(message: MessageDto) { for (const [ws, room] of this.sockets) if (room === message.roomId) ws.send(JSON.stringify({ v: 1, type: 'message:new', data: { message } })); }
  disconnect() { for (const ws of this.sockets.keys()) ws.close({ code: 1012, reason: 'Test reconnect' }); this.sockets.clear(); }
  async install(page: Page) {
    await page.route('**/api/**', async route => {
      const url = new URL(route.request().url()); const json = (data: unknown) => route.fulfill({ json: { ok: true, data } });
      if (url.pathname === '/api/rooms') return json({ items: [{ id: 'chung', name: 'Chung' }, { id: 'web', name: 'Web' }] });
      if (url.pathname === '/api/images') return this.failUpload ? route.fulfill({ status: 503, json: { ok: false, error: { code: 'STORAGE_UNAVAILABLE', message: 'Kho ảnh tạm thời không sẵn sàng.', retryable: true } } }) : json({ image: { id: randomUUID(), url: `/media/images/${randomUUID()}.webp`, mimeType: 'image/webp', width: 1, height: 1, bytes: 40 }, expiresAt: new Date(Date.now()+86_400_000).toISOString() });
      const roomId = url.pathname.split('/')[3] as RoomId;
      if (!this.data[roomId]) return route.fulfill({ status: 404, json: { ok: false, error: { message: 'Not found' } } });
      this.queries.push(url.search); const rows = this.data[roomId]; const high = url.searchParams.get('throughSeq') || String(rows.length);
      const before = url.searchParams.get('beforeSeq'); const after = url.searchParams.get('afterSeq');
      const eligible = rows.filter(m => before ? BigInt(m.seq) < BigInt(before) : after !== null ? BigInt(m.seq) > BigInt(after) && BigInt(m.seq) <= BigInt(high) : true);
      const items = after !== null ? eligible.slice(0,50) : eligible.slice(-50);
      const hasMore = eligible.length > 50;
      return json({ roomId, mode: after !== null ? 'after' : before ? 'older' : 'recent', items, highWaterSeq: high, hasMore, nextCursor: hasMore ? (after !== null ? items.at(-1)!.seq : items[0].seq) : null });
    });
    await page.routeWebSocket('**/ws', ws => {
      this.sockets.set(ws, null);
      ws.onClose(() => { this.sockets.delete(ws); });
      ws.onMessage(raw => {
        const frame = JSON.parse(String(raw)); this.frames.push(frame);
        const ack = (data: unknown) => ws.send(JSON.stringify({ v: 1, type: 'ack', requestId: frame.requestId, data }));
        if (frame.type === 'room:join') { this.sockets.set(ws, frame.payload.roomId); ack({ room: { id: frame.payload.roomId, name: frame.payload.roomId === 'chung' ? 'Chung' : 'Web' }, displayName: frame.payload.displayName }); }
        if (frame.type === 'message:send') {
          if (this.failSend) return ws.send(JSON.stringify({ v: 1, type: 'error', requestId: frame.requestId, error: { code: 'DATABASE_UNAVAILABLE', message: 'Không thể lưu tin.', retryable: true } }));
          const p = frame.payload; let message = this.data[p.roomId as RoomId].find(m => m.clientMessageId === p.clientMessageId); const replayed = !!message;
          if (!message) { message = this.add(p.roomId, '', false); Object.assign(message, { clientMessageId: p.clientMessageId, displayName: p.displayName, content: p.content }); }
          if (!this.dropAck) ack({ message, replayed });
          if (!replayed) this.broadcast(message);
        }
      });
      setTimeout(() => ws.send(JSON.stringify({ v: 1, type: 'connection:ready', data: { connectionId: randomUUID(), protocolVersion: 1 } })), 30);
    });
  }
}

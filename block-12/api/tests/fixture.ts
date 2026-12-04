import { randomUUID } from 'node:crypto';
import { EventEmitter, once } from 'node:events';
import type { AddressInfo } from 'node:net';
import type { TestContext } from 'node:test';
import WebSocket from 'ws';
import type { ClientOptions } from 'ws';
import { DomainError, LIMITS, ROOMS } from '../../contracts/index.js';
import type { RoomId, SendPayload, ServerFrame } from '../../contracts/index.js';
import type { AppOptions } from '../src/app.js';
import type { RealtimeTiming } from '../src/realtime/index.js';
import type { RoleAServices } from '../src/role-a.js';
import { createChatServer } from '../src/server.js';

export const origin = 'http://localhost:5174';

export function memoryServices(overrides: Partial<RoleAServices> = {}): RoleAServices {
  const saved = new Map<string, Awaited<ReturnType<RoleAServices['saveMessage']>>['message'] & { hash: string }>();
  const seq = { chung: 0n, web: 0n };
  return {
    listRooms: async () => [...ROOMS].reverse(),
    async getHistory(query) {
      const highWater = query.mode === 'after' && query.throughSeq ? BigInt(query.throughSeq) : seq[query.roomId as RoomId];
      if (query.mode === 'after' && (BigInt(query.afterSeq) > highWater || highWater > seq[query.roomId as RoomId])) {
        throw new DomainError('INVALID_CURSOR');
      }
      const matching = [...saved.values()].filter(message => {
        if (message.roomId !== query.roomId) return false;
        const number = BigInt(message.seq);
        if (query.mode === 'after') return number > BigInt(query.afterSeq) && number <= highWater;
        return query.mode !== 'older' || number < BigInt(query.beforeSeq);
      });
      const size = LIMITS.historyPageSize;
      const selected = query.mode === 'after' ? matching.slice(0, size) : matching.slice(-size);
      const items = selected.map(({ hash: _hash, ...message }) => message);
      const hasMore = matching.length > size;
      const edge = query.mode === 'after' ? items.at(-1) : items[0];
      return { roomId: query.roomId, mode: query.mode, items, highWaterSeq: String(highWater), hasMore, nextCursor: hasMore && edge ? edge.seq : null };
    },
    async saveMessage(input) {
      const existing = saved.get(input.clientMessageId);
      if (existing) {
        const { hash, ...message } = existing;
        if (hash !== input.requestHash) throw new DomainError('MESSAGE_ID_CONFLICT');
        return { message, replayed: true };
      }
      const message = {
        id: randomUUID(), roomId: input.roomId, seq: String(++seq[input.roomId]), clientMessageId: input.clientMessageId,
        displayName: input.displayName, content: input.content, image: null, createdAt: new Date().toISOString(),
      };
      saved.set(input.clientMessageId, { ...message, hash: input.requestHash });
      return { message, replayed: false };
    },
    createImageUploadHandler: () => (_req, _res, next) => next(new DomainError('INVALID_MULTIPART')),
    createImageMediaHandler: () => (_req, _res, next) => next(new DomainError('IMAGE_NOT_FOUND')),
    ...overrides,
  };
}

export function messagePayload(overrides: Partial<SendPayload> = {}): SendPayload {
  return {
    roomId: 'chung', displayName: 'An', clientMessageId: randomUUID(),
    content: { format: 'html', version: 1, body: '<p>Xin chào</p>' }, imageId: null,
    ...overrides,
  };
}

export function requestFrame<Payload>(type: string, payload: Payload, requestId = randomUUID()) {
  return { v: 1, type, requestId, payload };
}

export class Wire {
  readonly socket: WebSocket;
  readonly frames: ServerFrame[] = [];
  #events = new EventEmitter();

  constructor(address: string, options?: ClientOptions) {
    this.socket = new WebSocket(address, { origin, ...options });
    this.socket.on('error', () => {});
    this.socket.on('message', data => {
      this.frames.push(JSON.parse(data.toString()) as ServerFrame);
      this.#events.emit('frame');
    });
  }

  async waitFor<Frame extends ServerFrame>(predicate: (frame: ServerFrame) => frame is Frame, since = 0): Promise<Frame> {
    const signal = AbortSignal.timeout(5000);
    while (true) {
      const existing = this.frames.slice(since).find(predicate);
      if (existing) return existing;
      await once(this.#events, 'frame', { signal });
    }
  }

  async request(type: string, payload: unknown) {
    const frame = requestFrame(type, payload);
    this.socket.send(JSON.stringify(frame));
    return this.waitFor((reply): reply is Extract<ServerFrame, { type: 'ack' | 'error' }> =>
      (reply.type === 'ack' || reply.type === 'error') && reply.requestId === frame.requestId);
  }

  join(roomId: RoomId = 'chung', displayName = 'An') {
    return this.request('room:join', { roomId, displayName });
  }

  events() {
    return this.frames.filter(frame => frame.type === 'message:new');
  }

  async close(): Promise<number> {
    const closed = once(this.socket, 'close', { signal: AbortSignal.timeout(5000) });
    this.socket.close();
    const [code] = await closed;
    return code as number;
  }
}

export async function startFixture(t: TestContext, services = memoryServices(), options?: Partial<AppOptions> & { timing?: RealtimeTiming }) {
  const chat = createChatServer(services, { appOrigin: origin, ...options });
  const clients: Wire[] = [];
  t.after(async () => {
    for (const wire of clients) wire.socket.terminate();
    await chat.close();
  });
  const listening = once(chat.server, 'listening');
  chat.server.listen(0, '127.0.0.1');
  await listening;
  const address = `127.0.0.1:${(chat.server.address() as AddressInfo).port}`;
  const ws = `ws://${address}/ws`;
  return {
    chat, ws, http: `http://${address}`,
    async connect(clientOptions?: ClientOptions) {
      const wire = new Wire(ws, clientOptions);
      clients.push(wire);
      await wire.waitFor(frame => frame.type === 'connection:ready');
      return wire;
    },
  };
}

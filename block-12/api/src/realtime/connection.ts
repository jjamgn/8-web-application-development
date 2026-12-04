import { randomUUID } from 'node:crypto';
import WebSocket from 'ws';
import type { RawData } from 'ws';
import { DomainError, isUuid, readClientFrame, readJoinPayload, readLeavePayload, ROOMS } from '../../../contracts/index.js';
import type { ClientFrame, JoinPayload, RoomId, ServerFrame, MessageDto } from '../../../contracts/index.js';
import type { Activity } from '../activity.js';
import { prepareMessage } from '../content/prepare-message.js';
import { asDomainError } from '../errors.js';
import { RateLimit } from '../rate-limit.js';
import type { RoleAServices } from '../role-a.js';

const QUEUE_LIMIT = 20;
const BUFFER_LIMIT = 1024 * 1024;
const MINUTE_MS = 60_000;

type ConnectionOptions = {
  decorateMessage?: (message: MessageDto, connectionId: string, replayed: boolean) => MessageDto;
  activity: Activity;
  joinTimeoutMs: number;
  saveMessage: RoleAServices['saveMessage'];
  move: (connection: Connection, from: RoomId | undefined, to?: RoomId) => void;
  disconnect: (connection: Connection) => void;
  broadcast: (roomId: RoomId, message: Extract<ServerFrame, { type: 'message:new' }>) => void;
};

export class Connection {
  readonly id = randomUUID();
  #membership?: JoinPayload;
  #closed = false;
  #alive = true;
  #processing = false;
  #pending: ClientFrame[] = [];
  #joinDeadline: NodeJS.Timeout;
  #sendLimit = new RateLimit(60, MINUTE_MS);
  #membershipLimit = new RateLimit(20, MINUTE_MS);

  constructor(private readonly socket: WebSocket, private readonly options: ConnectionOptions) {
    this.#joinDeadline = setTimeout(() => this.close(1008, 'Join timeout'), options.joinTimeoutMs);
    this.#joinDeadline.unref();
    socket.on('message', (data, isBinary) => this.#receive(data, isBinary));
    socket.on('pong', () => { this.#alive = true; });
    socket.once('close', () => this.#detach());
    socket.on('error', () => {
      // ws already started a protocol close for errors such as an oversized frame.
      if (socket.readyState === WebSocket.CLOSING) this.#detach();
      else this.#terminate();
    });
  }

  ready(): void {
    this.send({ v: 1, type: 'connection:ready', data: { connectionId: this.id, protocolVersion: 1 } });
  }

  ping(): void {
    if (this.#closed) return;
    if (!this.#alive) { this.#terminate(); return; }
    this.#alive = false;
    this.socket.ping(undefined, false, error => { if (error) this.#terminate(); });
  }

  close(code: number, reason: string): void {
    this.#detach();
    this.socket.close(code, reason);
  }

  send(frame: ServerFrame): void {
    if (this.#closed || this.socket.readyState !== WebSocket.OPEN) return;
    const text = JSON.stringify(frame);
    if (this.socket.bufferedAmount + Buffer.byteLength(text) > BUFFER_LIMIT) {
      this.close(1013, 'Slow connection');
      return;
    }
    try {
      this.socket.send(text, error => { if (error) this.#sendFailed(); });
    } catch {
      this.#sendFailed();
    }
  }

  #sendFailed(): void {
    this.close(1011, 'Send failed');
  }

  #terminate(): void {
    this.#detach();
    this.socket.terminate();
  }

  #detach(): void {
    if (this.#closed) return;
    this.#closed = true;
    clearTimeout(this.#joinDeadline);
    this.#pending.length = 0;
    this.#setMembership(undefined);
    this.options.disconnect(this);
  }

  #setMembership(membership: JoinPayload | undefined): void {
    const previousRoom = this.#membership?.roomId;
    this.#membership = membership;
    if (previousRoom !== membership?.roomId) this.options.move(this, previousRoom, membership?.roomId);
  }

  #receive(data: RawData, isBinary: boolean): void {
    if (this.#closed) return;
    if (isBinary) { this.close(1003, 'Text frames only'); return; }

    let frame: ClientFrame;
    let requestId: string | null = null;
    try {
      const bytes = Buffer.isBuffer(data) ? data : Array.isArray(data) ? Buffer.concat(data) : Buffer.from(data);
      const input: unknown = JSON.parse(bytes.toString('utf8'));
      if (typeof input === 'object' && input && 'requestId' in input && isUuid(input.requestId)) requestId = input.requestId;
      frame = readClientFrame(input);
    } catch {
      this.#error(requestId, new DomainError('INVALID_REQUEST'));
      this.close(1007, 'Invalid JSON or envelope');
      return;
    }

    if (this.#pending.length >= QUEUE_LIMIT) {
      this.#error(frame.requestId, new DomainError('RATE_LIMITED'));
      this.close(1013, 'Request queue full');
      return;
    }
    this.#pending.push(frame);
    if (!this.#processing) void this.#drain();
  }

  async #drain(): Promise<void> {
    this.#processing = true;
    try {
      while (!this.#closed) {
        const frame = this.#pending.shift();
        if (!frame) break;
        try {
          await this.options.activity.run(() => this.#closed ? undefined : this.#dispatch(frame));
        } catch (error) {
          this.#error(frame.requestId, asDomainError(error));
        }
      }
    } finally {
      this.#processing = false;
    }
  }

  async #dispatch(frame: ClientFrame): Promise<void> {
    const { type, requestId, payload } = frame;
    const isSend = type === 'message:send';
    const limit = isSend ? this.#sendLimit : this.#membershipLimit;
    if (limit.retryAfter(this.id) !== undefined) throw new DomainError('RATE_LIMITED');

    if (type === 'room:join') {
      const membership = readJoinPayload(payload);
      const room = membership.roomId === 'chung' ? ROOMS[0] : ROOMS[1];
      this.#setMembership(membership);
      clearTimeout(this.#joinDeadline);
      this.send({ v: 1, type: 'ack', requestId, data: { room, displayName: membership.displayName, connectionId: this.id } });
      return;
    }
    if (type === 'room:leave') {
      const { roomId } = readLeavePayload(payload);
      if (this.#membership && this.#membership.roomId !== roomId) throw new DomainError('ROOM_MISMATCH');
      this.#setMembership(undefined);
      this.send({ v: 1, type: 'ack', requestId, data: { roomId } });
      return;
    }

    const membership = this.#membership;
    if (!membership) throw new DomainError('NOT_JOINED');
    const prepared = prepareMessage(payload, membership);
    const result = await this.options.saveMessage(prepared);
    const saved = { ...result, message: this.options.decorateMessage?.(result.message, this.id, result.replayed) ?? result.message };
    if (saved.message.roomId !== membership.roomId) throw new DomainError('INTERNAL_ERROR');
    try {
      this.send({ v: 1, type: 'ack', requestId, data: saved });
    } finally {
      if (!saved.replayed) this.options.broadcast(membership.roomId, { v: 1, type: 'message:new', data: { message: saved.message } });
    }
  }

  #error(requestId: string | null, error: DomainError): void {
    this.send({ v: 1, type: 'error', requestId, error: error.toDto() });
  }
}

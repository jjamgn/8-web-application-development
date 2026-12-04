import type { Server } from 'node:http';
import type { Duplex } from 'node:stream';
import { WebSocketServer } from 'ws';
import { LIMITS } from '../../../contracts/index.js';
import type { RoomId, ServerFrame, MessageDto } from '../../../contracts/index.js';
import type { Activity } from '../activity.js';
import type { RoleAServices } from '../role-a.js';
import { Connection } from './connection.js';

const CONNECTION_LIMIT = 200;
type MessageEvent = Extract<ServerFrame, { type: 'message:new' }>;
export type RealtimeTiming = { heartbeatMs?: number; joinTimeoutMs?: number };

function reject(socket: Duplex, statusLine: string): void {
  socket.end(`HTTP/1.1 ${statusLine}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
}

export function attachRealtime(server: Server, options: {
  decorateMessage?: (message: MessageDto, connectionId: string, replayed: boolean) => MessageDto;
  appOrigin: string; saveMessage: RoleAServices['saveMessage']; activity: Activity; timing?: RealtimeTiming;
}) {
  const wss = new WebSocketServer({ noServer: true, maxPayload: LIMITS.frameBytes, perMessageDeflate: false });
  const members: Record<RoomId, Set<Connection>> = { chung: new Set(), web: new Set() };
  const connections = new Set<Connection>();
  let closing: Promise<void> | undefined;

  function move(connection: Connection, from: RoomId | undefined, to?: RoomId): void {
    if (from) members[from].delete(connection);
    if (to) members[to].add(connection);
  }

  function broadcast(roomId: RoomId, event: MessageEvent): void {
    const room = members[roomId];
    try {
      for (const connection of room) connection.send(event);
    } catch {
      // Commit already happened. Any uncertain recipients must reconnect and synchronize.
      for (const connection of room) connection.close(1011, 'Room dispatch failed');
    }
  }

  wss.on('connection', socket => {
    const connection = new Connection(socket, {
      activity: options.activity, joinTimeoutMs: options.timing?.joinTimeoutMs ?? 10_000,
      saveMessage: options.saveMessage, move, disconnect: peer => connections.delete(peer), broadcast,
      decorateMessage: options.decorateMessage,
    });
    connections.add(connection);
    connection.ready();
  });

  server.on('upgrade', (request, socket, head) => {
    socket.on('error', () => socket.destroy());
    if (request.url !== '/ws') { reject(socket, '404 Not Found'); return; }
    if (request.headers.origin !== options.appOrigin) { reject(socket, '403 Forbidden'); return; }
    if (closing || wss.clients.size >= CONNECTION_LIMIT) { reject(socket, '503 Service Unavailable'); return; }
    wss.handleUpgrade(request, socket, head, upgraded => wss.emit('connection', upgraded));
  });

  const heartbeat = setInterval(() => {
    for (const connection of connections) connection.ping();
  }, options.timing?.heartbeatMs ?? 30_000);
  heartbeat.unref();

  return {
    close(): Promise<void> {
      if (closing) return closing;
      clearInterval(heartbeat);
      closing = new Promise(resolve => wss.close(() => resolve()));
      for (const connection of connections) connection.close(1012, 'Service restart');
      return closing;
    },
    terminate(): void {
      for (const socket of wss.clients) socket.terminate();
    },
  };
}

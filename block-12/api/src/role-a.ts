import type { RequestHandler } from 'express';
import type { HistoryData, HistoryQuery, RoomDto, SendData, SendPayload } from '../../contracts/index.js';
import type { RuntimeConfig } from './config/env.js';

export type PreparedMessage = SendPayload & { requestHash: string };
export type HistoryInput = HistoryQuery & { roomId: string };

export interface RoleAServices {
  listRooms(): Promise<RoomDto[]>;
  getHistory(input: HistoryInput): Promise<HistoryData>;
  saveMessage(input: PreparedMessage): Promise<SendData>;
  createImageUploadHandler(): RequestHandler;
  createImageMediaHandler(): RequestHandler<{ imageId: string }>;
}

// The process owns scheduling and shutdown. The data layer owns claims, storage and cleanup.
export interface RoleARuntime extends RoleAServices {
  cleanupImages(input: { dryRun: boolean }): Promise<unknown>;
  disconnect(): Promise<void>;
}

export type CreateRoleARuntime = (config: RuntimeConfig) => Promise<RoleARuntime> | RoleARuntime;

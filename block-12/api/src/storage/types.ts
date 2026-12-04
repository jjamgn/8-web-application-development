export type StoredObject = { stream: AsyncIterable<Uint8Array>; bytes?: number; mimeType?: string; close(): void };
export type ObjectEntry = { key: string; lastModified: Date };
export interface ObjectStorage {
  put(key: string, file: string, bytes: number, sha256: string, signal?: AbortSignal): Promise<void>;
  get(key: string, signal?: AbortSignal): Promise<StoredObject>;
  delete(key: string): Promise<void>;
  list(): AsyncIterable<ObjectEntry>;
  check(): Promise<void>;
  close(): void;
}

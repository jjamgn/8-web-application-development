import { once } from 'node:events';
import { access } from 'node:fs/promises';
import { createServer } from 'node:http';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import dotenv from 'dotenv';
import { DomainError, LIMITS } from '../../contracts/index.js';
import type { MessageDto } from '../../contracts/index.js';
import { Activity } from './activity.js';
import { createApp } from './app.js';
import type { AppOptions } from './app.js';
import { readConfig } from './config/env.js';
import type { RuntimeConfig } from './config/env.js';
import { attachRealtime } from './realtime/index.js';
import type { RealtimeTiming } from './realtime/index.js';
import type { CreateRoleARuntime, RoleAServices } from './role-a.js';
import { UploadGate } from './routes/upload-gate.js';

const SHUTDOWN_TIMEOUT_MS = 10_000;

function finishWithin(task: Promise<unknown>, milliseconds: number): Promise<boolean> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => resolve(false), milliseconds);
    void task.then(() => { clearTimeout(timer); resolve(true); }, error => { clearTimeout(timer); reject(error); });
  });
}

export function createChatServer(services: RoleAServices, options: AppOptions & { timing?: RealtimeTiming }) {
  const activity = new Activity();
  const uploads = new UploadGate();
  // Bounded presentation cache only. Persistent messages remain owned by A unchanged.
  const authors = new Map<string, string>();
  const present = (message: MessageDto): MessageDto => {
    const connectionId = authors.get(message.id);
    return connectionId ? { ...message, connectionId } : message;
  };
  const app = createApp({
    listRooms: () => services.listRooms(), saveMessage: input => services.saveMessage(input),
    createImageUploadHandler: () => services.createImageUploadHandler(),
    createImageMediaHandler: () => services.createImageMediaHandler(),
    async getHistory(input) {
      const history = await services.getHistory(input);
      return { ...history, items: history.items.map(present) };
    },
  }, options, activity, uploads);
  let shutdown: Promise<boolean> | undefined;
  const server = createServer({ headersTimeout: 10_000, requestTimeout: 30_000, connectionsCheckingInterval: 1000 }, (req, res) => {
    if (shutdown) {
      const error = new DomainError('SERVER_BUSY');
      res.writeHead(error.status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', Connection: 'close' });
      res.end(JSON.stringify({ ok: false, error: error.toDto() }));
      return;
    }
    app(req, res);
  });
  const realtime = attachRealtime(server, {
    decorateMessage(message, connectionId, replayed) {
      if (!replayed) {
        authors.set(message.id, connectionId);
        if (authors.size > 10_000) authors.delete(authors.keys().next().value!);
      }
      return present(message);
    },
    appOrigin: options.appOrigin, saveMessage: input => services.saveMessage(input), activity, timing: options.timing,
  });

  return {
    server,
    runTask: <T>(operation: () => Promise<T>) => activity.run(operation),
    close(): Promise<boolean> {
      if (shutdown) return shutdown;
      uploads.close();
      const httpClosed = new Promise<void>(resolve => server.close(() => resolve()));
      shutdown = finishWithin(Promise.all([httpClosed, realtime.close(), activity.drain()]), SHUTDOWN_TIMEOUT_MS)
        .then(drained => {
          if (!drained) { realtime.terminate(); server.closeAllConnections(); }
          return drained;
        });
      return shutdown;
    },
  };
}

class StartupError extends Error {}

export async function startProductionServer(config: RuntimeConfig, listenPort = config.port) {
  const sourceRun = import.meta.url.endsWith('.ts');
  const runtimeUrl = new URL(sourceRun ? './services/runtime.ts' : './services/runtime.js', import.meta.url);
  await access(runtimeUrl).catch(() => {
    throw new StartupError('Thiếu module Role A ở api/src/services/runtime.ts. Xem docs/handoffs/B.md để ghép backend.');
  });
  const module = await import(runtimeUrl.href) as { createRoleARuntime?: CreateRoleARuntime };
  if (typeof module.createRoleARuntime !== 'function') throw new StartupError('Module Role A thiếu createRoleARuntime.');

  const runtime = await module.createRoleARuntime(config);
  let chat: ReturnType<typeof createChatServer> | undefined;
  try {
    chat = createChatServer(runtime, { appOrigin: config.appOrigin, webDist: config.webDist });
    const listening = once(chat.server, 'listening');
    chat.server.listen(listenPort, config.host);
    await listening;
  } catch (error) {
    try {
      if (chat) await chat.close();
    } finally {
      await finishWithin(Promise.resolve().then(() => runtime.disconnect()), SHUTDOWN_TIMEOUT_MS);
    }
    throw error;
  }

  const running = chat;
  let cleaning = false;
  const timer = setInterval(() => {
    if (cleaning) return;
    cleaning = true;
    void running.runTask(() => runtime.cleanupImages({ dryRun: false })).then(
      () => { cleaning = false; },
      () => { cleaning = false; console.error('Block 12: tác vụ dọn ảnh gặp lỗi.'); },
    );
  }, LIMITS.cleanupIntervalMs);
  timer.unref();

  let shutdown: Promise<boolean> | undefined;
  return {
    server: running.server,
    close(): Promise<boolean> {
      if (shutdown) return shutdown;
      clearInterval(timer);
      shutdown = (async () => {
        const drained = await running.close();
        const disconnected = await finishWithin(Promise.resolve().then(() => runtime.disconnect()), SHUTDOWN_TIMEOUT_MS);
        return drained && disconnected;
      })();
      return shutdown;
    },
  };
}

async function main(): Promise<void> {
  dotenv.config({ quiet: true });
  let config: RuntimeConfig;
  try {
    config = readConfig(process.env);
  } catch (error) {
    throw new StartupError((error as Error).message);
  }
  const running = await startProductionServer(config);
  const stop = () => {
    void running.close().then(drained => {
      if (!drained) {
        console.error('Block 12: hết thời gian chờ khi tắt máy chủ.');
        process.exit(1);
      }
    }, () => {
      console.error('Block 12: lỗi khi tắt kết nối dữ liệu.');
      process.exit(1);
    });
  };
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
  console.log(`Block 12 đang lắng nghe tại ${config.host}:${config.port}.`);
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  void main().catch(error => {
    console.error(error instanceof StartupError ? error.message : 'Block 12 không khởi động được.');
    process.exitCode = 1;
  });
}

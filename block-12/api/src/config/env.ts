import { resolve } from 'node:path';
import { z } from 'zod';

function isHttpOrigin(input: string): boolean {
  const url = URL.parse(input);
  return Boolean(url && (url.protocol === 'http:' || url.protocol === 'https:') && input === url.origin);
}

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  HOST: z.string().min(1).default('127.0.0.1'),
  PORT: z.coerce.number().int().min(1).max(65_535).default(3002),
  APP_ORIGIN: z.string().refine(isHttpOrigin).default('http://localhost:5174'),
  DATABASE_URL: z.string().refine(input => {
    const url = URL.parse(input);
    return Boolean(url?.hostname && (url.protocol === 'postgresql:' || url.protocol === 'postgres:'));
  }),
  S3_ENDPOINT: z.string().refine(isHttpOrigin),
  S3_REGION: z.string().min(1),
  S3_BUCKET: z.string().regex(/^[a-z0-9](?:[a-z0-9-]{1,61})[a-z0-9]$/),
  S3_ACCESS_KEY_ID: z.string().min(1),
  S3_SECRET_ACCESS_KEY: z.string().min(1),
  S3_FORCE_PATH_STYLE: z.enum(['true', 'false']).default('true'),
  UPLOAD_TMP_DIR: z.string().min(1).default('.runtime/staging'),
});

export function readConfig(env: NodeJS.ProcessEnv) {
  const result = envSchema.safeParse(env);
  if (!result.success) {
    const fields = [...new Set(result.error.issues.map(issue => issue.path.join('.')))];
    throw new Error(`Cấu hình Block 12 thiếu hoặc không hợp lệ (${fields.join(', ')}).`);
  }
  const cfg = result.data;
  const webDist = resolve('../web/dist');
  const uploadTmpDir = resolve(cfg.UPLOAD_TMP_DIR);
  const publicPath = process.platform === 'win32' ? webDist.toLowerCase() : webDist;
  const stagingPath = process.platform === 'win32' ? uploadTmpDir.toLowerCase() : uploadTmpDir;
  const separator = process.platform === 'win32' ? '\\' : '/';
  if (stagingPath === publicPath || stagingPath.startsWith(publicPath + separator)) {
    throw new Error('UPLOAD_TMP_DIR phải nằm ngoài thư mục phục vụ web.');
  }

  return {
    appOrigin: cfg.APP_ORIGIN, host: cfg.HOST, port: cfg.PORT, nodeEnv: cfg.NODE_ENV,
    databaseUrl: cfg.DATABASE_URL, webDist, uploadTmpDir,
    s3: {
      endpoint: cfg.S3_ENDPOINT, region: cfg.S3_REGION, bucket: cfg.S3_BUCKET,
      accessKeyId: cfg.S3_ACCESS_KEY_ID, secretAccessKey: cfg.S3_SECRET_ACCESS_KEY,
      forcePathStyle: cfg.S3_FORCE_PATH_STYLE === 'true', connectTimeoutMs: 5_000, requestTimeoutMs: 15_000,
    },
  };
}

export type RuntimeConfig = ReturnType<typeof readConfig>;

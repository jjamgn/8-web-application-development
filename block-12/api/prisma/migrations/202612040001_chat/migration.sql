CREATE TYPE "ImageStatus" AS ENUM ('UNATTACHED', 'ATTACHED', 'DELETING');

CREATE TABLE "Room" (
  "id" TEXT PRIMARY KEY,
  "name" TEXT NOT NULL,
  "lastSeq" BIGINT NOT NULL DEFAULT 0 CHECK ("lastSeq" >= 0),
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Room_fixed_id" CHECK ("id" IN ('chung', 'web'))
);

CREATE TABLE "Image" (
  "id" UUID PRIMARY KEY,
  "storageKey" TEXT NOT NULL UNIQUE,
  "status" "ImageStatus" NOT NULL DEFAULT 'UNATTACHED',
  "mimeType" TEXT NOT NULL DEFAULT 'image/webp' CHECK ("mimeType" = 'image/webp'),
  "width" INTEGER NOT NULL CHECK ("width" > 0 AND "width" <= 1920),
  "height" INTEGER NOT NULL CHECK ("height" > 0 AND "height" <= 1920),
  "bytes" INTEGER NOT NULL CHECK ("bytes" > 0),
  "sha256" CHAR(64) NOT NULL CHECK ("sha256" ~ '^[0-9a-f]{64}$'),
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "attachedAt" TIMESTAMPTZ(3),
  "deleteAttempts" INTEGER NOT NULL DEFAULT 0 CHECK ("deleteAttempts" >= 0),
  "nextDeleteAt" TIMESTAMPTZ(3),
  CONSTRAINT "Image_key_matches_id" CHECK ("storageKey" = 'images/' || "id"::text || '.webp'),
  CONSTRAINT "Image_attachment_time" CHECK (("status" = 'ATTACHED') = ("attachedAt" IS NOT NULL))
);

CREATE TABLE "Message" (
  "id" UUID PRIMARY KEY,
  "roomId" TEXT NOT NULL REFERENCES "Room"("id") ON DELETE RESTRICT,
  "seq" BIGINT NOT NULL CHECK ("seq" > 0),
  "clientMessageId" UUID NOT NULL UNIQUE,
  "displayName" VARCHAR(50) NOT NULL CHECK (char_length("displayName") BETWEEN 1 AND 50),
  "format" TEXT NOT NULL DEFAULT 'html' CHECK ("format" = 'html'),
  "version" INTEGER NOT NULL DEFAULT 1 CHECK ("version" = 1),
  "body" TEXT NOT NULL CHECK (octet_length("body") <= 10240),
  "requestHash" CHAR(64) NOT NULL CHECK ("requestHash" ~ '^[0-9a-f]{64}$'),
  "imageId" UUID UNIQUE REFERENCES "Image"("id") ON DELETE RESTRICT,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Message_roomId_seq_key" UNIQUE ("roomId", "seq"),
  CONSTRAINT "Message_has_content" CHECK ("body" <> '' OR "imageId" IS NOT NULL)
);
-- The unique composite index also supports ordered per-room history queries.
CREATE INDEX "Image_status_createdAt_idx" ON "Image"("status", "createdAt");
CREATE INDEX "Image_status_nextDeleteAt_idx" ON "Image"("status", "nextDeleteAt");

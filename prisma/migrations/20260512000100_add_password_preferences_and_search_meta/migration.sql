ALTER TABLE "User"
ADD COLUMN "promptAssistEnabled" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "preferenceSummary" TEXT,
ADD COLUMN "preferredSources" TEXT,
ADD COLUMN "passwordHash" TEXT,
ADD COLUMN "passwordUpdatedAt" TIMESTAMP(3);

ALTER TABLE "SendRecord"
ADD COLUMN "searchMetaJson" JSONB;

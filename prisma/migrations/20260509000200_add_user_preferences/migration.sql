ALTER TABLE "User"
ADD COLUMN "topicPreset" TEXT NOT NULL DEFAULT 'balanced',
ADD COLUMN "includeKeywords" TEXT,
ADD COLUMN "excludeKeywords" TEXT,
ADD COLUMN "contentStyle" TEXT NOT NULL DEFAULT 'brief';

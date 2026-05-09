CREATE TABLE "SendRecord" (
    "id" TEXT NOT NULL,
    "runId" TEXT NOT NULL,
    "recipientEmail" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "generationStatus" TEXT NOT NULL DEFAULT 'pending',
    "sendStatus" TEXT NOT NULL DEFAULT 'pending',
    "failedStep" TEXT,
    "errorCode" TEXT,
    "errorMessage" TEXT,
    "emailId" TEXT,
    "briefJson" JSONB,
    "requestedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SendRecord_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "SendRecord_runId_key" ON "SendRecord"("runId");
CREATE INDEX "SendRecord_requestedAt_idx" ON "SendRecord"("requestedAt");
CREATE INDEX "SendRecord_recipientEmail_idx" ON "SendRecord"("recipientEmail");
CREATE INDEX "SendRecord_status_idx" ON "SendRecord"("status");

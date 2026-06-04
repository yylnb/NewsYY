import type { Prisma } from "@prisma/client";
import type {
  DailyBrief,
  SendBriefErrorResponse,
  SendBriefSuccessResponse,
  SectionSearchMeta,
  SendRecordDetail,
  SendRecordSummary,
} from "./types.ts";
import { getPrismaClient } from "../db/prisma.ts";
import { getBeijingDateUtcRange } from "./date.ts";

export const DAILY_SUCCESSFUL_SEND_LIMIT = 2;

export type DailySendQuota = {
  date: string;
  sentCount: number;
  limit: number;
  remaining: number;
  hasSentToday: boolean;
};

export async function createSendRecord(runId: string, recipientEmail: string, userId?: string) {
  if (!hasDatabaseConnectionString()) {
    return false;
  }

  try {
    const prisma = getPrismaClient();
    await prisma.sendRecord.create({
      data: {
        runId,
        userId,
        recipientEmail,
        status: "pending",
        generationStatus: "pending",
        sendStatus: "pending",
      },
    });
    return true;
  } catch (error) {
    console.error("[send-record] failed to create", {
      runId,
      error: error instanceof Error ? error.message : "Unknown database error",
    });
    return false;
  }
}

export async function markGenerationStarted(runId: string) {
  await updateSendRecord(runId, {
    generationStatus: "running",
  });
}

export async function markSearchCompleted(runId: string, searchMeta: SectionSearchMeta[]) {
  await updateSendRecord(runId, {
    searchMetaJson: searchMeta,
  });
}

export async function markGenerationSucceeded(runId: string, brief: DailyBrief) {
  await updateSendRecord(runId, {
    generationStatus: "succeeded",
    briefJson: brief,
  });
}

export async function markSendingStarted(runId: string) {
  await updateSendRecord(runId, {
    sendStatus: "running",
  });
}

export async function markSendSucceeded(result: SendBriefSuccessResponse) {
  await updateSendRecord(result.runId, {
    status: "sent",
    generationStatus: "succeeded",
    sendStatus: "succeeded",
    emailId: result.emailId,
    briefJson: result.brief,
    completedAt: new Date(),
  });
}

export async function markSendFailed(result: SendBriefErrorResponse) {
  await updateSendRecord(result.runId, {
    status: "failed",
    failedStep: result.failedStep,
    errorCode: result.errorCode,
    errorMessage: result.message,
    generationStatus: resolveGenerationStatus(result.failedStep),
    sendStatus: resolveSendStatus(result.failedStep),
    completedAt: new Date(),
  });
}

export async function listSendRecords(
  limit = 20,
  filters?: {
    status?: string;
    userId?: string;
  },
): Promise<SendRecordSummary[]> {
  if (!hasDatabaseConnectionString()) {
    return [];
  }

  const prisma = getPrismaClient();
  const records = await prisma.sendRecord.findMany({
    where: {
      ...(filters?.status ? { status: filters.status } : {}),
      ...(filters?.userId ? { userId: filters.userId } : {}),
    },
    orderBy: {
      requestedAt: "desc",
    },
    take: Math.min(Math.max(limit, 1), 100),
  });

  return records.map(toSendRecordSummary);
}

export async function listUserSendRecords(userId: string, limit = 20): Promise<SendRecordSummary[]> {
  return listSendRecords(limit, {
    userId,
  });
}

export async function getUserDailySendQuota(userId: string, date: string): Promise<DailySendQuota> {
  const sentCount = await countSuccessfulUserSendsOnBeijingDate(userId, date);
  const remaining = Math.max(0, DAILY_SUCCESSFUL_SEND_LIMIT - sentCount);

  return {
    date,
    sentCount,
    limit: DAILY_SUCCESSFUL_SEND_LIMIT,
    remaining,
    hasSentToday: sentCount > 0,
  };
}

export async function countSuccessfulUserSendsOnBeijingDate(userId: string, date: string) {
  if (!hasDatabaseConnectionString()) {
    return 0;
  }

  const prisma = getPrismaClient();
  const { start, end } = getBeijingDateUtcRange(date);

  return prisma.sendRecord.count({
    where: {
      userId,
      status: "sent",
      requestedAt: {
        gte: start,
        lt: end,
      },
    },
  });
}

export async function findSuccessfulUserSendOnBeijingDateSinceMinute(
  userId: string,
  date: string,
  minuteOfDay: number,
): Promise<SendRecordSummary | null> {
  if (!hasDatabaseConnectionString()) {
    return null;
  }

  const prisma = getPrismaClient();
  const { start, end } = getBeijingDateUtcRange(date);
  const since = new Date(start.getTime() + Math.min(Math.max(minuteOfDay, 0), 1439) * 60_000);
  const record = await prisma.sendRecord.findFirst({
    where: {
      userId,
      status: "sent",
      requestedAt: {
        gte: since,
        lt: end,
      },
    },
    orderBy: {
      requestedAt: "desc",
    },
  });

  return record ? toSendRecordSummary(record) : null;
}

export async function findPendingUserSendOnBeijingDate(
  userId: string,
  date: string,
): Promise<SendRecordSummary | null> {
  if (!hasDatabaseConnectionString()) {
    return null;
  }

  const prisma = getPrismaClient();
  const { start, end } = getBeijingDateUtcRange(date);
  const record = await prisma.sendRecord.findFirst({
    where: {
      userId,
      status: "pending",
      requestedAt: {
        gte: start,
        lt: end,
      },
    },
    orderBy: {
      requestedAt: "desc",
    },
  });

  return record ? toSendRecordSummary(record) : null;
}

export async function findSentRecordForRecipientOnBeijingDate(
  recipientEmail: string,
  date: string,
): Promise<SendRecordSummary | null> {
  if (!hasDatabaseConnectionString()) {
    return null;
  }

  const prisma = getPrismaClient();
  const { start, end } = getBeijingDateUtcRange(date);
  const normalizedEmail = recipientEmail.trim().toLowerCase();
  const records = await prisma.sendRecord.findMany({
    where: {
      status: "sent",
      requestedAt: {
        gte: start,
        lt: end,
      },
    },
    orderBy: {
      requestedAt: "desc",
    },
    take: 100,
  });

  const record = records.find((item) => item.recipientEmail.trim().toLowerCase() === normalizedEmail);

  return record ? toSendRecordSummary(record) : null;
}

function toSendRecordSummary(record: {
  id: string;
  runId: string;
  userId?: string | null;
  recipientEmail: string;
  status: string;
  generationStatus: string;
  sendStatus: string;
  failedStep: string | null;
  errorCode: string | null;
  errorMessage: string | null;
  emailId: string | null;
  requestedAt: Date;
  completedAt: Date | null;
}): SendRecordSummary {
  return {
    id: record.id,
    runId: record.runId,
    userId: record.userId ?? null,
    recipientEmail: record.recipientEmail,
    status: record.status,
    generationStatus: record.generationStatus,
    sendStatus: record.sendStatus,
    failedStep: record.failedStep,
    errorCode: record.errorCode,
    errorMessage: record.errorMessage,
    emailId: record.emailId,
    requestedAt: record.requestedAt.toISOString(),
    completedAt: record.completedAt?.toISOString() ?? null,
  };
}

export async function getSendRecord(runId: string): Promise<SendRecordDetail | null> {
  if (!hasDatabaseConnectionString()) {
    return null;
  }

  const prisma = getPrismaClient();
  const record = await prisma.sendRecord.findUnique({
    where: {
      runId,
    },
  });

  if (!record) {
    return null;
  }

  return toSendRecordDetail(record);
}

export async function getUserSendRecord(runId: string, userId: string): Promise<SendRecordDetail | null> {
  if (!hasDatabaseConnectionString()) {
    return null;
  }

  const prisma = getPrismaClient();
  const record = await prisma.sendRecord.findFirst({
    where: {
      runId,
      userId,
    },
  });

  if (!record) {
    return null;
  }

  return toSendRecordDetail(record);
}

function toSendRecordDetail(record: {
  id: string;
  runId: string;
  userId: string | null;
  recipientEmail: string;
  status: string;
  generationStatus: string;
  sendStatus: string;
  failedStep: string | null;
  errorCode: string | null;
  errorMessage: string | null;
  emailId: string | null;
  requestedAt: Date;
  completedAt: Date | null;
  briefJson: Prisma.JsonValue | null;
  searchMetaJson: Prisma.JsonValue | null;
}): SendRecordDetail {
  return {
    id: record.id,
    runId: record.runId,
    userId: record.userId,
    recipientEmail: record.recipientEmail,
    status: record.status,
    generationStatus: record.generationStatus,
    sendStatus: record.sendStatus,
    failedStep: record.failedStep,
    errorCode: record.errorCode,
    errorMessage: record.errorMessage,
    emailId: record.emailId,
    requestedAt: record.requestedAt.toISOString(),
    completedAt: record.completedAt?.toISOString() ?? null,
    brief: isDailyBrief(record.briefJson) ? record.briefJson : null,
    searchMeta: isSearchMetaList(record.searchMetaJson) ? record.searchMetaJson : null,
  };
}

async function updateSendRecord(runId: string, data: Prisma.SendRecordUpdateInput) {
  if (!hasDatabaseConnectionString()) {
    return;
  }

  try {
    const prisma = getPrismaClient();
    await prisma.sendRecord.update({
      where: {
        runId,
      },
      data,
    });
  } catch (error) {
    console.error("[send-record] failed to update", {
      runId,
      error: error instanceof Error ? error.message : "Unknown database error",
    });
  }
}

function resolveGenerationStatus(failedStep: SendBriefErrorResponse["failedStep"]) {
  if (failedStep === "validate" || failedStep === "search") {
    return "skipped";
  }

  if (failedStep === "generate") {
    return "failed";
  }

  return "succeeded";
}

function resolveSendStatus(failedStep: SendBriefErrorResponse["failedStep"]) {
  if (failedStep === "send") {
    return "failed";
  }

  return "skipped";
}

export function hasDatabaseConnectionString() {
  return Boolean(process.env.DATABASE_URL?.trim());
}

function isDailyBrief(value: unknown): value is DailyBrief {
  return Boolean(
    value &&
      typeof value === "object" &&
      !Array.isArray(value) &&
      "date" in value &&
      "title" in value &&
      "sections" in value,
  );
}

function isSearchMetaList(value: unknown): value is SectionSearchMeta[] {
  return Array.isArray(value);
}

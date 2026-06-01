import { createHash } from "node:crypto";
import { pathToFileURL } from "node:url";
import { listActiveSubscribedUsers } from "../lib/auth/service.ts";
import type { UserBriefPreferences } from "../lib/auth/types.ts";
import { getBeijingDate, getBeijingMinutesOfDay } from "../lib/brief/date.ts";
import { sendDailyBrief } from "../lib/brief/send-daily-brief.ts";
import {
  DAILY_SUCCESSFUL_SEND_LIMIT,
  findSuccessfulUserSendOnBeijingDateSinceMinute,
  getUserDailySendQuota,
  hasDatabaseConnectionString,
} from "../lib/brief/send-records.ts";
import type { SendBriefErrorResponse, SendBriefResponse } from "../lib/brief/types.ts";
import { getBackendPublicUrl } from "../lib/config/env.ts";

type ScheduledRecipientResult =
  | {
      ok: true;
      status: "skipped";
      reason: "already_sent";
      date: string;
      recipientEmail: string;
      existingRunId: string;
      userId?: string;
    }
  | {
      ok: true;
      status: "skipped";
      reason: "daily_limit_reached";
      date: string;
      recipientEmail: string;
      sentCount: number;
      limit: number;
      userId?: string;
    }
  | {
      ok: true;
      status: "skipped";
      reason: "not_due";
      date: string;
      recipientEmail: string;
      userId?: string;
      scheduledSendTime: string;
    }
  | {
      ok: true;
      status: "sent";
      date: string;
      recipientEmail: string;
      userId?: string;
      runId: string;
      emailId: string;
      attempts: number;
    }
  | {
      ok: false;
      status: "failed";
      date: string;
      recipientEmail: string;
      userId?: string;
      attempts: number;
      lastError: SendBriefErrorResponse;
    };

type ScheduledSendResult =
  | ScheduledRecipientResult
  | {
      ok: true;
      status: "completed";
      date: string;
      recipients: number;
      results: ScheduledRecipientResult[];
    }
  | {
      ok: false;
      status: "failed";
      date: string;
      recipients: number;
      results: ScheduledRecipientResult[];
    };

export async function runScheduledBriefSend(): Promise<ScheduledSendResult> {
  const date = getBeijingDate();
  const currentBeijingMinutes = getBeijingMinutesOfDay();
  const maxAttempts = readPositiveInt(process.env.SCHEDULED_SEND_MAX_ATTEMPTS, 3);
  const retryDelayMs = readPositiveInt(process.env.SCHEDULED_SEND_RETRY_DELAY_MS, 60_000);

  if (!hasDatabaseConnectionString()) {
    throw new Error("定时发送需要 DATABASE_URL，以便检查同一天是否已经成功发送。");
  }

  const subscribedUsers = await listActiveSubscribedUsers();

  if (subscribedUsers.length > 0) {
    const results: ScheduledRecipientResult[] = [];

    for (const user of subscribedUsers) {
      results.push(
        await sendScheduledBriefToRecipient({
          date,
          recipientEmail: user.email,
          userId: user.id,
          preferences: user.preferences,
          currentBeijingMinutes,
          unsubscribeUrl: createUnsubscribeUrl(user.unsubscribeToken),
          maxAttempts,
          retryDelayMs,
        }),
      );
    }

    const ok = results.every((result) => result.ok);
    if (ok) {
      return {
        ok: true,
        status: "completed",
        date,
        recipients: subscribedUsers.length,
        results,
      };
    }

    return {
      ok: false,
      status: "failed",
      date,
      recipients: subscribedUsers.length,
      results,
    };
  }

  return {
    ok: true,
    status: "completed",
    date,
    recipients: 0,
    results: [],
  };
}

async function sendScheduledBriefToRecipient({
  date,
  recipientEmail,
  userId,
  preferences,
  currentBeijingMinutes,
  unsubscribeUrl,
  maxAttempts,
  retryDelayMs,
}: {
  date: string;
  recipientEmail: string;
  userId?: string;
  preferences?: UserBriefPreferences;
  currentBeijingMinutes: number;
  unsubscribeUrl?: string;
  maxAttempts: number;
  retryDelayMs: number;
}): Promise<ScheduledRecipientResult> {
  const idempotencyKey = createScheduledIdempotencyKey(date, recipientEmail);
  const scheduledSendTime = normalizeScheduledSendTime(preferences?.scheduledSendTime);
  const scheduledSendMinute = scheduledSendTimeToMinutes(scheduledSendTime);
  const quota = userId
    ? await getUserDailySendQuota(userId, date)
    : { sentCount: 0, limit: DAILY_SUCCESSFUL_SEND_LIMIT };

  if (quota.sentCount >= DAILY_SUCCESSFUL_SEND_LIMIT) {
    return {
      ok: true,
      status: "skipped",
      reason: "daily_limit_reached",
      date,
      recipientEmail,
      userId,
      sentCount: quota.sentCount,
      limit: quota.limit,
    };
  }

  if (currentBeijingMinutes < scheduledSendMinute) {
    return {
      ok: true,
      status: "skipped",
      reason: "not_due",
      date,
      recipientEmail,
      userId,
      scheduledSendTime,
    };
  }

  const scheduledRecord = userId
    ? await findSuccessfulUserSendOnBeijingDateSinceMinute(userId, date, scheduledSendMinute)
    : null;

  if (scheduledRecord) {
    return {
      ok: true,
      status: "skipped",
      reason: "already_sent",
      date,
      recipientEmail,
      userId,
      existingRunId: scheduledRecord.runId,
    };
  }

  let lastError: SendBriefErrorResponse | null = null;
  let attemptsUsed = 0;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    attemptsUsed = attempt;
    const currentQuota = userId
      ? await getUserDailySendQuota(userId, date)
      : { sentCount: 0, limit: DAILY_SUCCESSFUL_SEND_LIMIT };

    if (currentQuota.sentCount >= DAILY_SUCCESSFUL_SEND_LIMIT) {
      return {
        ok: true,
        status: "skipped",
        reason: "daily_limit_reached",
        date,
        recipientEmail,
        userId,
        sentCount: currentQuota.sentCount,
        limit: currentQuota.limit,
      };
    }

    const duplicateScheduledRecord = userId
      ? await findSuccessfulUserSendOnBeijingDateSinceMinute(userId, date, scheduledSendMinute)
      : null;

    if (duplicateScheduledRecord) {
      return {
        ok: true,
        status: "skipped",
        reason: "already_sent",
        date,
        recipientEmail,
        userId,
        existingRunId: duplicateScheduledRecord.runId,
      };
    }

    console.log(`[schedule] attempt ${attempt}/${maxAttempts} for ${recipientEmail} on ${date}`);
    const result = await sendDailyBrief(recipientEmail, {
      idempotencyKey,
      userId,
      preferences,
      unsubscribeUrl,
    });

    if (result.ok) {
      return {
        ok: true,
        status: "sent",
        date,
        recipientEmail,
        userId,
        runId: result.runId,
        emailId: result.emailId,
        attempts: attempt,
      };
    }

    lastError = result;
    console.error(`[schedule] attempt ${attempt} failed`, {
      runId: result.runId,
      failedStep: result.failedStep,
      errorCode: result.errorCode,
      message: result.message,
    });

    if (!isRetryableFailure(result) || attempt === maxAttempts) {
      break;
    }

    await sleep(retryDelayMs);
  }

  if (!lastError) {
    throw new Error("定时发送未执行，且没有可报告的失败结果。");
  }

  return {
    ok: false,
    status: "failed",
    date,
    recipientEmail,
    userId,
    attempts: attemptsUsed,
    lastError,
  };
}

function readPositiveInt(value: string | undefined, fallback: number) {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

function normalizeScheduledSendTime(value: string | undefined) {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(value?.trim() ?? "");
  return match ? `${match[1]}:${match[2]}` : "08:00";
}

function scheduledSendTimeToMinutes(value: string) {
  const [hour, minute] = value.split(":").map(Number);
  return hour * 60 + minute;
}

function createScheduledIdempotencyKey(date: string, recipientEmail: string) {
  const emailHash = createHash("sha256")
    .update(recipientEmail.trim().toLowerCase())
    .digest("hex")
    .slice(0, 16);

  return `daily-brief-${date}-${emailHash}`;
}

function createUnsubscribeUrl(token: string) {
  return `${getBackendPublicUrl().replace(/\/$/, "")}/api/unsubscribe?token=${encodeURIComponent(token)}`;
}

function isRetryableFailure(result: SendBriefResponse): result is SendBriefErrorResponse {
  if (result.ok) {
    return false;
  }

  return result.failedStep === "search" || result.failedStep === "generate" || result.failedStep === "send";
}

function sleep(delayMs: number) {
  return new Promise((resolve) => {
    setTimeout(resolve, delayMs);
  });
}

const entryFileUrl = process.argv[1] ? pathToFileURL(process.argv[1]).href : null;

if (entryFileUrl && import.meta.url === entryFileUrl) {
  runScheduledBriefSend()
    .then((result) => {
      console.log(JSON.stringify(result, null, 2));
      process.exit(result.ok ? 0 : 1);
    })
    .catch((error) => {
      console.error(
        JSON.stringify(
          {
            ok: false,
            status: "failed",
            message: error instanceof Error ? error.message : "Unknown scheduled send error",
          },
          null,
          2,
        ),
      );
      process.exit(1);
    });
}

import { createHash } from "node:crypto";
import { pathToFileURL } from "node:url";
import { getBeijingDate } from "../lib/brief/date.ts";
import { sendDailyBrief } from "../lib/brief/send-daily-brief.ts";
import {
  findSentRecordForRecipientOnBeijingDate,
  hasDatabaseConnectionString,
} from "../lib/brief/send-records.ts";
import type { SendBriefErrorResponse, SendBriefResponse } from "../lib/brief/types.ts";

type ScheduledSendResult =
  | {
      ok: true;
      status: "skipped";
      reason: "already_sent";
      date: string;
      recipientEmail: string;
      existingRunId: string;
    }
  | {
      ok: true;
      status: "sent";
      date: string;
      recipientEmail: string;
      runId: string;
      emailId: string;
      attempts: number;
    }
  | {
      ok: false;
      status: "failed";
      date: string;
      recipientEmail: string;
      attempts: number;
      lastError: SendBriefErrorResponse;
    };

export async function runScheduledBriefSend(): Promise<ScheduledSendResult> {
  const date = getBeijingDate();
  const recipientEmail = getScheduledRecipientEmail();
  const maxAttempts = readPositiveInt(process.env.SCHEDULED_SEND_MAX_ATTEMPTS, 3);
  const retryDelayMs = readPositiveInt(process.env.SCHEDULED_SEND_RETRY_DELAY_MS, 60_000);
  const idempotencyKey = createScheduledIdempotencyKey(date, recipientEmail);

  if (!hasDatabaseConnectionString()) {
    throw new Error("定时发送需要 DATABASE_URL，以便检查同一天是否已经成功发送。");
  }

  const existingRecord = await findSentRecordForRecipientOnBeijingDate(recipientEmail, date);

  if (existingRecord) {
    return {
      ok: true,
      status: "skipped",
      reason: "already_sent",
      date,
      recipientEmail,
      existingRunId: existingRecord.runId,
    };
  }

  let lastError: SendBriefErrorResponse | null = null;
  let attemptsUsed = 0;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    attemptsUsed = attempt;
    const duplicateRecord = await findSentRecordForRecipientOnBeijingDate(recipientEmail, date);

    if (duplicateRecord) {
      return {
        ok: true,
        status: "skipped",
        reason: "already_sent",
        date,
        recipientEmail,
        existingRunId: duplicateRecord.runId,
      };
    }

    console.log(`[schedule] attempt ${attempt}/${maxAttempts} for ${recipientEmail} on ${date}`);
    const result = await sendDailyBrief(recipientEmail, {
      idempotencyKey,
    });

    if (result.ok) {
      return {
        ok: true,
        status: "sent",
        date,
        recipientEmail,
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
    attempts: attemptsUsed,
    lastError,
  };
}

function getScheduledRecipientEmail() {
  const email =
    process.env.SCHEDULED_RECIPIENT_EMAIL?.trim() || process.env.TEST_RECIPIENT_EMAIL?.trim();

  if (!email) {
    throw new Error("缺少 SCHEDULED_RECIPIENT_EMAIL 或 TEST_RECIPIENT_EMAIL");
  }

  return email;
}

function readPositiveInt(value: string | undefined, fallback: number) {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

function createScheduledIdempotencyKey(date: string, recipientEmail: string) {
  const emailHash = createHash("sha256")
    .update(recipientEmail.trim().toLowerCase())
    .digest("hex")
    .slice(0, 16);

  return `daily-brief-${date}-${emailHash}`;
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

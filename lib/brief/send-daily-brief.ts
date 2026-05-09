import type {
  SendBriefErrorCode,
  SendBriefErrorResponse,
  SendBriefResponse,
  SendBriefSuccessResponse,
} from "./types.ts";
import { createMockBrief } from "./mock-brief.ts";
import { isMockModeEnabled } from "../config/env.ts";

export function createRunId() {
  const date = new Date().toISOString().slice(0, 10);
  const nonce = Math.random().toString(36).slice(2, 8);
  return `brief_${date}_${nonce}`;
}

export function validateSendBriefInput(recipientEmail: string) {
  const normalizedEmail = recipientEmail.trim();
  const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

  if (!emailPattern.test(normalizedEmail)) {
    throw createFailure(
      createRunId(),
      "validate",
      "INVALID_RECIPIENT_EMAIL",
      "收件邮箱格式不合法",
    );
  }

  return normalizedEmail;
}

function createFailure(
  runId: string,
  failedStep: SendBriefErrorResponse["failedStep"],
  errorCode: SendBriefErrorCode,
  message: string,
): SendBriefErrorResponse {
  return {
    ok: false,
    runId,
    status: "failed",
    failedStep,
    errorCode,
    message,
  };
}

function ensureConfigured(runId: string) {
  if (!process.env.RESEND_API_KEY?.trim()) {
    throw createFailure(runId, "send", "MISSING_RESEND_API_KEY", "缺少 RESEND_API_KEY");
  }

  if (!process.env.ZHIPU_API_KEY?.trim()) {
    throw createFailure(runId, "search", "MISSING_ZHIPU_API_KEY", "缺少 ZHIPU_API_KEY");
  }

  if (!process.env.DEEPSEEK_API_KEY?.trim()) {
    throw createFailure(runId, "generate", "MISSING_DEEPSEEK_API_KEY", "缺少 DEEPSEEK_API_KEY");
  }
}

export async function sendDailyBrief(recipientEmail: string): Promise<SendBriefResponse> {
  const runId = createRunId();
  const normalizedEmail = validateSendBriefInput(recipientEmail);

  try {
    if (!isMockModeEnabled()) {
      ensureConfigured(runId);

      return createFailure(
        runId,
        "send",
        "UNKNOWN_ERROR",
        "真实供应商接入尚未开始，第 0 版请先使用 USE_MOCK_SERVICES=true",
      );
    }

    const date = new Intl.DateTimeFormat("zh-CN", {
      timeZone: "Asia/Shanghai",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    })
      .format(new Date())
      .replace(/\//g, "-");

    const brief = createMockBrief(date);
    const mockEmailId = `mock_${normalizedEmail.replace(/[^a-zA-Z0-9]/g, "").slice(0, 12) || "brief"}`;
    const response: SendBriefSuccessResponse = {
      ok: true,
      runId,
      emailId: mockEmailId,
      status: "sent",
      brief,
    };

    return response;
  } catch (error) {
    if (isSendBriefError(error)) {
      return error;
    }

    return createFailure(runId, "send", "UNKNOWN_ERROR", "发送流程发生未识别错误");
  }
}

function isSendBriefError(error: unknown): error is SendBriefErrorResponse {
  return Boolean(
    error &&
      typeof error === "object" &&
      "ok" in error &&
      "status" in error &&
      "failedStep" in error,
  );
}

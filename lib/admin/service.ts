import { renderBriefEmailHtml } from "../email/render-brief-email-html.ts";
import {
  createSendRecord as createTrackedSendRecord,
  getSendRecord,
  hasDatabaseConnectionString,
  listSendRecords,
  markGenerationSucceeded,
  markSendFailed,
  markSendSucceeded,
  markSendingStarted,
} from "../brief/send-records.ts";
import type { DailyBrief, SendBriefCompletionResponse, SendRecordSummary } from "../brief/types.ts";
import { createRunId } from "../brief/send-daily-brief.ts";
import {
  getHealthChecks,
  getAdminApiToken,
  getArticleSourceHubBaseUrl,
  getBackendPublicUrl,
  getBriefEmailFrom,
} from "../config/env.ts";
import { getPrismaClient } from "../db/prisma.ts";
import { sendWithResend } from "../vendors/resend.ts";
import {
  getAdminSourceConfig,
  saveAdminSourceConfig,
  syncSourceConfigToArticleHub,
  type AdminSourceConfig,
} from "./source-config.ts";
import {
  getModelRuntimeConfig,
  saveModelRuntimeConfig,
  syncModelConfigToArticleHub,
  type ModelRuntimeConfig,
} from "../config/model-config.ts";
import type { AdminFeedbackItem, AdminOverview, AdminRatedArticle, AdminRatedArticleSource } from "./types.ts";

type ArticleHubListResponse = {
  ok?: boolean;
  items?: unknown[];
  error?: string;
  message?: string;
};

export class AdminError extends Error {
  constructor(
    message: string,
    public readonly statusCode = 400,
  ) {
    super(message);
  }
}

export function authenticateAdminRequest(authHeader: string | undefined) {
  if (!hasDatabaseConnectionString()) {
    throw new AdminError("后端进程未加载 DATABASE_URL，请重启后端服务。", 503);
  }

  const expectedToken = getAdminApiToken();

  if (!expectedToken) {
    throw new AdminError("后端未配置 ADMIN_API_TOKEN，暂时不能访问管理后台。", 503);
  }

  const token = readBearerToken(authHeader);

  if (!token) {
    throw new AdminError("缺少管理员访问令牌。", 401);
  }

  if (token !== expectedToken) {
    throw new AdminError("管理员访问令牌无效。", 401);
  }
}

export async function getAdminOverview(): Promise<AdminOverview> {
  ensureDatabaseConfigured();
  const prisma = getPrismaClient();
  const now = new Date();
  const last24h = new Date(now.getTime() - 24 * 60 * 60 * 1000);
  const last7d = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);

  const [
    totalUsers,
    activeUsers,
    pausedUsers,
    totalSends,
    sentSends,
    failedSends,
    pendingSends,
    recent24hTotal,
    recent24hSent,
    recent24hFailed,
    recent7dTotal,
    recent7dSent,
    recent7dFailed,
    lastSentRecord,
    lastFailedRecord,
    recentFailedRecords,
  ] = await Promise.all([
    prisma.user.count(),
    prisma.user.count({ where: { subscriptionStatus: "active" } }),
    prisma.user.count({ where: { subscriptionStatus: "paused" } }),
    prisma.sendRecord.count(),
    prisma.sendRecord.count({ where: { status: "sent" } }),
    prisma.sendRecord.count({ where: { status: "failed" } }),
    prisma.sendRecord.count({ where: { status: "pending" } }),
    prisma.sendRecord.count({ where: { requestedAt: { gte: last24h } } }),
    prisma.sendRecord.count({ where: { status: "sent", requestedAt: { gte: last24h } } }),
    prisma.sendRecord.count({ where: { status: "failed", requestedAt: { gte: last24h } } }),
    prisma.sendRecord.count({ where: { requestedAt: { gte: last7d } } }),
    prisma.sendRecord.count({ where: { status: "sent", requestedAt: { gte: last7d } } }),
    prisma.sendRecord.count({ where: { status: "failed", requestedAt: { gte: last7d } } }),
    prisma.sendRecord.findFirst({
      where: { status: "sent" },
      orderBy: { requestedAt: "desc" },
      select: { requestedAt: true },
    }),
    prisma.sendRecord.findFirst({
      where: { status: "failed" },
      orderBy: { requestedAt: "desc" },
      select: { requestedAt: true },
    }),
    prisma.sendRecord.findMany({
      where: { status: "failed" },
      orderBy: { requestedAt: "desc" },
      take: 100,
      select: {
        errorCode: true,
        requestedAt: true,
      },
    }),
  ]);

  const completedSends = sentSends + failedSends;
  const successRate = completedSends === 0 ? 0 : Number(((sentSends / completedSends) * 100).toFixed(1));
  const topFailureReasons = summarizeFailureReasons(recentFailedRecords);

  return {
    totalUsers,
    activeUsers,
    pausedUsers,
    totalSends,
    sentSends,
    failedSends,
    pendingSends,
    successRate,
    lastSentAt: lastSentRecord?.requestedAt.toISOString() ?? null,
    lastFailedAt: lastFailedRecord?.requestedAt.toISOString() ?? null,
    recent24h: {
      total: recent24hTotal,
      sent: recent24hSent,
      failed: recent24hFailed,
    },
    recent7d: {
      total: recent7dTotal,
      sent: recent7dSent,
      failed: recent7dFailed,
    },
    topFailureReasons,
    healthChecks: getHealthChecks(),
  };
}

export async function listAdminSendRecords(options?: {
  limit?: number;
  status?: string;
}): Promise<SendRecordSummary[]> {
  ensureDatabaseConfigured();
  return listSendRecords(options?.limit ?? 20, {
    status: options?.status,
  });
}

export async function listAdminFeedback(options?: {
  limit?: number;
  type?: string;
}): Promise<AdminFeedbackItem[]> {
  ensureDatabaseConfigured();
  const prisma = getPrismaClient();
  const feedbackType = normalizeFeedbackTypeFilter(options?.type);
  const feedbackItems = await prisma.userFeedback.findMany({
    where: feedbackType ? { feedbackType } : undefined,
    orderBy: {
      createdAt: "desc",
    },
    take: Math.min(Math.max(options?.limit ?? 50, 1), 100),
    include: {
      user: {
        select: {
          email: true,
        },
      },
    },
  });

  return feedbackItems.map(toAdminFeedbackItem);
}

export async function resendBriefFromRecord(originalRunId: string): Promise<SendBriefCompletionResponse> {
  ensureDatabaseConfigured();
  const prisma = getPrismaClient();
  const record = await prisma.sendRecord.findUnique({
    where: {
      runId: originalRunId,
    },
    include: {
      user: true,
    },
  });

  if (!record) {
    throw new AdminError("指定的发送记录不存在。", 404);
  }

  if (!isDailyBrief(record.briefJson)) {
    throw new AdminError("这条记录没有可重发的晨报内容。", 409);
  }

  if (!process.env.RESEND_API_KEY?.trim()) {
    throw new AdminError("缺少 RESEND_API_KEY，无法执行重发。", 503);
  }

  const from = getBriefEmailFrom();

  if (!from) {
    throw new AdminError("缺少 BRIEF_EMAIL_FROM 或 EMAIL_FROM，无法执行重发。", 503);
  }

  if (record.user && record.user.subscriptionStatus !== "active") {
    throw new AdminError("该用户当前已暂停订阅，后台不会对其执行手动重发。", 409);
  }

  const rerunId = `admin_${createRunId()}`;

  try {
    await createTrackedSendRecord(rerunId, record.recipientEmail, record.userId ?? undefined);
    await markGenerationSucceeded(rerunId, record.briefJson);

    const html = await renderBriefEmailHtml(record.briefJson, {
      unsubscribeUrl: record.user ? createUnsubscribeUrl(record.user.unsubscribeToken) : undefined,
    });

    await markSendingStarted(rerunId);

    const emailResult = await sendWithResend({
      from,
      to: record.recipientEmail,
      subject: `今日晨报 ${record.briefJson.date}（后台重发）`,
      html,
      idempotencyKey: `admin-resend:${originalRunId}:${rerunId}`,
    });

    const result: SendBriefCompletionResponse = {
      ok: true,
      runId: rerunId,
      emailId: emailResult.emailId,
      status: "sent",
      brief: record.briefJson,
    };

    await markSendSucceeded(result);
    return result;
  } catch (error) {
    const result: SendBriefCompletionResponse = {
      ok: false,
      runId: rerunId,
      status: "failed",
      failedStep: "send",
      errorCode: "RESEND_SEND_FAILED",
      message: error instanceof Error ? `后台重发失败：${error.message}` : "后台重发失败：未知错误",
    };

    await markSendFailed(result);
    return result;
  }
}

export async function getAdminSendRecord(runId: string) {
  ensureDatabaseConfigured();
  return getSendRecord(runId);
}

export async function getAdminSourceConfiguration() {
  return getAdminSourceConfig();
}

export async function updateAdminSourceConfiguration(input: unknown): Promise<{
  config: AdminSourceConfig;
  sync: Awaited<ReturnType<typeof syncSourceConfigToArticleHub>>;
}> {
  const config = await saveAdminSourceConfig(input);
  const sync = await syncSourceConfigToArticleHub(config);

  return {
    config,
    sync,
  };
}

export async function getAdminModelConfiguration() {
  return getModelRuntimeConfig();
}

export async function updateAdminModelConfiguration(input: unknown): Promise<{
  config: ModelRuntimeConfig;
  sync: Awaited<ReturnType<typeof syncModelConfigToArticleHub>>;
}> {
  const config = await saveModelRuntimeConfig(input);
  const sync = await syncModelConfigToArticleHub(config);

  return {
    config,
    sync,
  };
}

export async function listAdminRatedArticles(input?: {
  sourceId?: string;
  sourceType?: string;
  sortBy?: string;
  limit?: number;
}): Promise<{
  sources: AdminRatedArticleSource[];
  articles: AdminRatedArticle[];
}> {
  const baseUrl = getArticleSourceHubBaseUrl();

  if (!baseUrl) {
    throw new AdminError("未配置 ARTICLE_SOURCE_HUB_BASE_URL，无法读取已评分文章。", 503);
  }

  const [sourcesPayload, articlesPayload] = await Promise.all([
    requestArticleHubList(baseUrl, "/api/sources"),
    requestArticleHubList(baseUrl, "/api/articles/rated", {
      sourceId: input?.sourceId,
      sourceType: input?.sourceType,
      sortBy: input?.sortBy === "publishedAt" ? "publishedAt" : "assessedAt",
      limit: String(input?.limit ?? 50),
    }),
  ]);

  return {
    sources: (sourcesPayload.items ?? []).map(normalizeRatedArticleSource).filter((item): item is AdminRatedArticleSource => Boolean(item)),
    articles: (articlesPayload.items ?? []).map(normalizeRatedArticle).filter((item): item is AdminRatedArticle => Boolean(item)),
  };
}

function summarizeFailureReasons(
  records: Array<{
    errorCode: string | null;
    requestedAt: Date;
  }>,
) {
  const grouped = new Map<
    string,
    {
      count: number;
      lastOccurredAt: string | null;
    }
  >();

  for (const record of records) {
    const key = record.errorCode ?? "UNKNOWN_ERROR";
    const existing = grouped.get(key);

    if (existing) {
      existing.count += 1;
      if (!existing.lastOccurredAt || record.requestedAt.toISOString() > existing.lastOccurredAt) {
        existing.lastOccurredAt = record.requestedAt.toISOString();
      }
      continue;
    }

    grouped.set(key, {
      count: 1,
      lastOccurredAt: record.requestedAt.toISOString(),
    });
  }

  return Array.from(grouped.entries())
    .map(([errorCode, value]) => ({
      errorCode,
      count: value.count,
      lastOccurredAt: value.lastOccurredAt,
    }))
    .sort((left, right) => right.count - left.count)
    .slice(0, 5);
}

function normalizeFeedbackTypeFilter(value: string | undefined) {
  if (!value) {
    return undefined;
  }

  if (value === "liked_source" || value === "disliked_source" || value === "bug" || value === "other") {
    return value;
  }

  throw new AdminError("反馈类型筛选不合法");
}

function toAdminFeedbackItem(feedback: {
  id: string;
  userId: string | null;
  feedbackType: string;
  sourceKind: string | null;
  sourceName: string | null;
  sourceUrl: string | null;
  message: string;
  createdAt: Date;
  user: {
    email: string;
  } | null;
}): AdminFeedbackItem {
  return {
    id: feedback.id,
    userId: feedback.userId,
    userEmail: feedback.user?.email ?? null,
    feedbackType: normalizeFeedbackTypeFilter(feedback.feedbackType) ?? "other",
    sourceKind:
      feedback.sourceKind === "wechat" || feedback.sourceKind === "website" || feedback.sourceKind === "other" ? feedback.sourceKind : null,
    sourceName: feedback.sourceName,
    sourceUrl: feedback.sourceUrl,
    message: feedback.message,
    createdAt: feedback.createdAt.toISOString(),
  };
}

function ensureDatabaseConfigured() {
  if (!hasDatabaseConnectionString()) {
    throw new AdminError("后端进程未加载 DATABASE_URL，请重启后端服务。", 503);
  }
}

async function requestArticleHubList(
  baseUrl: string,
  pathname: string,
  params?: Record<string, string | undefined>,
): Promise<ArticleHubListResponse> {
  const url = new URL(pathname, baseUrl.replace(/\/$/, ""));

  for (const [key, value] of Object.entries(params ?? {})) {
    if (value) {
      url.searchParams.set(key, value);
    }
  }

  const apiKey = process.env.ARTICLE_SOURCE_HUB_API_KEY?.trim() || process.env.ARTICLE_HUB_API_KEY?.trim();
  const response = await fetch(url, {
    headers: {
      Accept: "application/json",
      ...(apiKey ? { "X-Article-Hub-Key": apiKey } : {}),
    },
  });
  const payload = (await response.json().catch(() => null)) as ArticleHubListResponse | null;

  if (!response.ok || payload?.ok === false) {
    throw new AdminError(payload?.error || payload?.message || `Article Source Hub 请求失败：HTTP ${response.status}`, response.ok ? 502 : response.status);
  }

  return payload ?? {};
}

function normalizeRatedArticleSource(item: unknown): AdminRatedArticleSource | null {
  if (!item || typeof item !== "object") {
    return null;
  }

  const record = item as Record<string, unknown>;
  const id = readString(record.id);
  const name = readString(record.name);
  const type = readString(record.type);

  if (!id || !name || !type) {
    return null;
  }

  return {
    id,
    name,
    type,
    enabled: record.enabled === true,
  };
}

function normalizeRatedArticle(item: unknown): AdminRatedArticle | null {
  if (!item || typeof item !== "object") {
    return null;
  }

  const record = item as Record<string, unknown>;
  const id = readString(record.id);
  const sourceId = readString(record.sourceId);
  const title = readString(record.title);
  const originalTitle = readString(record.originalTitle);
  const url = readString(record.url);
  const sourceName = readString(record.sourceName);
  const sourceType = readString(record.sourceType);

  if (!id || !sourceId || !title || !url || !sourceName || !sourceType) {
    return null;
  }

  const scoreImportance = readNumber(record.scoreImportance);
  const scoreTimeliness = readNumber(record.scoreTimeliness);
  const scoreAccessibility = readNumber(record.scoreAccessibility);
  const scoreCredibility = readNumber(record.scoreCredibility);

  return {
    id,
    sourceId,
    title,
    originalTitle: originalTitle ?? null,
    url,
    sourceName,
    sourceType,
    publishedAt: readString(record.publishedAt) ?? null,
    assessedAt: readString(record.assessedAt) ?? null,
    primaryThemeKey: readString(record.primaryThemeKey) ?? "unknown",
    aiSummary: readString(record.aiSummary) ?? readString(record.snippet) ?? null,
    tags: Array.isArray(record.tags) ? record.tags.filter((tag): tag is string => typeof tag === "string") : [],
    qualityScore: calculateRatedArticleTotalScore({
      scoreImportance,
      scoreTimeliness,
      scoreAccessibility,
      scoreCredibility,
    }),
    scoreImportance,
    scoreTimeliness,
    scoreAccessibility,
    scoreCredibility,
  };
}

function calculateRatedArticleTotalScore(input: {
  scoreImportance: number;
  scoreTimeliness: number;
  scoreAccessibility: number;
  scoreCredibility: number;
}) {
  return Number(
    (
      input.scoreImportance * 0.3 +
      input.scoreTimeliness * 0.3 +
      input.scoreAccessibility * 0.15 +
      input.scoreCredibility * 0.25
    ).toFixed(2),
  );
}

function readString(value: unknown) {
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

function readNumber(value: unknown) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function readBearerToken(authHeader: string | undefined) {
  if (!authHeader?.startsWith("Bearer ")) {
    return "";
  }

  return authHeader.slice("Bearer ".length).trim();
}

function createUnsubscribeUrl(token: string) {
  return `${getBackendPublicUrl().replace(/\/$/, "")}/api/unsubscribe?token=${encodeURIComponent(token)}`;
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

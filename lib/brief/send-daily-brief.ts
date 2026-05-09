import type {
  DailyBrief,
  DailyBriefSection,
  SectionSearchResults,
  SendBriefErrorCode,
  SendBriefErrorResponse,
  SendBriefResponse,
  SendBriefSuccessResponse,
} from "./types.ts";
import { createMockBrief } from "./mock-brief.ts";
import {
  createSendRecord,
  markGenerationStarted,
  markGenerationSucceeded,
  markSendFailed,
  markSendingStarted,
  markSendSucceeded,
} from "./send-records.ts";
import { isMockModeEnabled } from "../config/env.ts";
import { renderBriefEmailHtml } from "../email/render-brief-email-html.ts";
import { generateWithDeepSeek } from "../vendors/deepseek.ts";
import { sendWithResend } from "../vendors/resend.ts";
import { searchWithZhipuRequest } from "../vendors/zhipu-search.ts";
import { getBeijingDate } from "./date.ts";

export type SendDailyBriefOptions = {
  idempotencyKey?: string;
  runId?: string;
  userId?: string;
  unsubscribeUrl?: string;
};

export function createRunId() {
  const date = getBeijingDate();
  const nonce = Math.random().toString(36).slice(2, 8);
  return `brief_${date}_${nonce}`;
}

export function validateSendBriefInput(runId: string, recipientEmail: string) {
  const normalizedEmail = recipientEmail.trim();
  const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

  if (!emailPattern.test(normalizedEmail)) {
    throw createFailure(runId, "validate", "INVALID_RECIPIENT_EMAIL", "收件邮箱格式不合法");
  }

  return normalizedEmail;
}

export async function sendDailyBrief(
  recipientEmail: string,
  options: SendDailyBriefOptions = {},
): Promise<SendBriefResponse> {
  const runId = options.runId ?? createRunId();

  try {
    await createSendRecord(runId, recipientEmail.trim(), options.userId);
    const normalizedEmail = validateSendBriefInput(runId, recipientEmail);
    const date = getBeijingDate();

    if (isMockModeEnabled()) {
      const result = createMockSuccess(runId, normalizedEmail, date);
      await markSendSucceeded(result);
      return result;
    }

    ensureConfigured(runId);

    const searchResults = await withFailureMapping(
      runId,
      "search",
      "ZHIPU_SEARCH_FAILED",
      "智谱搜索失败",
      () => searchDailyBriefSources(date),
    );

    await markGenerationStarted(runId);
    const brief = await withFailureMapping(
      runId,
      "generate",
      "DEEPSEEK_REQUEST_FAILED",
      "DeepSeek 生成失败",
      () => generateDailyBrief(runId, date, searchResults),
    );
    await markGenerationSucceeded(runId, brief);

    const html = await withFailureMapping(
      runId,
      "render",
      "EMAIL_RENDER_FAILED",
      "邮件 HTML 渲染失败",
      async () =>
        renderBriefEmailHtml(brief, {
          unsubscribeUrl: options.unsubscribeUrl,
        }),
    );

    await markSendingStarted(runId);
    const emailResult = await withFailureMapping(
      runId,
      "send",
      "RESEND_SEND_FAILED",
      "Resend 发送失败",
      () =>
        sendWithResend({
          from: process.env.EMAIL_FROM?.trim() ?? "",
          to: normalizedEmail,
          subject: `今日晨报 ${date}`,
          html,
          idempotencyKey: options.idempotencyKey ?? runId,
        }),
    );

    const result: SendBriefSuccessResponse = {
      ok: true,
      runId,
      emailId: emailResult.emailId,
      status: "sent",
      brief,
    };
    await markSendSucceeded(result);
    return result;
  } catch (error) {
    if (isSendBriefError(error)) {
      await markSendFailed(error);
      return error;
    }

    const result = createFailure(runId, "send", "UNKNOWN_ERROR", "发送流程发生未识别错误");
    await markSendFailed(result);
    return result;
  }
}

function createMockSuccess(
  runId: string,
  normalizedEmail: string,
  date: string,
): SendBriefSuccessResponse {
  const brief = createMockBrief(date);
  const mockEmailId = `mock_${normalizedEmail.replace(/[^a-zA-Z0-9]/g, "").slice(0, 12) || "brief"}`;

  return {
    ok: true,
    runId,
    emailId: mockEmailId,
    status: "sent",
    brief,
  };
}

function ensureConfigured(runId: string) {
  if (!process.env.RESEND_API_KEY?.trim()) {
    throw createFailure(runId, "send", "MISSING_RESEND_API_KEY", "缺少 RESEND_API_KEY");
  }

  if (!process.env.EMAIL_FROM?.trim()) {
    throw createFailure(runId, "send", "MISSING_EMAIL_FROM", "缺少 EMAIL_FROM");
  }

  if (!process.env.ZHIPU_API_KEY?.trim()) {
    throw createFailure(runId, "search", "MISSING_ZHIPU_API_KEY", "缺少 ZHIPU_API_KEY");
  }

  if (!process.env.DEEPSEEK_API_KEY?.trim()) {
    throw createFailure(runId, "generate", "MISSING_DEEPSEEK_API_KEY", "缺少 DEEPSEEK_API_KEY");
  }
}

async function searchDailyBriefSources(date: string): Promise<SectionSearchResults[]> {
  const queries = buildSearchQueries(date);
  const results = await Promise.all(
    queries.map(async (section) => ({
      key: section.key,
      title: section.title,
      query: section.queries[0].query,
      results: await searchSectionWithFallback(section),
    })),
  );

  for (const section of results) {
    if (section.results.length === 0) {
      throw new Error(`${section.title} 栏目没有拿到任何搜索结果`);
    }
  }

  return results;
}

function buildSearchQueries(date: string) {
  return [
    {
      key: "tech" as const,
      title: "科技" as const,
      queries: [
        { query: `${date} 最近24小时 AI 互联网 芯片 创业公司 重要科技新闻`, recencyFilter: "oneDay" },
        { query: `最近24小时 AI 互联网 芯片 创业公司 重要科技新闻`, recencyFilter: "oneDay" },
        { query: `AI 互联网 芯片 创业公司 重要科技新闻`, recencyFilter: undefined },
      ],
    },
    {
      key: "world" as const,
      title: "全球" as const,
      queries: [
        { query: `${date} 最近24小时 国际政治 宏观经济 地缘冲突 全球重要新闻`, recencyFilter: "oneDay" },
        { query: `最近24小时 国际政治 宏观经济 地缘冲突 全球重要新闻`, recencyFilter: "oneDay" },
        { query: `最近24小时 国际新闻 环球要闻 突发 国际局势`, recencyFilter: "oneDay" },
        { query: `国际政治 宏观经济 地缘冲突 全球重要新闻`, recencyFilter: undefined },
        { query: `国际新闻 环球要闻 国际局势`, recencyFilter: undefined },
      ],
    },
    {
      key: "football" as const,
      title: "足球" as const,
      queries: [
        { query: `${date} 最近24小时 五大联赛 欧冠 国家队 转会 足球新闻 比赛结果 赛程`, recencyFilter: "oneDay" },
        { query: `最近24小时 五大联赛 欧冠 国家队 转会 足球新闻 比赛结果 赛程`, recencyFilter: "oneDay" },
        { query: `五大联赛 欧冠 国家队 转会 足球新闻 比赛结果 赛程`, recencyFilter: undefined },
      ],
    },
  ];
}

async function searchSectionWithFallback(section: {
  key: "tech" | "world" | "football";
  title: "科技" | "全球" | "足球";
  queries: Array<{ query: string; recencyFilter?: string }>;
}) {
  const merged = new Map<string, SectionSearchResults["results"][number]>();

  for (const queryConfig of section.queries) {
    const results = await searchWithZhipuRequest({
      query: queryConfig.query,
      count: 10,
      recencyFilter: queryConfig.recencyFilter,
    });

    for (const item of results) {
      const dedupeKey = item.url || item.title;
      if (!merged.has(dedupeKey)) {
        merged.set(dedupeKey, item);
      }
    }

    if (merged.size >= 5) {
      break;
    }
  }

  return Array.from(merged.values()).slice(0, 5);
}

async function generateDailyBrief(
  runId: string,
  date: string,
  searchResults: SectionSearchResults[],
): Promise<DailyBrief> {
  const rawText = await generateWithDeepSeek([
    {
      role: "system",
      content:
        "你是中文每日晨报编辑。只输出合法 JSON，不要输出 Markdown。内容必须基于用户提供的搜索结果，不能编造来源链接。",
    },
    {
      role: "user",
      content: buildWritingPrompt(date, searchResults),
    },
  ]);

  const parsed = parseBriefJson(runId, rawText);
  return validateDailyBrief(runId, parsed);
}

function buildWritingPrompt(date: string, searchResults: SectionSearchResults[]) {
  return `
请根据以下搜索结果生成一份中文每日晨报。

固定主题：科技、全球新闻、足球。
日期：${date}，使用北京时间。

要求：
1. 输出必须是一个 JSON object。
2. JSON 结构必须完全匹配：
{
  "date": "YYYY-MM-DD",
  "title": "科技、全球与足球每日晨报",
  "openingSummary": "3到5句话的开场摘要",
  "sections": [
    {
      "key": "tech",
      "title": "科技",
      "items": [
        {
          "title": "新闻标题",
          "summary": "简洁摘要",
          "whyItMatters": "为什么重要",
          "sourceName": "来源名称",
          "sourceUrl": "https://example.com"
        }
      ]
    }
  ],
  "finalTakeaway": "一句今日重点总结"
}
3. sections 必须包含 tech、world、football 三个栏目。
4. 优先每个栏目 3 到 5 条；如果某个栏目提供的搜索结果不足 3 条，可以输出 1 到 2 条，但不能编造。
5. 每条 sourceUrl 必须来自下面搜索结果，不能编造。
6. 语言简洁，适合早晨邮件快速阅读。

搜索结果：
${JSON.stringify(searchResults, null, 2)}
`;
}

function parseBriefJson(runId: string, rawText: string): unknown {
  try {
    return JSON.parse(rawText);
  } catch {
    throw createFailure(runId, "generate", "DEEPSEEK_INVALID_JSON", "DeepSeek 返回内容不是合法 JSON");
  }
}

function validateDailyBrief(runId: string, value: unknown): DailyBrief {
  if (!isRecord(value)) {
    throw createFailure(runId, "generate", "BRIEF_SCHEMA_INVALID", "晨报 JSON 结构不是对象");
  }

  const sections = value.sections;

  if (
    typeof value.date !== "string" ||
    typeof value.title !== "string" ||
    typeof value.openingSummary !== "string" ||
    typeof value.finalTakeaway !== "string" ||
    !Array.isArray(sections)
  ) {
    throw createFailure(runId, "generate", "BRIEF_SCHEMA_INVALID", "晨报 JSON 缺少必要字段");
  }

  const validatedSections = sections.map((section) => validateDailyBriefSection(runId, section));
  const sectionKeys = new Set(validatedSections.map((section) => section.key));

  if (!sectionKeys.has("tech") || !sectionKeys.has("world") || !sectionKeys.has("football")) {
    throw createFailure(runId, "generate", "BRIEF_SCHEMA_INVALID", "晨报必须包含科技、全球、足球三个栏目");
  }

  return {
    date: value.date,
    title: value.title,
    openingSummary: value.openingSummary,
    sections: validatedSections,
    finalTakeaway: value.finalTakeaway,
  };
}

function validateDailyBriefSection(runId: string, value: unknown): DailyBriefSection {
  if (!isRecord(value) || !Array.isArray(value.items)) {
    throw createFailure(runId, "generate", "BRIEF_SCHEMA_INVALID", "晨报栏目结构不合法");
  }

  if (value.key !== "tech" && value.key !== "world" && value.key !== "football") {
    throw createFailure(runId, "generate", "BRIEF_SCHEMA_INVALID", "晨报栏目 key 不合法");
  }

  if (value.title !== "科技" && value.title !== "全球" && value.title !== "足球") {
    throw createFailure(runId, "generate", "BRIEF_SCHEMA_INVALID", "晨报栏目 title 不合法");
  }

  const items = value.items.map((item) => {
    if (!isRecord(item)) {
      throw createFailure(runId, "generate", "BRIEF_SCHEMA_INVALID", "晨报条目结构不合法");
    }

    if (
      typeof item.title !== "string" ||
      typeof item.summary !== "string" ||
      typeof item.whyItMatters !== "string" ||
      typeof item.sourceUrl !== "string"
    ) {
      throw createFailure(runId, "generate", "BRIEF_SCHEMA_INVALID", "晨报条目缺少必要字段");
    }

    return {
      title: item.title,
      summary: item.summary,
      whyItMatters: item.whyItMatters,
      sourceName: typeof item.sourceName === "string" ? item.sourceName : undefined,
      sourceUrl: item.sourceUrl,
    };
  });

  if (items.length < 1 || items.length > 5) {
    throw createFailure(runId, "generate", "BRIEF_SCHEMA_INVALID", "每个栏目必须包含 1 到 5 条内容");
  }

  return {
    key: value.key,
    title: value.title,
    items,
  };
}

async function withFailureMapping<T>(
  runId: string,
  failedStep: SendBriefErrorResponse["failedStep"],
  errorCode: SendBriefErrorCode,
  prefix: string,
  task: () => Promise<T>,
): Promise<T> {
  try {
    return await task();
  } catch (error) {
    if (isSendBriefError(error)) {
      throw error;
    }

    const message = error instanceof Error ? error.message : "未知错误";
    throw createFailure(runId, failedStep, errorCode, `${prefix}：${message}`);
  }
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

function isSendBriefError(error: unknown): error is SendBriefErrorResponse {
  return Boolean(
    error &&
      typeof error === "object" &&
      "ok" in error &&
      "status" in error &&
      "failedStep" in error,
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

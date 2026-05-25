import type {
  ArticleCandidate,
  DailyBrief,
  DailyBriefSection,
  SectionSearchMeta,
  SectionSearchResults,
  SendBriefErrorCode,
  SendBriefErrorResponse,
  SendBriefResponse,
  SendBriefSuccessResponse,
  SearchResult,
} from "./types.ts";
import type { UserBriefPreferences } from "../auth/types.ts";
import { createMockBrief } from "./mock-brief.ts";
import {
  createSendRecord,
  markGenerationStarted,
  markGenerationSucceeded,
  markSearchCompleted,
  markSendFailed,
  markSendingStarted,
  markSendSucceeded,
} from "./send-records.ts";
import { isMockModeEnabled } from "../config/env.ts";
import { renderBriefEmailHtml } from "../email/render-brief-email-html.ts";
import { generateWithDeepSeek, type DeepSeekMessage } from "../vendors/deepseek.ts";
import { sendWithResend } from "../vendors/resend.ts";
import { fetchArticleCandidatesFromHub } from "../vendors/article-source-hub.ts";
import { searchWithZhipuRequest } from "../vendors/zhipu-search.ts";
import { getBeijingDate } from "./date.ts";
import { getDefaultTopics, getTopicsFromPreset, type BriefTopic } from "./topic-config.ts";
import { getCanonicalKeyword, normalizeKeywordToken } from "./topic-taxonomy.ts";

export type SendDailyBriefOptions = {
  idempotencyKey?: string;
  preferences?: UserBriefPreferences;
  runId?: string;
  userId?: string;
  unsubscribeUrl?: string;
};

const DEFAULT_PREFERENCES: UserBriefPreferences = {
  topicPreset: "balanced",
  includeKeywords: "",
  selectedKeywordsByTopic: {},
  customKeywordsByTopic: {},
  excludeKeywords: "",
  contentStyle: "brief",
  promptAssistEnabled: false,
  preferenceSummary: "",
  preferredSources: "",
};

const DEFAULT_DEEPSEEK_GENERATION_MODEL = "deepseek-v4-pro";
const DEEPSEEK_SECTION_MAX_TOKENS = 3000;
const DEEPSEEK_SUMMARY_MAX_TOKENS = 1200;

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

    const searchedSources = await withFailureMapping(
      runId,
      "search",
      "ZHIPU_SEARCH_FAILED",
      "素材检索失败",
      () => selectDailyBriefSources(options.preferences),
    );
    await markSearchCompleted(runId, searchedSources.meta);

    await markGenerationStarted(runId);
    const brief = await withFailureMapping(
      runId,
      "generate",
      "DEEPSEEK_REQUEST_FAILED",
      "DeepSeek 生成失败",
      () => generateDailyBrief(runId, date, searchedSources.sections, options.preferences),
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

type SelectedSources = {
  sections: SectionSearchResults[];
  meta: SectionSearchMeta[];
};

async function selectDailyBriefSources(preferencesInput?: UserBriefPreferences): Promise<SelectedSources> {
  const preferences = resolvePreferences(preferencesInput);
  const topics = getSelectedTopics(preferences);
  const targetCount = getTargetItemCount(preferences.contentStyle);
  const sections = await Promise.all(
    topics.map((topic) => selectTopicSources(topic, getKeywordsForTopic(preferences, topic.key), targetCount, preferences)),
  );
  const usableSections = sections.filter((section) => section.results.length > 0);
  const totalResults = usableSections.reduce((count, section) => count + section.results.length, 0);

  if (usableSections.length === 0 || totalResults < 1) {
    throw new Error("最近 24 小时没有可用素材，已停止生成。");
  }

  return {
    sections: usableSections,
    meta: sections.map((section) => section.meta).filter((meta): meta is SectionSearchMeta => Boolean(meta)),
  };
}

async function selectTopicSources(
  topic: BriefTopic,
  includeKeywords: string[],
  targetCount: number,
  preferences: UserBriefPreferences,
): Promise<SectionSearchResults> {
  const hubCandidates = await loadHubCandidates(topic.key, targetCount * 4);
  const rankedHubCandidates = rankArticleCandidates(hubCandidates, includeKeywords);
  const selected = rankedHubCandidates.slice(0, targetCount);
  const missingCount = Math.max(0, targetCount - selected.length);
  const fallbackResults = missingCount > 0 ? await loadFallbackResults(topic, missingCount, preferences) : [];
  const fallbackCandidates = fallbackResults.map((item, index) => fallbackToCandidate(topic.key, item, index));
  const results = [...selected, ...fallbackCandidates].slice(0, targetCount);

  return {
    key: topic.key,
    title: topic.title,
    query: topic.title,
    results,
    meta: {
      provider: "article-source-hub+zhipu-fallback",
      sectionKey: topic.key,
      sectionTitle: topic.title,
      requestedQueries: missingCount > 0 ? 2 : 1,
      rawCount: hubCandidates.length + fallbackResults.length,
      freshCount: results.length,
      inferredFreshCount: fallbackResults.length,
      staleDropped: 0,
      undatedDropped: 0,
      excludedDropped: 0,
      dedupedCount: results.length,
      fallbackRequests: missingCount > 0 ? 1 : 0,
    },
  };
}

async function loadHubCandidates(themeKey: string, limit: number) {
  if (!process.env.ARTICLE_SOURCE_HUB_BASE_URL?.trim()) {
    return [];
  }

  return fetchArticleCandidatesFromHub({
    themeKey,
    since: "24h",
    limit,
  }).catch((error) => {
    console.error("[article-source-hub] candidate request failed", {
      themeKey,
      message: error instanceof Error ? error.message : String(error),
    });
    return [] satisfies ArticleCandidate[];
  });
}

async function loadFallbackResults(topic: BriefTopic, count: number, preferences: UserBriefPreferences) {
  if (!process.env.ZHIPU_API_KEY?.trim()) {
    return [];
  }

  const query = `${topic.title} 最新消息`;
  const results = await searchWithZhipuRequest({
    query,
    count: Math.max(count, 3),
    recencyFilter: "oneDay",
    contentSize: preferences.contentStyle === "deep" ? "high" : "medium",
  }).catch((error) => {
    console.error("[zhipu-search] fallback failed", {
      topic: topic.key,
      message: error instanceof Error ? error.message : String(error),
    });
    return [] satisfies SearchResult[];
  });

  return results.slice(0, count);
}

function rankArticleCandidates(candidates: ArticleCandidate[], includeKeywords: string[]) {
  return candidates
    .map((candidate) => {
      const preferenceScore = getPreferenceScore(candidate, includeKeywords);
      const finalScore = Number((candidate.qualityScore * 0.7 + preferenceScore * 0.3).toFixed(2));

      return {
        ...candidate,
        preferenceScore,
        finalScore,
      };
    })
    .sort((left, right) => (right.finalScore ?? 0) - (left.finalScore ?? 0));
}

function getPreferenceScore(candidate: ArticleCandidate, includeKeywords: string[]) {
  if (includeKeywords.length === 0) {
    return 0;
  }

  const tags = new Set(candidate.tags.map(normalizeKeywordForMatch));
  return includeKeywords.some((keyword) => tags.has(normalizeKeywordForMatch(keyword))) ? 100 : 0;
}

function fallbackToCandidate(themeKey: string, item: SearchResult, index: number): ArticleCandidate {
  return {
    ...item,
    id: `fallback-${themeKey}-${index}-${item.url || item.title}`,
    aiSummary: item.snippet,
    primaryThemeKey: themeKey,
    tags: [],
    qualityScore: 60,
    scoreImportance: 60,
    scoreTimeliness: 60,
    scoreAccessibility: 60,
    scoreCredibility: 60,
    preferenceScore: 0,
    finalScore: 42,
  };
}

async function generateDailyBrief(
  runId: string,
  date: string,
  searchResults: SectionSearchResults[],
  preferencesInput?: UserBriefPreferences,
): Promise<DailyBrief> {
  const preferences = resolvePreferences(preferencesInput);
  const sections = await Promise.all(
    searchResults.map((sectionResults) => generateDailyBriefSection(runId, date, sectionResults, preferences)),
  );
  const summary = await generateDailyBriefSummary(runId, date, sections, preferences);

  return {
    date,
    title: summary.title,
    openingSummary: summary.openingSummary,
    sections,
    finalTakeaway: summary.finalTakeaway,
  };
}

async function generateDailyBriefSection(
  runId: string,
  date: string,
  sectionResults: SectionSearchResults,
  preferences: UserBriefPreferences,
): Promise<DailyBriefSection> {
  const rawText = await generateWithDeepSeek(buildSectionGenerationMessages(date, sectionResults, preferences), {
    model: getDeepSeekSectionModel(),
    maxTokens: DEEPSEEK_SECTION_MAX_TOKENS,
  });
  const parsed = parseBriefJson(runId, rawText);
  return validateDailyBriefSection(runId, parsed, sectionResults);
}

async function generateDailyBriefSummary(
  runId: string,
  date: string,
  sections: DailyBriefSection[],
  preferences: UserBriefPreferences,
): Promise<Pick<DailyBrief, "title" | "openingSummary" | "finalTakeaway">> {
  try {
    const rawText = await generateWithDeepSeek(buildSummaryGenerationMessages(date, sections, preferences), {
      model: getDeepSeekSummaryModel(),
      maxTokens: DEEPSEEK_SUMMARY_MAX_TOKENS,
    });
    const parsed = parseBriefJson(runId, rawText);
    return validateDailyBriefSummary(runId, parsed);
  } catch (error) {
    console.error("[daily-brief] falling back to deterministic summary", {
      runId,
      reason: error instanceof Error ? error.message : String(error),
    });
    return createFallbackBriefSummary(sections);
  }
}

function buildSectionGenerationMessages(
  date: string,
  sectionResults: SectionSearchResults,
  preferences: UserBriefPreferences,
): DeepSeekMessage[] {
  const sectionKeywords = getKeywordsForTopic(preferences, sectionResults.key).join("，");

  return [
    {
      role: "system",
      content:
        "你是中文每日晨报栏目编辑。只输出合法 JSON，不要 Markdown。内容必须基于给定素材，不能编造来源链接。",
    },
    {
      role: "user",
      content: `日期：${date}
栏目：${sectionResults.title}
内容风格：${describeContentStyle(preferences.contentStyle)}
本栏目用户关注关键词：${sectionKeywords || "无"}
排除关键词：${preferences.excludeKeywords || "无"}
偏好摘要：${preferences.preferenceSummary || "无"}

请基于以下素材生成栏目 JSON：
${JSON.stringify(sectionResults.results, null, 2)}

输出 JSON schema：
{
  "key": "${sectionResults.key}",
  "title": "${sectionResults.title}",
  "items": [
    {
      "title": "新闻标题",
      "summary": "简洁摘要",
      "whyItMatters": "为什么重要",
      "sourceName": "来源名",
      "sourceUrl": "必须来自素材 url"
    }
  ]
}`,
    },
  ];
}

function buildSummaryGenerationMessages(
  date: string,
  sections: DailyBriefSection[],
  preferences: UserBriefPreferences,
): DeepSeekMessage[] {
  return [
    {
      role: "system",
      content: "你是中文每日晨报总编辑。只输出合法 JSON，不要 Markdown。只能总结已生成栏目，不能新增新闻。",
    },
    {
      role: "user",
      content: `日期：${date}
内容风格：${describeContentStyle(preferences.contentStyle)}
偏好摘要：${preferences.preferenceSummary || "无"}

已生成栏目：
${JSON.stringify(sections, null, 2)}

输出 JSON schema：
{
  "title": "晨报标题",
  "openingSummary": "2到3句开场摘要",
  "finalTakeaway": "一句今日重点"
}`,
    },
  ];
}

function ensureConfigured(runId: string) {
  if (!process.env.RESEND_API_KEY?.trim()) {
    throw createFailure(runId, "send", "MISSING_RESEND_API_KEY", "缺少 RESEND_API_KEY");
  }

  if (!process.env.EMAIL_FROM?.trim()) {
    throw createFailure(runId, "send", "MISSING_EMAIL_FROM", "缺少 EMAIL_FROM");
  }

  if (!process.env.ARTICLE_SOURCE_HUB_BASE_URL?.trim() && !process.env.ZHIPU_API_KEY?.trim()) {
    throw createFailure(runId, "search", "MISSING_ARTICLE_SOURCE_HUB_BASE_URL", "缺少 ARTICLE_SOURCE_HUB_BASE_URL 或 ZHIPU_API_KEY");
  }

  if (!process.env.DEEPSEEK_API_KEY?.trim()) {
    throw createFailure(runId, "generate", "MISSING_DEEPSEEK_API_KEY", "缺少 DEEPSEEK_API_KEY");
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

function resolvePreferences(input?: UserBriefPreferences): UserBriefPreferences {
  return {
    topicPreset: input?.topicPreset ?? DEFAULT_PREFERENCES.topicPreset,
    includeKeywords: input?.includeKeywords?.trim() ?? "",
    selectedKeywordsByTopic: normalizeKeywordMap(input?.selectedKeywordsByTopic),
    customKeywordsByTopic: normalizeKeywordMap(input?.customKeywordsByTopic),
    excludeKeywords: input?.excludeKeywords?.trim() ?? "",
    contentStyle: normalizeContentStyle(input?.contentStyle),
    promptAssistEnabled: input?.promptAssistEnabled ?? false,
    preferenceSummary: input?.preferenceSummary?.trim() ?? "",
    preferredSources: "",
  };
}

function normalizeContentStyle(value: UserBriefPreferences["contentStyle"] | undefined): UserBriefPreferences["contentStyle"] {
  if (value === "deep" || value === "standard" || value === "brief") {
    return value;
  }

  return "standard";
}

function getSelectedTopics(preferences: UserBriefPreferences) {
  const selectedTopics = getTopicsFromPreset(preferences.topicPreset);
  return selectedTopics.length > 0 ? selectedTopics : getDefaultTopics();
}

function getTargetItemCount(contentStyle: UserBriefPreferences["contentStyle"]) {
  if (contentStyle === "deep") {
    return 6;
  }

  if (contentStyle === "standard") {
    return 4;
  }

  return 2;
}

function parseKeywordList(value: string) {
  return value
    .split(/[,，\n]/)
    .map((keyword) => keyword.trim())
    .filter(Boolean);
}

function getKeywordsForTopic(preferences: UserBriefPreferences, topicKey: string) {
  const selected = preferences.selectedKeywordsByTopic[topicKey] ?? [];
  const custom = preferences.customKeywordsByTopic[topicKey] ?? [];

  if (hasTopicKeywordMaps(preferences)) {
    return dedupeKeywords([...selected, ...custom]);
  }

  return parseKeywordList(preferences.includeKeywords);
}

function hasTopicKeywordMaps(preferences: UserBriefPreferences) {
  return (
    Object.keys(preferences.selectedKeywordsByTopic).length > 0 ||
    Object.keys(preferences.customKeywordsByTopic).length > 0
  );
}

function normalizeKeywordMap(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return {};
  }

  const result: Record<string, string[]> = {};

  for (const [topicKey, keywords] of Object.entries(value)) {
    if (!Array.isArray(keywords)) {
      continue;
    }

    const normalizedKeywords = dedupeKeywords(
      keywords.filter((keyword): keyword is string => typeof keyword === "string").map(getCanonicalKeyword),
    );

    if (normalizedKeywords.length > 0) {
      result[topicKey] = normalizedKeywords;
    }
  }

  return result;
}

function dedupeKeywords(keywords: string[]) {
  return Array.from(new Set(keywords.map((keyword) => keyword.trim()).filter(Boolean))).slice(0, 120);
}

function normalizeKeywordForMatch(value: string) {
  return normalizeKeywordToken(getCanonicalKeyword(value));
}

function describeContentStyle(contentStyle: UserBriefPreferences["contentStyle"]) {
  if (contentStyle === "deep") {
    return "深度型：每个主题保留更多素材，强调背景、影响链条和后续观察。";
  }

  if (contentStyle === "standard") {
    return "标准型：每个主题选取适中数量素材，兼顾覆盖和可读性。";
  }

  return "摘要型：每个主题只保留最重要素材，适合快速扫读。";
}

function getDeepSeekSectionModel() {
  return process.env.DEEPSEEK_SECTION_MODEL?.trim() || DEFAULT_DEEPSEEK_GENERATION_MODEL;
}

function getDeepSeekSummaryModel() {
  return process.env.DEEPSEEK_SUMMARY_MODEL?.trim() || DEFAULT_DEEPSEEK_GENERATION_MODEL;
}

function parseBriefJson(runId: string, rawText: string): unknown {
  const candidates = getJsonParseCandidates(rawText);

  for (const candidate of candidates) {
    try {
      return JSON.parse(candidate);
    } catch {
      continue;
    }
  }

  const preview = rawText.trim().replace(/\s+/g, " ").slice(0, 160);
  throw createFailure(runId, "generate", "DEEPSEEK_INVALID_JSON", `DeepSeek 返回内容不是合法 JSON${preview ? `：${preview}` : ""}`);
}

function getJsonParseCandidates(rawText: string) {
  const trimmed = rawText.trim();
  const candidates = [trimmed];
  const fencedJson = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(trimmed);

  if (fencedJson?.[1]) {
    candidates.push(fencedJson[1].trim());
  }

  const firstBrace = trimmed.indexOf("{");
  const lastBrace = trimmed.lastIndexOf("}");

  if (firstBrace >= 0 && lastBrace > firstBrace) {
    candidates.push(trimmed.slice(firstBrace, lastBrace + 1));
  }

  return Array.from(new Set(candidates.filter(Boolean)));
}

function validateDailyBriefSummary(runId: string, value: unknown) {
  if (!isRecord(value)) {
    throw createFailure(runId, "generate", "BRIEF_SCHEMA_INVALID", "晨报摘要结构不是对象");
  }

  if (
    typeof value.title !== "string" ||
    typeof value.openingSummary !== "string" ||
    typeof value.finalTakeaway !== "string"
  ) {
    throw createFailure(runId, "generate", "BRIEF_SCHEMA_INVALID", "晨报摘要缺少必要字段");
  }

  return {
    title: value.title,
    openingSummary: value.openingSummary,
    finalTakeaway: value.finalTakeaway,
  };
}

function createFallbackBriefSummary(sections: DailyBriefSection[]) {
  const topicTitles = sections.map((section) => section.title).join("、") || "个性化";
  const itemCount = sections.reduce((count, section) => count + section.items.length, 0);

  return {
    title: `${topicTitles}每日晨报`,
    openingSummary: `今日晨报覆盖${topicTitles}等栏目，共整理 ${itemCount} 条已确认来源的最新进展。`,
    finalTakeaway: "今日重点请关注以上栏目中评分最高且来源明确的最新进展。",
  };
}

function validateDailyBriefSection(
  runId: string,
  value: unknown,
  expectedSection: SectionSearchResults,
): DailyBriefSection {
  if (!isRecord(value) || !Array.isArray(value.items)) {
    throw createFailure(runId, "generate", "BRIEF_SCHEMA_INVALID", "晨报栏目结构不合法");
  }

  if (value.key !== expectedSection.key || value.title !== expectedSection.title) {
    throw createFailure(runId, "generate", "BRIEF_SCHEMA_INVALID", `晨报栏目必须是 ${expectedSection.key}`);
  }

  const allowedSourceUrls = new Set(expectedSection.results.map((item) => item.url));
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

    if (!allowedSourceUrls.has(item.sourceUrl)) {
      throw createFailure(runId, "generate", "BRIEF_SCHEMA_INVALID", `晨报条目来源链接不属于栏目 ${expectedSection.key}`);
    }

    return {
      title: item.title,
      summary: item.summary,
      whyItMatters: item.whyItMatters,
      sourceName: typeof item.sourceName === "string" ? item.sourceName : undefined,
      sourceUrl: item.sourceUrl,
    };
  });

  if (items.length < 1 || items.length > expectedSection.results.length) {
    throw createFailure(runId, "generate", "BRIEF_SCHEMA_INVALID", "晨报栏目条目数量不合法");
  }

  return {
    key: expectedSection.key,
    title: expectedSection.title,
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

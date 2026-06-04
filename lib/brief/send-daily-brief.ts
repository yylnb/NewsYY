import type {
  ArticleCandidate,
  DailyBrief,
  DailyBriefItem,
  DailyBriefSection,
  SectionSearchMeta,
  SectionSearchResults,
  SendBriefCompletionResponse,
  SendBriefErrorCode,
  SendBriefErrorResponse,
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
import { getBriefEmailFrom, isMockModeEnabled } from "../config/env.ts";
import { renderBriefEmailHtml } from "../email/render-brief-email-html.ts";
import { generateWithDeepSeek, type DeepSeekMessage } from "../vendors/deepseek.ts";
import { sendWithResend } from "../vendors/resend.ts";
import { fetchArticleCandidatesFromHub, searchWithArticleSourceHubRequest } from "../vendors/article-source-hub.ts";
import { searchWithZhipuRequest } from "../vendors/zhipu-search.ts";
import { getBeijingDate } from "./date.ts";
import { getDefaultTopics, getTopicsFromPreset, type BriefTopic } from "./topic-config.ts";
import { getCanonicalKeyword, normalizeKeywordToken } from "./topic-taxonomy.ts";

export type SendDailyBriefOptions = {
  idempotencyKey?: string;
  preferences?: UserBriefPreferences;
  skipCreateRecord?: boolean;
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
  scheduledSendTime: "08:00",
  promptAssistEnabled: false,
  preferenceSummary: "",
  preferredSources: "",
};

const DEFAULT_DEEPSEEK_GENERATION_MODEL = "deepseek-v4-pro";
const DEEPSEEK_SUMMARY_MAX_TOKENS = 1200;
const BRIEF_TITLE_PREFIX = "NewsYY每日晨报 | ";
const BRIEF_TITLE_SUFFIX_MIN_LENGTH = 8;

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
): Promise<SendBriefCompletionResponse> {
  const runId = options.runId ?? createRunId();

  try {
    if (!options.skipCreateRecord) {
      await createSendRecord(runId, recipientEmail.trim(), options.userId);
    }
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
          from: getBriefEmailFrom(),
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
  const excludeKeywords = parseKeywordList(preferences.excludeKeywords);
  const rankedHubCandidates = rankArticleCandidates(hubCandidates, includeKeywords, excludeKeywords);
  const selected = rankedHubCandidates.slice(0, targetCount);
  const hubSearchMissingCount = Math.max(0, targetCount - selected.length);
  const hubSearchResults =
    hubSearchMissingCount > 0 ? await loadHubSearchFallbackResults(topic, hubSearchMissingCount, selected) : [];
  const hubSearchCandidates = hubSearchResults.map((item, index) => fallbackToCandidate(topic.key, item, `hub-search-${index}`));
  const externalMissingCount = Math.max(0, targetCount - selected.length - hubSearchCandidates.length);
  const fallbackResults = externalMissingCount > 0 ? await loadFallbackResults(topic, externalMissingCount, preferences) : [];
  const fallbackCandidates = fallbackResults.map((item, index) => fallbackToCandidate(topic.key, item, `zhipu-${index}`));
  const results = [...selected, ...hubSearchCandidates, ...fallbackCandidates].slice(0, targetCount);

  return {
    key: topic.key,
    title: topic.title,
    query: topic.title,
    results,
    meta: {
      provider: "article-source-hub+zhipu-fallback",
      sectionKey: topic.key,
      sectionTitle: topic.title,
      requestedQueries: hubSearchMissingCount > 0 ? (externalMissingCount > 0 ? 3 : 2) : 1,
      rawCount: hubCandidates.length + hubSearchResults.length + fallbackResults.length,
      freshCount: results.length,
      inferredFreshCount: fallbackResults.length,
      staleDropped: 0,
      undatedDropped: 0,
      excludedDropped: 0,
      dedupedCount: results.length,
      fallbackRequests: externalMissingCount > 0 ? 1 : 0,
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

async function loadHubSearchFallbackResults(topic: BriefTopic, count: number, existingCandidates: ArticleCandidate[]) {
  if (!process.env.ARTICLE_SOURCE_HUB_BASE_URL?.trim()) {
    return [];
  }

  const existingUrls = new Set(existingCandidates.map((candidate) => candidate.url));
  const results = await searchWithArticleSourceHubRequest({
    keyword: topic.title,
    count: Math.max(count * 3, 10),
    recencyFilter: "oneDay",
  }).catch((error) => {
    console.warn("[article-source-hub] broad fallback skipped", {
      topic: topic.key,
      message: error instanceof Error ? error.message : String(error),
    });
    return [] satisfies SearchResult[];
  });

  return results.filter((item) => item.url && !existingUrls.has(item.url)).slice(0, count);
}

function rankArticleCandidates(candidates: ArticleCandidate[], includeKeywords: string[], excludeKeywords: string[]) {
  return candidates
    .map((candidate) => {
      const preferenceScore = getPreferenceScore(candidate, includeKeywords);
      const excludedKeywordPenalty = getExcludedKeywordPenalty(candidate, excludeKeywords);
      const finalScore = Number(
        Math.max(0, candidate.qualityScore * 0.7 + preferenceScore * 0.3 - excludedKeywordPenalty).toFixed(2),
      );

      return {
        ...candidate,
        preferenceScore,
        excludedKeywordPenalty,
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

function getExcludedKeywordPenalty(candidate: ArticleCandidate, excludeKeywords: string[]) {
  if (excludeKeywords.length === 0) {
    return 0;
  }

  const tags = new Set(candidate.tags.map(normalizeKeywordForMatch));
  return excludeKeywords.some((keyword) => tags.has(normalizeKeywordForMatch(keyword))) ? 30 : 0;
}

function fallbackToCandidate(themeKey: string, item: SearchResult, suffix: string | number): ArticleCandidate {
  return {
    ...item,
    id: `fallback-${themeKey}-${suffix}-${item.url || item.title}`,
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
    maxTokens: getSectionMaxTokens(preferences.contentStyle),
  });
  const parsed = parseBriefJson(runId, rawText);
  return validateDailyBriefSection(runId, parsed, sectionResults, preferences.contentStyle);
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
    return validateDailyBriefSummary(runId, parsed, sections);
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

硬性要求：
1. 这些素材已经由系统完成 24 小时过滤、评分和用户偏好排序；不要再删除、合并或替换素材。
2. 必须输出 exactly ${sectionResults.results.length} 个 items，逐条对应上方每一条素材。
3. 每个素材的 url 必须且只能出现一次，items 顺序保持与素材顺序一致。
4. 如果多个素材属于同一事件，也要分别保留为独立 item，不要擅自合并。

单条长度要求：
${describeItemLengthRequirement(preferences.contentStyle)}
足球类素材尤其要交代比分/排名/资格变化/后续影响，不要只写一句标题复述。

输出 JSON schema：
{
  "key": "${sectionResults.key}",
  "title": "${sectionResults.title}",
  "items": [
    {
      "title": "新闻标题",
      "summary": "简洁摘要",
      "whyItMatters": "为什么重要",
      "impact": "有什么影响。标准型和深度型必须填写；摘要型可省略",
      "editorView": "主编判断。仅深度型必须填写，其他类型省略",
      "futureWatch": "未来观察。仅深度型必须填写，其他类型省略",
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

硬性要求：
1. 只能概括这些已生成栏目，不得新增、删除、改写栏目 items。
2. 不要输出 sections 或 items；栏目内容由上一阶段结果原样保留。
3. title 必须严格使用格式：NewsYY每日晨报 | xxxxx。
4. xxxxx 必须概括当天已生成栏目里的新闻主线，不要写日期、星期、年份、月份或“今日日期”。
5. xxxxx 建议至少 16 个中文字符，必须是具体新闻概括；不要只写“中文每日晨报”“每日晨报”“今日晨报”这类泛标题。
6. 如果标题包含公司名、产品名、金额、比分、排名或机构名，必须保留完整表达；宁愿标题稍长，也不要截断成半句话或半个数字。
7. openingSummary 写 3 到 5 句，交代主要栏目和最值得读者先看的变化，不要只写一句概览。

输出 JSON schema：
{
  "title": "NewsYY每日晨报 | 具体新闻主线",
  "openingSummary": "3到5句开场摘要",
  "finalTakeaway": "一句今日重点"
}`,
    },
  ];
}

function ensureConfigured(runId: string) {
  if (!process.env.RESEND_API_KEY?.trim()) {
    throw createFailure(runId, "send", "MISSING_RESEND_API_KEY", "缺少 RESEND_API_KEY");
  }

  if (!getBriefEmailFrom()) {
    throw createFailure(runId, "send", "MISSING_EMAIL_FROM", "缺少 BRIEF_EMAIL_FROM 或 EMAIL_FROM");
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
    scheduledSendTime: input?.scheduledSendTime ?? DEFAULT_PREFERENCES.scheduledSendTime,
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
    return 8;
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
    return "深度型：每个主题保留 8 条素材，单条内容要有背景、影响链条和后续观察。";
  }

  if (contentStyle === "standard") {
    return "标准型：每个主题保留 4 条素材，单条摘要写 2 到 3 句，兼顾覆盖和可读性。";
  }

  return "摘要型：每个主题保留 2 条素材，单条内容短，适合快速扫读。";
}

function getDeepSeekSectionModel() {
  return process.env.DEEPSEEK_SECTION_MODEL?.trim() || DEFAULT_DEEPSEEK_GENERATION_MODEL;
}

function getSectionMaxTokens(contentStyle: UserBriefPreferences["contentStyle"]) {
  if (contentStyle === "deep") {
    return 8000;
  }

  if (contentStyle === "standard") {
    return 4800;
  }

  return 2600;
}

function describeItemLengthRequirement(contentStyle: UserBriefPreferences["contentStyle"]) {
  if (contentStyle === "deep") {
    return "- 深度型：summary 写 3 到 5 句，约 160 到 240 个中文字符；whyItMatters 写 1 到 2 句解释重要性；impact 写 1 到 2 句解释影响；editorView 写主编判断；futureWatch 写后续观察。";
  }

  if (contentStyle === "standard") {
    return "- 标准型：summary 写 2 到 3 句，约 90 到 140 个中文字符；whyItMatters 写 1 到 2 句解释重要性；impact 必须另写 1 到 2 句解释会产生什么影响。不能把 impact 混在 whyItMatters 里，也不能写成简报型的一句话。";
  }

  return "- 摘要型：summary 写 1 到 2 句，约 45 到 80 个中文字符；whyItMatters 写 1 句，约 30 到 55 个中文字符。";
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

function validateDailyBriefSummary(runId: string, value: unknown, sections: DailyBriefSection[]) {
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
    title: normalizeBriefTitle(value.title, sections),
    openingSummary: value.openingSummary,
    finalTakeaway: value.finalTakeaway,
  };
}

function createFallbackBriefSummary(sections: DailyBriefSection[]) {
  const topicTitles = sections.map((section) => section.title).join("、") || "个性化";
  const itemCount = sections.reduce((count, section) => count + section.items.length, 0);

  return {
    title: createFallbackBriefTitle(sections),
    openingSummary: `今日晨报覆盖${topicTitles}等栏目，共整理 ${itemCount} 条已确认来源的最新进展。`,
    finalTakeaway: "今日重点请关注以上栏目中评分最高且来源明确的最新进展。",
  };
}

function normalizeBriefTitle(value: string, sections: DailyBriefSection[]) {
  const rawTitle = value.trim().replace(/\s+/g, " ");
  const rawSuffix = rawTitle.startsWith(BRIEF_TITLE_PREFIX)
    ? rawTitle.slice(BRIEF_TITLE_PREFIX.length)
    : rawTitle
        .replace(/^NewsYY\s*每日晨报\s*[|｜:：-]?\s*/i, "")
        .replace(/^中文每日晨报\s*[|｜:：-]?\s*/i, "")
        .replace(/^每日晨报\s*[|｜:：-]?\s*/i, "")
        .replace(/^今日晨报\s*[|｜:：-]?\s*/i, "");
  const suffix = sanitizeBriefTitleSuffix(rawSuffix);

  if (isUsableBriefTitleSuffix(suffix)) {
    return `${BRIEF_TITLE_PREFIX}${suffix}`;
  }

  return createFallbackBriefTitle(sections);
}

function sanitizeBriefTitleSuffix(value: string) {
  return value
    .replace(/20\d{2}年\d{1,2}月\d{1,2}日/g, "")
    .replace(/\d{1,2}月\d{1,2}日/g, "")
    .replace(/20\d{2}[-/.]\d{1,2}[-/.]\d{1,2}/g, "")
    .replace(/星期[一二三四五六日天]/g, "")
    .replace(/^[|｜:：\-\s]+|[|｜:：\-\s]+$/g, "")
    .replace(/\s+/g, "");
}

function isUsableBriefTitleSuffix(value: string) {
  if (value.length < BRIEF_TITLE_SUFFIX_MIN_LENGTH) {
    return false;
  }

  return !/^(中文)?(每日|今日)?晨报$/.test(value) && !isLikelyTruncatedBriefTitleSuffix(value);
}

function isLikelyTruncatedBriefTitleSuffix(value: string) {
  return /(?:融资|募资|投资|估值|市值|收入|营收|利润|亏损|收购|并购|增长|下跌|上涨|售价|报价|合同|订单)[^，。；：、,.!?！？]{0,20}\d+(?:\.\d+)?$/.test(
    value,
  );
}

function createFallbackBriefTitle(sections: DailyBriefSection[]) {
  const firstItemTitle = sections.flatMap((section) => section.items).find((item) => item.title.trim())?.title ?? "";
  const suffixFromItem = sanitizeBriefTitleSuffix(firstItemTitle).replace(/[《》"'“”‘’]/g, "");

  if (suffixFromItem.length >= BRIEF_TITLE_SUFFIX_MIN_LENGTH) {
    return `${BRIEF_TITLE_PREFIX}${suffixFromItem}`;
  }

  const topicTitles = sections.map((section) => section.title).filter(Boolean).join("、") || "个性化";
  return `${BRIEF_TITLE_PREFIX}${topicTitles}焦点速览`;
}

function validateDailyBriefSection(
  runId: string,
  value: unknown,
  expectedSection: SectionSearchResults,
  contentStyle: UserBriefPreferences["contentStyle"],
): DailyBriefSection {
  if (!isRecord(value) || !Array.isArray(value.items)) {
    throw createFailure(runId, "generate", "BRIEF_SCHEMA_INVALID", "晨报栏目结构不合法");
  }

  if (value.key !== expectedSection.key || value.title !== expectedSection.title) {
    throw createFailure(runId, "generate", "BRIEF_SCHEMA_INVALID", `晨报栏目必须是 ${expectedSection.key}`);
  }

  const allowedSourceUrls = new Set(expectedSection.results.map((item) => item.url));
  const generatedByUrl = new Map<string, DailyBriefItem>();

  for (const item of value.items) {
    if (!isRecord(item)) {
      throw createFailure(runId, "generate", "BRIEF_SCHEMA_INVALID", "晨报条目结构不合法");
    }

    if (typeof item.sourceUrl !== "string") {
      throw createFailure(runId, "generate", "BRIEF_SCHEMA_INVALID", "晨报条目缺少必要字段");
    }

    if (!allowedSourceUrls.has(item.sourceUrl)) {
      throw createFailure(runId, "generate", "BRIEF_SCHEMA_INVALID", `晨报条目来源链接不属于栏目 ${expectedSection.key}`);
    }

    if (generatedByUrl.has(item.sourceUrl)) {
      continue;
    }

    const source = expectedSection.results.find((expected) => expected.url === item.sourceUrl);
    const fallback = source ? createFallbackBriefItem(source, contentStyle) : undefined;

    generatedByUrl.set(item.sourceUrl, {
      title: typeof item.title === "string" && item.title.trim() ? item.title : fallback?.title ?? item.sourceUrl,
      summary: typeof item.summary === "string" && item.summary.trim() ? item.summary : fallback?.summary ?? "",
      whyItMatters:
        typeof item.whyItMatters === "string" && item.whyItMatters.trim()
          ? item.whyItMatters
          : fallback?.whyItMatters ?? "",
      impact: readOptionalText(item.impact) ?? fallback?.impact,
      editorView: readOptionalText(item.editorView) ?? fallback?.editorView,
      futureWatch: readOptionalText(item.futureWatch) ?? fallback?.futureWatch,
      sourceName: typeof item.sourceName === "string" && item.sourceName.trim() ? item.sourceName : fallback?.sourceName,
      sourceUrl: item.sourceUrl,
    });
  }

  const items = expectedSection.results.map((source) => generatedByUrl.get(source.url) ?? createFallbackBriefItem(source, contentStyle));

  if (items.length !== expectedSection.results.length) {
    throw createFailure(runId, "generate", "BRIEF_SCHEMA_INVALID", "晨报栏目条目数量不合法");
  }

  return {
    key: expectedSection.key,
    title: expectedSection.title,
    items,
  };
}

function createFallbackBriefItem(source: SearchResult, contentStyle: UserBriefPreferences["contentStyle"]): DailyBriefItem {
  return {
    title: source.title,
    summary: source.snippet || source.title,
    whyItMatters: createFallbackWhyItMatters(contentStyle),
    impact: createFallbackImpact(contentStyle),
    editorView: createFallbackEditorView(contentStyle),
    futureWatch: createFallbackFutureWatch(contentStyle),
    sourceName: source.sourceName,
    sourceUrl: source.url,
  };
}

function createFallbackWhyItMatters(contentStyle: UserBriefPreferences["contentStyle"]) {
  if (contentStyle === "deep") {
    return "这条素材已通过 24 小时窗口、基础评分和用户偏好排序，值得在本栏目保留。后续应继续观察事件是否扩散到排名、资格、监管、商业或用户行为等更长期变量。";
  }

  if (contentStyle === "standard") {
    return "这条素材已通过 24 小时窗口、基础评分和用户偏好排序，值得在本栏目保留。它可能影响读者对赛季格局、行业变化或后续决策的判断。";
  }

  return "这条素材已通过 24 小时窗口、基础评分和用户偏好排序，值得在本栏目保留。";
}

function createFallbackImpact(contentStyle: UserBriefPreferences["contentStyle"]) {
  if (contentStyle === "deep" || contentStyle === "standard") {
    return "它可能影响读者对赛季格局、行业变化、公共议题或后续决策的判断。";
  }

  return undefined;
}

function createFallbackEditorView(contentStyle: UserBriefPreferences["contentStyle"]) {
  if (contentStyle === "deep") {
    return "主编判断是先看事件是否会从单点新闻扩散为更长期的结构变化。";
  }

  return undefined;
}

function createFallbackFutureWatch(contentStyle: UserBriefPreferences["contentStyle"]) {
  if (contentStyle === "deep") {
    return "后续重点观察排名、资格、政策、资金流向或核心当事人的下一步动作。";
  }

  return undefined;
}

function readOptionalText(value: unknown) {
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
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

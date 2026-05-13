import type {
  DailyBrief,
  DailyBriefSection,
  SectionSearchResults,
  SendBriefErrorCode,
  SendBriefErrorResponse,
  SendBriefResponse,
  SendBriefSuccessResponse,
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
import { generateWithDeepSeek } from "../vendors/deepseek.ts";
import { sendWithResend } from "../vendors/resend.ts";
import { getBeijingDate } from "./date.ts";
import { getDefaultTopics, getTopicsFromPreset } from "./topic-config.ts";
import { resolveSearchProvider, searchWithConfiguredProvider } from "./search-providers.ts";
import { matchImplicitSourcesForTopic } from "./keyword-source-config.ts";
import {
  getPreferredSourcesForTopic,
  getSourceDomainForSearch,
  summarizePreferredSources,
} from "./preferred-sources.ts";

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
  excludeKeywords: "",
  contentStyle: "brief",
  promptAssistEnabled: false,
  preferenceSummary: "",
  preferredSources: "",
};

type SearchQueryConfig = {
  query: string;
  recencyFilter?: string;
  directed?: boolean;
  sourceLayer?: "user" | "implicit" | "topic" | "fallback";
};

type SourceSearchTarget = {
  value: string;
  queryHint?: string;
  sourceName?: string;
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
      () => searchDailyBriefSources(date, options.preferences),
    );
    await markSearchCompleted(runId, searchResults.flatMap((section) => (section.meta ? [section.meta] : [])));

    await markGenerationStarted(runId);
    const brief = await withFailureMapping(
      runId,
      "generate",
      "DEEPSEEK_REQUEST_FAILED",
      "DeepSeek 生成失败",
      () => generateDailyBrief(runId, date, searchResults, options.preferences),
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

async function searchDailyBriefSources(
  date: string,
  preferencesInput?: UserBriefPreferences,
): Promise<SectionSearchResults[]> {
  const preferences = resolvePreferences(preferencesInput);
  const queries = buildSearchQueries(date, preferences);
  const allResults = await Promise.all(
    queries.map(async (section) => ({
      key: section.key,
      title: section.title,
      query: section.queries[0].query,
      results: await searchSectionWithFallback(section, preferences),
    })),
  );
  const results = allResults
    .map((section) => ({
      ...section,
      results: section.results.results,
      meta: section.results.meta,
    }))
    .filter((section) => section.results.length >= 2);

  const totalResults = results.reduce((count, section) => count + section.results.length, 0);

  if (results.length === 0 || totalResults < 3) {
    throw new Error("近 24 小时没有拿到足够高质量新闻，已停止生成，避免发送旧闻或单条低质量晨报。");
  }

  return results;
}

function buildSearchQueries(date: string, preferences: UserBriefPreferences) {
  const selectedTopics = getTopicsFromPreset(preferences.topicPreset);
  const topics = selectedTopics.length > 0 ? selectedTopics : getDefaultTopics();
  const selectedKeywords = parseKeywordList(preferences.includeKeywords);

  return topics.map((topic) => {
    const terms = topic.searchTerms.join(" ");
    const legacyFocus = getLegacyTopicFocus(topic.key, preferences.topicPreset);
    const styleFocus =
      topic.key === "football" && preferences.contentStyle === "football"
        ? " 五大联赛 欧冠 转会 国家队"
        : "";
    const queryTerms = `${terms}${legacyFocus}${styleFocus}`;
    const userDirectedSources = getPreferredSourcesForTopic(preferences.preferredSources, topic.key);
    const implicitKeywordMatches = matchImplicitSourcesForTopic(topic.key, selectedKeywords);
    const implicitKeywordSources = dedupeSourceSearchTargets(
      implicitKeywordMatches
        .filter((match) => match.sourceType === "site")
        .map((match) => ({
          value: match.value,
          queryHint: match.queryHint,
          sourceName: match.sourceName,
        })),
    ).slice(0, 8);
    const topicSuggestedSources = topic.suggestedSources ?? [];
    const sourceQueries = buildLayeredSourceQueries(queryTerms, {
      userDirectedSources,
      implicitKeywordSources,
      topicSuggestedSources,
    });
    const queries: SearchQueryConfig[] = [
      ...sourceQueries.map((query) => ({
        query: `${date} 最近24小时 今日 最新 ${query.query}`,
        recencyFilter: "oneDay",
        directed: true,
        sourceLayer: query.layer,
      })),
      {
        query: `${date} 最近24小时 今日 最新 ${queryTerms}`,
        recencyFilter: "oneDay",
        directed: false,
        sourceLayer: "fallback",
      },
      {
        query: `最近24小时 今日 最新 ${queryTerms}`,
        recencyFilter: "oneDay",
        directed: false,
        sourceLayer: "fallback",
      },
    ];

    return {
      key: topic.key,
      title: topic.title,
      metaSeed: {
        userDirectedSourceCount: userDirectedSources.length,
        implicitKeywordSourceCount: implicitKeywordSources.length,
        topicSuggestedSourceCount: topicSuggestedSources.length,
        matchedImplicitKeywords: Array.from(new Set(implicitKeywordMatches.map((match) => match.keywordLabel))),
        matchedImplicitSources: implicitKeywordMatches.map((match) => ({
          keywordLabel: match.keywordLabel,
          sourceType: match.sourceType,
          value: match.value,
          queryHint: match.queryHint,
          sourceName: match.sourceName,
        })),
      },
      queries,
    };
  });
}

async function searchSectionWithFallback(section: {
  key: string;
  title: string;
  metaSeed?: {
    userDirectedSourceCount: number;
    implicitKeywordSourceCount: number;
    topicSuggestedSourceCount: number;
    matchedImplicitKeywords: string[];
    matchedImplicitSources: Array<{
      keywordLabel: string;
      sourceType: "site" | "rss";
      value: string;
      queryHint?: string;
      sourceName?: string;
    }>;
  };
  queries: SearchQueryConfig[];
}, preferences: UserBriefPreferences) {
  const merged = new Map<string, SectionSearchResults["results"][number]>();
  const provider = resolveSearchProvider();
  const meta = {
    sectionKey: section.key,
    sectionTitle: section.title,
    provider,
    requestedQueries: 0,
    rawCount: 0,
    freshCount: 0,
    inferredFreshCount: 0,
    staleDropped: 0,
    undatedDropped: 0,
    excludedDropped: 0,
    dedupedCount: 0,
    userDirectedSourceCount: section.metaSeed?.userDirectedSourceCount ?? 0,
    implicitKeywordSourceCount: section.metaSeed?.implicitKeywordSourceCount ?? 0,
    topicSuggestedSourceCount: section.metaSeed?.topicSuggestedSourceCount ?? 0,
    userDirectedRequests: 0,
    implicitKeywordRequests: 0,
    topicSuggestedRequests: 0,
    fallbackRequests: 0,
    matchedImplicitKeywords: section.metaSeed?.matchedImplicitKeywords ?? [],
    matchedImplicitSources: section.metaSeed?.matchedImplicitSources ?? [],
  };
  let lastError: Error | null = null;

  for (const queryConfig of section.queries) {
    let results: SectionSearchResults["results"];

    try {
      meta.requestedQueries += 1;
      incrementSourceLayerRequests(meta, queryConfig.sourceLayer);
      results = await searchWithConfiguredProvider({
        query: queryConfig.query,
        count: 10,
        recencyFilter: queryConfig.recencyFilter,
      });
    } catch (error) {
      lastError = error instanceof Error ? error : new Error("未知智谱搜索错误");
      console.error("[zhipu-search] query blocked or failed", {
        section: section.key,
        query: queryConfig.query,
        recencyFilter: queryConfig.recencyFilter ?? null,
        message: lastError.message,
      });
      continue;
    }

    meta.rawCount += results.length;
    const freshness = filterFreshResults(results);
    meta.freshCount += freshness.fresh.length;
    meta.inferredFreshCount += freshness.inferredFreshCount;
    meta.staleDropped += freshness.staleDropped;
    meta.undatedDropped += freshness.undatedDropped;

    for (const item of freshness.fresh) {
      if (isExcludedByPreferences(item, preferences)) {
        meta.excludedDropped += 1;
        continue;
      }

      const dedupeKey = item.url || item.title;
      if (!merged.has(dedupeKey) && !hasSimilarTitle(merged, item.title)) {
        merged.set(dedupeKey, item);
      }
    }

    if (merged.size >= 5) {
      break;
    }
  }

  if (merged.size === 0 && lastError) {
    throw lastError;
  }

  const rankedResults = rankResultsByPreferences(Array.from(merged.values()), preferences).slice(0, 5);
  meta.dedupedCount = rankedResults.length;

  return {
    results: rankedResults,
    meta,
  };
}

async function generateDailyBrief(
  runId: string,
  date: string,
  searchResults: SectionSearchResults[],
  preferencesInput?: UserBriefPreferences,
): Promise<DailyBrief> {
  const preferences = resolvePreferences(preferencesInput);
  const rawText = await generateWithDeepSeek([
    {
      role: "system",
      content:
        "你是中文每日晨报编辑。只输出合法 JSON，不要输出 Markdown。内容必须基于用户提供的搜索结果，不能编造来源链接。",
    },
    {
      role: "user",
      content: buildWritingPrompt(date, searchResults, preferences),
    },
  ]);

  const parsed = parseBriefJson(runId, rawText);
  return validateDailyBrief(runId, parsed, searchResults);
}

function buildWritingPrompt(
  date: string,
  searchResults: SectionSearchResults[],
  preferences: UserBriefPreferences,
) {
  const availableSections = searchResults.map((section) => ({
    key: section.key,
    title: section.title,
  }));
  const topicTitles = availableSections.map((section) => section.title).join("、");
  const sectionSchema = availableSections.map((section) => ({
    key: section.key,
    title: section.title,
    items: [
      {
        title: "新闻标题",
        summary: "简洁摘要",
        whyItMatters: "为什么重要",
        sourceName: "来源名称",
        sourceUrl: "https://example.com",
      },
    ],
  }));

  return `
请根据以下搜索结果生成一份中文每日晨报。

用户选择的主题：${topicTitles || "科技、全球、足球"}。
日期：${date}，使用北京时间。
用户偏好：
- 主题选择：${describeTopicPreset(preferences.topicPreset)}
- 关注关键词：${preferences.includeKeywords || "无"}
- 排除关键词：${preferences.excludeKeywords || "无"}
- 内容风格：${describeContentStyle(preferences.contentStyle)}
- AI 偏好摘要：${preferences.preferenceSummary || "无"}
- 用户定向来源：${summarizePreferredSources(preferences.preferredSources) || "无"}

要求：
1. 输出必须是一个 JSON object。
2. JSON 结构必须完全匹配：
{
  "date": "YYYY-MM-DD",
  "title": "${topicTitles || "个性化"}每日晨报",
  "openingSummary": "3到5句话的开场摘要",
  "sections": ${JSON.stringify(sectionSchema, null, 4)},
  "finalTakeaway": "一句今日重点总结"
}
3. sections 必须且只能包含用户选择的主题栏目，key 和 title 必须与上面的结构完全一致。
4. 优先每个栏目 3 到 5 条；如果某个栏目提供的搜索结果不足 3 条，可以输出 1 到 2 条，但不能编造。
5. 每条 sourceUrl 必须来自下面搜索结果，不能编造。
6. 语言必须符合用户选择的内容风格，但 JSON 结构保持稳定。
7. 如果搜索结果命中排除关键词，除非该新闻对公共影响极大，否则不要选入最终晨报。
8. 关注关键词用于提高已有候选内容的选题优先级，不代表可以脱离搜索结果编造内容。
9. 当前是每日晨报，只能使用 freshnessStatus 为 "fresh" 的候选；不要补写旧闻、背景稿或无发布时间的内容。

搜索结果：
${JSON.stringify(searchResults, null, 2)}
`;
}

function resolvePreferences(input: UserBriefPreferences | undefined): UserBriefPreferences {
  return {
    topicPreset: input?.topicPreset ?? DEFAULT_PREFERENCES.topicPreset,
    includeKeywords: input?.includeKeywords?.trim() ?? "",
    excludeKeywords: input?.excludeKeywords?.trim() ?? "",
    contentStyle: input?.contentStyle ?? DEFAULT_PREFERENCES.contentStyle,
    promptAssistEnabled: input?.promptAssistEnabled ?? DEFAULT_PREFERENCES.promptAssistEnabled,
    preferenceSummary: input?.preferenceSummary?.trim() ?? "",
    preferredSources: input?.preferredSources?.trim() ?? "",
  };
}

function isExcludedByPreferences(
  item: SectionSearchResults["results"][number],
  preferences: UserBriefPreferences,
) {
  const excludeKeywords = parseKeywordList(preferences.excludeKeywords);

  if (excludeKeywords.length === 0) {
    return false;
  }

  const haystack = `${item.title} ${item.snippet} ${item.sourceName ?? ""}`.toLowerCase();
  return excludeKeywords.some((keyword) => haystack.includes(keyword.toLowerCase()));
}

function parseKeywordList(value: string) {
  return value
    .split(/[,，\n]/)
    .map((item) => item.trim())
    .filter(Boolean)
    .slice(0, 120);
}

function buildSourceQueries(queryTerms: string, sources: Array<string | SourceSearchTarget>) {
  return dedupeSourceSearchTargets(sources)
    .slice(0, 8)
    .map((source) => buildSourceQuery(queryTerms, source));
}

function buildLayeredSourceQueries(
  queryTerms: string,
  input: {
    userDirectedSources: string[];
    implicitKeywordSources: SourceSearchTarget[];
    topicSuggestedSources: string[];
  },
) {
  const queries: Array<{ layer: "user" | "implicit" | "topic"; query: string }> = [];
  const seenTargets = new Set<string>();

  for (const [layer, sources] of [
    ["user", input.userDirectedSources] as const,
    ["implicit", input.implicitKeywordSources] as const,
    ["topic", input.topicSuggestedSources] as const,
  ]) {
    for (const source of sources) {
      const target = normalizeSourceSearchTarget(source);

      if (!target) {
        continue;
      }

      const dedupeKey = `${target.value}|${target.queryHint ?? ""}`;

      if (seenTargets.has(dedupeKey)) {
        continue;
      }

      seenTargets.add(dedupeKey);
      queries.push({
        layer,
        query: buildSourceQuery(queryTerms, target),
      });

      if (queries.length >= 16) {
        return queries;
      }
    }
  }

  return queries;
}

function dedupeSourceSearchTargets(sources: Array<string | SourceSearchTarget>) {
  const targets: SourceSearchTarget[] = [];
  const seenTargets = new Set<string>();

  for (const source of sources) {
    const target = normalizeSourceSearchTarget(source);

    if (!target) {
      continue;
    }

    const dedupeKey = `${target.value}|${target.queryHint ?? ""}`;

    if (seenTargets.has(dedupeKey)) {
      continue;
    }

    seenTargets.add(dedupeKey);
    targets.push(target);
  }

  return targets;
}

function normalizeSourceSearchTarget(source: string | SourceSearchTarget): SourceSearchTarget | null {
  const rawValue = typeof source === "string" ? source : source.value;
  const value = getSourceDomainForSearch(rawValue);

  if (!value) {
    return null;
  }

  if (typeof source === "string") {
    return { value };
  }

  const queryHint = normalizeQueryHint(source.queryHint);
  const sourceName = source.sourceName?.trim();

  return {
    value,
    ...(queryHint ? { queryHint } : {}),
    ...(sourceName ? { sourceName } : {}),
  };
}

function buildSourceQuery(queryTerms: string, source: SourceSearchTarget) {
  return [`site:${source.value}`, source.queryHint, queryTerms].filter(Boolean).join(" ");
}

function normalizeQueryHint(value: string | undefined) {
  return value?.trim().replace(/\s+/g, " ").slice(0, 80);
}

function filterFreshResults(results: SectionSearchResults["results"]) {
  const now = new Date();
  const cutoff = new Date(now.getTime() - 24 * 60 * 60 * 1000);
  const fresh: SectionSearchResults["results"] = [];
  let inferredFreshCount = 0;
  let staleDropped = 0;
  let undatedDropped = 0;

  for (const item of results) {
    const textDate = extractPublishedAtFromText(`${item.title} ${item.snippet}`, now);
    const publishedAt = parsePublishedAt(item.publishedAt, now) ?? textDate;

    if (!publishedAt) {
      undatedDropped += 1;
      continue;
    }

    if (
      publishedAt < cutoff ||
      publishedAt > new Date(now.getTime() + 10 * 60 * 1000) ||
      containsOldYear(`${item.title} ${item.snippet}`, now)
    ) {
      staleDropped += 1;
      continue;
    }

    fresh.push({
      ...item,
      freshnessStatus: "fresh",
    });
  }

  return {
    fresh,
    inferredFreshCount,
    staleDropped,
    undatedDropped,
  };
}

function parsePublishedAt(value: string | undefined, now: Date) {
  if (!value) {
    return null;
  }

  const normalized = value.trim();
  const relativeMatch = /^(\d+)\s*(分钟|小时|天|分|时|日)前$/.exec(normalized);

  if (relativeMatch) {
    const amount = Number(relativeMatch[1]);
    const unit = relativeMatch[2];
    const multiplier = unit === "分钟" || unit === "分" ? 60 * 1000 : unit === "小时" || unit === "时" ? 60 * 60 * 1000 : 24 * 60 * 60 * 1000;
    return new Date(now.getTime() - amount * multiplier);
  }

  const chineseDateTime = /^(\d{4})年(\d{1,2})月(\d{1,2})日(?:\s*(\d{1,2}):(\d{2}))?/.exec(normalized);
  if (chineseDateTime) {
    return createBeijingDate(
      Number(chineseDateTime[1]),
      Number(chineseDateTime[2]),
      Number(chineseDateTime[3]),
      chineseDateTime[4] ? Number(chineseDateTime[4]) : 0,
      chineseDateTime[5] ? Number(chineseDateTime[5]) : 0,
    );
  }

  const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(normalized);
  if (dateOnly) {
    return createBeijingDate(Number(dateOnly[1]), Number(dateOnly[2]), Number(dateOnly[3]), 0, 0);
  }

  const parsed = new Date(normalized);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function extractPublishedAtFromText(value: string, now: Date) {
  const chineseDate = /(\d{4})年(\d{1,2})月(\d{1,2})日/.exec(value);
  if (chineseDate) {
    return createBeijingDate(Number(chineseDate[1]), Number(chineseDate[2]), Number(chineseDate[3]), 0, 0);
  }

  const isoDate = /(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/.exec(value);
  if (isoDate) {
    return createBeijingDate(Number(isoDate[1]), Number(isoDate[2]), Number(isoDate[3]), 0, 0);
  }

  const monthOnly = /(\d{4})年(\d{1,2})月/.exec(value) ?? /(\d{4})[-/.](\d{1,2})(?![-/.]\d)/.exec(value);
  if (monthOnly) {
    return createBeijingDate(Number(monthOnly[1]), Number(monthOnly[2]), 1, 0, 0);
  }

  return parsePublishedAt(value, now);
}

function containsOldYear(value: string, now: Date) {
  const currentYear = now.getUTCFullYear();
  const years = value.match(/\b20\d{2}\b/g) ?? [];
  return years.some((year) => Number(year) < currentYear);
}

function createBeijingDate(year: number, month: number, day: number, hour: number, minute: number) {
  return new Date(Date.UTC(year, month - 1, day, hour - 8, minute));
}

function hasSimilarTitle(existingItems: Map<string, SectionSearchResults["results"][number]>, title: string) {
  const normalizedTitle = normalizeTitle(title);

  for (const item of existingItems.values()) {
    const existingTitle = normalizeTitle(item.title);
    if (
      normalizedTitle === existingTitle ||
      normalizedTitle.includes(existingTitle) ||
      existingTitle.includes(normalizedTitle)
    ) {
      return true;
    }
  }

  return false;
}

function normalizeTitle(value: string) {
  return value.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
}

function rankResultsByPreferences(
  results: SectionSearchResults["results"],
  preferences: UserBriefPreferences,
) {
  const includeKeywords = parseKeywordList(preferences.includeKeywords);

  if (includeKeywords.length === 0) {
    return results;
  }

  return [...results].sort((left, right) => {
    const rightScore = getPreferenceMatchScore(right, includeKeywords);
    const leftScore = getPreferenceMatchScore(left, includeKeywords);

    if (rightScore !== leftScore) {
      return rightScore - leftScore;
    }

    return 0;
  });
}

function getPreferenceMatchScore(
  item: SectionSearchResults["results"][number],
  includeKeywords: string[],
) {
  const haystack = `${item.title} ${item.snippet} ${item.sourceName ?? ""}`.toLowerCase();

  return includeKeywords.reduce((score, keyword) => {
    if (!haystack.includes(keyword.toLowerCase())) {
      return score;
    }

    return score + 1;
  }, 0);
}

function incrementSourceLayerRequests(
  meta: {
    userDirectedRequests: number;
    implicitKeywordRequests: number;
    topicSuggestedRequests: number;
    fallbackRequests: number;
  },
  layer: "user" | "implicit" | "topic" | "fallback" | undefined,
) {
  if (layer === "user") {
    meta.userDirectedRequests += 1;
    return;
  }

  if (layer === "implicit") {
    meta.implicitKeywordRequests += 1;
    return;
  }

  if (layer === "topic") {
    meta.topicSuggestedRequests += 1;
    return;
  }

  meta.fallbackRequests += 1;
}

function describeTopicPreset(topicPreset: UserBriefPreferences["topicPreset"]) {
  if (topicPreset === "tech_focus") {
    return "科技优先，科技栏目优先选择 AI、芯片、互联网、创业公司和产品发布。";
  }

  if (topicPreset === "world_focus") {
    return "全球优先，全球栏目优先选择国际新闻、宏观经济、政策变化和市场动态。";
  }

  if (topicPreset === "football_focus") {
    return "足球优先，足球栏目优先选择重要比赛、赛程、转会和国家队动态。";
  }

  const topics = getTopicsFromPreset(topicPreset);

  if (topics.length > 0) {
    return `${topics.map((topic) => topic.title).join("、")}。每个栏目优先选择本主题下与关注关键词匹配的候选内容。`;
  }

  return "均衡覆盖科技、全球新闻和足球。";
}

function getLegacyTopicFocus(topicKey: string, topicPreset: string) {
  if (topicKey === "tech" && topicPreset === "tech_focus") {
    return " AI 芯片 大模型 创业公司 产品发布";
  }

  if (topicKey === "world" && topicPreset === "world_focus") {
    return " 国际新闻 宏观经济 政策 市场动态";
  }

  if (topicKey === "football" && topicPreset === "football_focus") {
    return " 五大联赛 欧冠 转会 国家队";
  }

  return "";
}

function describeContentStyle(contentStyle: UserBriefPreferences["contentStyle"]) {
  if (contentStyle === "deep") {
    return "深读型：每条摘要可以稍长，强调背景、影响链条和后续观察点。";
  }

  if (contentStyle === "investment") {
    return "投资型：强调公司、行业、宏观变量、风险和潜在市场影响，避免给出投资建议。";
  }

  if (contentStyle === "football") {
    return "足球专版：足球栏目更细，科技和全球栏目保持简短，优先写清比赛、积分、转会和赛程影响。";
  }

  return "简报型：语言简洁，适合早晨快速阅读。";
}

function parseBriefJson(runId: string, rawText: string): unknown {
  try {
    return JSON.parse(rawText);
  } catch {
    throw createFailure(runId, "generate", "DEEPSEEK_INVALID_JSON", "DeepSeek 返回内容不是合法 JSON");
  }
}

function validateDailyBrief(
  runId: string,
  value: unknown,
  searchResults: SectionSearchResults[],
): DailyBrief {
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

  if (validatedSections.length < 1 || validatedSections.length > 5) {
    throw createFailure(runId, "generate", "BRIEF_SCHEMA_INVALID", "晨报栏目数量必须在 1 到 5 个之间");
  }

  const expectedKeys = searchResults.map((section) => section.key);
  const sectionKeys = validatedSections.map((section) => section.key);

  if (
    expectedKeys.length !== sectionKeys.length ||
    expectedKeys.some((key) => !sectionKeys.includes(key))
  ) {
    throw createFailure(runId, "generate", "BRIEF_SCHEMA_INVALID", "晨报栏目必须与用户选择的主题一致");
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

  if (typeof value.key !== "string" || !/^[a-z_]+$/.test(value.key)) {
    throw createFailure(runId, "generate", "BRIEF_SCHEMA_INVALID", "晨报栏目 key 不合法");
  }

  if (typeof value.title !== "string" || !value.title.trim()) {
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

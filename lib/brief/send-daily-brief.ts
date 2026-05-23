import type {
  DailyBrief,
  DailyBriefSection,
  SectionSearchMeta,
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
import { generateWithDeepSeek, type DeepSeekMessage } from "../vendors/deepseek.ts";
import { sendWithResend } from "../vendors/resend.ts";
import { getBeijingDate } from "./date.ts";
import { getDefaultTopics, getTopicsFromPreset, type BriefTopic } from "./topic-config.ts";
import { resolveSearchProvider, searchWithConfiguredProvider } from "./search-providers.ts";
import {
  getTopicKeywordLabel,
  matchImplicitSourcesForTopic,
  type MatchedImplicitSource,
} from "./keyword-source-config.ts";
import {
  getPreferredSourcesForTopic,
  getSourceDomainForSearch,
  summarizePreferredSources,
} from "./preferred-sources.ts";
import { getConfiguredSourceTargetsForKeyword } from "../admin/source-config.ts";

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

const DEFAULT_DEEPSEEK_GENERATION_MODEL = "deepseek-v4-pro";
const DEEPSEEK_SECTION_MAX_TOKENS = 3000;
const DEEPSEEK_SUMMARY_MAX_TOKENS = 1200;

type SearchContentSize = "low" | "medium" | "high";
type SourceLayer = "user" | "implicit" | "topic" | "fallback";

type SearchQueryConfig = {
  query: string;
  keyword: string;
  recencyFilter?: string;
  directed?: boolean;
  sourceLayer: SourceLayer;
  contentSize: SearchContentSize;
};

type SourceSearchTarget = {
  value: string;
  queryHint?: string;
  sourceName?: string;
};

type SearchDailyBriefSourcesResult = {
  sections: SectionSearchResults[];
  meta: SectionSearchMeta[];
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

    const searchedSources = await withFailureMapping(
      runId,
      "search",
      "ZHIPU_SEARCH_FAILED",
      "智谱搜索失败",
      () => searchDailyBriefSources(date, options.preferences),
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

  const searchProvider = resolveSearchProvider();

  if (searchProvider === "article-source-hub" && !process.env.ARTICLE_SOURCE_HUB_BASE_URL?.trim()) {
    throw createFailure(
      runId,
      "search",
      "MISSING_ARTICLE_SOURCE_HUB_BASE_URL",
      "缺少 ARTICLE_SOURCE_HUB_BASE_URL",
    );
  }

  if (
    searchProvider === "hybrid" &&
    !process.env.ARTICLE_SOURCE_HUB_BASE_URL?.trim() &&
    !process.env.ZHIPU_API_KEY?.trim()
  ) {
    throw createFailure(
      runId,
      "search",
      "ZHIPU_SEARCH_FAILED",
      "hybrid 搜索至少需要 ARTICLE_SOURCE_HUB_BASE_URL 或 ZHIPU_API_KEY",
    );
  }

  if (searchProvider === "zhipu" && !process.env.ZHIPU_API_KEY?.trim()) {
    throw createFailure(runId, "search", "MISSING_ZHIPU_API_KEY", "缺少 ZHIPU_API_KEY");
  }

  if (!process.env.DEEPSEEK_API_KEY?.trim()) {
    throw createFailure(runId, "generate", "MISSING_DEEPSEEK_API_KEY", "缺少 DEEPSEEK_API_KEY");
  }
}

async function searchDailyBriefSources(
  date: string,
  preferencesInput?: UserBriefPreferences,
): Promise<SearchDailyBriefSourcesResult> {
  const preferences = resolvePreferences(preferencesInput);
  const queries = buildSearchQueries(date, preferences);
  const allResults = await Promise.all(
    queries.map(async (section) => {
      const searched = await searchSectionWithFallback(section, preferences);
      const meta = {
        ...searched.meta,
        sectionKey: section.key,
        sectionTitle: section.title,
      };

      return {
        key: section.key,
        title: section.title,
        query: section.queries[0].query,
        results: searched.results,
        meta,
      };
    }),
  );
  const results = allResults.filter((section) => section.results.length >= 1);
  const droppedSections = allResults.filter((section) => section.results.length < 1);

  if (droppedSections.length > 0) {
    console.warn(
      "[daily-brief] sections dropped after search",
      JSON.stringify(
        {
          droppedSections: droppedSections.map((section) => ({
            key: section.key,
            title: section.title,
            meta: section.meta,
          })),
        },
        null,
        2,
      ),
    );
  }

  const totalResults = results.reduce((count, section) => count + section.results.length, 0);

  if (results.length === 0 || totalResults < 3) {
    throw new Error("近 24 小时没有拿到足够高质量新闻，已停止生成，避免发送旧闻或单条低质量晨报。");
  }

  return {
    sections: results,
    meta: allResults.map((section) => section.meta),
  };
}

function buildSearchQueries(date: string, preferences: UserBriefPreferences) {
  const selectedTopics = getTopicsFromPreset(preferences.topicPreset);
  const topics = selectedTopics.length > 0 ? selectedTopics : getDefaultTopics();
  const selectedKeywords = parseKeywordList(preferences.includeKeywords);

  return topics.map((topic) => {
    const legacyFocus = getLegacyTopicFocus(topic.key, preferences.topicPreset);
    const styleFocus =
      topic.key === "football" && preferences.contentStyle === "football"
        ? " 五大联赛 欧冠 转会 国家队"
        : "";
    const keywords = buildSearchKeywords(
      topic.searchTerms,
      legacyFocus,
      styleFocus,
      getTopicMatchedPreferenceKeywords(topic, preferences.includeKeywords),
    );
    const userDirectedSources = getPreferredSourcesForTopic(preferences.preferredSources, topic.key);
    const implicitKeywordMatches = matchImplicitSourcesForTopic(topic.key, selectedKeywords);
    const topicSuggestedSources = topic.suggestedSources ?? [];

    return {
      key: topic.key,
      title: topic.title,
      queries: keywords.flatMap((keyword) =>
        buildKeywordQueries(date, keyword, {
          userDirectedSources,
          implicitKeywordSources: getImplicitSourcesForKeyword(keyword, implicitKeywordMatches),
          topicSuggestedSources: [
            ...getConfiguredSourceTargetsForKeyword(keyword),
            ...topicSuggestedSources,
          ],
        }),
      ),
      metaSeed: {
        userDirectedSourceCount: dedupeSourceSearchTargets(userDirectedSources).length,
        implicitKeywordSourceCount: dedupeSourceSearchTargets(
          implicitKeywordMatches
            .filter((match) => match.sourceType === "site")
            .map((match) => ({
              value: match.value,
              queryHint: match.queryHint,
              sourceName: match.sourceName,
            })),
        ).length,
        topicSuggestedSourceCount: dedupeSourceSearchTargets(topicSuggestedSources).length,
        matchedImplicitKeywords: Array.from(new Set(implicitKeywordMatches.map((match) => match.keywordLabel))),
        matchedImplicitSources: implicitKeywordMatches.map((match) => ({
          keywordLabel: match.keywordLabel,
          sourceType: match.sourceType,
          value: match.value,
          ...(match.queryHint ? { queryHint: match.queryHint } : {}),
          ...(match.sourceName ? { sourceName: match.sourceName } : {}),
        })),
      },
    };
  });
}

async function searchSectionWithFallback(section: {
  key: string;
  title: string;
  queries: SearchQueryConfig[];
  metaSeed?: Partial<SectionSearchMeta>;
}, preferences: UserBriefPreferences) {
  type RankedCandidate = {
    item: SectionSearchResults["results"][number];
    sourceRank: number;
    preferenceScore: number;
    queryIndex: number;
  };

  const merged = new Map<string, RankedCandidate>();
  const provider = resolveSearchProvider();
  const meta = {
    provider,
    requestedQueries: 0,
    rawCount: 0,
    freshCount: 0,
    inferredFreshCount: 0,
    staleDropped: 0,
    undatedDropped: 0,
    excludedDropped: 0,
    dedupedCount: 0,
    userDirectedRequests: 0,
    implicitKeywordRequests: 0,
    topicSuggestedRequests: 0,
    fallbackRequests: 0,
    ...section.metaSeed,
  };
  let lastError: Error | null = null;
  const includeKeywords = parseKeywordList(preferences.includeKeywords);

  for (const [queryIndex, queryConfig] of section.queries.entries()) {
    let results: SectionSearchResults["results"];

    try {
      meta.requestedQueries += 1;
      incrementSourceLayerRequests(meta, queryConfig.sourceLayer);
      results = await searchWithConfiguredProvider({
        query: queryConfig.query,
        keyword: queryConfig.keyword,
        count: 10,
        recencyFilter: queryConfig.recencyFilter,
        contentSize: queryConfig.contentSize,
      });
    } catch (error) {
      lastError = error instanceof Error ? error : new Error("未知搜索错误");
      console.error("[daily-brief-search] query blocked or failed", {
        section: section.key,
        query: queryConfig.query,
        recencyFilter: queryConfig.recencyFilter ?? null,
        contentSize: queryConfig.contentSize,
        sourceLayer: queryConfig.sourceLayer,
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
      const candidate = {
        item,
        sourceRank: getSourceLayerRank(queryConfig.sourceLayer),
        preferenceScore: getPreferenceMatchScore(item, includeKeywords),
        queryIndex,
      };
      const existingByUrl = merged.get(dedupeKey);
      const similarKey = existingByUrl ? null : findSimilarTitleKey(merged, item.title);

      if (existingByUrl) {
        if (isCandidateBetter(candidate, existingByUrl)) {
          merged.set(dedupeKey, candidate);
        }
        continue;
      }

      if (similarKey) {
        const existingSimilar = merged.get(similarKey);
        if (existingSimilar && isCandidateBetter(candidate, existingSimilar)) {
          merged.delete(similarKey);
          merged.set(dedupeKey, candidate);
        }
        continue;
      }

      merged.set(dedupeKey, candidate);
    }

  }

  if (merged.size === 0 && lastError) {
    throw lastError;
  }

  const rankedResults = rankSearchCandidates(Array.from(merged.values())).slice(0, 5);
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
  let lastError: unknown;

  for (let attempt = 1; attempt <= 2; attempt += 1) {
    try {
      const rawText = await generateWithDeepSeek(
        buildSectionGenerationMessages(date, sectionResults, preferences, attempt),
        {
          model: getDeepSeekSectionModel(),
          maxTokens: DEEPSEEK_SECTION_MAX_TOKENS,
        },
      );
      const parsed = parseBriefJson(runId, rawText);
      return validateDailyBriefSection(runId, parsed, sectionResults);
    } catch (error) {
      lastError = error;

      if (attempt < 2 && shouldRetryDeepSeekGeneration(error)) {
        console.error("[daily-brief] retrying DeepSeek generation", {
          runId,
          section: sectionResults.key,
          reason: getErrorMessage(error),
        });
        continue;
      }

      throw error;
    }
  }

  throw lastError;
}

async function generateDailyBriefSummary(
  runId: string,
  date: string,
  sections: DailyBriefSection[],
  preferences: UserBriefPreferences,
): Promise<DailyBriefSummary> {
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
      reason: getErrorMessage(error),
    });
    return createFallbackBriefSummary(sections);
  }
}

type DailyBriefSummary = Pick<DailyBrief, "title" | "openingSummary" | "finalTakeaway">;

function buildSectionGenerationMessages(
  date: string,
  sectionResults: SectionSearchResults,
  preferences: UserBriefPreferences,
  attempt: number,
): DeepSeekMessage[] {
  const strictJsonInstruction =
    attempt > 1
      ? "上一次生成没有得到可解析 JSON。请只输出一个 JSON object，首字符必须是 {，末字符必须是 }，不要 Markdown、不要代码块、不要解释。"
      : "你是中文每日晨报栏目编辑。只输出合法 JSON，不要输出 Markdown。内容必须基于用户提供的本栏目搜索结果，不能编造来源链接。";

  return [
    {
      role: "system",
      content: strictJsonInstruction,
    },
    {
      role: "user",
      content: buildSectionWritingPrompt(date, sectionResults, preferences),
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
      content:
        "你是中文每日晨报总编辑。只输出合法 JSON，不要输出 Markdown。你只能总结已生成的栏目，不能新增新闻条目、不能改写来源链接。",
    },
    {
      role: "user",
      content: buildSummaryWritingPrompt(date, sections, preferences),
    },
  ];
}

function shouldRetryDeepSeekGeneration(error: unknown) {
  if (isSendBriefError(error)) {
    return error.errorCode === "DEEPSEEK_INVALID_JSON" || error.errorCode === "BRIEF_SCHEMA_INVALID";
  }

  return getErrorMessage(error).includes("DeepSeek 未返回正文内容");
}

function getErrorMessage(error: unknown) {
  return error instanceof Error ? error.message : "未知错误";
}

function getDeepSeekSectionModel() {
  return process.env.DEEPSEEK_SECTION_MODEL?.trim() || DEFAULT_DEEPSEEK_GENERATION_MODEL;
}

function getDeepSeekSummaryModel() {
  return process.env.DEEPSEEK_SUMMARY_MODEL?.trim() || DEFAULT_DEEPSEEK_GENERATION_MODEL;
}

function buildSectionWritingPrompt(
  date: string,
  sectionResults: SectionSearchResults,
  preferences: UserBriefPreferences,
) {
  return `
请根据以下搜索结果生成中文每日晨报中的一个栏目。

日期：${date}，使用北京时间。
栏目 key：${sectionResults.key}
栏目 title：${sectionResults.title}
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
  "key": "${sectionResults.key}",
  "title": "${sectionResults.title}",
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
3. key 和 title 必须与上面的栏目完全一致。
4. 优先输出 3 到 5 条；如果搜索结果不足 3 条，可以输出 1 到 2 条，但不能编造。
5. 每条 sourceUrl 必须逐字来自下面搜索结果中的 url 字段，不能改写、补全或编造。
6. 语言必须符合用户选择的内容风格，但 JSON 结构保持稳定。
7. 如果搜索结果命中排除关键词，除非该新闻对公共影响极大，否则不要选入最终晨报。
8. 关注关键词用于提高已有候选内容的选题优先级，不代表可以脱离搜索结果编造内容。
9. 当前是每日晨报，只能使用 freshnessStatus 为 "fresh" 的候选；不要补写旧闻、背景稿或无发布时间的内容。

本栏目搜索结果：
${JSON.stringify(sectionResults.results, null, 2)}
`;
}

function buildSummaryWritingPrompt(
  date: string,
  sections: DailyBriefSection[],
  preferences: UserBriefPreferences,
) {
  const topicTitles = sections.map((section) => section.title).join("、");

  return `
请根据已生成的栏目，为中文每日晨报生成总标题、开场摘要和一句结尾。

日期：${date}，使用北京时间。
用户选择的主题：${topicTitles || "个性化"}。
用户偏好：
- 主题选择：${describeTopicPreset(preferences.topicPreset)}
- 关注关键词：${preferences.includeKeywords || "无"}
- 排除关键词：${preferences.excludeKeywords || "无"}
- 内容风格：${describeContentStyle(preferences.contentStyle)}
- AI 偏好摘要：${preferences.preferenceSummary || "无"}

要求：
1. 输出必须是一个 JSON object。
2. JSON 结构必须完全匹配：
{
  "title": "${topicTitles || "个性化"}每日晨报",
  "openingSummary": "2到3句开场摘要，每句尽量短，不要把所有新闻展开复述",
  "finalTakeaway": "一句今日重点总结"
}
3. 只能总结下面已生成的栏目，不要新增新闻条目。
4. openingSummary 用于手机邮件首屏，控制在 160 字以内。
5. 不要输出 sections，不要改写任何新闻标题或来源链接。

已生成栏目：
${JSON.stringify(sections, null, 2)}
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

function buildSearchKeywords(
  searchTerms: string[],
  legacyFocus: string,
  styleFocus: string,
  preferenceKeywords: string[],
) {
  return Array.from(
    new Set(
      [
        ...searchTerms,
        ...splitSearchFocus(legacyFocus),
        ...splitSearchFocus(styleFocus),
        ...preferenceKeywords,
      ]
        .map((keyword) => keyword.trim())
        .filter(Boolean),
    ),
  );
}

function getTopicMatchedPreferenceKeywords(topic: BriefTopic, includeKeywords: string) {
  const userKeywords = parseKeywordList(includeKeywords);

  if (userKeywords.length === 0) {
    return [];
  }

  const topicKeywords = new Set(
    [
      ...topic.searchTerms,
      ...topic.keywordGroups.flatMap((group) =>
        group.keywords.flatMap((keyword) => [getTopicKeywordLabel(keyword), ...(keyword.aliases ?? [])]),
      ),
    ].map(normalizeKeywordForMatch),
  );

  return userKeywords.filter((keyword) => topicKeywords.has(normalizeKeywordForMatch(keyword)));
}

function normalizeKeywordForMatch(value: string) {
  return value.toLowerCase().replace(/\s+/g, "");
}

function splitSearchFocus(value: string) {
  return value
    .split(/\s+/)
    .map((keyword) => keyword.trim())
    .filter(Boolean);
}

function buildKeywordQueries(
  date: string,
  keyword: string,
  input: {
    userDirectedSources: Array<string | SourceSearchTarget>;
    implicitKeywordSources: Array<string | SourceSearchTarget>;
    topicSuggestedSources: Array<string | SourceSearchTarget>;
  },
): SearchQueryConfig[] {
  const directedQueries = buildLayeredSourceQueries(keyword, input).map((query) => ({
    query: `${date} 最近24小时 今日 最新 ${query.query}`,
    keyword,
    recencyFilter: "oneDay",
    directed: true,
    sourceLayer: query.layer,
    contentSize: "high" as const,
  }));

  return [
    ...directedQueries,
    {
      query: `${date} 最近24小时 今日 最新 ${keyword}`,
      keyword,
      recencyFilter: "oneDay",
      directed: false,
      sourceLayer: "fallback",
      contentSize: "medium",
    },
    {
      query: `最近24小时 今日 最新 ${keyword}`,
      keyword,
      recencyFilter: "oneDay",
      directed: false,
      sourceLayer: "fallback",
      contentSize: "medium",
    },
  ];
}

function getImplicitSourcesForKeyword(keyword: string, matches: MatchedImplicitSource[]) {
  const normalizedKeyword = normalizeKeywordForMatch(keyword);

  return dedupeSourceSearchTargets(
    matches
      .filter((match) => match.sourceType === "site")
      .filter(
        (match) =>
          normalizeKeywordForMatch(match.keywordLabel) === normalizedKeyword ||
          normalizeKeywordForMatch(match.matchedLabel) === normalizedKeyword,
      )
      .map((match) => ({
        value: match.value,
        queryHint: match.queryHint,
        sourceName: match.sourceName,
      })),
  );
}

function buildLayeredSourceQueries(
  keyword: string,
  input: {
    userDirectedSources: Array<string | SourceSearchTarget>;
    implicitKeywordSources: Array<string | SourceSearchTarget>;
    topicSuggestedSources: Array<string | SourceSearchTarget>;
  },
) {
  const queries: Array<{ layer: Exclude<SourceLayer, "fallback">; query: string }> = [];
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
        query: buildSourceQuery(keyword, target),
      });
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

function buildSourceQuery(keyword: string, source: SourceSearchTarget) {
  return [`site:${source.value}`, source.queryHint, keyword].filter(Boolean).join(" ");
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

function findSimilarTitleKey(
  existingItems: Map<string, { item: SectionSearchResults["results"][number] }>,
  title: string,
) {
  const normalizedTitle = normalizeTitle(title);

  for (const [key, value] of existingItems.entries()) {
    const item = value.item;
    const existingTitle = normalizeTitle(item.title);
    if (
      normalizedTitle === existingTitle ||
      normalizedTitle.includes(existingTitle) ||
      existingTitle.includes(normalizedTitle)
    ) {
      return key;
    }
  }

  return null;
}

function normalizeTitle(value: string) {
  return value.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
}

function rankSearchCandidates(
  candidates: Array<{
    item: SectionSearchResults["results"][number];
    sourceRank: number;
    preferenceScore: number;
    queryIndex: number;
  }>,
) {
  return [...candidates]
    .sort((left, right) => {
      if (left.sourceRank !== right.sourceRank) {
        return left.sourceRank - right.sourceRank;
      }

      if (left.preferenceScore !== right.preferenceScore) {
        return right.preferenceScore - left.preferenceScore;
      }

      return left.queryIndex - right.queryIndex;
    })
    .map((candidate) => candidate.item);
}

function getSourceLayerRank(layer: SourceLayer) {
  if (layer === "user") {
    return 0;
  }

  if (layer === "implicit") {
    return 1;
  }

  if (layer === "topic") {
    return 2;
  }

  return 3;
}

function isCandidateBetter(
  candidate: {
    sourceRank: number;
    preferenceScore: number;
    queryIndex: number;
  },
  existing: {
    sourceRank: number;
    preferenceScore: number;
    queryIndex: number;
  },
) {
  if (candidate.sourceRank !== existing.sourceRank) {
    return candidate.sourceRank < existing.sourceRank;
  }

  if (candidate.preferenceScore !== existing.preferenceScore) {
    return candidate.preferenceScore > existing.preferenceScore;
  }

  return candidate.queryIndex < existing.queryIndex;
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
    userDirectedRequests?: number;
    implicitKeywordRequests?: number;
    topicSuggestedRequests?: number;
    fallbackRequests?: number;
  },
  layer: SourceLayer,
) {
  if (layer === "user") {
    meta.userDirectedRequests = (meta.userDirectedRequests ?? 0) + 1;
    return;
  }

  if (layer === "implicit") {
    meta.implicitKeywordRequests = (meta.implicitKeywordRequests ?? 0) + 1;
    return;
  }

  if (layer === "topic") {
    meta.topicSuggestedRequests = (meta.topicSuggestedRequests ?? 0) + 1;
    return;
  }

  meta.fallbackRequests = (meta.fallbackRequests ?? 0) + 1;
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
  const candidates = getJsonParseCandidates(rawText);

  for (const candidate of candidates) {
    try {
      return JSON.parse(candidate);
    } catch {
      // Try the next normalized candidate.
    }
  }

  console.error("[daily-brief] invalid DeepSeek JSON", {
    runId,
    preview: rawText.slice(0, 500),
  });

  const preview = rawText.trim().replace(/\s+/g, " ").slice(0, 160);
  throw createFailure(
    runId,
    "generate",
    "DEEPSEEK_INVALID_JSON",
    `DeepSeek 返回内容不是合法 JSON${preview ? `，预览：${preview}` : ""}`,
  );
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

function validateDailyBriefSummary(runId: string, value: unknown): DailyBriefSummary {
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

function createFallbackBriefSummary(sections: DailyBriefSection[]): DailyBriefSummary {
  const topicTitles = sections.map((section) => section.title).join("、") || "个性化";
  const itemCount = sections.reduce((count, section) => count + section.items.length, 0);

  return {
    title: `${topicTitles}每日晨报`,
    openingSummary: `今日晨报覆盖${topicTitles}等栏目，共整理 ${itemCount} 条已确认来源的最新进展。以下内容均基于搜索结果生成，适合快速了解今日重点。`,
    finalTakeaway: "今日重点请关注以上栏目中已确认来源的最新进展。",
  };
}

function validateDailyBriefSection(
  runId: string,
  value: unknown,
  expectedSection?: SectionSearchResults,
): DailyBriefSection {
  if (!isRecord(value) || !Array.isArray(value.items)) {
    throw createFailure(runId, "generate", "BRIEF_SCHEMA_INVALID", "晨报栏目结构不合法");
  }

  if (typeof value.key !== "string" || !/^[a-z_]+$/.test(value.key)) {
    throw createFailure(runId, "generate", "BRIEF_SCHEMA_INVALID", "晨报栏目 key 不合法");
  }

  if (expectedSection && value.key !== expectedSection.key) {
    throw createFailure(runId, "generate", "BRIEF_SCHEMA_INVALID", `晨报栏目 key 必须是 ${expectedSection.key}`);
  }

  if (typeof value.title !== "string" || !value.title.trim()) {
    throw createFailure(runId, "generate", "BRIEF_SCHEMA_INVALID", "晨报栏目 title 不合法");
  }

  if (expectedSection && value.title !== expectedSection.title) {
    throw createFailure(runId, "generate", "BRIEF_SCHEMA_INVALID", `晨报栏目 title 必须是 ${expectedSection.title}`);
  }

  const allowedSourceUrls = new Set(expectedSection?.results.map((item) => item.url) ?? []);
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

    if (expectedSection && !allowedSourceUrls.has(item.sourceUrl)) {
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

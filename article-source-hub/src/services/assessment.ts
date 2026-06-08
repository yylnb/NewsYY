import { getPrismaClient } from "../db/prisma.ts";
import {
  assertModelReady,
  getModelRuntimeConfig,
  type ChatModelId,
  type ModelRuntimeConfig,
} from "../config/model-config.ts";
import { generateJsonWithModel } from "../vendors/model-chat.ts";
import { slugify } from "./articles.ts";
import {
  TOPIC_THEME_KEYS,
  formatThemePromptReference,
  getCanonicalKeyword,
  getStandardKeywordLabels,
  getTopicThemeByKey,
} from "../config/topic-taxonomy.ts";

type AssessmentPayload = {
  aiTitle?: unknown;
  aiSummary?: unknown;
  primaryThemeKey?: unknown;
  tags?: unknown;
  importanceScore?: unknown;
  timelinessScore?: unknown;
  accessibilityScore?: unknown;
  credibilityScore?: unknown;
};

type NormalizedAssessment = {
  aiTitle: string;
  aiSummary: string;
  tags: string[];
  primaryThemeKey: string;
  importanceScore: number;
  timelinessScore: number;
  accessibilityScore: number;
  credibilityScore: number;
};

type ModelAssessmentResult = {
  assessment: NormalizedAssessment;
  modelLabel: string;
};

const THEME_PROMPT_REFERENCE = formatThemePromptReference();
const QUALITY_SCORE_WEIGHTS = {
  importance: 0.3,
  timeliness: 0.3,
  accessibility: 0.15,
  credibility: 0.25,
} as const;
const ASSESSMENT_VERSION = "four-dimension-title-v1";

export type AssessmentResult = {
  checkedCount: number;
  assessedCount: number;
  failedCount: number;
  skippedCount: number;
};

export async function assessPendingArticles(): Promise<AssessmentResult> {
  const prisma = getPrismaClient();
  const batchSize = readAssessmentBatchSize();
  const maxPerRun = readAssessmentMaxPerRun(batchSize);
  const modelConfig = await getModelRuntimeConfig();
  const readyModels = getReadyAssessmentModels(modelConfig);
  const concurrency = readAssessmentConcurrency(hasMimoModel(readyModels));

  if (readyModels.length === 0) {
    console.warn("[article-assessment] skipped because no configured assessment model is ready");
    return {
      checkedCount: 0,
      assessedCount: 0,
      failedCount: 0,
      skippedCount: 0,
    };
  }
  const result: AssessmentResult = {
    checkedCount: 0,
    assessedCount: 0,
    failedCount: 0,
    skippedCount: 0,
  };

  const modelLabel = modelConfig.articleAssessment.mode === "double" ? readyModels.join("+") : readyModels[0];
  console.log("[article-assessment] start", { batchSize, maxPerRun, concurrency, model: modelLabel });

  while (result.checkedCount < maxPerRun) {
    const articles = await loadPendingAssessmentArticles(Math.min(batchSize, maxPerRun - result.checkedCount));

    if (articles.length === 0) {
      break;
    }

    const checkedOffset = result.checkedCount;
    const outcomes = await mapWithConcurrency(articles, concurrency, (article, index) =>
      assessOneArticle(article, modelConfig, readyModels, checkedOffset + index + 1),
    );

    result.checkedCount += articles.length;
    for (const outcome of outcomes) {
      result.assessedCount += outcome.assessedCount;
      result.failedCount += outcome.failedCount;
      result.skippedCount += outcome.skippedCount;
    }
  }

  console.log("[article-assessment] finished", result);
  return result;
}

type PendingAssessmentArticle = Awaited<ReturnType<typeof loadPendingAssessmentArticles>>[number];

async function assessOneArticle(
  article: PendingAssessmentArticle,
  modelConfig: ModelRuntimeConfig,
  readyModels: ChatModelId[],
  checked: number,
): Promise<Pick<AssessmentResult, "assessedCount" | "failedCount" | "skippedCount">> {
  const prisma = getPrismaClient();

  if (!article.contentText?.trim() && !article.summary?.trim()) {
    await prisma.article.update({
      where: { id: article.id },
      data: {
        assessmentStatus: "missing_content",
        assessmentError: "Article summary or body is required for assessment.",
      },
    });
    return { assessedCount: 0, failedCount: 0, skippedCount: 1 };
  }

  try {
    console.log("[article-assessment] assessing", {
      checked,
      sourceName: article.sourceName,
      title: article.title.slice(0, 80),
    });
    const result = await requestAssessmentWithRetry(article, modelConfig, readyModels);
    const assessment = result.assessment;
    const qualityScore = calculateQualityScore(assessment);

    await prisma.article.update({
      where: { id: article.id },
      data: {
        aiTitle: assessment.aiTitle,
        aiSummary: assessment.aiSummary,
        primaryThemeKey: assessment.primaryThemeKey,
        scoreImportance: assessment.importanceScore,
        scoreTimeliness: assessment.timelinessScore,
        scoreAccessibility: assessment.accessibilityScore,
        scoreCredibility: assessment.credibilityScore,
        qualityScore,
        assessmentModel: formatAssessmentModel(result.modelLabel),
        assessedAt: new Date(),
        assessmentStatus: "success",
        assessmentError: null,
      },
    });
    await replaceAiTags(article.id, assessment.tags);
    console.log("[article-assessment] assessed", {
      checked,
      sourceName: article.sourceName,
      title: article.title.slice(0, 80),
      primaryThemeKey: assessment.primaryThemeKey,
      qualityScore,
    });
    return { assessedCount: 1, failedCount: 0, skippedCount: 0 };
  } catch (error) {
    const message = error instanceof Error ? error.message.slice(0, 1000) : "Unknown assessment error";
    await prisma.article.update({
      where: { id: article.id },
      data: {
        assessmentStatus: "failed",
        assessmentError: message,
        assessedAt: new Date(),
      },
    });
    console.error("[article-assessment] failed", {
      checked,
      sourceName: article.sourceName,
      title: article.title.slice(0, 80),
      message,
    });
    return { assessedCount: 0, failedCount: 1, skippedCount: 0 };
  }
}

async function mapWithConcurrency<T, R>(
  items: T[],
  concurrency: number,
  task: (item: T, index: number) => Promise<R>,
) {
  const results = new Array<R>(items.length);
  let nextIndex = 0;
  const workers = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (nextIndex < items.length) {
      const index = nextIndex;
      nextIndex += 1;
      results[index] = await task(items[index], index);
    }
  });

  await Promise.all(workers);
  return results;
}

function loadPendingAssessmentArticles(limit: number) {
  const prisma = getPrismaClient();
  const failedRetryBefore = new Date(Date.now() - readAssessmentFailedRetryDelayMs());

  return prisma.article.findMany({
    where: {
      AND: [
        {
          OR: [
            { assessmentStatus: "pending" },
            {
              assessmentStatus: "success",
              OR: [
                { assessmentModel: null },
                {
                  NOT: {
                    assessmentModel: {
                      contains: ASSESSMENT_VERSION,
                    },
                  },
                },
              ],
            },
            {
              assessmentStatus: "failed",
              OR: [
                { assessedAt: null },
                { assessedAt: { lte: failedRetryBefore } },
              ],
              assessmentError: {
                contains: "Too many requests",
                mode: "insensitive",
              },
            },
            {
              assessmentStatus: "failed",
              OR: [
                { assessedAt: null },
                { assessedAt: { lte: failedRetryBefore } },
              ],
              assessmentError: {
                contains: "rate limit",
                mode: "insensitive",
              },
            },
            {
              assessmentStatus: "failed",
              OR: [
                { assessedAt: null },
                { assessedAt: { lte: failedRetryBefore } },
              ],
              assessmentError: {
                contains: "429",
                mode: "insensitive",
              },
            },
          ],
        },
        {
          OR: [{ contentText: { not: null } }, { summary: { not: null } }],
        },
      ],
    },
    orderBy: [{ publishedAt: "desc" }, { collectedAt: "desc" }],
    take: limit,
    select: {
      id: true,
      title: true,
      url: true,
      sourceName: true,
      publishedAt: true,
      summary: true,
      contentText: true,
    },
  });
}

async function requestAssessmentWithRetry(
  article: {
    title: string;
    url: string;
    sourceName: string;
    publishedAt: Date | null;
    summary: string | null;
    contentText: string | null;
  },
  modelConfig: ModelRuntimeConfig,
  readyModels: ChatModelId[],
): Promise<ModelAssessmentResult> {
  const attempts = readAssessmentMaxAttempts();
  let lastError: unknown;

  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      return await requestAssessmentOnce(article, modelConfig, readyModels);
    } catch (error) {
      lastError = error;

      if (attempt < attempts) {
        if (isRateLimitError(error)) {
          await sleep(readAssessmentRateLimitRetryDelayMs(attempt));
        }
        console.warn("[article-assessment] retrying assessment", {
          attempt,
          attempts,
          sourceName: article.sourceName,
          title: article.title.slice(0, 80),
          message: error instanceof Error ? error.message : String(error),
        });
      }
    }
  }

  throw lastError instanceof Error ? lastError : new Error("Unknown assessment error");
}

function buildAssessmentMessages(article: {
  title: string;
  url: string;
  sourceName: string;
  publishedAt: Date | null;
  summary: string | null;
  contentText: string | null;
}) {
  const nowDate = new Date();
  const windowStartDate = new Date(nowDate.getTime() - 24 * 60 * 60 * 1000);
  const now = formatBeijingDateTime(nowDate);
  const windowStart = formatBeijingDateTime(windowStartDate);
  const publishedAtBeijing = article.publishedAt ? formatBeijingDateTime(article.publishedAt) : "未知";
  const body = stripHtml([article.summary, article.contentText].filter(Boolean).join("\n\n")).slice(0, readAssessmentMaxChars());

  return [
    {
      role: "system" as const,
      content:
        "你是中文晨报素材编辑。只输出 JSON，不要 Markdown。你需要为文章总结、归类、打标签和评分。",
    },
    {
      role: "user" as const,
      content: `当前北京时间：${now}
当前24小时窗口：北京时间 ${windowStart} 至 ${now}；UTC ${windowStartDate.toISOString()} 至 ${nowDate.toISOString()}
可选细主题 key（只能输出这些 key，不能输出大类 key）：${TOPIC_THEME_KEYS.join(", ")}

主题与标准关键词池：
${THEME_PROMPT_REFERENCE}

评分规则：
- importanceScore：0-100，重要性，占总分30%。判断这篇文章会影响多少人、哪些行业、哪些决策；重点考虑受众广度、政策影响力、经济影响力、产业影响力和社会影响力。
  - 受众广度：影响的是普通大众、行业人群，还是小圈层。
  - 政策影响力：是否可能影响监管、执法、公共议程或政策方向。
  - 经济影响力：是否影响市场、企业经营、就业、消费或资本流向。
  - 产业影响力：是否改变行业格局、技术路线、竞争关系或商业模式。
  - 社会影响力：是否涉及民生、公共安全、教育、医疗、环境等公共议题。
- timelinessScore：0-100，时效性，占总分30%。结合当前北京时间和文章发布时间判断是不是“现在就该知道”；重点考虑发布时间新鲜度、进展紧迫性、持续追踪价值和过期惩罚。
  - 发布时间新鲜度：最近24小时内一律平等对待，不要因为 23 小时前发布就低于刚刚发布；24小时窗口内只看事件重要性和持续价值。
  - 进展紧迫性：是否处在快速变化窗口，过了就容易失去价值。
  - 持续追踪价值：是否值得后续继续关注，而不是一次性消息。
  - 过期惩罚：超过24小时、只是旧闻翻炒或重复报道，必须明显降分。
- accessibilityScore：0-100，可读性，占总分15%。判断普通读者能不能快速看懂；分数越高代表越容易读懂，重点考虑语言清晰度、专业门槛、背景完整度和理解成本。
  - 语言清晰度：表达是否直接，结构是否清楚。
  - 专业门槛：术语、公式、论文味是否太重。
  - 背景完整度：是否交代了事件背景、主体和结果。
  - 理解成本：普通读者是否能在较短时间内抓住重点。
- credibilityScore：0-100，可信度，占总分25%。判断文章来源、事实表达和引用依据是否可靠；重点考虑来源权威性、事实可核验性、引用透明度、标题正文一致性和夸张误导风险。
  - 来源权威性：来源是否为官方机构、权威媒体、原始公告、可信专业机构或长期稳定来源。
  - 事实可核验性：是否给出明确主体、时间、地点、数据或可追踪依据。
  - 引用透明度：是否说明信息来自哪里，是否有一手材料、公开文件或可验证引用。
  - 标题正文一致性：标题是否准确反映正文，不夸大、不偷换概念。
  - 夸张误导风险：是否有明显标题党、传言、未经证实、营销软文或情绪化煽动。
总分由系统按以下公式计算，你只需要输出四个单项分：
qualityScore = importanceScore * 0.30 + timelinessScore * 0.30 + accessibilityScore * 0.15 + credibilityScore * 0.25

文章：
标题：${article.title}
来源：${article.sourceName}
发布时间：北京时间 ${publishedAtBeijing}；UTC ${article.publishedAt?.toISOString() ?? "未知"}
链接：${article.url}
正文：
${body}

输出 JSON schema：
{
  "aiTitle": "12到28个中文字符的事实型编辑标题。尽量不要照抄原始标题，不要标题党，不新增原文没有的信息",
  "aiSummary": "80字以内中文摘要",
  "primaryThemeKey": "必须是可选细主题 key 之一，不能是大类 key",
  "tags": ["5到20个中文或英文短标签。优先从该主题的标准关键词池选择；必要时再补充自由短标签。涉及 OpenAI 时优先输出标准 OpenAI；涉及巴塞罗那俱乐部时优先输出标准 巴萨"],
  "importanceScore": 0,
  "timelinessScore": 0,
  "accessibilityScore": 0,
  "credibilityScore": 0
}

硬性归类规则：
1. sports/general_sports 只用于文章主内容无法归入 football、basketball、tennis、athletics 等具体项目的综合体育新闻。
2. 不要因为文章提到某位跨项目运动员、俱乐部来源名、广告上下文或泛体育标签，就把文章强行归入该运动员原本所属项目。
3. 如果文章主内容是高尔夫、赛车、冰壶、护具、体育商业、综合赛事运营等未单独设 key 的体育内容，应输出 general_sports。`,
    },
  ];
}

async function requestAssessmentOnce(
  article: {
    title: string;
    url: string;
    sourceName: string;
    publishedAt: Date | null;
    summary: string | null;
    contentText: string | null;
  },
  modelConfig: ModelRuntimeConfig,
  readyModels: ChatModelId[],
): Promise<ModelAssessmentResult> {
  const models = modelConfig.articleAssessment.mode === "double" ? readyModels.slice(0, 2) : readyModels.slice(0, 1);
  const outcomes = await Promise.allSettled(models.map((model) => requestSingleModelAssessment(article, model)));
  const successful = outcomes
    .map((outcome, index) => ({ outcome, model: models[index] }))
    .filter((item): item is { outcome: PromiseFulfilledResult<NormalizedAssessment>; model: ChatModelId } => item.outcome.status === "fulfilled");

  if (successful.length === 0) {
    const messages = outcomes.map((outcome) => (outcome.status === "rejected" ? errorToMessage(outcome.reason) : "")).filter(Boolean);
    throw new Error(messages.join(" | ") || "All assessment models failed.");
  }

  if (modelConfig.articleAssessment.mode === "double" && successful.length >= 2) {
    return {
      assessment: mergeAssessments(successful.map((item) => item.outcome.value)),
      modelLabel: `dual:${successful.map((item) => item.model).join("+")}`,
    };
  }

  return {
    assessment: successful[0].outcome.value,
    modelLabel: modelConfig.articleAssessment.mode === "double" ? `fallback:${successful[0].model}` : successful[0].model,
  };
}

async function requestSingleModelAssessment(
  article: {
    title: string;
    url: string;
    sourceName: string;
    publishedAt: Date | null;
    summary: string | null;
    contentText: string | null;
  },
  model: ChatModelId,
) {
  return normalizeAssessment(
    JSON.parse(
      await generateJsonWithModel({
        model,
        messages: buildAssessmentMessages(article),
      }),
    ),
    article.title,
  );
}

function mergeAssessments(assessments: NormalizedAssessment[]): NormalizedAssessment {
  const primary = assessments[0];

  return {
    ...primary,
    tags: mergeTags(assessments.flatMap((assessment) => assessment.tags)),
    importanceScore: averageScore(assessments.map((assessment) => assessment.importanceScore)),
    timelinessScore: averageScore(assessments.map((assessment) => assessment.timelinessScore)),
    accessibilityScore: averageScore(assessments.map((assessment) => assessment.accessibilityScore)),
    credibilityScore: averageScore(assessments.map((assessment) => assessment.credibilityScore)),
  };
}

function mergeTags(tags: string[]) {
  return Array.from(new Set(tags)).slice(0, 20);
}

function averageScore(scores: number[]) {
  return Number((scores.reduce((sum, score) => sum + score, 0) / scores.length).toFixed(2));
}

function getReadyAssessmentModels(modelConfig: ModelRuntimeConfig) {
  const models = modelConfig.articleAssessment.mode === "double"
    ? modelConfig.articleAssessment.models.slice(0, 2)
    : modelConfig.articleAssessment.models.slice(0, 1);

  return models.filter((model) => {
    try {
      assertModelReady(modelConfig, model);
      return true;
    } catch (error) {
      console.warn("[article-assessment] model is not ready", {
        model,
        message: errorToMessage(error),
      });
      return false;
    }
  });
}

function hasMimoModel(models: ChatModelId[]) {
  return models.some((model) => model.startsWith("mimo-"));
}

function normalizeAssessment(value: unknown, originalTitle: string): NormalizedAssessment {
  if (!isRecord(value)) {
    throw new Error("Assessment JSON is not an object.");
  }

  const payload = value as AssessmentPayload;
  const primaryThemeKey = typeof payload.primaryThemeKey === "string" ? payload.primaryThemeKey.trim() : "";
  if (!TOPIC_THEME_KEYS.includes(primaryThemeKey)) {
    throw new Error(`Invalid primaryThemeKey: ${primaryThemeKey || "missing"}`);
  }

  const aiTitle = normalizeAiTitle(payload.aiTitle, originalTitle);
  const aiSummary = typeof payload.aiSummary === "string" ? payload.aiSummary.trim().slice(0, 500) : "";
  if (!aiSummary) {
    throw new Error("Assessment missing aiSummary.");
  }

  return {
    aiTitle,
    aiSummary,
    tags: normalizeTags(payload.tags, primaryThemeKey),
    primaryThemeKey,
    importanceScore: readScore(payload.importanceScore, "importanceScore"),
    timelinessScore: readScore(payload.timelinessScore, "timelinessScore"),
    accessibilityScore: readScore(payload.accessibilityScore, "accessibilityScore"),
    credibilityScore: readScore(payload.credibilityScore, "credibilityScore"),
  };
}

function normalizeAiTitle(value: unknown, originalTitle: string) {
  const candidate = typeof value === "string" ? value.trim().replace(/\s+/g, " ") : "";
  return (candidate || originalTitle.trim()).slice(0, 120);
}

async function replaceAiTags(articleId: string, tagNames: string[]) {
  const prisma = getPrismaClient();

  await prisma.articleTag.deleteMany({
    where: {
      articleId,
      method: "ai",
    },
  });

  for (const tagName of tagNames) {
    const slug = slugify(tagName);
    const tag = await prisma.tag.upsert({
      where: { slug },
      create: {
        name: tagName,
        slug,
        type: "ai",
        aliasesJson: [tagName],
      },
      update: {
        name: tagName,
        type: "ai",
        enabled: true,
      },
    });

    await prisma.articleTag.create({
      data: {
        articleId,
        tagId: tag.id,
        method: "ai",
        confidence: 1,
        reason: "DeepSeek article assessment",
      },
    });
  }
}

function normalizeTags(value: unknown, primaryThemeKey: string) {
  if (!Array.isArray(value)) {
    throw new Error("Assessment tags must be an array.");
  }

  const tags = Array.from(
    new Set(
      value
        .filter((item): item is string => typeof item === "string")
        .map((item) => item.trim())
        .filter(Boolean)
        .map(getCanonicalKeyword)
        .map((item) => item.slice(0, 40)),
    ),
  );

  if (tags.length > 20) {
    return tags.slice(0, 20);
  }

  if (tags.length < 5) {
    const fallbackTags = getStandardKeywordLabels(primaryThemeKey)
      .filter((keyword) => !tags.includes(keyword))
      .slice(0, 5 - tags.length);
    tags.push(...fallbackTags);
  }

  if (tags.length < 5) {
    const themeTitle = getTopicThemeByKey(primaryThemeKey)?.title;
    if (themeTitle && !tags.includes(themeTitle)) {
      tags.push(themeTitle);
    }
  }

  if (tags.length < 5) {
    throw new Error(`Assessment tags must contain at least 5 items after normalization: ${tags.length}`);
  }

  return tags.slice(0, 20);
}

function formatAssessmentModel(model: string) {
  return `${model}:${ASSESSMENT_VERSION}`;
}

function calculateQualityScore(input: {
  importanceScore: number;
  timelinessScore: number;
  accessibilityScore: number;
  credibilityScore: number;
}) {
  return Number(
    (
      input.importanceScore * QUALITY_SCORE_WEIGHTS.importance +
      input.timelinessScore * QUALITY_SCORE_WEIGHTS.timeliness +
      input.accessibilityScore * QUALITY_SCORE_WEIGHTS.accessibility +
      input.credibilityScore * QUALITY_SCORE_WEIGHTS.credibility
    ).toFixed(2),
  );
}

function readScore(value: unknown, key: string) {
  const score = Number(value);
  if (!Number.isFinite(score) || score < 0 || score > 100) {
    throw new Error(`Invalid ${key}: ${String(value)}`);
  }

  return score;
}

function readAssessmentBatchSize() {
  const parsed = Number(process.env.ARTICLE_ASSESSMENT_BATCH_SIZE);
  return Number.isInteger(parsed) && parsed > 0 ? Math.min(parsed, 100) : 30;
}

function readAssessmentMaxPerRun(batchSize: number) {
  const parsed = Number(process.env.ARTICLE_ASSESSMENT_MAX_PER_RUN);
  return Number.isInteger(parsed) && parsed > 0 ? Math.min(parsed, 5000) : Math.max(batchSize, 300);
}

function readAssessmentConcurrency(hasMimo: boolean) {
  const parsed = Number(process.env.ARTICLE_ASSESSMENT_CONCURRENCY);
  return Number.isInteger(parsed) && parsed > 0 ? Math.min(parsed, 10) : hasMimo ? 1 : 5;
}

function readAssessmentMaxChars() {
  const parsed = Number(process.env.ARTICLE_ASSESSMENT_MAX_CHARS);
  return Number.isInteger(parsed) && parsed > 0 ? Math.min(parsed, 6000) : 3000;
}

function readAssessmentMaxAttempts() {
  const parsed = Number(process.env.ARTICLE_ASSESSMENT_MAX_ATTEMPTS);
  return Number.isInteger(parsed) && parsed > 0 ? Math.min(parsed, 5) : 2;
}

function readAssessmentRateLimitRetryDelayMs(attempt: number) {
  const parsed = Number(process.env.ARTICLE_ASSESSMENT_RATE_LIMIT_RETRY_DELAY_MS);
  const baseDelay = Number.isInteger(parsed) && parsed > 0 ? Math.min(parsed, 120000) : 8000;
  return baseDelay * attempt;
}

function readAssessmentFailedRetryDelayMs() {
  const parsed = Number(process.env.ARTICLE_ASSESSMENT_FAILED_RETRY_DELAY_MS);
  return Number.isInteger(parsed) && parsed > 0 ? Math.min(parsed, 24 * 60 * 60 * 1000) : 30 * 60 * 1000;
}

function isRateLimitError(error: unknown) {
  const message = errorToMessage(error).toLowerCase();
  return message.includes("too many requests") || message.includes("rate limit") || message.includes("429");
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function formatBeijingDateTime(value: Date) {
  return new Intl.DateTimeFormat("zh-CN", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(value);
}

function stripHtml(value: string) {
  return value
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

function errorToMessage(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

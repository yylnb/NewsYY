import { getPrismaClient } from "../db/prisma.ts";
import { generateJsonWithDeepSeek } from "../vendors/deepseek.ts";
import { slugify } from "./articles.ts";

const THEME_KEYS = [
  "tech",
  "ai",
  "politics",
  "world",
  "football",
  "finance",
  "business",
  "health",
  "travel",
  "science",
  "sports",
  "culture",
  "education",
  "auto",
  "energy",
  "consumer",
  "gaming",
  "law",
  "career",
  "parenting",
  "real_estate",
  "city_life",
  "food_safety",
  "climate",
];

type AssessmentPayload = {
  aiSummary?: unknown;
  primaryThemeKey?: unknown;
  tags?: unknown;
  importanceScore?: unknown;
  timelinessScore?: unknown;
  accessibilityScore?: unknown;
  credibilityScore?: unknown;
};

export type AssessmentResult = {
  checkedCount: number;
  assessedCount: number;
  failedCount: number;
  skippedCount: number;
};

export async function assessPendingArticles(): Promise<AssessmentResult> {
  const prisma = getPrismaClient();
  const limit = readAssessmentLimit();
  const model = process.env.ARTICLE_ASSESSMENT_MODEL?.trim() || "deepseek-v4-flash";
  if (!process.env.DEEPSEEK_API_KEY?.trim()) {
    return {
      checkedCount: 0,
      assessedCount: 0,
      failedCount: 0,
      skippedCount: 0,
    };
  }
  const articles = await prisma.article.findMany({
    where: {
      assessmentStatus: "pending",
      contentText: { not: null },
    },
    orderBy: [{ collectedAt: "desc" }],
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
  const result: AssessmentResult = {
    checkedCount: articles.length,
    assessedCount: 0,
    failedCount: 0,
    skippedCount: 0,
  };

  for (const article of articles) {
    if (!article.contentText?.trim()) {
      await prisma.article.update({
        where: { id: article.id },
        data: {
          assessmentStatus: "missing_content",
          assessmentError: "Article body is required for assessment.",
        },
      });
      result.skippedCount += 1;
      continue;
    }

    try {
      const assessment = normalizeAssessment(
        JSON.parse(
          await generateJsonWithDeepSeek({
            model,
            messages: buildAssessmentMessages(article),
          }),
        ),
      );
      const qualityScore = calculateQualityScore(assessment);

      await prisma.article.update({
        where: { id: article.id },
        data: {
          aiSummary: assessment.aiSummary,
          primaryThemeKey: assessment.primaryThemeKey,
          scoreImportance: assessment.importanceScore,
          scoreTimeliness: assessment.timelinessScore,
          scoreAccessibility: assessment.accessibilityScore,
          scoreCredibility: assessment.credibilityScore,
          qualityScore,
          assessmentModel: model,
          assessedAt: new Date(),
          assessmentStatus: "success",
          assessmentError: null,
        },
      });
      await replaceAiTags(article.id, assessment.tags);
      result.assessedCount += 1;
    } catch (error) {
      await prisma.article.update({
        where: { id: article.id },
        data: {
          assessmentStatus: "failed",
          assessmentError: error instanceof Error ? error.message.slice(0, 1000) : "Unknown assessment error",
        },
      });
      result.failedCount += 1;
    }
  }

  return result;
}

function buildAssessmentMessages(article: {
  title: string;
  url: string;
  sourceName: string;
  publishedAt: Date | null;
  summary: string | null;
  contentText: string | null;
}) {
  const now = new Intl.DateTimeFormat("zh-CN", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date());
  const body = [article.summary, article.contentText].filter(Boolean).join("\n\n").slice(0, 6000);

  return [
    {
      role: "system" as const,
      content:
        "你是中文晨报素材编辑。只输出 JSON，不要 Markdown。你需要为文章总结、归类、打标签和评分。",
    },
    {
      role: "user" as const,
      content: `当前北京时间：${now}
可选主题 key：${THEME_KEYS.join(", ")}

评分规则：
- importanceScore：0-100，影响度，占总分30%。判断这篇文章会影响多少人、哪些行业、哪些决策；重点考虑受众广度、政策影响力、经济影响力、产业影响力和社会影响力。
  - 受众广度：影响的是普通大众、行业人群，还是小圈层。
  - 政策影响力：是否可能影响监管、执法、公共议程或政策方向。
  - 经济影响力：是否影响市场、企业经营、就业、消费或资本流向。
  - 产业影响力：是否改变行业格局、技术路线、竞争关系或商业模式。
  - 社会影响力：是否涉及民生、公共安全、教育、医疗、环境等公共议题。
- timelinessScore：0-100，时效性，占总分30%。结合当前北京时间和文章发布时间判断是不是“现在就该知道”；重点考虑发布时间新鲜度、进展紧迫性、持续追踪价值和过期惩罚。
  - 发布时间新鲜度：是否在最近24小时内，或刚刚发生。
  - 进展紧迫性：是否处在快速变化窗口，过了就容易失去价值。
  - 持续追踪价值：是否值得后续继续关注，而不是一次性消息。
  - 过期惩罚：如果只是旧闻翻炒、重复报道，必须明显降分。
- accessibilityScore：0-100，可读性，占总分15%。判断普通读者能不能快速看懂；重点考虑语言清晰度、专业门槛、背景完整度和理解成本。
  - 语言清晰度：表达是否直接，结构是否清楚。
  - 专业门槛：术语、公式、论文味是否太重。
  - 背景完整度：是否交代了事件背景、主体和结果。
  - 理解成本：普通读者是否能在较短时间内抓住重点。
- credibilityScore：0-100，可信度，占总分25%。判断内容是否扎实、可核实，是否适合进入晨报；重点考虑来源可靠性、事实可核验性、信息完整度和传闻风险。
  - 来源可靠性：是否来自官方、一手发布者、权威机构或可信媒体。
  - 事实可核验性：是否有明确时间、地点、主体、数据或原始链接。
  - 信息完整度：是否能支撑判断，而不是只有碎片化描述。
  - 传闻风险：如果只是猜测、二手转述或单一来源爆料，必须明显降分。

总分由系统按以下公式计算，你只需要输出四个单项分：
qualityScore = importanceScore * 0.30 + timelinessScore * 0.30 + accessibilityScore * 0.15 + credibilityScore * 0.25

文章：
标题：${article.title}
来源：${article.sourceName}
发布时间：${article.publishedAt?.toISOString() ?? "未知"}
链接：${article.url}
正文：
${body}

输出 JSON schema：
{
  "aiSummary": "80字以内中文摘要",
  "primaryThemeKey": "必须是可选主题 key 之一",
  "tags": ["2到8个中文或英文短标签，可自由生成"],
  "importanceScore": 0,
  "timelinessScore": 0,
  "accessibilityScore": 0,
  "credibilityScore": 0
}`,
    },
  ];
}

function normalizeAssessment(value: unknown) {
  if (!isRecord(value)) {
    throw new Error("Assessment JSON is not an object.");
  }

  const payload = value as AssessmentPayload;
  const primaryThemeKey = typeof payload.primaryThemeKey === "string" ? payload.primaryThemeKey.trim() : "";
  if (!THEME_KEYS.includes(primaryThemeKey)) {
    throw new Error(`Invalid primaryThemeKey: ${primaryThemeKey || "missing"}`);
  }

  const aiSummary = typeof payload.aiSummary === "string" ? payload.aiSummary.trim().slice(0, 500) : "";
  if (!aiSummary) {
    throw new Error("Assessment missing aiSummary.");
  }

  return {
    aiSummary,
    primaryThemeKey,
    tags: normalizeTags(payload.tags),
    importanceScore: readScore(payload.importanceScore, "importanceScore"),
    timelinessScore: readScore(payload.timelinessScore, "timelinessScore"),
    accessibilityScore: readScore(payload.accessibilityScore, "accessibilityScore"),
    credibilityScore: readScore(payload.credibilityScore, "credibilityScore"),
  };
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

function normalizeTags(value: unknown) {
  if (!Array.isArray(value)) {
    return [];
  }

  return Array.from(
    new Set(
      value
        .filter((item): item is string => typeof item === "string")
        .map((item) => item.trim())
        .filter(Boolean)
        .map((item) => item.slice(0, 40)),
    ),
  ).slice(0, 8);
}

function calculateQualityScore(input: {
  importanceScore: number;
  timelinessScore: number;
  accessibilityScore: number;
  credibilityScore: number;
}) {
  return Number(
    (
      input.importanceScore * 0.3 +
      input.timelinessScore * 0.3 +
      input.accessibilityScore * 0.15 +
      input.credibilityScore * 0.25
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

function readAssessmentLimit() {
  const parsed = Number(process.env.ARTICLE_ASSESSMENT_BATCH_SIZE);
  return Number.isInteger(parsed) && parsed > 0 ? Math.min(parsed, 100) : 30;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

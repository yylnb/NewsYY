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
- importanceScore：0-100，聚焦公共影响、产业影响、决策影响。
- timelinessScore：0-100，结合当前时间和发布时间，越新且越有即时价值越高。
- accessibilityScore：0-100，公众越容易读懂越高；晦涩论文、强专业门槛内容应降低。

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
  "accessibilityScore": 0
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
}) {
  return Number((input.importanceScore * 0.4 + input.timelinessScore * 0.4 + input.accessibilityScore * 0.2).toFixed(2));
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

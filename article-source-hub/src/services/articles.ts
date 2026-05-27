import type { Prisma } from "@prisma/client";
import { getPrismaClient } from "../db/prisma.ts";
import { getSourceDomain, normalizeArticle } from "../normalizers/articles.ts";
import type { ArticleCandidateItem, ArticleSearchItem, RatedArticleItem, RawArticleCandidate } from "../types.ts";
import { getErrorMessage } from "../utils/errors.ts";

export type UpsertArticlesResult = {
  fetchedCount: number;
  insertedCount: number;
  updatedCount: number;
  skippedCount: number;
  failedCount: number;
};

export async function upsertArticleCandidates(candidates: RawArticleCandidate[]): Promise<UpsertArticlesResult> {
  const prisma = getPrismaClient();
  const result: UpsertArticlesResult = {
    fetchedCount: candidates.length,
    insertedCount: 0,
    updatedCount: 0,
    skippedCount: 0,
    failedCount: 0,
  };

  for (const candidate of candidates) {
    const article = normalizeArticle(candidate);

    if (!article) {
      result.skippedCount += 1;
      continue;
    }

    try {
      const existing = await prisma.article.findUnique({
        where: { dedupeKey: article.dedupeKey },
        select: { id: true, assessmentStatus: true },
      });
      const rawPayloadJson = toJsonInput(article.rawPayload);

      if (existing) {
        await prisma.article.update({
          where: { id: existing.id },
          data: {
            title: article.title,
            url: article.url,
            canonicalUrl: article.canonicalUrl,
            sourceName: article.sourceName,
            sourceType: article.sourceType,
            author: article.author,
            publishedAt: article.publishedAt,
            summary: article.summary,
            contentText: article.contentText,
            ...getAssessmentResetData(article.assessmentStatus, existing.assessmentStatus),
            ...(rawPayloadJson === undefined ? {} : { rawPayloadJson }),
          },
        });
        result.updatedCount += 1;
      } else {
        await prisma.article.create({
          data: {
            sourceId: article.sourceId,
            title: article.title,
            url: article.url,
            canonicalUrl: article.canonicalUrl,
            dedupeKey: article.dedupeKey,
            sourceName: article.sourceName,
            sourceType: article.sourceType,
            author: article.author,
            publishedAt: article.publishedAt,
            summary: article.summary,
            contentText: article.contentText,
            assessmentStatus: article.assessmentStatus,
            assessmentError: article.assessmentStatus === "missing_content" ? "Article summary or body is required for assessment." : null,
            ...(rawPayloadJson === undefined ? {} : { rawPayloadJson }),
          },
        });
        result.insertedCount += 1;
      }
    } catch (error) {
      result.failedCount += 1;
      console.error("[article-source-hub] article upsert failed", {
        title: candidate.title,
        url: candidate.url,
        message: getErrorMessage(error),
      });
    }
  }

  return result;
}

export async function searchArticles(input: {
  keyword: string;
  since?: string;
  limit?: number;
  sourceType?: string;
}): Promise<ArticleSearchItem[]> {
  const prisma = getPrismaClient();
  const keyword = input.keyword.trim();
  const sinceDate = parseSince(input.since);
  const limit = clampLimit(input.limit);
  const normalizedKeyword = keyword.toLowerCase();

  const articles = await prisma.article.findMany({
    where: {
      ...(sinceDate
        ? {
            OR: [
              { publishedAt: { gte: sinceDate } },
              { publishedAt: null, collectedAt: { gte: sinceDate } },
            ],
          }
        : {}),
      ...(input.sourceType ? { sourceType: input.sourceType } : {}),
      OR: [
        { title: { contains: keyword, mode: "insensitive" } },
        { aiTitle: { contains: keyword, mode: "insensitive" } },
        { sourceName: { contains: keyword, mode: "insensitive" } },
        { summary: { contains: keyword, mode: "insensitive" } },
        { contentText: { contains: keyword, mode: "insensitive" } },
        {
          tags: {
            some: {
              tag: {
                OR: [
                  { name: { equals: keyword, mode: "insensitive" } },
                  { slug: { equals: slugify(keyword) } },
                ],
              },
            },
          },
        },
      ],
    },
    include: {
      tags: {
        include: {
          tag: true,
        },
      },
    },
    orderBy: [{ publishedAt: "desc" }, { collectedAt: "desc" }],
    take: limit,
  });

  return articles.map((article) => ({
    title: getDisplayTitle(article),
    originalTitle: article.title,
    url: article.url,
    snippet: article.summary || article.contentText?.slice(0, 240) || article.title,
    sourceName: article.sourceName,
    publishedAt: article.publishedAt?.toISOString(),
    provider: "article-source-hub",
    sourceDomain: getSourceDomain(article.url),
    sourceType: article.sourceType,
    tags: article.tags
      .map((tag) => tag.tag.name)
      .filter((name, index, names) => names.findIndex((candidate) => candidate.toLowerCase() === name.toLowerCase()) === index)
      .sort((left, right) => {
        const leftExact = left.toLowerCase() === normalizedKeyword ? 0 : 1;
        const rightExact = right.toLowerCase() === normalizedKeyword ? 0 : 1;
        return leftExact - rightExact || left.localeCompare(right);
      }),
  }));
}

export function parseSince(value: string | undefined) {
  if (!value?.trim()) {
    return undefined;
  }

  const trimmed = value.trim();
  const relativeMatch = /^(\d+)(h|d)$/i.exec(trimmed);

  if (relativeMatch) {
    const amount = Number(relativeMatch[1]);
    const unit = relativeMatch[2].toLowerCase();
    const multiplier = unit === "h" ? 60 * 60 * 1000 : 24 * 60 * 60 * 1000;
    return new Date(Date.now() - amount * multiplier);
  }

  const parsed = new Date(trimmed);
  return Number.isNaN(parsed.getTime()) ? undefined : parsed;
}

export function slugify(value: string) {
  return value.trim().toLowerCase().replace(/\s+/g, "-");
}

function clampLimit(value: number | undefined) {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return 20;
  }

  return Math.max(1, Math.min(100, Math.floor(value)));
}

function toJsonInput(value: unknown): Prisma.InputJsonValue | undefined {
  if (value === undefined) {
    return undefined;
  }

  return JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
}

export async function listCandidateArticles(input: {
  themeKey: string;
  since?: string;
  limit?: number;
}): Promise<ArticleCandidateItem[]> {
  const prisma = getPrismaClient();
  const sinceDate = parseSince(input.since) ?? new Date(Date.now() - 24 * 60 * 60 * 1000);
  const limit = clampLimit(input.limit);
  const articles = await prisma.article.findMany({
    where: {
      primaryThemeKey: input.themeKey,
      assessmentStatus: "success",
      qualityScore: { not: null },
      scoreImportance: { not: null },
      scoreTimeliness: { not: null },
      scoreAccessibility: { not: null },
      scoreCredibility: { not: null },
      OR: [
        { publishedAt: { gte: sinceDate } },
        { publishedAt: null, collectedAt: { gte: sinceDate } },
      ],
      NOT: {
        AND: [{ contentText: null }, { summary: null }],
      },
    },
    include: {
      tags: {
        include: {
          tag: true,
        },
      },
    },
    orderBy: [{ qualityScore: "desc" }, { publishedAt: "desc" }, { collectedAt: "desc" }],
    take: limit,
  });

  return articles.map((article) => ({
    id: article.id,
    title: getDisplayTitle(article),
    originalTitle: article.title,
    url: article.url,
    snippet: article.aiSummary || article.summary || article.contentText?.slice(0, 240) || article.title,
    aiTitle: article.aiTitle ?? undefined,
    aiSummary: article.aiSummary ?? undefined,
    sourceName: article.sourceName,
    publishedAt: article.publishedAt?.toISOString(),
    provider: "article-source-hub",
    sourceDomain: getSourceDomain(article.url),
    sourceType: article.sourceType,
    primaryThemeKey: article.primaryThemeKey ?? input.themeKey,
    qualityScore: article.qualityScore ?? 0,
    scoreImportance: article.scoreImportance ?? 0,
    scoreTimeliness: article.scoreTimeliness ?? 0,
    scoreAccessibility: article.scoreAccessibility ?? 0,
    scoreCredibility: article.scoreCredibility ?? 0,
    tags: article.tags
      .map((tag) => tag.tag.name)
      .filter((name, index, names) => names.findIndex((candidate) => candidate.toLowerCase() === name.toLowerCase()) === index)
      .sort((left, right) => left.localeCompare(right)),
  }));
}

export async function listRatedArticles(input: {
  sourceId?: string;
  sourceType?: string;
  sortBy?: string;
  limit?: number;
}): Promise<RatedArticleItem[]> {
  const prisma = getPrismaClient();
  const limit = clampLimit(input.limit ?? 50);
  const orderBy =
    input.sortBy === "publishedAt"
      ? [{ publishedAt: "desc" as const }, { assessedAt: "desc" as const }, { collectedAt: "desc" as const }]
      : [{ assessedAt: "desc" as const }, { publishedAt: "desc" as const }, { collectedAt: "desc" as const }];
  const articles = await prisma.article.findMany({
    where: {
      ...(input.sourceId ? { sourceId: input.sourceId } : {}),
      ...(input.sourceType ? { sourceType: input.sourceType } : {}),
      assessmentStatus: "success",
      qualityScore: { not: null },
      scoreImportance: { not: null },
      scoreTimeliness: { not: null },
      scoreAccessibility: { not: null },
      scoreCredibility: { not: null },
    },
    include: {
      tags: {
        include: {
          tag: true,
        },
      },
    },
    orderBy,
    take: limit,
  });

  return articles.map((article) => ({
    id: article.id,
    sourceId: article.sourceId,
    title: getDisplayTitle(article),
    originalTitle: article.title,
    url: article.url,
    snippet: article.aiSummary || article.summary || article.contentText?.slice(0, 240) || article.title,
    aiTitle: article.aiTitle ?? undefined,
    aiSummary: article.aiSummary ?? undefined,
    sourceName: article.sourceName,
    publishedAt: article.publishedAt?.toISOString(),
    assessedAt: article.assessedAt?.toISOString(),
    provider: "article-source-hub",
    sourceDomain: getSourceDomain(article.url),
    sourceType: article.sourceType,
    primaryThemeKey: article.primaryThemeKey ?? "unknown",
    qualityScore: article.qualityScore ?? 0,
    scoreImportance: article.scoreImportance ?? 0,
    scoreTimeliness: article.scoreTimeliness ?? 0,
    scoreAccessibility: article.scoreAccessibility ?? 0,
    scoreCredibility: article.scoreCredibility ?? 0,
    tags: article.tags
      .map((tag) => tag.tag.name)
      .filter((name, index, names) => names.findIndex((candidate) => candidate.toLowerCase() === name.toLowerCase()) === index)
      .sort((left, right) => left.localeCompare(right)),
  }));
}

function getDisplayTitle(article: { title: string; aiTitle: string | null }) {
  return article.aiTitle?.trim() || article.title;
}

function getAssessmentResetData(nextStatus: "pending" | "missing_content", currentStatus: string) {
  if (nextStatus === "missing_content") {
    return {
      assessmentStatus: "missing_content",
      assessmentError: "Article summary or body is required for assessment.",
    };
  }

  if (currentStatus === "success") {
    return {};
  }

  return {
    assessmentStatus: "pending",
    assessmentError: null,
  };
}

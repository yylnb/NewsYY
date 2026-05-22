import { getPrismaClient } from "../db/prisma.ts";
import { slugify } from "../services/articles.ts";

type TagWithAliases = {
  id: string;
  name: string;
  slug: string;
  aliasesJson: unknown;
};

export type TaggingResult = {
  articlesChecked: number;
  tagsCreated: number;
};

export async function tagAllArticlesWithRules(): Promise<TaggingResult> {
  const prisma = getPrismaClient();
  const tags = await prisma.tag.findMany({
    where: { enabled: true },
    select: {
      id: true,
      name: true,
      slug: true,
      aliasesJson: true,
    },
  });
  const articles = await prisma.article.findMany({
    select: {
      id: true,
      title: true,
      sourceName: true,
      summary: true,
      contentText: true,
    },
  });
  let tagsCreated = 0;

  for (const article of articles) {
    for (const tag of tags) {
      const match = matchTag(article, tag);

      if (!match) {
        continue;
      }

      await prisma.articleTag.upsert({
        where: {
          articleId_tagId_method: {
            articleId: article.id,
            tagId: tag.id,
            method: "rule",
          },
        },
        create: {
          articleId: article.id,
          tagId: tag.id,
          method: "rule",
          confidence: match.confidence,
          reason: match.reason,
        },
        update: {
          confidence: match.confidence,
          reason: match.reason,
        },
      });
      tagsCreated += 1;
    }
  }

  return {
    articlesChecked: articles.length,
    tagsCreated,
  };
}

function matchTag(
  article: { title: string; sourceName: string; summary: string | null; contentText: string | null },
  tag: TagWithAliases,
) {
  const aliases = getAliases(tag);

  for (const alias of aliases) {
    if (contains(article.sourceName, alias)) {
      return { confidence: 1, reason: `Source matched "${alias}"` };
    }
  }

  for (const alias of aliases) {
    if (contains(article.title, alias)) {
      return { confidence: 1, reason: `Title matched "${alias}"` };
    }
  }

  for (const alias of aliases) {
    if (contains(article.summary, alias)) {
      return { confidence: 0.8, reason: `Summary matched "${alias}"` };
    }
  }

  for (const alias of aliases) {
    if (contains(article.contentText, alias)) {
      return { confidence: 0.6, reason: `Content matched "${alias}"` };
    }
  }

  return null;
}

function getAliases(tag: TagWithAliases) {
  const aliases = Array.isArray(tag.aliasesJson)
    ? tag.aliasesJson.filter((item): item is string => typeof item === "string")
    : [];

  return Array.from(new Set([tag.name, tag.slug, slugify(tag.name), ...aliases].map((item) => item.trim()).filter(Boolean)));
}

function contains(value: string | null, alias: string) {
  return value?.toLowerCase().includes(alias.toLowerCase()) ?? false;
}

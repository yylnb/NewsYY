import { collectRssSource } from "../collectors/rss.ts";
import { collectWechatSource } from "../collectors/wechat.ts";
import { getPrismaClient } from "../db/prisma.ts";
import { assessPendingArticles } from "./assessment.ts";
import { tagAllArticlesWithRules } from "../taggers/rule-tagger.ts";
import type { RawArticleCandidate, SourceType } from "../types.ts";
import { getErrorMessage } from "../utils/errors.ts";
import { upsertArticleCandidates } from "./articles.ts";

export type CollectionResult = {
  runs: Array<{
    sourceId: string;
    sourceName: string;
    status: string;
    fetchedCount: number;
    insertedCount: number;
    updatedCount: number;
    skippedCount: number;
    failedCount: number;
    errorMessage?: string;
  }>;
  assessment: Awaited<ReturnType<typeof assessPendingArticles>>;
  tagging: Awaited<ReturnType<typeof tagAllArticlesWithRules>>;
};

export async function runCollection(input: { sourceId?: string } = {}): Promise<CollectionResult> {
  const prisma = getPrismaClient();
  const sources = await prisma.source.findMany({
    where: {
      enabled: true,
      ...(input.sourceId ? { id: input.sourceId } : {}),
    },
    orderBy: [{ priority: "desc" }, { name: "asc" }],
  });
  const runs: CollectionResult["runs"] = [];

  for (const source of sources) {
    const run = await prisma.collectionRun.create({
      data: {
        sourceId: source.id,
        status: "running",
      },
    });

    try {
      const candidates = await collectSource(source);
      const upserted = await upsertArticleCandidates(candidates);
      const status = upserted.failedCount > 0 ? "partial_success" : "success";

      await prisma.collectionRun.update({
        where: { id: run.id },
        data: {
          status,
          finishedAt: new Date(),
          requestedCount: candidates.length,
          fetchedCount: upserted.fetchedCount,
          insertedCount: upserted.insertedCount,
          updatedCount: upserted.updatedCount,
          skippedCount: upserted.skippedCount,
          failedCount: upserted.failedCount,
        },
      });
      await prisma.source.update({
        where: { id: source.id },
        data: {
          lastCollectedAt: new Date(),
          lastSuccessAt: new Date(),
          lastErrorMessage: null,
        },
      });
      runs.push({
        sourceId: source.id,
        sourceName: source.name,
        status,
        ...upserted,
      });
    } catch (error) {
      const message = getErrorMessage(error);

      await prisma.collectionRun.update({
        where: { id: run.id },
        data: {
          status: "failed",
          finishedAt: new Date(),
          failedCount: 1,
          errorCode: "COLLECTION_FAILED",
          errorMessage: message,
        },
      });
      await prisma.source.update({
        where: { id: source.id },
        data: {
          lastCollectedAt: new Date(),
          lastErrorAt: new Date(),
          lastErrorMessage: message,
        },
      });
      runs.push({
        sourceId: source.id,
        sourceName: source.name,
        status: "failed",
        fetchedCount: 0,
        insertedCount: 0,
        updatedCount: 0,
        skippedCount: 0,
        failedCount: 1,
        errorMessage: message,
      });
    }
  }

  return {
    runs,
    assessment: await assessPendingArticles(),
    tagging: await tagAllArticlesWithRules(),
  };
}

async function collectSource(source: {
  id: string;
  name: string;
  type: string;
  configJson: unknown;
}): Promise<RawArticleCandidate[]> {
  if (source.type === ("rss" satisfies SourceType)) {
    return collectRssSource(source);
  }

  if (source.type === ("wechat" satisfies SourceType)) {
    return collectWechatSource(source);
  }

  throw new Error(`Unsupported source type: ${source.type}`);
}

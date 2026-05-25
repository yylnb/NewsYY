import { getPrismaClient } from "../db/prisma.ts";

async function main() {
  const prisma = getPrismaClient();

  const result = await prisma.$transaction(async (tx) => {
    const deletedArticleTags = await tx.articleTag.deleteMany();
    const deletedArticles = await tx.article.deleteMany();
    const deletedCollectionRuns = await tx.collectionRun.deleteMany();
    const deletedAiTags = await tx.tag.deleteMany({
      where: {
        type: "ai",
        articles: {
          none: {},
        },
      },
    });

    return {
      articleTags: deletedArticleTags.count,
      articles: deletedArticles.count,
      collectionRuns: deletedCollectionRuns.count,
      orphanAiTags: deletedAiTags.count,
    };
  });

  console.log("[article-source-hub] cleared article data", result);
}

main()
  .catch((error) => {
    console.error("[article-source-hub] failed to clear article data", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await getPrismaClient().$disconnect();
  });

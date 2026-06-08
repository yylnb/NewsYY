import { getPrismaClient } from "../db/prisma.ts";
import { assessPendingArticles } from "../services/assessment.ts";

let exitCode = 0;

try {
  const result = await assessPendingArticles();
  console.log(JSON.stringify(result, null, 2));
} catch (error) {
  exitCode = 1;
  console.error(error instanceof Error ? error.message : error);
} finally {
  await getPrismaClient().$disconnect();
}

process.exit(exitCode);

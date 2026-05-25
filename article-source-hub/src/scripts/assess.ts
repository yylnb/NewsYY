import { getPrismaClient } from "../db/prisma.ts";
import { assessPendingArticles } from "../services/assessment.ts";

try {
  const result = await assessPendingArticles();
  console.log(JSON.stringify(result, null, 2));
} finally {
  await getPrismaClient().$disconnect();
}

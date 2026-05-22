import { getPrismaClient } from "../db/prisma.ts";
import { tagAllArticlesWithRules } from "../taggers/rule-tagger.ts";

try {
  const result = await tagAllArticlesWithRules();
  console.log(JSON.stringify(result, null, 2));
} finally {
  await getPrismaClient().$disconnect();
}


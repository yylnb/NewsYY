import { getPrismaClient } from "../db/prisma.ts";
import { seedDefaults } from "../services/seed.ts";

try {
  await seedDefaults();
  console.log("[article-source-hub] seeded default sources and tags");
} finally {
  await getPrismaClient().$disconnect();
}


import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { requireDatabaseUrl } from "../config/env.ts";

const globalForPrisma = globalThis as typeof globalThis & {
  articleSourceHubPrisma?: PrismaClient;
};

function createPrismaClient() {
  const adapter = new PrismaPg({
    connectionString: requireDatabaseUrl(),
  });

  return new PrismaClient({ adapter });
}

export function getPrismaClient() {
  const prisma = globalForPrisma.articleSourceHubPrisma ?? createPrismaClient();

  if (process.env.NODE_ENV !== "production") {
    globalForPrisma.articleSourceHubPrisma = prisma;
  }

  return prisma;
}


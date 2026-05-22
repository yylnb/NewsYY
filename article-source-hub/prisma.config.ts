import { defineConfig } from "prisma/config";

try {
  process.loadEnvFile(".env");
} catch {
  // Prisma commands can still run generate with the fallback URL below.
}

const isSchemaOnlyCommand = process.argv.some((arg) =>
  ["generate", "validate", "format"].some((command) => arg === command || arg.endsWith(`:${command}`)),
);
const datasourceUrl =
  buildArticleHubDatabaseUrl(process.env.ARTICLE_HUB_DATABASE_URL ?? process.env.DATABASE_URL) ??
  (isSchemaOnlyCommand ? "postgresql://postgres:postgres@localhost:5432/article_source_hub?schema=article_source_hub" : undefined);

if (!datasourceUrl) {
  throw new Error("DATABASE_URL is required for Article Source Hub Prisma commands.");
}

export default defineConfig({
  schema: "prisma/schema.prisma",
  datasource: {
    url: datasourceUrl,
  },
});

function buildArticleHubDatabaseUrl(databaseUrl: string | undefined) {
  if (!databaseUrl) {
    return undefined;
  }

  try {
    const url = new URL(databaseUrl);
    url.searchParams.set("schema", "article_source_hub");
    return url.toString();
  } catch {
    return databaseUrl.includes("?schema=") ? databaseUrl : `${databaseUrl}?schema=article_source_hub`;
  }
}

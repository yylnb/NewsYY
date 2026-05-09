import { defineConfig } from "prisma/config";

try {
  process.loadEnvFile(".env");
} catch {
  // Local examples may only have .env.example; Prisma will report missing DATABASE_URL clearly.
}

const isGenerateCommand = process.argv.some((arg) => arg === "generate" || arg.endsWith(":generate"));
const datasourceUrl =
  process.env.DATABASE_URL ??
  (isGenerateCommand ? "postgresql://postgres:postgres@localhost:5432/newsyy_v2" : undefined);

if (!datasourceUrl) {
  throw new Error("DATABASE_URL is required for Prisma database commands.");
}

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
  },
  datasource: {
    url: datasourceUrl,
  },
});

export type AppEnv = {
  port: number;
  articleHubApiKey?: string;
  databaseUrl?: string;
  prismaDatabaseUrl: string;
  wechatExporterBaseUrl: string;
  wechatExporterAuthKey?: string;
};

export function getEnv(): AppEnv {
  const databaseUrl = readOptional(process.env.ARTICLE_HUB_DATABASE_URL) ?? readOptional(process.env.DATABASE_URL);

  return {
    port: readPort(process.env.PORT),
    articleHubApiKey: readOptional(process.env.ARTICLE_HUB_API_KEY),
    databaseUrl,
    prismaDatabaseUrl: buildArticleHubDatabaseUrl(databaseUrl),
    wechatExporterBaseUrl: process.env.WECHAT_EXPORTER_BASE_URL?.trim() || "http://127.0.0.1:3100",
    wechatExporterAuthKey: readOptional(process.env.WECHAT_EXPORTER_AUTH_KEY),
  };
}

export function requireDatabaseUrl() {
  const databaseUrl = readOptional(process.env.ARTICLE_HUB_DATABASE_URL) ?? readOptional(process.env.DATABASE_URL);

  if (!databaseUrl) {
    throw new Error("DATABASE_URL is required.");
  }

  return buildArticleHubDatabaseUrl(databaseUrl);
}

function readPort(value: string | undefined) {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : 3200;
}

function readOptional(value: string | undefined) {
  const trimmed = value?.trim();
  return trimmed || undefined;
}

function buildArticleHubDatabaseUrl(databaseUrl: string | undefined) {
  if (!databaseUrl) {
    throw new Error("DATABASE_URL is required.");
  }

  try {
    const url = new URL(databaseUrl);
    url.searchParams.set("schema", "article_source_hub");
    return url.toString();
  } catch {
    return databaseUrl.includes("?schema=") ? databaseUrl : `${databaseUrl}?schema=article_source_hub`;
  }
}

import { getEnv } from "../config/env.ts";
import { getPrismaClient } from "../db/prisma.ts";
import type { RawArticleCandidate, WechatSourceConfig } from "../types.ts";

type WechatSource = {
  id: string;
  name: string;
  type: string;
  configJson: unknown;
};

type WechatAccount = {
  fakeid?: string;
  nickname?: string;
  alias?: string;
};

const WECHAT_ARTICLE_PAGE_SIZE = 10;

export async function collectWechatSource(source: WechatSource): Promise<RawArticleCandidate[]> {
  const env = getEnv();
  const config = (source.configJson ?? {}) as Partial<WechatSourceConfig>;
  const fakeid = await readOrResolveFakeid(source, config);
  const pageCount = Math.max(1, Math.min(config.maxPagesPerRun ?? 1, 5));
  const candidates: RawArticleCandidate[] = [];

  for (let page = 0; page < pageCount; page += 1) {
    const payload = await callWechatExporter<Record<string, unknown>>(
      "/api/public/v1/article",
      {
        fakeid,
        begin: String(page * WECHAT_ARTICLE_PAGE_SIZE),
        size: String(WECHAT_ARTICLE_PAGE_SIZE),
      },
      env,
    );
    const articles = extractWechatArticles(payload);

    for (const item of articles) {
      const candidate = normalizeWechatArticle(source, item);

      if (!candidate) {
        continue;
      }

      candidates.push(await enrichWechatArticleContent(candidate, env));
    }

    if (articles.length < WECHAT_ARTICLE_PAGE_SIZE) {
      break;
    }
  }

  return candidates;
}

async function readOrResolveFakeid(source: WechatSource, config: Partial<WechatSourceConfig>) {
  const configuredFakeid = config.fakeid?.trim();

  if (configuredFakeid) {
    return configuredFakeid;
  }

  const fakeid = await resolveFakeid(source, config);
  await persistResolvedFakeid(source, fakeid);
  return fakeid;
}

async function persistResolvedFakeid(source: WechatSource, fakeid: string) {
  const config = isRecord(source.configJson) ? source.configJson : {};

  await getPrismaClient()
    .source.update({
      where: { id: source.id },
      data: {
        configJson: {
          ...config,
          fakeid,
        },
      },
    })
    .catch((error) => {
      console.warn("[article-source-hub] failed to persist resolved WeChat fakeid", {
        sourceName: source.name,
        message: error instanceof Error ? error.message : String(error),
      });
    });
}

async function enrichWechatArticleContent(
  candidate: RawArticleCandidate,
  env: ReturnType<typeof getEnv>,
): Promise<RawArticleCandidate> {
  if (candidate.rawContent?.trim() || process.env.WECHAT_DOWNLOAD_CONTENT === "false") {
    return candidate;
  }

  const downloadedContent = await downloadWechatArticleText(candidate.url, env).catch((error) => {
    console.warn("[article-source-hub] WeChat article body download failed", {
      title: candidate.title,
      url: candidate.url,
      message: error instanceof Error ? error.message : String(error),
    });
    return undefined;
  });

  return downloadedContent
    ? {
        ...candidate,
        rawContent: downloadedContent,
      }
    : candidate;
}

async function downloadWechatArticleText(articleUrl: string, env: ReturnType<typeof getEnv>) {
  const url = new URL("/api/public/v1/download", env.wechatExporterBaseUrl);
  url.searchParams.set("url", articleUrl);
  url.searchParams.set("format", "text");

  const response = await fetch(url, {
    headers: {
      Accept: "text/plain, application/json, text/html",
      ...(env.wechatExporterAuthKey ? { "X-Auth-Key": env.wechatExporterAuthKey } : {}),
    },
  });

  if (!response.ok) {
    throw new Error(`wechat-article-exporter download failed: HTTP ${response.status}`);
  }

  const text = await response.text();
  return text.trim() || undefined;
}

async function resolveFakeid(source: WechatSource, config: Partial<WechatSourceConfig>) {
  const accountName = config.accountName?.trim() || source.name;
  const env = getEnv();
  const payload = await callWechatExporter<Record<string, unknown>>(
    "/api/public/v1/account",
    { keyword: accountName },
    env,
  );
  const accounts = (Array.isArray(payload.list) ? payload.list : []).filter(isRecord) as WechatAccount[];
  const exact = accounts.find((account) => account.nickname === accountName || account.alias === accountName);
  const selected = exact ?? accounts[0];

  if (!selected?.fakeid) {
    throw new Error(`No WeChat account found for ${accountName}`);
  }

  return selected.fakeid;
}

async function callWechatExporter<T>(
  path: string,
  params: Record<string, string>,
  env: ReturnType<typeof getEnv>,
): Promise<T> {
  if (!env.wechatExporterAuthKey) {
    throw new Error("WECHAT_EXPORTER_AUTH_KEY is required for WeChat collection.");
  }

  const url = new URL(path, env.wechatExporterBaseUrl);

  for (const [key, value] of Object.entries(params)) {
    url.searchParams.set(key, value);
  }

  const response = await fetch(url, {
    headers: {
      "X-Auth-Key": env.wechatExporterAuthKey,
      Accept: "application/json",
    },
  });

  if (!response.ok) {
    throw new Error(`wechat-article-exporter request failed: HTTP ${response.status}`);
  }

  return (await response.json()) as T;
}

function extractWechatArticles(payload: Record<string, unknown>) {
  const candidates = [
    payload.app_msg_list,
    payload.articles,
    payload.list,
    payload.items,
    readNested(payload, ["data", "app_msg_list"]),
    readNested(payload, ["data", "articles"]),
    readNested(payload, ["data", "list"]),
    readNested(payload, ["data", "items"]),
  ];

  return candidates.find(Array.isArray)?.filter(isRecord) ?? [];
}

function normalizeWechatArticle(
  source: WechatSource,
  item: Record<string, unknown>,
): RawArticleCandidate | null {
  const title = readString(item, ["title", "name"]);
  const url = readString(item, ["link", "url", "content_url"]);

  if (!title || !url) {
    return null;
  }

  return {
    sourceId: source.id,
    sourceName: source.name,
    sourceType: "wechat",
    title,
    url,
    publishedAt: readString(item, ["update_time", "publish_time", "published_at", "create_time"]),
    author: readString(item, ["author", "author_name"]),
    rawSummary: readString(item, ["digest", "summary", "description"]),
    rawContent: readString(item, ["content", "content_text", "body", "html", "content_html", "appmsg_content"]),
    rawPayload: item,
  };
}

function readString(record: Record<string, unknown>, keys: string[]) {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === "string" && value.trim()) {
      return value.trim();
    }
    if (typeof value === "number" && Number.isFinite(value)) {
      return String(value);
    }
  }

  return undefined;
}

function readNested(record: Record<string, unknown>, keys: string[]) {
  let current: unknown = record;

  for (const key of keys) {
    if (!isRecord(current)) {
      return undefined;
    }
    current = current[key];
  }

  return current;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

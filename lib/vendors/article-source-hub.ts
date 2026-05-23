import type { SearchResult } from "../brief/types.ts";

type ArticleSourceHubItem = Record<string, unknown>;

type ArticleSourceHubResponse = {
  ok?: boolean;
  items?: ArticleSourceHubItem[];
  error?: string;
};

export async function searchWithArticleSourceHubRequest(input: {
  keyword: string;
  count?: number;
  recencyFilter?: string;
}): Promise<SearchResult[]> {
  const baseUrl = process.env.ARTICLE_SOURCE_HUB_BASE_URL?.trim();

  if (!baseUrl) {
    throw new Error("缺少 ARTICLE_SOURCE_HUB_BASE_URL");
  }

  const url = new URL("/api/articles/search", baseUrl.replace(/\/$/, ""));
  url.searchParams.set("keyword", input.keyword);
  url.searchParams.set("limit", String(input.count ?? 10));

  if (input.recencyFilter === "oneDay") {
    url.searchParams.set("since", "24h");
  }

  const apiKey = process.env.ARTICLE_SOURCE_HUB_API_KEY?.trim() || process.env.ARTICLE_HUB_API_KEY?.trim();
  const response = await fetch(url, {
    headers: {
      Accept: "application/json",
      ...(apiKey ? { "X-Article-Hub-Key": apiKey } : {}),
    },
  });
  const payload = (await response.json().catch(() => null)) as ArticleSourceHubResponse | null;

  if (!response.ok || payload?.ok === false) {
    const message = payload?.error || `Article Source Hub 搜索请求失败：HTTP ${response.status}`;
    throw new Error(`${message} [keyword=${input.keyword}]`);
  }

  return (payload?.items ?? [])
    .map(normalizeArticleSourceHubItem)
    .filter((item): item is SearchResult => Boolean(item))
    .slice(0, input.count ?? 10);
}

function normalizeArticleSourceHubItem(item: ArticleSourceHubItem): SearchResult | null {
  const title = readString(item, ["title"]);
  const url = readString(item, ["url"]);
  const snippet = readString(item, ["snippet", "summary", "contentText"]);

  if (!title || !url) {
    return null;
  }

  return {
    title,
    url,
    snippet: snippet || title,
    sourceName: readString(item, ["sourceName"]),
    publishedAt: readString(item, ["publishedAt"]),
    provider: "article-source-hub",
    sourceDomain: readString(item, ["sourceDomain"]) ?? getDomain(url),
    freshnessStatus: "unknown",
  };
}

function readString(record: Record<string, unknown>, keys: string[]) {
  for (const key of keys) {
    const value = record[key];

    if (typeof value === "string" && value.trim()) {
      return value.trim();
    }
  }

  return undefined;
}

function getDomain(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return undefined;
  }
}

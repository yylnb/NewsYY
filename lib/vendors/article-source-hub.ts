import type { ArticleCandidate, SearchResult } from "../brief/types.ts";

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

export async function fetchArticleCandidatesFromHub(input: {
  themeKey: string;
  since?: string;
  limit?: number;
}): Promise<ArticleCandidate[]> {
  const baseUrl = process.env.ARTICLE_SOURCE_HUB_BASE_URL?.trim();

  if (!baseUrl) {
    throw new Error("缺少 ARTICLE_SOURCE_HUB_BASE_URL");
  }

  const url = new URL("/api/articles/candidates", baseUrl.replace(/\/$/, ""));
  url.searchParams.set("themeKey", input.themeKey);
  url.searchParams.set("since", input.since ?? "24h");
  url.searchParams.set("limit", String(input.limit ?? 20));

  const apiKey = process.env.ARTICLE_SOURCE_HUB_API_KEY?.trim() || process.env.ARTICLE_HUB_API_KEY?.trim();
  const response = await fetch(url, {
    headers: {
      Accept: "application/json",
      ...(apiKey ? { "X-Article-Hub-Key": apiKey } : {}),
    },
  });
  const payload = (await response.json().catch(() => null)) as ArticleSourceHubResponse | null;

  if (!response.ok || payload?.ok === false) {
    const message = payload?.error || `Article Source Hub 候选请求失败：HTTP ${response.status}`;
    throw new Error(`${message} [themeKey=${input.themeKey}]`);
  }

  return (payload?.items ?? [])
    .map(normalizeArticleCandidateItem)
    .filter((item): item is ArticleCandidate => Boolean(item))
    .slice(0, input.limit ?? 20);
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
    originalTitle: readString(item, ["originalTitle"]),
    url,
    snippet: snippet || title,
    sourceName: readString(item, ["sourceName"]),
    publishedAt: readString(item, ["publishedAt"]),
    provider: "article-source-hub",
    sourceDomain: readString(item, ["sourceDomain"]) ?? getDomain(url),
    freshnessStatus: "unknown",
  };
}

function normalizeArticleCandidateItem(item: ArticleSourceHubItem): ArticleCandidate | null {
  const base = normalizeArticleSourceHubItem(item);
  const id = readString(item, ["id"]);
  const primaryThemeKey = readString(item, ["primaryThemeKey"]);
  const qualityScore = readNumber(item.qualityScore);
  const scoreImportance = readNumber(item.scoreImportance);
  const scoreTimeliness = readNumber(item.scoreTimeliness);
  const scoreAccessibility = readNumber(item.scoreAccessibility);
  const scoreCredibility = readNumber(item.scoreCredibility);

  if (!base || !id || !primaryThemeKey) {
    return null;
  }

  return {
    ...base,
    id,
    aiTitle: readString(item, ["aiTitle"]),
    aiSummary: readString(item, ["aiSummary"]),
    primaryThemeKey,
    tags: Array.isArray(item.tags) ? item.tags.filter((tag): tag is string => typeof tag === "string") : [],
    qualityScore,
    scoreImportance,
    scoreTimeliness,
    scoreAccessibility,
    scoreCredibility,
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

function readNumber(value: unknown) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function getDomain(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return undefined;
  }
}

import type { SearchResult } from "../brief/types.ts";

type SearxngResult = Record<string, unknown>;

type SearxngResponse = {
  results?: SearxngResult[];
};

export async function searchWithSearxngRequest(input: {
  query: string;
  count?: number;
}): Promise<SearchResult[]> {
  const baseUrl = process.env.SEARXNG_BASE_URL?.trim();

  if (!baseUrl) {
    throw new Error("缺少 SEARXNG_BASE_URL");
  }

  const url = new URL("/search", baseUrl.replace(/\/$/, ""));
  url.searchParams.set("q", input.query);
  url.searchParams.set("format", "json");
  url.searchParams.set("time_range", "day");
  url.searchParams.set("language", "zh-CN");
  url.searchParams.set("safesearch", "0");

  const response = await fetch(url, {
    headers: {
      Accept: "application/json",
    },
  });
  const payload = (await response.json().catch(() => null)) as SearxngResponse | null;

  if (!response.ok) {
    throw new Error(`SearXNG 搜索请求失败：HTTP ${response.status} [query=${input.query}]`);
  }

  return (payload?.results ?? [])
    .map(normalizeSearxngItem)
    .filter((item): item is SearchResult => Boolean(item))
    .slice(0, input.count ?? 10);
}

function normalizeSearxngItem(item: SearxngResult): SearchResult | null {
  const title = readString(item, ["title"]);
  const url = readString(item, ["url"]);
  const snippet = readString(item, ["content", "snippet"]);

  if (!title || !url) {
    return null;
  }

  return {
    title,
    url,
    snippet: snippet || title,
    sourceName: readString(item, ["engine", "engines"]),
    publishedAt: readString(item, ["publishedDate", "published_date", "date"]),
    provider: "searxng",
    sourceDomain: getDomain(url),
    freshnessStatus: "unknown",
  };
}

function readString(record: Record<string, unknown>, keys: string[]) {
  for (const key of keys) {
    const value = record[key];

    if (typeof value === "string" && value.trim()) {
      return value.trim();
    }

    if (Array.isArray(value)) {
      const text = value.filter((item): item is string => typeof item === "string").join(", ");
      if (text.trim()) {
        return text.trim();
      }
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

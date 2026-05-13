import type { SearchResult } from "../brief/types.ts";

type ZhipuSearchItem = Record<string, unknown>;

type ZhipuSearchResponse = {
  search_result?: ZhipuSearchItem[];
  data?: {
    search_result?: ZhipuSearchItem[];
  };
  error?: {
    message?: string;
  };
};

export async function searchWithZhipu(query: string): Promise<SearchResult[]> {
  return searchWithZhipuRequest({
    query,
    count: 8,
    recencyFilter: "oneDay",
  });
}

export async function searchWithZhipuRequest(input: {
  query: string;
  count?: number;
  recencyFilter?: string;
  contentSize?: "low" | "medium" | "high";
}): Promise<SearchResult[]> {
  const apiKey = process.env.ZHIPU_API_KEY?.trim();

  if (!apiKey) {
    throw new Error("缺少 ZHIPU_API_KEY");
  }

  const response = await fetch("https://open.bigmodel.cn/api/paas/v4/web_search", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      search_query: input.query,
      search_engine: process.env.ZHIPU_SEARCH_ENGINE?.trim() || "search_std",
      search_intent: false,
      count: input.count ?? 8,
      ...(input.recencyFilter ? { search_recency_filter: input.recencyFilter } : {}),
      content_size: input.contentSize ?? "medium",
    }),
  });

  const payload = (await response.json().catch(() => null)) as ZhipuSearchResponse | null;

  if (!response.ok) {
    const message = payload?.error?.message || `智谱搜索请求失败：HTTP ${response.status}`;
    throw new Error(`${message} [query=${input.query}]`);
  }

  const rawResults = extractSearchItems(payload);

  return rawResults.map(normalizeSearchItem).filter((item): item is SearchResult => Boolean(item));
}

function normalizeSearchItem(item: ZhipuSearchItem): SearchResult | null {
  const title = readString(item, ["title", "name"]);
  const url = readString(item, ["url", "link"]);
  const snippet = readString(item, ["content", "summary", "snippet", "description"]);

  if (!title || !url) {
    return null;
  }

  return {
    title,
    url,
    snippet: snippet || title,
    sourceName: readString(item, ["site_name", "source", "media", "hostname"]),
    publishedAt: readString(item, ["publish_date", "published_at", "date", "time"]),
    provider: "zhipu",
    sourceDomain: getDomain(url),
    freshnessStatus: "unknown",
  };
}

function getDomain(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return undefined;
  }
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

function extractSearchItems(payload: ZhipuSearchResponse | null): ZhipuSearchItem[] {
  if (!payload) {
    return [];
  }

  const data = readObject(payload, "data");
  const candidates = [
    payload.search_result,
    payload.data?.search_result,
    readArray(payload, "results"),
    readArray(payload, "items"),
    data ? readArray(data, "results") : undefined,
    data ? readArray(data, "items") : undefined,
  ].filter(Array.isArray) as unknown[][];

  return candidates
    .flat()
    .flatMap((item) => expandNestedItem(item))
    .filter(isRecord);
}

function expandNestedItem(item: unknown): ZhipuSearchItem[] {
  if (!isRecord(item)) {
    return [];
  }

  const nestedResults = [
    readArray(item, "search_result"),
    readArray(item, "results"),
    readArray(item, "items"),
  ].filter(Array.isArray) as unknown[][];

  if (nestedResults.length > 0) {
    return nestedResults.flat().filter(isRecord);
  }

  return [item];
}

function readArray(record: Record<string, unknown>, key: string) {
  const value = record[key];
  return Array.isArray(value) ? value : undefined;
}

function readObject(record: Record<string, unknown>, key: string) {
  const value = record[key];
  return isRecord(value) ? value : undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

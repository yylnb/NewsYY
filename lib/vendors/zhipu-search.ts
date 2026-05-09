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
      search_query: query,
      search_engine: process.env.ZHIPU_SEARCH_ENGINE?.trim() || "search_std",
      search_intent: false,
      count: 8,
      search_recency_filter: "oneDay",
      content_size: "medium",
    }),
  });

  const payload = (await response.json().catch(() => null)) as ZhipuSearchResponse | null;

  if (!response.ok) {
    throw new Error(payload?.error?.message || `智谱搜索请求失败：HTTP ${response.status}`);
  }

  const rawResults = payload?.search_result ?? payload?.data?.search_result ?? [];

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

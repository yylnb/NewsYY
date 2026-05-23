import type { SearchResult } from "./types.ts";
import { searchWithArticleSourceHubRequest } from "../vendors/article-source-hub.ts";
import { searchWithSearxngRequest } from "../vendors/searxng-search.ts";
import { searchWithZhipuRequest } from "../vendors/zhipu-search.ts";

export type SearchProviderName = "zhipu" | "searxng" | "article-source-hub" | "hybrid";

export function resolveSearchProvider(): SearchProviderName {
  const configuredProvider = process.env.SEARCH_PROVIDER?.trim().toLowerCase();

  if (configuredProvider === "article-source-hub" || configuredProvider === "article_source_hub") {
    return "article-source-hub";
  }

  if (configuredProvider === "hybrid") {
    return "hybrid";
  }

  if (configuredProvider === "searxng" && process.env.SEARXNG_BASE_URL?.trim()) {
    return "searxng";
  }

  return "zhipu";
}

export async function searchWithConfiguredProvider(input: {
  query: string;
  keyword?: string;
  count?: number;
  recencyFilter?: string;
  contentSize?: "low" | "medium" | "high";
}): Promise<SearchResult[]> {
  const provider = resolveSearchProvider();

  if (provider === "article-source-hub") {
    return searchWithArticleSourceHubRequest({
      keyword: input.keyword ?? input.query,
      count: input.count,
      recencyFilter: input.recencyFilter,
    });
  }

  if (provider === "hybrid") {
    return searchWithHybridProvider(input);
  }

  if (provider === "searxng") {
    return searchWithSearxngRequest({
      query: input.query,
      count: input.count,
    });
  }

  return searchWithZhipuRequest(input);
}

async function searchWithHybridProvider(input: {
  query: string;
  keyword?: string;
  count?: number;
  recencyFilter?: string;
  contentSize?: "low" | "medium" | "high";
}) {
  const hubResults = process.env.ARTICLE_SOURCE_HUB_BASE_URL?.trim()
    ? await searchWithArticleSourceHubRequest({
        keyword: input.keyword ?? input.query,
        count: input.count,
        recencyFilter: input.recencyFilter,
      }).catch((error) => {
        console.error("[article-source-hub] search failed, falling back when possible", {
          keyword: input.keyword ?? input.query,
          message: error instanceof Error ? error.message : String(error),
        });
        return [] satisfies SearchResult[];
      })
    : [];
  const minimumHubResults = readPositiveInt(process.env.ARTICLE_SOURCE_HUB_MIN_RESULTS, 3);

  if (hubResults.length >= minimumHubResults || !process.env.ZHIPU_API_KEY?.trim()) {
    return hubResults.slice(0, input.count ?? 10);
  }

  const zhipuResults = await searchWithZhipuRequest(input).catch((error) => {
    if (hubResults.length > 0) {
      console.error("[zhipu-search] fallback failed, using partial Article Source Hub results", {
        keyword: input.keyword ?? input.query,
        hubCount: hubResults.length,
        message: error instanceof Error ? error.message : String(error),
      });
      return [] satisfies SearchResult[];
    }

    throw error;
  });
  return mergeSearchResults([...hubResults, ...zhipuResults]).slice(0, input.count ?? 10);
}

function mergeSearchResults(results: SearchResult[]) {
  const merged = new Map<string, SearchResult>();

  for (const result of results) {
    const key = result.url || result.title;

    if (!merged.has(key)) {
      merged.set(key, result);
    }
  }

  return Array.from(merged.values());
}

function readPositiveInt(value: string | undefined, fallback: number) {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

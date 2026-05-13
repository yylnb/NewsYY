import type { SearchResult } from "./types.ts";
import { searchWithSearxngRequest } from "../vendors/searxng-search.ts";
import { searchWithZhipuRequest } from "../vendors/zhipu-search.ts";

export type SearchProviderName = "zhipu" | "searxng";

export function resolveSearchProvider(): SearchProviderName {
  const configuredProvider = process.env.SEARCH_PROVIDER?.trim().toLowerCase();

  if (configuredProvider === "searxng" && process.env.SEARXNG_BASE_URL?.trim()) {
    return "searxng";
  }

  return "zhipu";
}

export async function searchWithConfiguredProvider(input: {
  query: string;
  count?: number;
  recencyFilter?: string;
  contentSize?: "low" | "medium" | "high";
}): Promise<SearchResult[]> {
  const provider = resolveSearchProvider();

  if (provider === "searxng") {
    return searchWithSearxngRequest({
      query: input.query,
      count: input.count,
    });
  }

  return searchWithZhipuRequest(input);
}

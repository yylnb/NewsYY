import { XMLParser } from "fast-xml-parser";
import type { RawArticleCandidate, RssSourceConfig } from "../types.ts";

type RssSource = {
  id: string;
  name: string;
  type: string;
  configJson: unknown;
};

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "",
  textNodeName: "text",
});

export async function collectRssSource(source: RssSource): Promise<RawArticleCandidate[]> {
  const config = source.configJson as Partial<RssSourceConfig> | null;
  const feedUrl = config?.feedUrl?.trim();

  if (!feedUrl) {
    throw new Error(`RSS source ${source.name} is missing config.feedUrl`);
  }

  const response = await fetch(feedUrl, {
    headers: {
      "User-Agent": "ArticleSourceHub/0.1",
      Accept: "application/rss+xml, application/atom+xml, application/xml, text/xml",
    },
  });

  if (!response.ok) {
    throw new Error(`RSS fetch failed for ${source.name}: HTTP ${response.status}`);
  }

  const xml = await response.text();
  const payload = parser.parse(xml) as Record<string, unknown>;
  const items = extractFeedItems(payload);

  return items
    .map((item) => normalizeRssItem(source, item))
    .filter((item): item is RawArticleCandidate => Boolean(item));
}

function extractFeedItems(payload: Record<string, unknown>): Record<string, unknown>[] {
  const rss = readRecord(payload, "rss");
  const channel = rss ? readRecord(rss, "channel") : undefined;
  const rssItems = channel ? readArray(channel, "item") : undefined;

  if (rssItems) {
    return rssItems.filter(isRecord);
  }

  const feed = readRecord(payload, "feed");
  const atomEntries = feed ? readArray(feed, "entry") : undefined;

  return atomEntries?.filter(isRecord) ?? [];
}

function normalizeRssItem(source: RssSource, item: Record<string, unknown>): RawArticleCandidate | null {
  const title = readText(item.title);
  const url = readLink(item.link) ?? readText(item.guid) ?? readText(item.id);

  if (!title || !url) {
    return null;
  }

  return {
    sourceId: source.id,
    sourceName: source.name,
    sourceType: "rss",
    title,
    url,
    publishedAt: readText(item.pubDate) ?? readText(item.published) ?? readText(item.updated),
    author: readText(item.author),
    rawSummary: readText(item.description) ?? readText(item.summary),
    rawContent: readText(item["content:encoded"]) ?? readText(item.content),
    rawPayload: item,
  };
}

function readLink(value: unknown): string | undefined {
  if (typeof value === "string") {
    return value.trim() || undefined;
  }

  if (Array.isArray(value)) {
    const alternate = value.find((item) => isRecord(item) && (!item.rel || item.rel === "alternate"));
    return alternate && isRecord(alternate) ? readText(alternate.href) : value.map(readLink).find(Boolean);
  }

  if (isRecord(value)) {
    return readText(value.href) ?? readText(value.text);
  }

  return undefined;
}

function readText(value: unknown): string | undefined {
  if (typeof value === "string" || typeof value === "number") {
    return String(value).trim() || undefined;
  }

  if (isRecord(value)) {
    return readText(value.text) ?? readText(value.href);
  }

  return undefined;
}

function readRecord(record: Record<string, unknown>, key: string) {
  const value = record[key];
  return isRecord(value) ? value : undefined;
}

function readArray(record: Record<string, unknown>, key: string) {
  const value = record[key];
  if (Array.isArray(value)) {
    return value;
  }

  return value === undefined ? undefined : [value];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}


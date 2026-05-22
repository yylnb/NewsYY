export type SourceType = "rss" | "wechat";

export type SourceConfig = RssSourceConfig | WechatSourceConfig | Record<string, unknown>;

export type RssSourceConfig = {
  feedUrl: string;
};

export type WechatSourceConfig = {
  accountName?: string;
  fakeid?: string;
  fetchBody?: boolean;
  maxPagesPerRun?: number;
};

export type RawArticleCandidate = {
  sourceId: string;
  sourceType: SourceType;
  sourceName: string;
  title: string;
  url: string;
  publishedAt?: string;
  author?: string;
  rawSummary?: string;
  rawContent?: string;
  rawPayload?: unknown;
};

export type NormalizedArticle = {
  sourceId: string;
  sourceType: SourceType;
  sourceName: string;
  title: string;
  url: string;
  canonicalUrl?: string;
  dedupeKey: string;
  publishedAt?: Date;
  author?: string;
  summary?: string;
  contentText?: string;
  rawPayload?: unknown;
};

export type ArticleSearchItem = {
  title: string;
  url: string;
  snippet: string;
  sourceName: string;
  publishedAt?: string;
  provider: "article-source-hub";
  sourceDomain?: string;
  sourceType: string;
  tags: string[];
};


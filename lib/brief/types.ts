export type BriefSectionKey = string;

export type SendBriefStatus =
  | "idle"
  | "searching"
  | "generating"
  | "rendering"
  | "sending"
  | "sent"
  | "failed";

export type BriefFailedStep =
  | "validate"
  | "search"
  | "generate"
  | "render"
  | "send";

export type DailyBriefItem = {
  title: string;
  summary: string;
  whyItMatters: string;
  impact?: string;
  editorView?: string;
  futureWatch?: string;
  sourceName?: string;
  sourceUrl: string;
};

export type DailyBriefSection = {
  key: BriefSectionKey;
  title: string;
  items: DailyBriefItem[];
};

export type DailyBrief = {
  date: string;
  title: string;
  openingSummary: string;
  sections: DailyBriefSection[];
  finalTakeaway: string;
};

export type SearchResult = {
  title: string;
  originalTitle?: string;
  snippet: string;
  url: string;
  sourceName?: string;
  publishedAt?: string;
  provider?: string;
  sourceDomain?: string;
  freshnessStatus?: "fresh" | "stale" | "unknown";
};

export type ArticleCandidate = SearchResult & {
  id: string;
  aiTitle?: string;
  aiSummary?: string;
  primaryThemeKey: string;
  tags: string[];
  qualityScore: number;
  scoreImportance: number;
  scoreTimeliness: number;
  scoreAccessibility: number;
  scoreCredibility: number;
  finalScore?: number;
  preferenceScore?: number;
};

export type SectionSearchMeta = {
  provider: string;
  sectionKey?: string;
  sectionTitle?: string;
  requestedQueries: number;
  rawCount: number;
  freshCount: number;
  inferredFreshCount: number;
  staleDropped: number;
  undatedDropped: number;
  excludedDropped: number;
  dedupedCount: number;
  userDirectedSourceCount?: number;
  implicitKeywordSourceCount?: number;
  topicSuggestedSourceCount?: number;
  userDirectedRequests?: number;
  implicitKeywordRequests?: number;
  topicSuggestedRequests?: number;
  fallbackRequests?: number;
  matchedImplicitKeywords?: string[];
  matchedImplicitSources?: Array<{
    keywordLabel: string;
    sourceType: "site" | "rss";
    value: string;
    queryHint?: string;
    sourceName?: string;
  }>;
};

export type SectionSearchResults = {
  key: BriefSectionKey;
  title: DailyBriefSection["title"];
  query: string;
  results: SearchResult[];
  meta?: SectionSearchMeta;
};

export type SendBriefSuccessResponse = {
  ok: true;
  runId: string;
  emailId: string;
  status: "sent";
  brief: DailyBrief;
};

export type SendBriefPendingResponse = {
  ok: true;
  runId: string;
  status: "pending";
};

export type SendBriefErrorCode =
  | "INVALID_RECIPIENT_EMAIL"
  | "MISSING_RESEND_API_KEY"
  | "MISSING_ZHIPU_API_KEY"
  | "MISSING_ARTICLE_SOURCE_HUB_BASE_URL"
  | "MISSING_DEEPSEEK_API_KEY"
  | "MISSING_EMAIL_FROM"
  | "DAILY_SEND_LIMIT_REACHED"
  | "ZHIPU_SEARCH_FAILED"
  | "DEEPSEEK_REQUEST_FAILED"
  | "DEEPSEEK_INVALID_JSON"
  | "BRIEF_SCHEMA_INVALID"
  | "EMAIL_RENDER_FAILED"
  | "RESEND_SEND_FAILED"
  | "UNKNOWN_ERROR";

export type SendBriefErrorResponse = {
  ok: false;
  runId: string;
  status: "failed";
  failedStep: BriefFailedStep;
  errorCode: SendBriefErrorCode;
  message: string;
};

export type SendBriefCompletionResponse = SendBriefSuccessResponse | SendBriefErrorResponse;

export type SendBriefResponse = SendBriefPendingResponse | SendBriefCompletionResponse;

export type StepState = "pending" | "active" | "done" | "failed";

export type SendRecordSummary = {
  id: string;
  runId: string;
  userId: string | null;
  recipientEmail: string;
  status: string;
  generationStatus: string;
  sendStatus: string;
  failedStep: string | null;
  errorCode: string | null;
  errorMessage: string | null;
  emailId: string | null;
  requestedAt: string;
  completedAt: string | null;
};

export type SendRecordDetail = SendRecordSummary & {
  brief: DailyBrief | null;
  searchMeta: SectionSearchMeta[] | null;
};

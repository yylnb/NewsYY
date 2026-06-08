import type { SendBriefCompletionResponse, SendRecordDetail, SendRecordSummary } from "../brief/types.ts";
import type { AccountFeedbackSourceKind, AccountFeedbackType } from "../auth/types.ts";
import type { AdminSourceConfig, ArticleHubSyncResult } from "./source-config.ts";
import type { ModelConfigSyncResult, ModelRuntimeConfig } from "../config/model-config.ts";

export type AdminHealthChecks = {
  resend: string;
  zhipu: string;
  deepseek: string;
  mimo: string;
  modelConfig: string;
  briefEmailFrom: string;
  verifyEmailFrom: string;
  database: string;
  authSecret: string;
  mockMode: string;
  adminApiToken: string;
  searchProvider: string;
  searxng: string;
  articleSourceHub: string;
};

export type AdminOverview = {
  totalUsers: number;
  activeUsers: number;
  pausedUsers: number;
  totalSends: number;
  sentSends: number;
  failedSends: number;
  pendingSends: number;
  successRate: number;
  lastSentAt: string | null;
  lastFailedAt: string | null;
  recent24h: {
    total: number;
    sent: number;
    failed: number;
  };
  recent7d: {
    total: number;
    sent: number;
    failed: number;
  };
  topFailureReasons: Array<{
    errorCode: string;
    count: number;
    lastOccurredAt: string | null;
  }>;
  healthChecks: AdminHealthChecks;
};

export type AdminRatedArticleSource = {
  id: string;
  name: string;
  type: string;
  enabled: boolean;
};

export type AdminRatedArticle = {
  id: string;
  sourceId: string;
  title: string;
  originalTitle: string | null;
  url: string;
  sourceName: string;
  sourceType: string;
  publishedAt: string | null;
  assessedAt: string | null;
  primaryThemeKey: string;
  aiSummary: string | null;
  tags: string[];
  qualityScore: number;
  scoreImportance: number;
  scoreTimeliness: number;
  scoreAccessibility: number;
  scoreCredibility: number;
};

export type AdminFeedbackItem = {
  id: string;
  userId: string | null;
  userEmail: string | null;
  feedbackType: AccountFeedbackType;
  sourceKind: AccountFeedbackSourceKind | null;
  sourceName: string | null;
  sourceUrl: string | null;
  message: string;
  createdAt: string;
};

export type AdminOverviewResponse =
  | {
      ok: true;
      overview: AdminOverview;
    }
  | {
      ok: false;
      message: string;
    };

export type AdminSendRecordsResponse =
  | {
      ok: true;
      records: SendRecordSummary[];
    }
  | {
      ok: false;
      message: string;
    };

export type AdminSendRecordResponse =
  | {
      ok: true;
      record: SendRecordDetail;
    }
  | {
      ok: false;
      message: string;
    };

export type AdminResendResponse =
  | {
      ok: true;
      originalRunId: string;
      result: SendBriefCompletionResponse;
    }
  | {
      ok: false;
      message: string;
    };

export type AdminSourceConfigResponse =
  | {
      ok: true;
      config: AdminSourceConfig;
    }
  | {
      ok: false;
      message: string;
    };

export type AdminSourceConfigUpdateResponse =
  | {
      ok: true;
      config: AdminSourceConfig;
      sync: ArticleHubSyncResult;
    }
  | {
      ok: false;
      message: string;
    };

export type AdminModelConfigResponse =
  | {
      ok: true;
      config: ModelRuntimeConfig;
    }
  | {
      ok: false;
      message: string;
    };

export type AdminModelConfigUpdateResponse =
  | {
      ok: true;
      config: ModelRuntimeConfig;
      sync: ModelConfigSyncResult;
    }
  | {
      ok: false;
      message: string;
    };

export type AdminRatedArticlesResponse =
  | {
      ok: true;
      sources: AdminRatedArticleSource[];
      articles: AdminRatedArticle[];
    }
  | {
      ok: false;
      message: string;
    };

export type AdminFeedbackResponse =
  | {
      ok: true;
      feedbackItems: AdminFeedbackItem[];
    }
  | {
      ok: false;
      message: string;
    };

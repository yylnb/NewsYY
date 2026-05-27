import type { SendBriefResponse, SendRecordDetail, SendRecordSummary } from "../brief/types.ts";
import type { AdminSourceConfig, ArticleHubSyncResult } from "./source-config.ts";

export type AdminHealthChecks = {
  resend: string;
  zhipu: string;
  deepseek: string;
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
      result: SendBriefResponse;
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

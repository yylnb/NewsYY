"use client";

import { useEffect, useMemo, useState } from "react";
import type {
  AdminFeedbackItem,
  AdminFeedbackResponse,
  AdminModelConfigResponse,
  AdminModelConfigUpdateResponse,
  AdminOverview,
  AdminOverviewResponse,
  AdminRatedArticle,
  AdminRatedArticleSource,
  AdminRatedArticlesResponse,
  AdminResendResponse,
  AdminSendRecordResponse,
  AdminSendRecordsResponse,
  AdminSourceConfigResponse,
  AdminSourceConfigUpdateResponse,
} from "@/lib/admin/types";
import type { SendRecordDetail, SendRecordSummary } from "@/lib/brief/types";
import { BrandLockup } from "@/components/BrandLockup";
import { ViSelect } from "@/components/ViSelect";

type WechatSourceDraftRow = {
  id: string;
  accountName: string;
  fakeid: string;
  enabled: boolean;
  priority: string;
  maxPagesPerRun: string;
};

type WebsiteSourceDraftRow = {
  id: string;
  name: string;
  feedUrl: string;
  enabled: boolean;
  priority: string;
};

type RatedArticleSortBy = "assessedAt" | "publishedAt";
type AdminChatModelId = "deepseek-v4-flash" | "deepseek-v4-pro" | "mimo-v2.5" | "mimo-v2.5-pro";
type ArticleAssessmentMode = "single" | "double";

type ModelConfigDraft = {
  deepseekEnabled: boolean;
  mimoEnabled: boolean;
  articleMode: ArticleAssessmentMode;
  articleModelA: AdminChatModelId;
  articleModelB: AdminChatModelId;
  sectionModel: AdminChatModelId;
  summaryModel: AdminChatModelId;
  updatedAt: string | null;
};

const MODEL_OPTIONS: Array<{ value: AdminChatModelId; label: string; provider: "deepseek" | "mimo" }> = [
  { value: "deepseek-v4-flash", label: "DeepSeek V4 Flash", provider: "deepseek" },
  { value: "deepseek-v4-pro", label: "DeepSeek V4 Pro", provider: "deepseek" },
  { value: "mimo-v2.5", label: "MiMo v2.5", provider: "mimo" },
  { value: "mimo-v2.5-pro", label: "MiMo v2.5 Pro", provider: "mimo" },
];

const DEFAULT_MODEL_DRAFT: ModelConfigDraft = {
  deepseekEnabled: true,
  mimoEnabled: false,
  articleMode: "single",
  articleModelA: "deepseek-v4-flash",
  articleModelB: "mimo-v2.5",
  sectionModel: "deepseek-v4-pro",
  summaryModel: "deepseek-v4-pro",
  updatedAt: null,
};

export function AdminConsole({ apiBaseUrl }: { apiBaseUrl: string }) {
  const [adminToken, setAdminToken] = useState("");
  const [draftToken, setDraftToken] = useState("");
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [recentRecords, setRecentRecords] = useState<SendRecordSummary[]>([]);
  const [failedRecords, setFailedRecords] = useState<SendRecordSummary[]>([]);
  const [feedbackItems, setFeedbackItems] = useState<AdminFeedbackItem[]>([]);
  const [selectedRunId, setSelectedRunId] = useState("");
  const [selectedRecord, setSelectedRecord] = useState<SendRecordDetail | null>(null);
  const [pageStatus, setPageStatus] = useState<"idle" | "loading" | "ready" | "failed">("idle");
  const [pageMessage, setPageMessage] = useState("请输入管理员令牌后加载后台数据。");
  const [detailStatus, setDetailStatus] = useState<"idle" | "loading" | "failed">("idle");
  const [resendStatus, setResendStatus] = useState<"idle" | "loading" | "failed">("idle");
  const [resendMessage, setResendMessage] = useState("");
  const [wechatSourceRows, setWechatSourceRows] = useState<WechatSourceDraftRow[]>([]);
  const [websiteSourceRows, setWebsiteSourceRows] = useState<WebsiteSourceDraftRow[]>([]);
  const [sourceConfigStatus, setSourceConfigStatus] = useState<"idle" | "loading" | "failed">("idle");
  const [sourceConfigMessage, setSourceConfigMessage] = useState("来源配置会保存到本地 JSON，并同步到 Article Source Hub。");
  const [modelConfigDraft, setModelConfigDraft] = useState<ModelConfigDraft>(DEFAULT_MODEL_DRAFT);
  const [modelConfigStatus, setModelConfigStatus] = useState<"idle" | "loading" | "failed">("idle");
  const [modelConfigMessage, setModelConfigMessage] = useState("模型配置会保存到本地 JSON，并尽量同步到 Article Source Hub。");
  const [ratedArticleSources, setRatedArticleSources] = useState<AdminRatedArticleSource[]>([]);
  const [ratedArticles, setRatedArticles] = useState<AdminRatedArticle[]>([]);
  const [selectedRatedSourceId, setSelectedRatedSourceId] = useState("");
  const [ratedArticleSortBy, setRatedArticleSortBy] = useState<RatedArticleSortBy>("assessedAt");
  const [ratedArticlesStatus, setRatedArticlesStatus] = useState<"idle" | "loading" | "failed">("idle");
  const [ratedArticlesMessage, setRatedArticlesMessage] = useState("加载后台后可查看 Article Source Hub 中已评分文章。");

  const selectedSummary = useMemo(
    () =>
      recentRecords.find((record) => record.runId === selectedRunId) ??
      failedRecords.find((record) => record.runId === selectedRunId) ??
      recentRecords[0] ??
      failedRecords[0] ??
      null,
    [failedRecords, recentRecords, selectedRunId],
  );
  const latestIssue = useMemo(() => {
    const failure = overview?.topFailureReasons[0];

    if (!failure) {
      return "暂无高频失败";
    }

    return `${failure.errorCode} · ${failure.count} 次`;
  }, [overview]);
  const selectedFailure = selectedSummary?.status === "failed" ? selectedSummary : null;

  useEffect(() => {
    const storedToken = window.localStorage.getItem("newsyy.adminToken") ?? "";

    if (!storedToken) {
      return;
    }

    setAdminToken(storedToken);
    setDraftToken(storedToken);
  }, []);

  useEffect(() => {
    if (!adminToken) {
      return;
    }

    let cancelled = false;

    async function loadDashboard() {
      try {
        setPageStatus("loading");
        setPageMessage("正在加载后台概览、发送记录、失败日志和用户反馈。");

        const [overviewResponse, recentResponse, failedResponse, sourceConfigResponse, modelConfigResponse, feedbackResponse] = await Promise.all([
          fetch(toApiUrl(apiBaseUrl, "/api/admin/overview"), {
            headers: createAdminHeaders(adminToken),
            cache: "no-store",
          }),
          fetch(toApiUrl(apiBaseUrl, "/api/admin/send-records?limit=12"), {
            headers: createAdminHeaders(adminToken),
            cache: "no-store",
          }),
          fetch(toApiUrl(apiBaseUrl, "/api/admin/send-records?limit=12&status=failed"), {
            headers: createAdminHeaders(adminToken),
            cache: "no-store",
          }),
          fetch(toApiUrl(apiBaseUrl, "/api/admin/source-config"), {
            headers: createAdminHeaders(adminToken),
            cache: "no-store",
          }),
          fetch(toApiUrl(apiBaseUrl, "/api/admin/model-config"), {
            headers: createAdminHeaders(adminToken),
            cache: "no-store",
          }),
          fetch(toApiUrl(apiBaseUrl, "/api/admin/feedback?limit=50"), {
            headers: createAdminHeaders(adminToken),
            cache: "no-store",
          }),
        ]);

        const [overviewPayload, recentPayload, failedPayload, sourceConfigPayload, modelConfigPayload, feedbackPayload] = (await Promise.all([
          overviewResponse.json(),
          recentResponse.json(),
          failedResponse.json(),
          sourceConfigResponse.json(),
          modelConfigResponse.json(),
          feedbackResponse.json(),
        ])) as [
          AdminOverviewResponse,
          AdminSendRecordsResponse,
          AdminSendRecordsResponse,
          AdminSourceConfigResponse,
          AdminModelConfigResponse,
          AdminFeedbackResponse,
        ];

        if (cancelled) {
          return;
        }

        if (!overviewPayload.ok) {
          throw new Error(overviewPayload.message);
        }

        if (!recentPayload.ok) {
          throw new Error(recentPayload.message);
        }

        if (!failedPayload.ok) {
          throw new Error(failedPayload.message);
        }

        if (!sourceConfigPayload.ok) {
          throw new Error(sourceConfigPayload.message);
        }

        if (!modelConfigPayload.ok) {
          throw new Error(modelConfigPayload.message);
        }

        if (!feedbackPayload.ok) {
          throw new Error(feedbackPayload.message);
        }

        setOverview(overviewPayload.overview);
        setRecentRecords(recentPayload.records);
        setFailedRecords(failedPayload.records);
        setFeedbackItems(feedbackPayload.feedbackItems);
        setWechatSourceRows(sourceConfigPayload.config.wechatSources.map(toWechatDraftRow));
        setWebsiteSourceRows(sourceConfigPayload.config.websiteSources.map(toWebsiteDraftRow));
        setModelConfigDraft(toModelConfigDraft(modelConfigPayload.config));
        setSelectedRunId((current) => current || recentPayload.records[0]?.runId || failedPayload.records[0]?.runId || "");
        setPageStatus("ready");
        setPageMessage("后台数据已更新。");
      } catch (error) {
        if (cancelled) {
          return;
        }

        setOverview(null);
        setRecentRecords([]);
        setFailedRecords([]);
        setFeedbackItems([]);
        setSelectedRunId("");
        setSelectedRecord(null);
        setPageStatus("failed");
        setPageMessage(error instanceof Error ? error.message : "后台数据加载失败");
      }
    }

    loadDashboard();

    return () => {
      cancelled = true;
    };
  }, [adminToken, apiBaseUrl]);

  useEffect(() => {
    if (!adminToken) {
      return;
    }

    let cancelled = false;

    async function loadRatedArticles() {
      try {
        setRatedArticlesStatus("loading");
        setRatedArticlesMessage("正在加载已评分文章。");

        const search = new URLSearchParams({
          limit: "50",
          sortBy: ratedArticleSortBy,
        });

        if (selectedRatedSourceId) {
          search.set("sourceId", selectedRatedSourceId);
        }

        const response = await fetch(toApiUrl(apiBaseUrl, `/api/admin/rated-articles?${search.toString()}`), {
          headers: createAdminHeaders(adminToken),
          cache: "no-store",
        });
        const payload = (await response.json()) as AdminRatedArticlesResponse;

        if (cancelled) {
          return;
        }

        if (!payload.ok) {
          throw new Error(payload.message);
        }

        setRatedArticleSources(payload.sources);
        setRatedArticles(payload.articles);
        setRatedArticlesStatus("idle");
        setRatedArticlesMessage(payload.articles.length ? `已加载 ${payload.articles.length} 篇已评分文章。` : "当前筛选下没有已评分文章。");
      } catch (error) {
        if (cancelled) {
          return;
        }

        setRatedArticles([]);
        setRatedArticlesStatus("failed");
        setRatedArticlesMessage(error instanceof Error ? error.message : "已评分文章加载失败");
      }
    }

    loadRatedArticles();

    return () => {
      cancelled = true;
    };
  }, [adminToken, apiBaseUrl, ratedArticleSortBy, selectedRatedSourceId]);

  useEffect(() => {
    if (!adminToken || !selectedSummary) {
      setSelectedRecord(null);
      return;
    }

    let cancelled = false;

    async function loadDetail() {
      try {
        setDetailStatus("loading");
        const response = await fetch(
          toApiUrl(apiBaseUrl, `/api/admin/send-records/${encodeURIComponent(selectedSummary.runId)}`),
          {
            headers: createAdminHeaders(adminToken),
            cache: "no-store",
          },
        );
        const payload = (await response.json()) as AdminSendRecordResponse;

        if (cancelled) {
          return;
        }

        if (!payload.ok) {
          throw new Error(payload.message);
        }

        setSelectedRecord(payload.record);
        setDetailStatus("idle");
      } catch {
        if (!cancelled) {
          setSelectedRecord(null);
          setDetailStatus("failed");
        }
      }
    }

    loadDetail();

    return () => {
      cancelled = true;
    };
  }, [adminToken, apiBaseUrl, selectedSummary]);

  function saveAdminToken(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const normalizedToken = draftToken.trim();

    if (!normalizedToken) {
      setPageStatus("failed");
      setPageMessage("请输入管理员令牌。");
      return;
    }

    window.localStorage.setItem("newsyy.adminToken", normalizedToken);
    setAdminToken(normalizedToken);
    setPageMessage("已保存管理员令牌。");
    setResendMessage("");
  }

  function clearAdminToken() {
    window.localStorage.removeItem("newsyy.adminToken");
    setAdminToken("");
    setDraftToken("");
    setOverview(null);
    setRecentRecords([]);
    setFailedRecords([]);
    setFeedbackItems([]);
    setSelectedRunId("");
    setSelectedRecord(null);
    setWechatSourceRows([]);
    setWebsiteSourceRows([]);
    setModelConfigDraft(DEFAULT_MODEL_DRAFT);
    setModelConfigStatus("idle");
    setModelConfigMessage("模型配置会保存到本地 JSON，并尽量同步到 Article Source Hub。");
    setRatedArticleSources([]);
    setRatedArticles([]);
    setSelectedRatedSourceId("");
    setRatedArticleSortBy("assessedAt");
    setRatedArticlesStatus("idle");
    setRatedArticlesMessage("加载后台后可查看 Article Source Hub 中已评分文章。");
    setPageStatus("idle");
    setPageMessage("管理员令牌已清除。");
    setResendMessage("");
    setSourceConfigMessage("来源配置会保存到本地 JSON，并同步到 Article Source Hub。");
  }

  function updateWechatSourceRow(id: string, patch: Partial<Omit<WechatSourceDraftRow, "id">>) {
    setWechatSourceRows((rows) => rows.map((row) => (row.id === id ? { ...row, ...patch } : row)));
  }

  function updateWebsiteSourceRow(id: string, patch: Partial<Omit<WebsiteSourceDraftRow, "id">>) {
    setWebsiteSourceRows((rows) => rows.map((row) => (row.id === id ? { ...row, ...patch } : row)));
  }

  function addWechatSourceRow() {
    setWechatSourceRows((rows) => [
      ...rows,
      {
        id: `wechat-${Date.now()}`,
        accountName: "",
        fakeid: "",
        enabled: true,
        priority: "85",
        maxPagesPerRun: "1",
      },
    ]);
  }

  function addWebsiteSourceRow() {
    setWebsiteSourceRows((rows) => [
      ...rows,
      {
        id: `website-${Date.now()}`,
        name: "",
        feedUrl: "",
        enabled: true,
        priority: "70",
      },
    ]);
  }

  function removeWechatSourceRow(id: string) {
    setWechatSourceRows((rows) => rows.filter((row) => row.id !== id));
  }

  function removeWebsiteSourceRow(id: string) {
    setWebsiteSourceRows((rows) => rows.filter((row) => row.id !== id));
  }

  async function saveSourceConfig(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!adminToken) {
      return;
    }

    setSourceConfigStatus("loading");
    setSourceConfigMessage("正在保存并同步来源配置。");

    try {
      const response = await fetch(toApiUrl(apiBaseUrl, "/api/admin/source-config"), {
        method: "POST",
        headers: {
          ...createAdminHeaders(adminToken),
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          wechatSources: wechatSourceRows.map(fromWechatDraftRow),
          websiteSources: websiteSourceRows.map(fromWebsiteDraftRow),
        }),
      });
      const payload = (await response.json()) as AdminSourceConfigUpdateResponse;

      if (!payload.ok) {
        throw new Error(payload.message);
      }

      setWechatSourceRows(payload.config.wechatSources.map(toWechatDraftRow));
      setWebsiteSourceRows(payload.config.websiteSources.map(toWebsiteDraftRow));
      setSourceConfigStatus(payload.sync.ok ? "idle" : "failed");
      setSourceConfigMessage(
        payload.sync.ok
          ? `已保存并同步：公众号 ${payload.sync.wechatSourcesUpserted ?? 0} 个，网站 ${payload.sync.websiteSourcesUpserted ?? 0} 个。`
          : payload.sync.message ?? "配置已保存，但同步到 Article Source Hub 失败。",
      );
    } catch (error) {
      setSourceConfigStatus("failed");
      setSourceConfigMessage(error instanceof Error ? error.message : "来源配置保存失败");
    }
  }

  async function saveModelConfig(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!adminToken) {
      return;
    }

    setModelConfigStatus("loading");
    setModelConfigMessage("正在保存并同步模型配置。");

    try {
      const response = await fetch(toApiUrl(apiBaseUrl, "/api/admin/model-config"), {
        method: "POST",
        headers: {
          ...createAdminHeaders(adminToken),
          "Content-Type": "application/json",
        },
        body: JSON.stringify(fromModelConfigDraft(modelConfigDraft)),
      });
      const payload = (await response.json()) as AdminModelConfigUpdateResponse;

      if (!payload.ok) {
        throw new Error(payload.message);
      }

      setModelConfigDraft(toModelConfigDraft(payload.config));
      setModelConfigStatus(payload.sync.ok ? "idle" : "failed");
      setModelConfigMessage(
        payload.sync.ok
          ? "已保存并同步到 Article Source Hub。"
          : payload.sync.message ?? "模型配置已保存，但同步到 Article Source Hub 失败。",
      );
    } catch (error) {
      setModelConfigStatus("failed");
      setModelConfigMessage(error instanceof Error ? error.message : "模型配置保存失败");
    }
  }

  async function handleResend() {
    if (!adminToken || !selectedSummary) {
      return;
    }

    setResendStatus("loading");
    setResendMessage("");

    try {
      const response = await fetch(toApiUrl(apiBaseUrl, "/api/admin/resend"), {
        method: "POST",
        headers: {
          ...createAdminHeaders(adminToken),
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ runId: selectedSummary.runId }),
      });
      const payload = (await response.json()) as AdminResendResponse;

      if (!payload.ok) {
        throw new Error(payload.message);
      }

      if (!payload.result.ok) {
        throw new Error(payload.result.message);
      }

      setResendStatus("idle");
      setResendMessage(`后台重发成功，新 runId：${payload.result.runId}，邮件 ID：${payload.result.emailId}`);
      setSelectedRunId(payload.result.runId);
      window.localStorage.setItem("newsyy.adminToken", adminToken);
      refreshDashboard(adminToken);
    } catch (error) {
      setResendStatus("failed");
      setResendMessage(error instanceof Error ? error.message : "后台重发失败");
    }
  }

  async function refreshDashboard(token: string) {
    if (!token) {
      return;
    }

    try {
      const [overviewResponse, recentResponse, failedResponse, feedbackResponse] = await Promise.all([
        fetch(toApiUrl(apiBaseUrl, "/api/admin/overview"), {
          headers: createAdminHeaders(token),
          cache: "no-store",
        }),
        fetch(toApiUrl(apiBaseUrl, "/api/admin/send-records?limit=12"), {
          headers: createAdminHeaders(token),
          cache: "no-store",
        }),
        fetch(toApiUrl(apiBaseUrl, "/api/admin/send-records?limit=12&status=failed"), {
          headers: createAdminHeaders(token),
          cache: "no-store",
        }),
        fetch(toApiUrl(apiBaseUrl, "/api/admin/feedback?limit=50"), {
          headers: createAdminHeaders(token),
          cache: "no-store",
        }),
      ]);

      const [overviewPayload, recentPayload, failedPayload, feedbackPayload] = (await Promise.all([
        overviewResponse.json(),
        recentResponse.json(),
        failedResponse.json(),
        feedbackResponse.json(),
      ])) as [AdminOverviewResponse, AdminSendRecordsResponse, AdminSendRecordsResponse, AdminFeedbackResponse];

      if (overviewPayload.ok) {
        setOverview(overviewPayload.overview);
      }

      if (recentPayload.ok) {
        setRecentRecords(recentPayload.records);
      }

      if (failedPayload.ok) {
        setFailedRecords(failedPayload.records);
      }

      if (feedbackPayload.ok) {
        setFeedbackItems(feedbackPayload.feedbackItems);
      }
    } catch {
      return;
    }
  }

  return (
    <div className="app-shell app-frame">
      <header className="site-nav glass-panel">
        <BrandLockup />
        <nav className="nav-links" aria-label="后台导航">
          <a href="/">返回晨报工作台</a>
        </nav>
        <span className="env-chip">{adminToken ? "管理员已加载" : "等待令牌"}</span>
      </header>

      <section className="page-intro">
        <div className="section-heading">
          <span className="section-kicker">Control Room</span>
          <h1>管理后台</h1>
          <p>查看系统健康、发送成功率、失败日志和手动重发入口。重点指标靠前，细节记录向下展开。</p>
        </div>
        <div className="intro-meta-card">
          <span>Backend</span>
          <strong>{apiBaseUrl}</strong>
        </div>
      </section>

      {overview ? (
        <section className="admin-status-strip" aria-label="后台状态摘要">
          <StatusTile label="发送成功率" value={`${overview.successRate}%`} status={overview.successRate >= 80 ? "sent" : "pending"} />
          <StatusTile label="7 天成功 / 总量" value={`${overview.recent7d.sent} / ${overview.recent7d.total}`} status="sent" />
          <StatusTile label="待处理失败" value={String(overview.failedSends)} status={overview.failedSends > 0 ? "failed" : "sent"} />
          <StatusTile label="主要失败原因" value={latestIssue} status={overview.topFailureReasons.length ? "failed" : "sent"} />
        </section>
      ) : null}

      <nav className="admin-anchor-nav glass-panel" aria-label="管理后台快速导航">
        <a href="#admin-access">入口</a>
        <a href="#admin-sources">来源池</a>
        <a href="#admin-models">模型</a>
        <a href="#admin-overview">概览</a>
        <a href="#admin-health">健康</a>
        <a href="#admin-rated">已评分文章</a>
        <a href="#admin-feedback">用户反馈</a>
        <a href="#admin-records">发送记录</a>
      </nav>

      <main className="admin-page-stack">
        <section className="panel stack-md admin-access-panel" id="admin-access">
            <div className="stack-sm">
              <p className="meta-text">Access Control</p>
              <h2 className="section-title">后台入口</h2>
              <p className="body-copy">令牌只保存在当前浏览器，用于读取运营数据和执行重发。</p>
            </div>

            <form className="stack-sm" onSubmit={saveAdminToken}>
              <label className="stack-sm" htmlFor="admin-token">
                <span className="field-label">管理员令牌</span>
                <input
                  id="admin-token"
                  className="text-input state-transition"
                  type="password"
                  value={draftToken}
                  onChange={(event) => setDraftToken(event.target.value)}
                  placeholder="输入 ADMIN_API_TOKEN"
                  autoComplete="off"
                />
              </label>
              <div className="button-row">
                <button className="primary-button state-transition" type="submit">
                  {adminToken ? "刷新后台" : "加载后台"}
                </button>
                <button className="secondary-button state-transition" type="button" onClick={clearAdminToken}>
                  清除令牌
                </button>
              </div>
              <p className="helper-text" data-status={pageStatus === "failed" ? "error" : "idle"}>
                {pageStatus === "loading" ? "正在加载..." : pageMessage}
              </p>
            </form>
        </section>

        <section className="panel stack-md source-config-panel" id="admin-sources">
            <div className="admin-section-toolbar">
              <div className="stack-sm">
                <p className="meta-text">Source Pools</p>
                <h2 className="section-title">素材来源池</h2>
                <p className="body-copy">公众号和网站 RSS 分开维护，保存后同步到 Article Source Hub 作为优先入库来源。</p>
              </div>
            </div>

            <form className="source-config-form" onSubmit={saveSourceConfig}>
              <div className="admin-section-toolbar">
                <div className="stack-sm">
                  <h3 className="section-title">公众号池</h3>
                  <p className="body-copy">Fake ID 是微信公众号内部账号标识。留空时系统会按账号名查询；如果同名账号容易匹配错，再手动填写。页数表示每次最多抓取多少页历史文章，每页约 20 篇，建议 1 到 2 页。</p>
                </div>
              </div>
              {wechatSourceRows.map((row) => (
                <div className="source-config-row" key={row.id}>
                  <label className="stack-sm">
                    <span className="field-label">账号名</span>
                    <input
                      className="text-input"
                      value={row.accountName}
                      onChange={(event) => updateWechatSourceRow(row.id, { accountName: event.target.value })}
                      placeholder="机器之心"
                    />
                  </label>
                  <label className="stack-sm">
                    <span className="field-label">Fake ID（可选）</span>
                    <input
                      className="text-input"
                      value={row.fakeid}
                      onChange={(event) => updateWechatSourceRow(row.id, { fakeid: event.target.value })}
                      placeholder="自动查询不到时填写"
                    />
                    {/* <span className="helper-text">公众号内部 ID，不是微信号。</span> */}
                  </label>
                  <label className="stack-sm">
                    <span className="field-label">优先级</span>
                    <input className="text-input" value={row.priority} onChange={(event) => updateWechatSourceRow(row.id, { priority: event.target.value })} />
                  </label>
                  <label className="stack-sm">
                    <span className="field-label">采集页数</span>
                    <input className="text-input" value={row.maxPagesPerRun} onChange={(event) => updateWechatSourceRow(row.id, { maxPagesPerRun: event.target.value })} />
                    {/* <span className="helper-text">每页约 20 篇，最大 5。</span> */}
                  </label>
                  <label className="checkbox-row">
                    <input type="checkbox" checked={row.enabled} onChange={(event) => updateWechatSourceRow(row.id, { enabled: event.target.checked })} />
                    启用
                  </label>
                  <button className="secondary-button state-transition" type="button" onClick={() => removeWechatSourceRow(row.id)}>
                    删除
                  </button>
                </div>
              ))}
              <div className="button-row">
                <button className="secondary-button state-transition" type="button" onClick={addWechatSourceRow} disabled={!adminToken}>
                  添加公众号
                </button>
              </div>

              <div className="admin-section-toolbar">
                <h3 className="section-title">网站池</h3>
              </div>
              {websiteSourceRows.map((row) => (
                <div className="source-config-row" key={row.id}>
                  <label className="stack-sm">
                    <span className="field-label">名称</span>
                    <input
                      className="text-input"
                      value={row.name}
                      onChange={(event) => updateWebsiteSourceRow(row.id, { name: event.target.value })}
                      placeholder="OpenAI News"
                    />
                  </label>
                  <label className="stack-sm">
                    <span className="field-label">RSS / RSSHub URL</span>
                    <input
                      className="text-input"
                      value={row.feedUrl}
                      onChange={(event) => updateWebsiteSourceRow(row.id, { feedUrl: event.target.value })}
                      placeholder="https://openai.com/news/rss.xml"
                    />
                  </label>
                  <label className="stack-sm">
                    <span className="field-label">优先级</span>
                    <input className="text-input" value={row.priority} onChange={(event) => updateWebsiteSourceRow(row.id, { priority: event.target.value })} />
                  </label>
                  <label className="checkbox-row">
                    <input type="checkbox" checked={row.enabled} onChange={(event) => updateWebsiteSourceRow(row.id, { enabled: event.target.checked })} />
                    启用
                  </label>
                  <button className="secondary-button state-transition" type="button" onClick={() => removeWebsiteSourceRow(row.id)}>
                    删除
                  </button>
                </div>
              ))}
              <div className="button-row">
                <button className="secondary-button state-transition" type="button" onClick={addWebsiteSourceRow} disabled={!adminToken}>
                  添加网站
                </button>
              </div>

              <div className="button-row">
                <button className="primary-button state-transition" type="submit" disabled={!adminToken || sourceConfigStatus === "loading"}>
                  {sourceConfigStatus === "loading" ? "正在保存" : "保存并同步"}
                </button>
              </div>
              <p className="helper-text" data-status={sourceConfigStatus === "failed" ? "error" : "idle"}>
                {sourceConfigMessage}
              </p>
            </form>
        </section>

        <section className="panel stack-md model-config-panel" id="admin-models">
          <div className="admin-section-toolbar">
            <div className="stack-sm">
              <p className="meta-text">Model Routing</p>
              <h2 className="section-title">模型配置</h2>
              <p className="body-copy">在后台切换评分、主题整合和最终整合使用的模型。API Key 和接口地址仍由服务器 .env 管理。</p>
            </div>
            <span className="status-pill" data-status="pending">
              {modelConfigDraft.updatedAt ? `更新于 ${formatDateTime(modelConfigDraft.updatedAt)}` : "默认配置"}
            </span>
          </div>

          <form className="model-config-form stack-md" onSubmit={saveModelConfig}>
            <div className="model-provider-grid">
              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={modelConfigDraft.deepseekEnabled}
                  onChange={(event) => setModelConfigDraft((draft) => ({ ...draft, deepseekEnabled: event.target.checked }))}
                />
                启用 DeepSeek
              </label>
              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={modelConfigDraft.mimoEnabled}
                  onChange={(event) => setModelConfigDraft((draft) => ({ ...draft, mimoEnabled: event.target.checked }))}
                />
                启用 MiMo
              </label>
            </div>

            <div className="model-config-grid">
              <label className="stack-sm">
                <span className="field-label">评分模式</span>
                <ViSelect
                  label="评分模式"
                  value={modelConfigDraft.articleMode}
                  onValueChange={(value) => setModelConfigDraft((draft) => ({ ...draft, articleMode: value as ArticleAssessmentMode }))}
                  disabled={!adminToken || modelConfigStatus === "loading"}
                >
                  <option value="single">单评</option>
                  <option value="double">双评</option>
                </ViSelect>
              </label>
              <ModelSelect
                label="评分模型 A"
                value={modelConfigDraft.articleModelA}
                disabled={!adminToken || modelConfigStatus === "loading"}
                onChange={(value) => setModelConfigDraft((draft) => ({ ...draft, articleModelA: value }))}
              />
              {modelConfigDraft.articleMode === "double" ? (
                <ModelSelect
                  label="评分模型 B"
                  value={modelConfigDraft.articleModelB}
                  disabled={!adminToken || modelConfigStatus === "loading"}
                  onChange={(value) => setModelConfigDraft((draft) => ({ ...draft, articleModelB: value }))}
                />
              ) : null}
              <ModelSelect
                label="主题整合模型"
                value={modelConfigDraft.sectionModel}
                disabled={!adminToken || modelConfigStatus === "loading"}
                onChange={(value) => setModelConfigDraft((draft) => ({ ...draft, sectionModel: value }))}
              />
              <ModelSelect
                label="最终整合模型"
                value={modelConfigDraft.summaryModel}
                disabled={!adminToken || modelConfigStatus === "loading"}
                onChange={(value) => setModelConfigDraft((draft) => ({ ...draft, summaryModel: value }))}
              />
            </div>

            <div className="button-row">
              <button className="primary-button state-transition" type="submit" disabled={!adminToken || modelConfigStatus === "loading"}>
                {modelConfigStatus === "loading" ? "正在保存" : "保存模型配置"}
              </button>
            </div>
            <p className="helper-text" data-status={modelConfigStatus === "failed" ? "error" : "idle"}>
              {modelConfigMessage}
            </p>
          </form>
        </section>

        {overview ? (
          <>
            <section className="panel stack-md" id="admin-overview">
                <div className="stack-sm">
                  <p className="meta-text">Overview</p>
                  <h2 className="section-title">运营概览</h2>
                </div>

                <div className="metrics-grid">
                  <MetricCard label="总用户数" value={String(overview.totalUsers)} tone="neutral" />
                  <MetricCard label="活跃订阅" value={String(overview.activeUsers)} tone="success" />
                  <MetricCard label="暂停订阅" value={String(overview.pausedUsers)} />
                  <MetricCard label="累计发送" value={String(overview.totalSends)} />
                  <MetricCard label="发送成功率" value={`${overview.successRate}%`} tone={overview.successRate >= 80 ? "success" : "warning"} />
                  <MetricCard label="失败次数" value={String(overview.failedSends)} tone={overview.failedSends > 0 ? "danger" : "success"} />
                  <MetricCard label="24h 发送" value={`${overview.recent24h.sent} / ${overview.recent24h.total}`} />
                  <MetricCard label="7d 发送" value={`${overview.recent7d.sent} / ${overview.recent7d.total}`} />
                </div>

                <div className="detail-grid">
                  <Detail label="最近成功发送" value={formatDateTime(overview.lastSentAt)} />
                  <Detail label="最近失败时间" value={formatDateTime(overview.lastFailedAt)} />
                  <Detail label="待完成记录" value={String(overview.pendingSends)} />
                  <Detail label="24h 失败" value={String(overview.recent24h.failed)} />
                </div>
            </section>

            <section className="panel stack-md" id="admin-health">
                <div className="stack-sm">
                  <p className="meta-text">Health</p>
                  <h2 className="section-title">环境健康检查</h2>
                </div>

                <div className="health-grid">
                  {Object.entries(overview.healthChecks).map(([key, value]) => (
                    <div key={key} className="detail-item">
                      <span className="result-key">{key}</span>
                      <span className="status-pill" data-status={mapHealthStatus(value)}>
                        {value}
                      </span>
                    </div>
                  ))}
                </div>
            </section>

            <section className="panel stack-md" id="admin-failures">
                <div className="stack-sm">
                  <p className="meta-text">Failure Patterns</p>
                  <h2 className="section-title">高频失败原因</h2>
                </div>

                <div className="admin-list">
                  {overview.topFailureReasons.length ? (
                    overview.topFailureReasons.map((item) => (
                      <div key={item.errorCode} className="history-row" data-active="false">
                        <span className="status-pill" data-status="failed">
                          {item.count} 次
                        </span>
                        <span>
                          <strong>{item.errorCode}</strong>
                          <span className="meta-text">{formatDateTime(item.lastOccurredAt)}</span>
                        </span>
                      </div>
                    ))
                  ) : (
                    <div className="status-message" data-status="success">
                      最近没有失败记录。
                    </div>
                  )}
                </div>
            </section>
          </>
        ) : null}

        <section className="panel stack-md rated-articles-panel" id="admin-rated">
          <div className="admin-section-toolbar">
            <div className="stack-sm">
              <p className="meta-text">Article Scores</p>
              <h2 className="section-title">已评分文章</h2>
              <p className="body-copy">只读查看 Article Source Hub 的评分结果，按来源筛选最近完成评分的文章。</p>
            </div>
            <div className="rated-article-controls">
              <label className="stack-sm rated-source-filter" htmlFor="rated-source-filter">
                <span className="field-label">来源筛选</span>
                <ViSelect
                  id="rated-source-filter"
                  label="来源筛选"
                  value={selectedRatedSourceId}
                  onValueChange={setSelectedRatedSourceId}
                  disabled={!adminToken || ratedArticlesStatus === "loading"}
                >
                  <option value="">全部来源</option>
                  {ratedArticleSources.map((source) => (
                    <option key={source.id} value={source.id}>
                      {source.name}（{source.type}）
                    </option>
                  ))}
                </ViSelect>
              </label>
              <label className="stack-sm rated-source-filter" htmlFor="rated-sort-filter">
                <span className="field-label">排序</span>
                <ViSelect
                  id="rated-sort-filter"
                  label="排序"
                  value={ratedArticleSortBy}
                  onValueChange={(value) => setRatedArticleSortBy(value as RatedArticleSortBy)}
                  disabled={!adminToken || ratedArticlesStatus === "loading"}
                >
                  <option value="assessedAt">按评分时间</option>
                  <option value="publishedAt">按发布时间</option>
                </ViSelect>
              </label>
            </div>
          </div>

          <p className="helper-text" data-status={ratedArticlesStatus === "failed" ? "error" : "idle"}>
            {ratedArticlesStatus === "loading" ? "正在加载..." : ratedArticlesMessage}
          </p>

          {ratedArticles.length ? (
            <div className="rated-article-list">
              {ratedArticles.map((article) => (
                <article className="rated-article-card" key={article.id}>
                  <div className="rated-article-main stack-sm">
                    <div className="rated-article-heading">
                      <span className="status-pill" data-status="sent">
                        总得分 {formatScore(article.qualityScore)}
                      </span>
                      <div>
                        <h3>{article.title}</h3>
                        <p className="meta-text">
                          {article.sourceName} · {article.sourceType} · {article.primaryThemeKey}
                        </p>
                      </div>
                    </div>
                    {article.aiSummary ? <p className="body-copy">{article.aiSummary}</p> : null}
                    {article.originalTitle ? (
                      <p className="helper-text">原标题：{article.originalTitle}</p>
                    ) : null}
                    <div className="rated-article-meta">
                      <Detail label="发布时间" value={formatDateTime(article.publishedAt)} />
                      <Detail label="评分时间" value={formatDateTime(article.assessedAt)} />
                    </div>
                    {article.tags.length ? (
                      <div className="rated-tag-list" aria-label="文章标签">
                        {article.tags.slice(0, 12).map((tag) => (
                          <span key={`${article.id}-${tag}`}>{tag}</span>
                        ))}
                      </div>
                    ) : null}
                  </div>
                  <div className="rated-score-column">
                    <ScoreTile label="总得分" value={article.qualityScore} />
                    <ScoreTile label="重要性" value={article.scoreImportance} />
                    <ScoreTile label="时效性" value={article.scoreTimeliness} />
                    <ScoreTile label="可读性" value={article.scoreAccessibility} />
                    <ScoreTile label="可信度" value={article.scoreCredibility} />
                    <a className="secondary-button state-transition" href={article.url} target="_blank" rel="noreferrer">
                      查看原文
                    </a>
                  </div>
                </article>
              ))}
            </div>
          ) : ratedArticlesStatus === "failed" ? null : (
            <div className="status-message" data-status="warning">
              暂无可展示的已评分文章。
            </div>
          )}
        </section>

        <section className="panel stack-md feedback-admin-panel" id="admin-feedback">
          <div className="admin-section-toolbar">
            <div className="stack-sm">
              <p className="meta-text">User Feedback</p>
              <h2 className="section-title">用户反馈</h2>
              <p className="body-copy">只读查看账号页提交的来源偏好、反感来源、Bug 和其它建议。</p>
            </div>
            <span className="status-pill" data-status="pending">
              {feedbackItems.length} 条
            </span>
          </div>

          {feedbackItems.length ? (
            <div className="feedback-admin-list">
              {feedbackItems.map((item) => (
                <article className="feedback-admin-card" key={item.id}>
                  <div className="rated-article-heading">
                    <span className="status-pill" data-status={item.feedbackType === "bug" ? "failed" : "sent"}>
                      {formatFeedbackType(item.feedbackType)}
                    </span>
                    <div>
                      <h3>{item.sourceName || formatFeedbackSourceKind(item.sourceKind) || "未填写来源"}</h3>
                      <p className="meta-text">
                        {item.userEmail ?? "用户已删除"} · {formatDateTime(item.createdAt)}
                      </p>
                    </div>
                  </div>
                  <p className="body-copy">{item.message}</p>
                  <div className="detail-grid">
                    <Detail label="来源类型" value={formatFeedbackSourceKind(item.sourceKind)} />
                    <Detail label="用户 ID" value={item.userId ?? "已清空"} />
                  </div>
                  {item.sourceUrl ? (
                    <a className="secondary-button state-transition feedback-source-link" href={item.sourceUrl} target="_blank" rel="noreferrer">
                      查看链接
                    </a>
                  ) : null}
                </article>
              ))}
            </div>
          ) : (
            <div className="status-message" data-status="warning">
              暂无用户反馈。
            </div>
          )}
        </section>

        <section className="panel stack-md send-record-workspace" id="admin-records">
          <div className="admin-section-toolbar">
            <div className="stack-sm">
              <p className="meta-text">Runs</p>
              <h2 className="section-title">发送记录</h2>
              <p className="body-copy">选择某次发送后，右侧会同步展示对应失败日志、记录详情和手动重发入口。</p>
            </div>
          </div>

          <div className="send-record-flow-grid">
            <section className="stack-md send-record-list-panel">
              <div className="admin-section-toolbar">
                <h3 className="section-title">最近发送</h3>
                <span className="status-pill" data-status="pending">{recentRecords.length} 条</span>
              </div>
              <div className="admin-list">
                {recentRecords.map((record) => (
                  <button
                    key={record.runId}
                    type="button"
                    className="history-row send-record-row state-transition"
                    data-active={record.runId === selectedSummary?.runId}
                    onClick={() => setSelectedRunId(record.runId)}
                  >
                    <span className="status-pill" data-status={record.status}>
                      {record.status}
                    </span>
                    <span>
                      <strong>{record.recipientEmail}</strong>
                      <span className="meta-text">{formatDateTime(record.requestedAt)}</span>
                      {record.errorCode ? <span className="send-record-error-line">{record.errorCode}</span> : null}
                    </span>
                  </button>
                ))}
                {!recentRecords.length ? (
                  <div className="status-message" data-status="warning">
                    暂无发送记录。
                  </div>
                ) : null}
              </div>
            </section>

            <section className="stack-md admin-detail-panel">
              <div className="stack-sm">
                <p className="meta-text">Selected Run</p>
                <h3 className="section-title">失败日志与记录详情</h3>
              </div>

              {selectedSummary ? (
                <div className="stack-md">
                  <div className="record-hero">
                    <span className="status-pill" data-status={selectedSummary.status}>
                      {selectedSummary.status}
                    </span>
                    <div>
                      <strong>{selectedSummary.recipientEmail}</strong>
                      <span className="meta-text">{selectedSummary.runId}</span>
                    </div>
                    <button
                      className="primary-button state-transition"
                      type="button"
                      onClick={handleResend}
                      disabled={resendStatus === "loading" || detailStatus === "loading"}
                    >
                      {resendStatus === "loading" ? "正在重发" : "重发"}
                    </button>
                  </div>

                  <section className="record-failure-panel">
                    <div>
                      <p className="meta-text">Failure Log</p>
                      <h4>{selectedFailure ? "本次发送失败" : "本次发送无失败日志"}</h4>
                    </div>
                    {selectedFailure ? (
                      <div className="status-message" data-status="error">
                        <strong>{selectedFailure.errorCode ?? "UNKNOWN_ERROR"}</strong>
                        <span>{selectedFailure.errorMessage ?? "无错误说明"}</span>
                      </div>
                    ) : (
                      <div className="status-message" data-status="success">
                        当前选中的发送记录没有失败日志。
                      </div>
                    )}
                  </section>

                  <div className="detail-grid">
                    <Detail label="Run ID" value={selectedSummary.runId} />
                    <Detail label="状态" value={selectedSummary.status} />
                    <Detail label="收件邮箱" value={selectedSummary.recipientEmail} />
                    <Detail label="用户 ID" value={selectedSummary.userId ?? "未绑定"} />
                    <Detail label="请求时间" value={formatDateTime(selectedSummary.requestedAt)} />
                    <Detail label="完成时间" value={formatDateTime(selectedSummary.completedAt)} />
                    <Detail label="邮件 ID" value={selectedSummary.emailId ?? "未发送"} />
                    <Detail label="失败阶段" value={selectedSummary.failedStep ?? "无"} />
                  </div>

                  {resendMessage ? (
                    <p className="helper-text" data-status={resendStatus === "failed" ? "error" : "idle"}>
                      {resendMessage}
                    </p>
                  ) : null}

                  {selectedRecord?.searchMeta?.length ? (
                    <section className="stack-sm">
                      <h3 className="section-title">搜索质量</h3>
                      <div className="metrics-grid">
                        {selectedRecord.searchMeta.map((meta, index) => (
                          <div className="metric-card" key={`${meta.provider}-${index}`}>
                            <span>{meta.provider}</span>
                            <strong>{meta.freshCount}</strong>
                            <p>
                              查询 {meta.requestedQueries} 次，原始 {meta.rawCount} 条，明确新鲜 {meta.freshCount} 条，推断新鲜 {meta.inferredFreshCount} 条，旧闻丢弃 {meta.staleDropped} 条，无日期丢弃 {meta.undatedDropped} 条，最终 {meta.dedupedCount} 条
                            </p>
                          </div>
                        ))}
                      </div>
                    </section>
                  ) : null}

                  {selectedRecord?.brief ? (
                    <article className="stack-md admin-brief-preview">
                      <div className="stack-sm">
                        <h3 className="section-title">{selectedRecord.brief.title}</h3>
                        <p className="body-copy">{selectedRecord.brief.openingSummary}</p>
                      </div>

                      <div className="preview-grid">
                        {selectedRecord.brief.sections.map((section) => (
                          <section key={section.key} className="preview-column stack-md">
                            <span className="category-label" data-category={section.key}>
                              {section.title}
                            </span>
                            <ol className="preview-list">
                              {section.items.map((item, itemIndex) => (
                                <li key={getBriefItemKey(section.key, item, itemIndex)} className="stack-sm">
                                  <div>
                                    <p className="preview-item-title">{item.title}</p>
                                    <p className="preview-item-summary">{item.summary}</p>
                                    <p className="helper-text">{item.whyItMatters}</p>
                                    <OptionalItemNote label="影响" value={item.impact} />
                                    <OptionalItemNote label="主编判断" value={item.editorView} />
                                    <OptionalItemNote label="后续观察" value={item.futureWatch} />
                                  </div>
                                  <a href={item.sourceUrl} target="_blank" rel="noreferrer">
                                    {item.sourceName ?? "查看来源"}
                                  </a>
                                </li>
                              ))}
                            </ol>
                          </section>
                        ))}
                      </div>

                      <div className="status-message" data-status="success">
                        今日重点：{selectedRecord.brief.finalTakeaway}
                      </div>
                    </article>
                  ) : (
                    <div className="status-message" data-status={detailStatus === "failed" ? "error" : "warning"}>
                      {detailStatus === "failed" ? "记录详情加载失败。" : "这条记录没有可预览的晨报正文。"}
                    </div>
                  )}
                </div>
              ) : (
                <div className="status-message" data-status="warning">
                  先加载后台数据，再选择一条发送记录。
                </div>
              )}
            </section>
          </div>
        </section>
      </main>
    </div>
  );
}

function StatusTile({
  label,
  value,
  status,
}: {
  label: string;
  value: string;
  status: "sent" | "failed" | "pending";
}) {
  return (
    <div className="status-tile" data-status={status}>
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}

function MetricCard({
  label,
  value,
  tone = "neutral",
}: {
  label: string;
  value: string;
  tone?: "neutral" | "success" | "warning" | "danger";
}) {
  return (
    <div className="metric-card" data-tone={tone}>
      <span className="topbar-label">{label}</span>
      <strong className="metric-value">{value}</strong>
    </div>
  );
}

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <div className="detail-item">
      <span className="result-key">{label}</span>
      <span className="result-value">{value}</span>
    </div>
  );
}

function getBriefItemKey(sectionKey: string, item: { sourceUrl: string }, index: number) {
  return `${sectionKey}-${item.sourceUrl}-${index}`;
}

function ScoreTile({ label, value }: { label: string; value: number }) {
  return (
    <div className="score-tile">
      <span>{label}</span>
      <strong>{formatScore(value)}</strong>
    </div>
  );
}

function ModelSelect({
  label,
  value,
  disabled,
  onChange,
}: {
  label: string;
  value: AdminChatModelId;
  disabled: boolean;
  onChange: (value: AdminChatModelId) => void;
}) {
  return (
    <label className="stack-sm">
      <span className="field-label">{label}</span>
      <ViSelect
        label={label}
        value={value}
        onValueChange={(value) => onChange(value as AdminChatModelId)}
        disabled={disabled}
      >
        {MODEL_OPTIONS.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </ViSelect>
    </label>
  );
}

function createAdminHeaders(token: string) {
  return {
    Authorization: `Bearer ${token}`,
  };
}

function OptionalItemNote({ label, value }: { label: string; value?: string }) {
  if (!value) {
    return null;
  }

  return (
    <p className="helper-text">
      {label}：{value}
    </p>
  );
}

function formatDateTime(value: string | null) {
  if (!value) {
    return "无";
  }

  return new Intl.DateTimeFormat("zh-CN", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));
}

function formatScore(value: number) {
  return Number.isFinite(value) ? value.toFixed(1).replace(/\.0$/, "") : "0";
}

function formatFeedbackType(value: string) {
  if (value === "liked_source") {
    return "喜欢来源";
  }

  if (value === "disliked_source") {
    return "不喜欢来源";
  }

  if (value === "bug") {
    return "Bug";
  }

  return "其它建议";
}

function formatFeedbackSourceKind(value: string | null) {
  if (value === "wechat") {
    return "公众号";
  }

  if (value === "website") {
    return "网站";
  }

  if (value === "other") {
    return "其它";
  }

  return "未填写";
}

function mapHealthStatus(value: string) {
  if (value === "configured" || value === "enabled") {
    return "sent";
  }

  if (value === "missing") {
    return "failed";
  }

  return "pending";
}

function toWechatDraftRow(source: {
  id: string;
  accountName: string;
  fakeid?: string;
  enabled: boolean;
  priority: number;
  maxPagesPerRun: number;
}): WechatSourceDraftRow {
  return {
    id: source.id,
    accountName: source.accountName,
    fakeid: source.fakeid ?? "",
    enabled: source.enabled,
    priority: String(source.priority),
    maxPagesPerRun: String(source.maxPagesPerRun),
  };
}

function toWebsiteDraftRow(source: {
  id: string;
  name: string;
  feedUrl: string;
  enabled: boolean;
  priority: number;
}): WebsiteSourceDraftRow {
  return {
    id: source.id,
    name: source.name,
    feedUrl: source.feedUrl,
    enabled: source.enabled,
    priority: String(source.priority),
  };
}

function fromWechatDraftRow(row: WechatSourceDraftRow) {
  return {
    id: row.id,
    accountName: row.accountName,
    fakeid: row.fakeid,
    enabled: row.enabled,
    priority: Number(row.priority),
    maxPagesPerRun: Number(row.maxPagesPerRun),
  };
}

function fromWebsiteDraftRow(row: WebsiteSourceDraftRow) {
  return {
    id: row.id,
    name: row.name,
    feedUrl: row.feedUrl,
    enabled: row.enabled,
    priority: Number(row.priority),
  };
}

function toModelConfigDraft(config: {
  providers: {
    deepseek?: { enabled?: boolean };
    mimo?: { enabled?: boolean };
  };
  articleAssessment: {
    mode: string;
    models: string[];
  };
  sectionGeneration: {
    model: string;
  };
  summaryGeneration: {
    model: string;
  };
  updatedAt?: string | null;
}): ModelConfigDraft {
  const articleModels = config.articleAssessment.models.filter(isAdminChatModel);

  return {
    deepseekEnabled: config.providers.deepseek?.enabled !== false,
    mimoEnabled: config.providers.mimo?.enabled === true,
    articleMode: config.articleAssessment.mode === "double" ? "double" : "single",
    articleModelA: articleModels[0] ?? DEFAULT_MODEL_DRAFT.articleModelA,
    articleModelB: articleModels[1] ?? DEFAULT_MODEL_DRAFT.articleModelB,
    sectionModel: isAdminChatModel(config.sectionGeneration.model) ? config.sectionGeneration.model : DEFAULT_MODEL_DRAFT.sectionModel,
    summaryModel: isAdminChatModel(config.summaryGeneration.model) ? config.summaryGeneration.model : DEFAULT_MODEL_DRAFT.summaryModel,
    updatedAt: config.updatedAt ?? null,
  };
}

function fromModelConfigDraft(draft: ModelConfigDraft) {
  const models = draft.articleMode === "double" ? [draft.articleModelA, draft.articleModelB] : [draft.articleModelA];

  return {
    providers: {
      deepseek: { enabled: draft.deepseekEnabled },
      mimo: { enabled: draft.mimoEnabled },
    },
    articleAssessment: {
      mode: draft.articleMode,
      models,
    },
    sectionGeneration: {
      model: draft.sectionModel,
    },
    summaryGeneration: {
      model: draft.summaryModel,
    },
  };
}

function isAdminChatModel(value: string): value is AdminChatModelId {
  return MODEL_OPTIONS.some((option) => option.value === value);
}

function toApiUrl(baseUrl: string, pathname: string) {
  return `${baseUrl.replace(/\/$/, "")}${pathname}`;
}

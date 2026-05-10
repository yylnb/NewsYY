"use client";

import { useEffect, useMemo, useState } from "react";
import { BriefPreview } from "@/components/BriefPreview";
import type {
  AdminOverview,
  AdminOverviewResponse,
  AdminResendResponse,
  AdminSendRecordResponse,
  AdminSendRecordsResponse,
} from "@/lib/admin/types";
import type { SendRecordDetail, SendRecordSummary } from "@/lib/brief/types";

export function AdminConsole({ apiBaseUrl }: { apiBaseUrl: string }) {
  const [adminToken, setAdminToken] = useState("");
  const [draftToken, setDraftToken] = useState("");
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [recentRecords, setRecentRecords] = useState<SendRecordSummary[]>([]);
  const [failedRecords, setFailedRecords] = useState<SendRecordSummary[]>([]);
  const [selectedRunId, setSelectedRunId] = useState("");
  const [selectedRecord, setSelectedRecord] = useState<SendRecordDetail | null>(null);
  const [pageStatus, setPageStatus] = useState<"idle" | "loading" | "ready" | "failed">("idle");
  const [pageMessage, setPageMessage] = useState("请输入管理员令牌后加载后台数据。");
  const [detailStatus, setDetailStatus] = useState<"idle" | "loading" | "failed">("idle");
  const [resendStatus, setResendStatus] = useState<"idle" | "loading" | "failed">("idle");
  const [resendMessage, setResendMessage] = useState("");

  const selectedSummary = useMemo(
    () =>
      recentRecords.find((record) => record.runId === selectedRunId) ??
      failedRecords.find((record) => record.runId === selectedRunId) ??
      recentRecords[0] ??
      failedRecords[0] ??
      null,
    [failedRecords, recentRecords, selectedRunId],
  );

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
        setPageMessage("正在加载后台概览、发送记录和失败日志。");

        const [overviewResponse, recentResponse, failedResponse] = await Promise.all([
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
        ]);

        const [overviewPayload, recentPayload, failedPayload] = (await Promise.all([
          overviewResponse.json(),
          recentResponse.json(),
          failedResponse.json(),
        ])) as [AdminOverviewResponse, AdminSendRecordsResponse, AdminSendRecordsResponse];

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

        setOverview(overviewPayload.overview);
        setRecentRecords(recentPayload.records);
        setFailedRecords(failedPayload.records);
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
        setSelectedRunId("");
        setSelectedRecord(null);
        setPageStatus("failed");
        setPageMessage(error instanceof Error ? error.message : "后台数据加载失败");
      }
    }

    void loadDashboard();

    return () => {
      cancelled = true;
    };
  }, [adminToken, apiBaseUrl]);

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

    void loadDetail();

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
    setSelectedRunId("");
    setSelectedRecord(null);
    setPageStatus("idle");
    setPageMessage("管理员令牌已清除。");
    setResendMessage("");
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
      void refreshDashboard(adminToken);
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
      const [overviewResponse, recentResponse, failedResponse] = await Promise.all([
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
      ]);

      const [overviewPayload, recentPayload, failedPayload] = (await Promise.all([
        overviewResponse.json(),
        recentResponse.json(),
        failedResponse.json(),
      ])) as [AdminOverviewResponse, AdminSendRecordsResponse, AdminSendRecordsResponse];

      if (overviewPayload.ok) {
        setOverview(overviewPayload.overview);
      }

      if (recentPayload.ok) {
        setRecentRecords(recentPayload.records);
      }

      if (failedPayload.ok) {
        setFailedRecords(failedPayload.records);
      }
    } catch {
      return;
    }
  }

  return (
    <div className="page-shell">
      <header className="site-header glass-card">
        <div className="brand-lockup">
          <div className="brand-mark" aria-hidden="true" />
          <div>
            <p className="brand-name">Admin Console</p>
            <p className="brand-copy">运营指标、失败日志与后台重发</p>
          </div>
        </div>

        <nav className="site-nav">
          <a href="/">首页</a>
          <a href="/briefing">发送工作台</a>
          <a href="/preferences">偏好设置</a>
          <a href="/history">发送记录</a>
        </nav>
      </header>

      <main className="admin-layout">
        <section className="stack-lg">
          <div className="glass-card section-card stack-md">
            <div className="split-heading">
              <div>
                <p className="eyebrow">Access Control</p>
                <h1 className="page-title">后台入口</h1>
              </div>
              <span className="micro-copy">{adminToken ? "token loaded" : "token required"}</span>
            </div>

            <p className="body-copy">
              使用 `.env` 里的 `ADMIN_API_TOKEN` 访问管理后台，查看运营指标、失败日志并手动重发历史晨报。
            </p>

            <div className="meta-board">
              <div className="meta-board__item">
                <span className="field-label">Backend API</span>
                <strong className="meta-inline">{apiBaseUrl}</strong>
              </div>
              <div className="meta-board__item">
                <span className="field-label">当前状态</span>
                <strong>{adminToken ? "管理员令牌已加载" : "等待输入管理员令牌"}</strong>
              </div>
            </div>

            <form className="stack-sm" onSubmit={saveAdminToken}>
              <label className="field-stack" htmlFor="admin-token">
                <span className="field-label">管理员令牌</span>
                <input
                  id="admin-token"
                  className="field-input"
                  type="password"
                  value={draftToken}
                  onChange={(event) => setDraftToken(event.target.value)}
                  placeholder="输入 ADMIN_API_TOKEN"
                  autoComplete="off"
                />
              </label>

              <div className="action-row">
                <button className="button button--primary" type="submit">
                  加载后台
                </button>
                <button className="button button--ghost" type="button" onClick={clearAdminToken}>
                  清除令牌
                </button>
              </div>

              <p className="helper-copy" data-status={pageStatus === "failed" ? "error" : "idle"}>
                {pageStatus === "loading" ? "正在加载..." : pageMessage}
              </p>
            </form>
          </div>

          {overview ? (
            <>
              <section className="glass-card section-card stack-md">
                <div className="split-heading">
                  <div>
                    <p className="eyebrow">Overview</p>
                    <h2 className="page-title page-title--compact">运营概览</h2>
                  </div>
                  <span className="micro-copy">users: {overview.totalUsers}</span>
                </div>

                <div className="metric-grid">
                  <MetricCard label="总用户数" value={String(overview.totalUsers)} />
                  <MetricCard label="活跃订阅" value={String(overview.activeUsers)} />
                  <MetricCard label="暂停订阅" value={String(overview.pausedUsers)} />
                  <MetricCard label="累计发送" value={String(overview.totalSends)} />
                  <MetricCard label="发送成功率" value={`${overview.successRate}%`} />
                  <MetricCard label="失败次数" value={String(overview.failedSends)} />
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

              <section className="glass-card section-card stack-md">
                <div className="split-heading">
                  <div>
                    <p className="eyebrow">Health</p>
                    <h2 className="page-title page-title--compact">环境健康检查</h2>
                  </div>
                  <span className="micro-copy">runtime</span>
                </div>

                <div className="health-grid">
                  {Object.entries(overview.healthChecks).map(([key, value]) => (
                    <div key={key} className="detail-card">
                      <span className="field-label">{key}</span>
                      <span className="status-chip" data-status={mapHealthStatus(value)}>
                        {value}
                      </span>
                    </div>
                  ))}
                </div>
              </section>

              <section className="glass-card section-card stack-md">
                <div className="split-heading">
                  <div>
                    <p className="eyebrow">Failure Patterns</p>
                    <h2 className="page-title page-title--compact">高频失败原因</h2>
                  </div>
                  <span className="micro-copy">aggregated</span>
                </div>

                <div className="record-list record-list--compact">
                  {overview.topFailureReasons.length ? (
                    overview.topFailureReasons.map((item) => (
                      <div key={item.errorCode} className="record-card record-card--static">
                        <div className="record-card__top">
                          <span className="status-chip" data-status="failed">
                            {item.count} 次
                          </span>
                          <span className="micro-copy">{formatDateTime(item.lastOccurredAt)}</span>
                        </div>
                        <strong>{item.errorCode}</strong>
                      </div>
                    ))
                  ) : (
                    <div className="notice-banner notice-banner--success">最近没有失败记录。</div>
                  )}
                </div>
              </section>
            </>
          ) : null}

          <section className="glass-card section-card stack-md">
            <div className="split-heading">
              <div>
                <p className="eyebrow">Recent Runs</p>
                <h2 className="page-title page-title--compact">最近发送记录</h2>
              </div>
              <span className="micro-copy">{recentRecords.length}</span>
            </div>

            <div className="record-list">
              {recentRecords.map((record) => (
                <button
                  key={record.runId}
                  type="button"
                  className="record-card"
                  data-active={record.runId === selectedSummary?.runId}
                  onClick={() => setSelectedRunId(record.runId)}
                >
                  <div className="record-card__top">
                    <span className="status-chip" data-status={record.status}>
                      {record.status}
                    </span>
                    <span className="micro-copy">{formatDateTime(record.requestedAt)}</span>
                  </div>
                  <strong>{record.recipientEmail}</strong>
                </button>
              ))}
            </div>
          </section>

          <section className="glass-card section-card stack-md">
            <div className="split-heading">
              <div>
                <p className="eyebrow">Failure Log</p>
                <h2 className="page-title page-title--compact">失败日志</h2>
              </div>
              <span className="micro-copy">{failedRecords.length}</span>
            </div>

            <div className="record-list">
              {failedRecords.length ? (
                failedRecords.map((record) => (
                  <button
                    key={record.runId}
                    type="button"
                    className="record-card"
                    data-active={record.runId === selectedSummary?.runId}
                    onClick={() => setSelectedRunId(record.runId)}
                  >
                    <div className="record-card__top">
                      <span className="status-chip" data-status="failed">
                        {record.errorCode ?? "FAILED"}
                      </span>
                    </div>
                    <strong>{record.recipientEmail}</strong>
                    <p className="record-card__meta">{record.errorMessage ?? "无错误说明"}</p>
                  </button>
                ))
              ) : (
                <div className="notice-banner notice-banner--success">目前没有失败日志。</div>
              )}
            </div>
          </section>
        </section>

        <section className="glass-card section-card stack-md">
          <div className="split-heading">
            <div>
              <p className="eyebrow">Record Detail</p>
              <h2 className="page-title page-title--compact">记录详情与手动重发</h2>
            </div>
            <span className="micro-copy">{selectedSummary?.runId ?? "未选择"}</span>
          </div>

          {selectedSummary ? (
            <div className="stack-md">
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

              {selectedSummary.errorMessage ? (
                <div className="notice-banner notice-banner--danger">
                  {selectedSummary.errorCode ?? "UNKNOWN_ERROR"}：{selectedSummary.errorMessage}
                </div>
              ) : null}

              <div className="action-row">
                <button
                  className="button button--primary"
                  type="button"
                  onClick={handleResend}
                  disabled={resendStatus === "loading" || detailStatus === "loading"}
                >
                  {resendStatus === "loading" ? "正在重发" : "手动重发这封晨报"}
                </button>
              </div>

              {resendMessage ? (
                <p className="helper-copy" data-status={resendStatus === "failed" ? "error" : "idle"}>
                  {resendMessage}
                </p>
              ) : null}

              {selectedRecord?.brief ? (
                <BriefPreview brief={selectedRecord.brief} title={selectedRecord.brief.title} />
              ) : (
                <div className="notice-banner" data-status={detailStatus === "failed" ? "error" : "warning"}>
                  {detailStatus === "failed" ? "记录详情加载失败。" : "这条记录没有可预览的晨报正文。"}
                </div>
              )}
            </div>
          ) : (
            <div className="notice-banner notice-banner--warning">先加载后台数据，再选择一条发送记录。</div>
          )}
        </section>
      </main>
    </div>
  );
}

function MetricCard({ label, value }: { label: string; value: string }) {
  return (
    <div className="metric-card">
      <span className="field-label">{label}</span>
      <strong>{value}</strong>
    </div>
  );
}

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <div className="detail-card">
      <span className="field-label">{label}</span>
      <span>{value}</span>
    </div>
  );
}

function createAdminHeaders(token: string) {
  return {
    Authorization: `Bearer ${token}`,
  };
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

function mapHealthStatus(value: string) {
  if (value === "configured" || value === "enabled") {
    return "sent";
  }

  if (value === "missing") {
    return "failed";
  }

  return "pending";
}

function toApiUrl(baseUrl: string, pathname: string) {
  return `${baseUrl.replace(/\/$/, "")}${pathname}`;
}

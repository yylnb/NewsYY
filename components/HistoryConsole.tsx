"use client";

import { useEffect, useMemo, useState } from "react";
import { BriefPreview } from "@/components/BriefPreview";
import type { SendRecordDetail, SendRecordSummary } from "@/lib/brief/types";

type RecordsResponse =
  | {
      ok: true;
      records: SendRecordSummary[];
    }
  | {
      ok: false;
      message: string;
    };

type RecordResponse =
  | {
      ok: true;
      record: SendRecordDetail;
    }
  | {
      ok: false;
      message: string;
    };

export function HistoryConsole({ apiBaseUrl }: { apiBaseUrl: string }) {
  const [records, setRecords] = useState<SendRecordSummary[]>([]);
  const [selectedRunId, setSelectedRunId] = useState("");
  const [selectedRecord, setSelectedRecord] = useState<SendRecordDetail | null>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "failed">("loading");
  const [message, setMessage] = useState("正在加载发送记录");

  const selectedSummary = useMemo(
    () => records.find((record) => record.runId === selectedRunId) ?? records[0] ?? null,
    [records, selectedRunId],
  );

  useEffect(() => {
    let cancelled = false;

    async function loadRecords() {
      try {
        setStatus("loading");
        const response = await fetch(toApiUrl(apiBaseUrl, "/api/send-records?limit=30"), {
          cache: "no-store",
        });
        const payload = (await response.json()) as RecordsResponse;

        if (cancelled) {
          return;
        }

        if (!payload.ok) {
          setStatus("failed");
          setMessage(payload.message);
          return;
        }

        setRecords(payload.records);
        setSelectedRunId(payload.records[0]?.runId ?? "");
        setStatus("ready");
        setMessage(payload.records.length ? "已加载最近发送记录" : "暂无发送记录");
      } catch {
        if (!cancelled) {
          setStatus("failed");
          setMessage("未能连接到独立后端历史接口");
        }
      }
    }

    void loadRecords();

    return () => {
      cancelled = true;
    };
  }, [apiBaseUrl]);

  useEffect(() => {
    if (!selectedSummary) {
      setSelectedRecord(null);
      return;
    }

    let cancelled = false;

    async function loadRecordDetail() {
      try {
        const response = await fetch(
          toApiUrl(apiBaseUrl, `/api/send-records/${encodeURIComponent(selectedSummary.runId)}`),
          {
            cache: "no-store",
          },
        );
        const payload = (await response.json()) as RecordResponse;

        if (cancelled) {
          return;
        }

        setSelectedRecord(payload.ok ? payload.record : null);
      } catch {
        if (!cancelled) {
          setSelectedRecord(null);
        }
      }
    }

    void loadRecordDetail();

    return () => {
      cancelled = true;
    };
  }, [apiBaseUrl, selectedSummary]);

  return (
    <div className="page-shell">
      <header className="site-header glass-card">
        <div className="brand-lockup">
          <div className="brand-mark" aria-hidden="true" />
          <div>
            <p className="brand-name">History</p>
            <p className="brand-copy">按 runId 追踪每一次发送的完整链路</p>
          </div>
        </div>

        <nav className="site-nav">
          <a href="/">首页</a>
          <a href="/preferences">偏好设置</a>
          <a href="/briefing">发送工作台</a>
          <a href="/admin">管理后台</a>
        </nav>
      </header>

      <main className="history-layout">
        <section className="glass-card section-card stack-md">
          <div className="split-heading">
            <div>
              <p className="eyebrow">Send History</p>
              <h1 className="page-title">历史发送</h1>
              <p className="body-copy">{message}</p>
            </div>
            <span className="micro-copy">records: {records.length}</span>
          </div>

          <div className="meta-board">
            <div className="meta-board__item">
              <span className="field-label">Backend API</span>
              <strong className="meta-inline">{apiBaseUrl}</strong>
            </div>
            <div className="meta-board__item">
              <span className="field-label">用途</span>
              <strong>追踪失败阶段、查看 runId 详情、复盘最近一次正文</strong>
            </div>
          </div>

          <div className="record-list" aria-busy={status === "loading"}>
            {records.map((record) => (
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
                <p className="record-card__meta">{record.runId}</p>
              </button>
            ))}

            {!records.length ? (
              <div className="notice-banner" data-status={status === "failed" ? "error" : "warning"}>
                {message}
              </div>
            ) : null}
          </div>
        </section>

        <section className="glass-card section-card stack-lg">
          <div className="split-heading">
            <div>
              <p className="eyebrow">Record Detail</p>
              <h2 className="page-title page-title--compact">记录详情</h2>
            </div>
            <span className="micro-copy">{selectedSummary?.runId ?? "未选择"}</span>
          </div>

          {selectedSummary ? (
            <div className="stack-md">
              <div className="detail-grid">
                <Detail label="Run ID" value={selectedSummary.runId} />
                <Detail label="用户 ID" value={selectedSummary.userId ?? "未绑定"} />
                <Detail label="收件邮箱" value={selectedSummary.recipientEmail} />
                <Detail label="请求时间" value={formatDateTime(selectedSummary.requestedAt)} />
                <Detail label="完成时间" value={formatDateTime(selectedSummary.completedAt)} />
                <Detail label="生成状态" value={selectedSummary.generationStatus} />
                <Detail label="发送状态" value={selectedSummary.sendStatus} />
                <Detail label="邮件 ID" value={selectedSummary.emailId ?? "未生成"} />
                <Detail label="失败阶段" value={selectedSummary.failedStep ?? "无"} />
              </div>

              {selectedSummary.errorMessage ? (
                <div className="notice-banner notice-banner--danger">
                  {selectedSummary.errorCode}：{selectedSummary.errorMessage}
                </div>
              ) : null}

              {selectedRecord?.brief ? (
                <BriefPreview brief={selectedRecord.brief} title={selectedRecord.brief.title} />
              ) : (
                <div className="notice-banner notice-banner--warning">这条记录尚未保存可预览的晨报内容。</div>
              )}
            </div>
          ) : (
            <div className="notice-banner notice-banner--warning">选择一条发送记录后查看详情。</div>
          )}
        </section>
      </main>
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

function formatDateTime(value: string | null) {
  if (!value) {
    return "未完成";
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

function toApiUrl(baseUrl: string, pathname: string) {
  return `${baseUrl.replace(/\/$/, "")}${pathname}`;
}

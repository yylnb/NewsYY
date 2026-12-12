"use client";

import { useEffect, useMemo, useState } from "react";
import type { SendRecordDetail, SendRecordSummary } from "@/lib/brief/types";
import { UserNav } from "@/components/UserNav";

const HISTORY_PAGE_SIZE = 6;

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
  const [authToken, setAuthToken] = useState("");
  const [records, setRecords] = useState<SendRecordSummary[]>([]);
  const [selectedRunId, setSelectedRunId] = useState("");
  const [selectedRecord, setSelectedRecord] = useState<SendRecordDetail | null>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "failed">("loading");
  const [message, setMessage] = useState("正在加载发送记录");
  const [isHistoryExpanded, setIsHistoryExpanded] = useState(false);
  const [historyPage, setHistoryPage] = useState(0);
  const [isFullBriefExpanded, setIsFullBriefExpanded] = useState(false);

  const selectedSummary = useMemo(
    () => records.find((record) => record.runId === selectedRunId) ?? records[0] ?? null,
    [records, selectedRunId],
  );
  const totalHistoryPages = Math.max(1, Math.ceil(records.length / HISTORY_PAGE_SIZE));
  const currentHistoryPage = Math.min(historyPage, totalHistoryPages - 1);
  const pagedRecords = useMemo(
    () => records.slice(currentHistoryPage * HISTORY_PAGE_SIZE, currentHistoryPage * HISTORY_PAGE_SIZE + HISTORY_PAGE_SIZE),
    [currentHistoryPage, records],
  );

  useEffect(() => {
    const storedToken = window.localStorage.getItem("newsyy.authToken") ?? "";

    if (!storedToken) {
      setStatus("failed");
      setMessage("请先在发送台登录，再查看自己的发送记录。");
      return;
    }

    setAuthToken(storedToken);
  }, []);

  useEffect(() => {
    if (!authToken) {
      return;
    }

    let cancelled = false;

    async function loadRecords() {
      try {
        setStatus("loading");
        const response = await fetch(toApiUrl(apiBaseUrl, "/api/send-records?limit=30"), {
          headers: {
            Authorization: `Bearer ${authToken}`,
          },
          cache: "no-store",
        });
        const payload = (await response.json()) as RecordsResponse;

        if (cancelled) {
          return;
        }

        if (!payload.ok) {
          if (response.status === 401) {
            window.localStorage.removeItem("newsyy.authToken");
            setAuthToken("");
          }
          setStatus("failed");
          setMessage(payload.message);
          return;
        }

        setRecords(payload.records);
        setSelectedRunId(payload.records[0]?.runId ?? "");
        setHistoryPage(0);
        setIsFullBriefExpanded(false);
        setStatus("ready");
        setMessage(payload.records.length ? "已加载最近发送记录" : "暂无发送记录");
      } catch {
        if (!cancelled) {
          setStatus("failed");
          setMessage("未能连接到独立后端历史接口");
        }
      }
    }

    loadRecords();

    return () => {
      cancelled = true;
    };
  }, [apiBaseUrl, authToken]);

  useEffect(() => {
    if (historyPage >= totalHistoryPages) {
      setHistoryPage(totalHistoryPages - 1);
    }
  }, [historyPage, totalHistoryPages]);

  useEffect(() => {
    if (!authToken || !selectedSummary) {
      setSelectedRecord(null);
      return;
    }

    setIsFullBriefExpanded(false);
    let cancelled = false;

    async function loadRecordDetail() {
      try {
        const response = await fetch(
          toApiUrl(apiBaseUrl, `/api/send-records/${encodeURIComponent(selectedSummary.runId)}`),
          {
            headers: {
              Authorization: `Bearer ${authToken}`,
            },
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

    loadRecordDetail();

    return () => {
      cancelled = true;
    };
  }, [apiBaseUrl, authToken, selectedSummary]);

  return (
    <div className="app-shell app-frame">
      <UserNav statusLabel={`${records.length} 条记录`} />

      <section className="page-intro">
        <div className="section-heading">
          <span className="section-kicker">Archive</span>
          <h1>发送记录</h1>
          <p>查看当前账号最近收到或尝试发送的晨报，回看内容，也确认某一天是否发送成功。</p>
        </div>
        <div className="intro-meta-card">
          <span>记录来源</span>
          <strong>当前账号的发送记录</strong>
        </div>
      </section>

      <main className="history-grid">
        <section className="panel history-list-panel stack-md">
          <div className="stack-sm">
            <p className="meta-text">发送历史</p>
            <h2 className="section-title">历史发送</h2>
            <p className="body-copy">{message}</p>
          </div>

          {records.length ? (
            <button
              className="secondary-button history-list-toggle state-transition"
              type="button"
              onClick={() => setIsHistoryExpanded((current) => !current)}
            >
              {isHistoryExpanded ? "收起发送记录" : "展开详细记录"}
            </button>
          ) : null}

          <div className="history-list-content" data-expanded={isHistoryExpanded}>
            <div className="history-list" aria-busy={status === "loading"}>
              {pagedRecords.map((record) => (
                <button
                  key={record.runId}
                  type="button"
                  className="history-row state-transition"
                  data-active={record.runId === selectedSummary?.runId}
                  onClick={() => {
                    setSelectedRunId(record.runId);
                    setIsFullBriefExpanded(false);
                  }}
                >
                  <span className="status-pill" data-status={record.status}>
                    {formatStatusLabel(record.status)}
                  </span>
                  <span>
                    <strong>{formatRecordTitle(record)}</strong>
                    <span className="meta-text">{record.recipientEmail}</span>
                  </span>
                </button>
              ))}

              {!records.length && (
                <div className="status-message stack-sm" data-status={status === "failed" ? "error" : "warning"}>
                  {message}
                  {status === "failed" && !authToken ? (
                    <a className="primary-button state-transition" href="/">
                      返回发送台
                    </a>
                  ) : null}
                </div>
              )}
            </div>

            {records.length > HISTORY_PAGE_SIZE ? (
              <div className="history-pagination" aria-label="发送记录分页">
                <button
                  className="secondary-button state-transition"
                  type="button"
                  onClick={() => setHistoryPage((page) => Math.max(0, page - 1))}
                  disabled={currentHistoryPage === 0}
                >
                  上一页
                </button>
                <span className="meta-text">
                  {currentHistoryPage + 1} / {totalHistoryPages}
                </span>
                <button
                  className="secondary-button state-transition"
                  type="button"
                  onClick={() => setHistoryPage((page) => Math.min(totalHistoryPages - 1, page + 1))}
                  disabled={currentHistoryPage >= totalHistoryPages - 1}
                >
                  下一页
                </button>
              </div>
            ) : null}
          </div>
        </section>

        <section className="panel history-detail-panel stack-md">
          <div className="stack-sm">
            <p className="meta-text">记录详情</p>
            <h2 className="section-title">记录详情</h2>
          </div>

          {selectedSummary ? (
            <div className="stack-md">
              <div className="detail-grid">
                <Detail label="发送状态" value={formatStatusLabel(selectedSummary.status)} />
                <Detail label="发送日期" value={formatDateTime(selectedSummary.requestedAt)} />
                <Detail label="完成时间" value={formatDateTime(selectedSummary.completedAt)} />
                <Detail label="收件邮箱" value={selectedSummary.recipientEmail} />
              </div>

              {selectedSummary.errorMessage && (
                <div className="status-message" data-status="error">
                  本次晨报发送失败。可以展开技术信息查看排查线索。
                </div>
              )}

              <details className="technical-detail-panel">
                <summary>展开技术信息</summary>
                <div className="detail-grid">
                  <Detail label="Run ID" value={selectedSummary.runId} />
                  <Detail label="用户 ID" value={selectedSummary.userId ?? "未绑定"} />
                  <Detail label="生成状态" value={selectedSummary.generationStatus} />
                  <Detail label="发送状态" value={selectedSummary.sendStatus} />
                  <Detail label="邮件 ID" value={selectedSummary.emailId ?? "未生成"} />
                  <Detail label="失败阶段" value={selectedSummary.failedStep ?? "无"} />
                  <Detail label="错误码" value={selectedSummary.errorCode ?? "无"} />
                  <Detail label="原始错误" value={selectedSummary.errorMessage ?? "无"} />
                  <Detail label="后端地址" value={apiBaseUrl} />
                </div>
              </details>

              {selectedRecord?.brief ? (
                <article className="stack-md">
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
                          {(isFullBriefExpanded ? section.items : section.items.slice(0, 1)).map((item, itemIndex) => (
                            <li key={getBriefItemKey(section.key, item, itemIndex)} className="stack-sm">
                              <div>
                                <p className="preview-item-title">{item.title}</p>
                                <p className="preview-item-summary">{item.summary}</p>
                                {isFullBriefExpanded ? (
                                  <>
                                    <p className="helper-text">{item.whyItMatters}</p>
                                    <OptionalItemNote label="影响" value={item.impact} />
                                    <OptionalItemNote label="主编判断" value={item.editorView} />
                                    <OptionalItemNote label="后续观察" value={item.futureWatch} />
                                  </>
                                ) : null}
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

                  {isFullBriefExpanded ? (
                    <div className="status-message" data-status="success">
                      今日重点：{selectedRecord.brief.finalTakeaway}
                    </div>
                  ) : null}

                  <button
                    className="secondary-button brief-expand-button state-transition"
                    type="button"
                    onClick={() => setIsFullBriefExpanded((current) => !current)}
                  >
                    {isFullBriefExpanded ? "收起完整晨报" : "展开完整晨报"}
                  </button>
                </article>
              ) : (
                <div className="status-message" data-status="warning">
                  这条记录尚未保存可预览的晨报内容。
                </div>
              )}
            </div>
          ) : (
            <div className="status-message" data-status="warning">
              选择一条发送记录后查看详情。
            </div>
          )}
        </section>
      </main>
    </div>
  );
}

function formatStatusLabel(status: string) {
  if (status === "sent") {
    return "发送成功";
  }

  if (status === "failed") {
    return "发送失败";
  }

  if (status === "pending") {
    return "发送中";
  }

  return status || "未知状态";
}

function formatRecordTitle(record: SendRecordSummary) {
  return `${formatDateTime(record.requestedAt)} · ${formatStatusLabel(record.status)}`;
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

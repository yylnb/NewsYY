"use client";

import { useMemo, useState } from "react";
import { BriefPreview } from "@/components/BriefPreview";
import {
  INITIAL_BRIEF,
  STEP_DEFINITIONS,
  isPending,
  resolveStepState,
} from "@/components/briefing-content";
import { useAuthSession } from "@/components/useAuthSession";
import type { DailyBrief, SendBriefResponse, SendBriefStatus } from "@/lib/brief/types";

export function BriefingConsole({
  apiBaseUrl,
  defaultRecipientEmail,
  dateLabel,
}: {
  apiBaseUrl: string;
  defaultRecipientEmail: string;
  dateLabel: string;
}) {
  const [recipientEmail, setRecipientEmail] = useState(defaultRecipientEmail);
  const [status, setStatus] = useState<SendBriefStatus>("idle");
  const [result, setResult] = useState<SendBriefResponse | null>(null);
  const [brief, setBrief] = useState<DailyBrief>(INITIAL_BRIEF);
  const [inlineError, setInlineError] = useState("");
  const { authToken, authMessage, user } = useAuthSession({
    apiBaseUrl,
    defaultEmail: defaultRecipientEmail,
  });

  const latestStatusLabel = useMemo(() => {
    if (!result) {
      return "尚未发送";
    }

    return result.ok ? `成功 ${result.emailId}` : `失败 ${result.errorCode}`;
  }, [result]);

  const progressStates = useMemo(() => {
    return STEP_DEFINITIONS.map((step, index) => ({
      ...step,
      state: resolveStepState(index, status),
    }));
  }, [status]);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setInlineError("");
    setResult(null);

    const targetEmail = user?.email ?? recipientEmail;

    if (!targetEmail.trim()) {
      setInlineError("请输入收件邮箱");
      return;
    }

    const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailPattern.test(targetEmail.trim())) {
      setInlineError("邮箱格式不合法");
      return;
    }

    try {
      setStatus("searching");

      const progressTimers = [
        window.setTimeout(() => setStatus("generating"), 220),
        window.setTimeout(() => setStatus("rendering"), 440),
        window.setTimeout(() => setStatus("sending"), 660),
      ];

      const response = await fetch(toApiUrl(apiBaseUrl, "/api/send-brief"), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
        },
        body: JSON.stringify({ recipientEmail: targetEmail }),
      });

      progressTimers.forEach((timer) => window.clearTimeout(timer));
      const payload = (await response.json()) as SendBriefResponse;
      setResult(payload);

      if (payload.ok) {
        setBrief(payload.brief);
        setStatus("sent");
        return;
      }

      setStatus("failed");
    } catch {
      setStatus("failed");
      setResult({
        ok: false,
        runId: "client_unknown",
        status: "failed",
        failedStep: "send",
        errorCode: "UNKNOWN_ERROR",
        message: "请求失败，未能连接到独立后端服务",
      });
    }
  }

  return (
    <div className="page-shell">
      <header className="site-header glass-card">
        <div className="brand-lockup">
          <div className="brand-mark" aria-hidden="true" />
          <div>
            <p className="brand-name">Briefing Workspace</p>
            <p className="brand-copy">把发送动作从首页拆出来，保留更专注的工作流</p>
          </div>
        </div>

        <nav className="site-nav">
          <a href="/">首页</a>
          <a href="/preferences">偏好设置</a>
          <a href="/history">发送记录</a>
          <a href="/admin">管理后台</a>
        </nav>
      </header>

      <main className="workspace-grid">
        <section className="stack-lg">
          <article className="glass-card section-card stack-lg">
            <div className="split-heading">
              <div>
                <p className="eyebrow">Send Workspace</p>
                <h1 className="page-title">把发送动作放到单独工作台里</h1>
                <p className="body-copy">
                  首页只负责注册和引导，这里才负责真正的发送、进度与结果。接口保持不变，但页面职责更清晰。
                </p>
              </div>
              <div className="summary-pile">
                <span className="micro-copy">{dateLabel}</span>
                <span className="micro-copy">{user ? user.email : "游客模式"}</span>
              </div>
            </div>

            <div className="meta-board">
              <div className="meta-board__item">
                <span className="field-label">发送身份</span>
                <strong>{user ? "当前用户邮箱" : "未登录时仍可测试发送"}</strong>
              </div>
              <div className="meta-board__item">
                <span className="field-label">偏好入口</span>
                <strong>{user ? "已登录，可直接前往偏好页" : "建议先回首页验证邮箱，再去偏好页"}</strong>
              </div>
              <div className="meta-board__item">
                <span className="field-label">最近提示</span>
                <strong>{authMessage}</strong>
              </div>
            </div>

            <form className="stack-md" onSubmit={handleSubmit}>
              <label className="field-stack" htmlFor="recipient-email">
                <span className="field-label">{user ? "当前用户邮箱" : "收件邮箱"}</span>
                <input
                  id="recipient-email"
                  className="field-input"
                  type="email"
                  value={user?.email ?? recipientEmail}
                  onChange={(event) => setRecipientEmail(event.target.value)}
                  placeholder="name@example.com"
                  autoComplete="email"
                  disabled={Boolean(user)}
                />
              </label>

              <p className="helper-copy" data-status={inlineError ? "error" : "idle"}>
                {inlineError ||
                  (user
                    ? "登录模式下只会发送到当前用户邮箱，并绑定到你的发送记录。"
                    : "如果你想保存偏好和历史归属，先回首页验证邮箱。")}
              </p>

              <div className="action-row">
                <button type="submit" className="button button--primary" disabled={isPending(status)} aria-busy={isPending(status)}>
                  {isPending(status) ? "正在发送" : "发送今日晨报"}
                </button>
                <a className="button button--secondary" href={user ? "/preferences" : "/"}>
                  {user ? "编辑偏好" : "先去注册邮箱"}
                </a>
                <a className="button button--ghost" href="/history">
                  查看发送记录
                </a>
              </div>
            </form>
          </article>

          <article className="glass-card section-card stack-md">
            <div className="split-heading">
              <div>
                <p className="eyebrow">Execution Status</p>
                <h2 className="page-title page-title--compact">发送进度</h2>
              </div>
              <span className="micro-copy">{status}</span>
            </div>

            <ol className="step-list step-list--workspace">
              {progressStates.map((step, index) => (
                <li key={step.label} className="step-card step-card--stateful" data-state={step.state}>
                  <span className="step-index">{index + 1}</span>
                  <div>
                    <b>{step.label}</b>
                    <p>{step.copy}</p>
                  </div>
                  <em>{step.state}</em>
                </li>
              ))}
            </ol>
          </article>

          <article className="glass-card section-card stack-md">
            <div className="split-heading">
              <div>
                <p className="eyebrow">Last Response</p>
                <h2 className="page-title page-title--compact">结果面板</h2>
              </div>
              <span className="micro-copy">{latestStatusLabel}</span>
            </div>

            <div className="detail-grid">
              <Detail label="状态" value={result ? (result.ok ? "发送成功" : "发送失败") : "等待请求"} />
              <Detail label="Run ID" value={result?.runId ?? "未生成"} />
              <Detail
                label="消息"
                value={result ? (result.ok ? `发送成功：${result.emailId}` : result.message) : "调用后端接口后会在这里显示明确结果。"}
              />
              <Detail label="Backend" value={latestStatusLabel} />
            </div>
          </article>
        </section>

        <section className="glass-card section-card stack-lg">
          <div className="notice-banner notice-banner--warning">
            将 `.env` 中 `USE_MOCK_SERVICES` 设为 `false` 后，会调用真实的智谱、DeepSeek 和 Resend 服务。
          </div>

          <BriefPreview brief={brief} title="最近一次晨报预览" description={brief.openingSummary} />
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

function toApiUrl(baseUrl: string, pathname: string) {
  return `${baseUrl.replace(/\/$/, "")}${pathname}`;
}

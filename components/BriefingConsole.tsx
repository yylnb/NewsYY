"use client";

import { useMemo, useState } from "react";
import type {
  DailyBrief,
  SendBriefResponse,
  SendBriefStatus,
  StepState,
} from "@/lib/brief/types";

const STEP_DEFINITIONS = [
  { key: "searching", label: "Search", copy: "检索智谱搜索候选信息" },
  { key: "generating", label: "Generate", copy: "生成结构化晨报内容" },
  { key: "rendering", label: "Render", copy: "整理预览与邮件排版" },
  { key: "sending", label: "Send", copy: "发送邮件并返回结果" },
] as const;

const INITIAL_BRIEF: DailyBrief = {
  date: "等待生成",
  title: "科技、全球与足球每日晨报",
  openingSummary: "点击发送后，最近一次生成的晨报预览会显示在这里。",
  sections: [
    {
      key: "tech",
      title: "科技",
      items: [
        {
          title: "等待生成内容",
          summary: "完成第 1 版接入后，这里会展示真实新闻摘要。",
          whyItMatters: "当前第 0 版先完成页面和接口结构。",
          sourceName: "系统占位",
          sourceUrl: "#",
        },
      ],
    },
    {
      key: "world",
      title: "全球",
      items: [
        {
          title: "等待生成内容",
          summary: "页面预览结构已经就位，后续会填充真实内容。",
          whyItMatters: "这能保证后端返回结构落地后无需重做 UI。",
          sourceName: "系统占位",
          sourceUrl: "#",
        },
      ],
    },
    {
      key: "football",
      title: "足球",
      items: [
        {
          title: "等待生成内容",
          summary: "当前重点是打通发送控制台的交互流程。",
          whyItMatters: "后续只需要替换数据来源，不必改页面骨架。",
          sourceName: "系统占位",
          sourceUrl: "#",
        },
      ],
    },
  ],
  finalTakeaway: "第 0 版先建立骨架，第 1 版再接真实服务。",
};

export function BriefingConsole({
  apiBaseUrl,
  defaultRecipientEmail,
  environmentLabel,
  dateLabel,
}: {
  apiBaseUrl: string;
  defaultRecipientEmail: string;
  environmentLabel: string;
  dateLabel: string;
}) {
  const [recipientEmail, setRecipientEmail] = useState(defaultRecipientEmail);
  const [status, setStatus] = useState<SendBriefStatus>("idle");
  const [result, setResult] = useState<SendBriefResponse | null>(null);
  const [brief, setBrief] = useState<DailyBrief>(INITIAL_BRIEF);
  const [inlineError, setInlineError] = useState("");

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

    if (!recipientEmail.trim()) {
      setInlineError("请输入收件邮箱");
      return;
    }

    const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailPattern.test(recipientEmail.trim())) {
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
        },
        body: JSON.stringify({ recipientEmail }),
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
    <div className="app-shell app-frame">
      <header className="panel topbar">
        <div className="topbar-item">
          <span className="topbar-label">Product</span>
          <p className="topbar-value">每日晨报控制台</p>
        </div>
        <div className="topbar-item">
          <span className="topbar-label">Beijing Date</span>
          <p className="topbar-value meta-text">{dateLabel}</p>
        </div>
        <div className="topbar-item">
          <span className="topbar-label">Environment</span>
          <p className="topbar-value">{environmentLabel}</p>
        </div>
        <div className="topbar-item">
          <span className="topbar-label">Backend API</span>
          <p className="topbar-value meta-text">{apiBaseUrl}</p>
        </div>
        <div className="topbar-item">
          <span className="topbar-label">History</span>
          <p className="topbar-value">
            <a href="/history">查看发送记录</a>
          </p>
        </div>
      </header>

      <main className="console-grid">
        <section className="stack-lg">
          <div className="panel send-panel stack-md">
            <div className="stack-sm">
              <p className="meta-text">Version 1 / AI Pipeline</p>
              <h1 className="section-title">科技 + 全球 + 足球每日晨报</h1>
              <p className="body-copy">
                独立后端会依次调用智谱搜索、DeepSeek 生成和 Resend 发信。保留 mock
                开关用于本地快速检查页面和接口。
              </p>
            </div>

            <form className="recipient-form" onSubmit={handleSubmit}>
              <label className="stack-sm" htmlFor="recipient-email">
                <span className="field-label">收件邮箱</span>
                <input
                  id="recipient-email"
                  className="text-input state-transition"
                  type="email"
                  value={recipientEmail}
                  onChange={(event) => setRecipientEmail(event.target.value)}
                  placeholder="name@example.com"
                  autoComplete="email"
                />
              </label>
              <p
                className="helper-text"
                data-status={inlineError ? "error" : "idle"}
                id="recipient-help"
              >
                {inlineError || "测试阶段可直接使用 .env 中的 TEST_RECIPIENT_EMAIL。"}
              </p>
              <button
                type="submit"
                className="primary-button state-transition"
                disabled={isPending(status)}
                aria-busy={isPending(status)}
              >
                {isPending(status) ? "正在发送" : "发送今日晨报"}
              </button>
            </form>
          </div>

          <div className="panel progress-rail stack-md">
            <div className="stack-sm">
              <p className="meta-text">Execution Status</p>
              <h2 className="section-title">发送进度</h2>
            </div>
            <ol className="progress-list">
              {progressStates.map((step, index) => (
                <li key={step.label} className="progress-step state-transition" data-state={step.state}>
                  <span className="progress-step-badge">{index + 1}</span>
                  <div>
                    <p className="progress-step-title">{step.label}</p>
                    <p className="progress-step-copy">{step.copy}</p>
                  </div>
                  <span className="meta-text">{step.state}</span>
                </li>
              ))}
            </ol>
          </div>

          <div className="panel send-result-panel stack-md">
            <div className="stack-sm">
              <p className="meta-text">Last Response</p>
              <h2 className="section-title">结果面板</h2>
            </div>

            <div aria-live="polite" className="stack-sm">
              <div className="result-line">
                <span className="result-key">Status</span>
                <span className="result-value">
                  {result ? (result.ok ? "发送成功" : "发送失败") : "等待请求"}
                </span>
              </div>
              <div className="result-line">
                <span className="result-key">Run ID</span>
                <span className="result-value meta-text">{result?.runId ?? "未生成"}</span>
              </div>
              <div className="result-line">
                <span className="result-key">Message</span>
                <span className="result-value">
                  {result
                    ? result.ok
                      ? `发送成功：${result.emailId}`
                      : result.message
                    : "调用独立后端接口后会在这里显示明确结果。"}
                </span>
              </div>
              <div className="result-line">
                <span className="result-key">Backend</span>
                <span className="result-value meta-text">{latestStatusLabel}</span>
              </div>
            </div>
          </div>
        </section>

        <section className="panel brief-preview stack-md">
          <div className="stack-sm">
            <p className="meta-text">Latest Preview</p>
            <h2 className="section-title">晨报预览</h2>
            <p className="body-copy">{brief.openingSummary}</p>
          </div>

          <div className="status-message" data-status="warning">
            将 `.env` 中 `USE_MOCK_SERVICES` 设为 `false` 后，会调用真实的智谱、DeepSeek 和 Resend 服务。
          </div>

          <div className="preview-grid">
            {brief.sections.map((section) => (
              <section key={section.key} className="preview-column stack-md">
                <div className="stack-sm">
                  <span className="category-label" data-category={section.key}>
                    {section.title}
                  </span>
                  <p className="meta-text">{brief.date}</p>
                </div>
                <ol className="preview-list">
                  {section.items.map((item) => (
                    <li key={`${section.key}-${item.title}`} className="stack-sm">
                      <div>
                        <p className="preview-item-title">{item.title}</p>
                        <p className="preview-item-summary">{item.summary}</p>
                        <p className="helper-text">{item.whyItMatters}</p>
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
            今日重点：{brief.finalTakeaway}
          </div>
        </section>
      </main>
    </div>
  );
}

function resolveStepState(index: number, status: SendBriefStatus): StepState {
  const activeIndexByStatus: Record<Exclude<SendBriefStatus, "idle" | "sent" | "failed">, number> = {
    searching: 0,
    generating: 1,
    rendering: 2,
    sending: 3,
  };

  if (status === "idle") {
    return "pending";
  }

  if (status === "sent") {
    return "done";
  }

  if (status === "failed") {
    return index === 3 ? "failed" : "done";
  }

  const activeIndex = activeIndexByStatus[status];

  if (index < activeIndex) {
    return "done";
  }

  if (index === activeIndex) {
    return "active";
  }

  return "pending";
}

function isPending(status: SendBriefStatus) {
  return (
    status === "searching" ||
    status === "generating" ||
    status === "rendering" ||
    status === "sending"
  );
}

function toApiUrl(baseUrl: string, pathname: string) {
  return `${baseUrl.replace(/\/$/, "")}${pathname}`;
}

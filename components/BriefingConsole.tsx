"use client";

import { useEffect, useMemo, useState } from "react";
import type {
  MeResponse,
  PreferencesResponse,
  PublicUser,
  RequestLoginCodeResponse,
  UserBriefPreferences,
  VerifyLoginCodeResponse,
} from "@/lib/auth/types";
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

const DEFAULT_PREFERENCES: UserBriefPreferences = {
  topicPreset: "balanced",
  includeKeywords: "",
  excludeKeywords: "",
  contentStyle: "brief",
};

const TOPIC_OPTIONS = [
  { value: "balanced", label: "均衡覆盖" },
  { value: "tech_focus", label: "科技优先" },
  { value: "world_focus", label: "全球优先" },
  { value: "football_focus", label: "足球优先" },
] as const;

const STYLE_OPTIONS = [
  { value: "brief", label: "简报型" },
  { value: "deep", label: "深读型" },
  { value: "investment", label: "投资型" },
  { value: "football", label: "足球专版" },
] as const;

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
  const [authEmail, setAuthEmail] = useState(defaultRecipientEmail);
  const [loginCode, setLoginCode] = useState("");
  const [authToken, setAuthToken] = useState("");
  const [user, setUser] = useState<PublicUser | null>(null);
  const [authMessage, setAuthMessage] = useState("登录后会以你的账号邮箱发送，并记录到用户名下。");
  const [authStatus, setAuthStatus] = useState<"idle" | "loading" | "failed">("idle");
  const [preferences, setPreferences] = useState<UserBriefPreferences>(DEFAULT_PREFERENCES);
  const [preferenceStatus, setPreferenceStatus] = useState<"idle" | "saving" | "failed">("idle");
  const [preferenceMessage, setPreferenceMessage] = useState("保存后，下一次手动或定时发送都会使用这些偏好。");

  useEffect(() => {
    const storedToken = window.localStorage.getItem("newsyy.authToken") ?? "";

    if (!storedToken) {
      return;
    }

    setAuthToken(storedToken);
    loadCurrentUser(storedToken);
  }, []);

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

  async function loadCurrentUser(token: string) {
    try {
      const response = await fetch(toApiUrl(apiBaseUrl, "/api/me"), {
        headers: {
          Authorization: `Bearer ${token}`,
        },
        cache: "no-store",
      });
      const payload = (await response.json()) as MeResponse;

      if (!payload.ok) {
        throw new Error(payload.message);
      }

      setUser(payload.user);
      setPreferences(payload.user.preferences);
      setRecipientEmail(payload.user.email);
      setAuthEmail(payload.user.email);
      setAuthMessage("已恢复登录会话。");
    } catch {
      window.localStorage.removeItem("newsyy.authToken");
      setAuthToken("");
      setUser(null);
      setPreferences(DEFAULT_PREFERENCES);
      setAuthMessage("登录会话已失效，请重新获取验证码。");
    }
  }

  async function requestLoginCode() {
    setAuthStatus("loading");
    setAuthMessage("");

    try {
      const response = await fetch(toApiUrl(apiBaseUrl, "/api/auth/request-code"), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ email: authEmail }),
      });
      const payload = (await response.json()) as RequestLoginCodeResponse;

      if (!payload.ok) {
        throw new Error(payload.message);
      }

      setAuthStatus("idle");
      setAuthMessage(payload.debugCode ? `${payload.message} 验证码：${payload.debugCode}` : payload.message);
    } catch (error) {
      setAuthStatus("failed");
      setAuthMessage(error instanceof Error ? error.message : "验证码发送失败");
    }
  }

  async function verifyLoginCode() {
    setAuthStatus("loading");
    setAuthMessage("");

    try {
      const response = await fetch(toApiUrl(apiBaseUrl, "/api/auth/verify-code"), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ email: authEmail, code: loginCode }),
      });
      const payload = (await response.json()) as VerifyLoginCodeResponse;

      if (!payload.ok) {
        throw new Error(payload.message);
      }

      window.localStorage.setItem("newsyy.authToken", payload.token);
      setAuthToken(payload.token);
      setUser(payload.user);
      setPreferences(payload.user.preferences);
      setRecipientEmail(payload.user.email);
      setLoginCode("");
      setAuthStatus("idle");
      setAuthMessage("登录成功，发送记录会绑定到当前用户。");
    } catch (error) {
      setAuthStatus("failed");
      setAuthMessage(error instanceof Error ? error.message : "登录失败");
    }
  }

  async function toggleSubscription() {
    if (!authToken || !user) {
      return;
    }

    const nextStatus = user.subscriptionStatus === "active" ? "paused" : "active";
    setAuthStatus("loading");

    try {
      const response = await fetch(toApiUrl(apiBaseUrl, "/api/subscription"), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ status: nextStatus }),
      });
      const payload = (await response.json()) as MeResponse;

      if (!payload.ok) {
        throw new Error(payload.message);
      }

      setUser(payload.user);
      setPreferences(payload.user.preferences);
      setAuthStatus("idle");
      setAuthMessage(nextStatus === "active" ? "订阅已启用。" : "订阅已暂停，定时任务会跳过该用户。");
    } catch (error) {
      setAuthStatus("failed");
      setAuthMessage(error instanceof Error ? error.message : "订阅状态更新失败");
    }
  }

  function logout() {
    window.localStorage.removeItem("newsyy.authToken");
    setAuthToken("");
    setUser(null);
    setPreferences(DEFAULT_PREFERENCES);
    setAuthMessage("已退出登录。");
  }

  async function savePreferences(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!authToken || !user) {
      return;
    }

    setPreferenceStatus("saving");
    setPreferenceMessage("");

    try {
      const response = await fetch(toApiUrl(apiBaseUrl, "/api/preferences"), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify(preferences),
      });
      const payload = (await response.json()) as PreferencesResponse;

      if (!payload.ok) {
        throw new Error(payload.message);
      }

      setUser(payload.user);
      setPreferences(payload.preferences);
      setPreferenceStatus("idle");
      setPreferenceMessage("偏好已保存，下一次发送会生效。");
    } catch (error) {
      setPreferenceStatus("failed");
      setPreferenceMessage(error instanceof Error ? error.message : "偏好保存失败");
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
        <div className="topbar-item">
          <span className="topbar-label">Admin</span>
          <p className="topbar-value">
            <a href="/admin">管理后台</a>
          </p>
        </div>
        <div className="topbar-item">
          <span className="topbar-label">User</span>
          <p className="topbar-value">{user ? user.email : "未登录"}</p>
        </div>
      </header>

      <main className="console-grid">
        <section className="stack-lg">
          <div className="panel send-panel stack-md">
            <div className="stack-sm">
              <p className="meta-text">Version 4 / User Account</p>
              <h1 className="section-title">科技 + 全球 + 足球每日晨报</h1>
              <p className="body-copy">
                登录后，晨报发送会绑定到你的用户账号；暂停订阅后，定时任务会跳过该用户。
              </p>
            </div>

            <section className="account-box stack-md">
              {user ? (
                <>
                  <div className="detail-grid">
                    <Detail label="账号邮箱" value={user.email} />
                    <Detail label="订阅状态" value={user.subscriptionStatus === "active" ? "已启用" : "已暂停"} />
                  </div>
                  <div className="button-row">
                    <button className="secondary-button state-transition" type="button" onClick={toggleSubscription}>
                      {user.subscriptionStatus === "active" ? "暂停订阅" : "启用订阅"}
                    </button>
                    <button className="secondary-button state-transition" type="button" onClick={logout}>
                      退出登录
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <label className="stack-sm" htmlFor="auth-email">
                    <span className="field-label">登录邮箱</span>
                    <input
                      id="auth-email"
                      className="text-input state-transition"
                      type="email"
                      value={authEmail}
                      onChange={(event) => setAuthEmail(event.target.value)}
                      placeholder="name@example.com"
                      autoComplete="email"
                    />
                  </label>
                  <label className="stack-sm" htmlFor="auth-code">
                    <span className="field-label">验证码</span>
                    <input
                      id="auth-code"
                      className="text-input state-transition"
                      inputMode="numeric"
                      value={loginCode}
                      onChange={(event) => setLoginCode(event.target.value)}
                      placeholder="6 位数字"
                    />
                  </label>
                  <div className="button-row">
                    <button className="secondary-button state-transition" type="button" onClick={requestLoginCode}>
                      获取验证码
                    </button>
                    <button className="primary-button state-transition" type="button" onClick={verifyLoginCode}>
                      登录
                    </button>
                  </div>
                </>
              )}
              <p className="helper-text" data-status={authStatus === "failed" ? "error" : "idle"}>
                {authStatus === "loading" ? "处理中..." : authMessage}
              </p>
            </section>

            {user ? (
              <form className="preference-box stack-md" onSubmit={savePreferences}>
                <div className="stack-sm">
                  <p className="meta-text">Version 5 / Preferences</p>
                  <h2 className="section-title">偏好设置</h2>
                </div>
                <div className="preference-grid">
                  <label className="stack-sm" htmlFor="topic-preset">
                    <span className="field-label">主题选择</span>
                    <select
                      id="topic-preset"
                      className="text-input state-transition"
                      value={preferences.topicPreset}
                      onChange={(event) =>
                        setPreferences((current) => ({
                          ...current,
                          topicPreset: event.target.value as UserBriefPreferences["topicPreset"],
                        }))
                      }
                    >
                      {TOPIC_OPTIONS.map((option) => (
                        <option key={option.value} value={option.value}>
                          {option.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="stack-sm" htmlFor="content-style">
                    <span className="field-label">内容风格</span>
                    <select
                      id="content-style"
                      className="text-input state-transition"
                      value={preferences.contentStyle}
                      onChange={(event) =>
                        setPreferences((current) => ({
                          ...current,
                          contentStyle: event.target.value as UserBriefPreferences["contentStyle"],
                        }))
                      }
                    >
                      {STYLE_OPTIONS.map((option) => (
                        <option key={option.value} value={option.value}>
                          {option.label}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                <label className="stack-sm" htmlFor="include-keywords">
                  <span className="field-label">关注关键词</span>
                  <textarea
                    id="include-keywords"
                    className="text-input textarea-input state-transition"
                    value={preferences.includeKeywords}
                    onChange={(event) =>
                      setPreferences((current) => ({
                        ...current,
                        includeKeywords: event.target.value,
                      }))
                    }
                    placeholder="例如：OpenAI，英伟达，利率，阿森纳"
                    rows={3}
                  />
                </label>
                <label className="stack-sm" htmlFor="exclude-keywords">
                  <span className="field-label">排除关键词</span>
                  <textarea
                    id="exclude-keywords"
                    className="text-input textarea-input state-transition"
                    value={preferences.excludeKeywords}
                    onChange={(event) =>
                      setPreferences((current) => ({
                        ...current,
                        excludeKeywords: event.target.value,
                      }))
                    }
                    placeholder="例如：娱乐，博彩，八卦"
                    rows={3}
                  />
                </label>
                <div className="button-row">
                  <button className="primary-button state-transition" type="submit" disabled={preferenceStatus === "saving"}>
                    {preferenceStatus === "saving" ? "正在保存" : "保存偏好"}
                  </button>
                </div>
                <p className="helper-text" data-status={preferenceStatus === "failed" ? "error" : "idle"}>
                  {preferenceMessage}
                </p>
              </form>
            ) : null}

            <form className="recipient-form" onSubmit={handleSubmit}>
              <label className="stack-sm" htmlFor="recipient-email">
                <span className="field-label">{user ? "当前用户邮箱" : "收件邮箱"}</span>
                <input
                  id="recipient-email"
                  className="text-input state-transition"
                  type="email"
                  value={user?.email ?? recipientEmail}
                  onChange={(event) => setRecipientEmail(event.target.value)}
                  placeholder="name@example.com"
                  autoComplete="email"
                  disabled={Boolean(user)}
                />
              </label>
              <p
                className="helper-text"
                data-status={inlineError ? "error" : "idle"}
                id="recipient-help"
              >
                {inlineError ||
                  (user
                    ? "登录模式下只会发送到当前用户邮箱，并绑定发送记录。"
                    : "未登录时仍保留测试发送能力。")}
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

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <div className="detail-item">
      <span className="result-key">{label}</span>
      <span className="result-value">{value}</span>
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

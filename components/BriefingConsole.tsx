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
import {
  BRIEF_TOPICS,
  MAX_SELECTED_TOPICS,
  decodeTopicPreset,
  encodeTopicPreset,
  getTopicByKey,
  type BriefTopic,
} from "@/lib/brief/topic-config";

const STEP_DEFINITIONS = [
  { key: "searching", label: "Search", copy: "检索智谱搜索候选信息" },
  { key: "generating", label: "Generate", copy: "生成结构化晨报内容" },
  { key: "rendering", label: "Render", copy: "整理预览与邮件排版" },
  { key: "sending", label: "Send", copy: "发送邮件并返回结果" },
] as const;

const INITIAL_BRIEF: DailyBrief = {
  date: "示例预览",
  title: "科技、全球与足球每日晨报",
  openingSummary: "一封适合早上 3 分钟读完的邮件：先给你今日重点，再按科技、全球、足球拆成可快速扫读的条目。",
  sections: [
    {
      key: "tech",
      title: "科技",
      items: [
        {
          title: "AI 产品与芯片供应链继续成为科技主线",
          summary: "晨报会把产品发布、模型进展、芯片公司动态合并成少量高信噪比条目。",
          whyItMatters: "适合在通勤前快速判断哪些变化值得继续追踪。",
          sourceName: "示例来源",
          sourceUrl: "#",
        },
      ],
    },
    {
      key: "world",
      title: "全球",
      items: [
        {
          title: "宏观、市场与公共事件按影响度排序",
          summary: "全球栏目会优先选取公开来源明确、对市场或日常判断有影响的新闻。",
          whyItMatters: "减少无关噪音，让你先看到最该知道的变化。",
          sourceName: "示例来源",
          sourceUrl: "#",
        },
      ],
    },
    {
      key: "football",
      title: "足球",
      items: [
        {
          title: "比赛结果、赛程与转会线索集中呈现",
          summary: "足球栏目保留比分、赛程和关键转会信息，不把邮件变成长篇赛评。",
          whyItMatters: "保持晨报节奏轻，适合每天连续阅读。",
          sourceName: "示例来源",
          sourceUrl: "#",
        },
      ],
    },
  ],
  finalTakeaway: "你只需要设置偏好，系统每天按同一结构把重点发到邮箱。",
};

const DEFAULT_PREFERENCES: UserBriefPreferences = {
  topicPreset: encodeTopicPreset(["tech", "world", "football"]),
  includeKeywords: "",
  excludeKeywords: "",
  contentStyle: "brief",
};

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
  const [codeRequested, setCodeRequested] = useState(false);
  const [user, setUser] = useState<PublicUser | null>(null);
  const [authMessage, setAuthMessage] = useState("输入邮箱即可开始，mock 模式会直接返回验证码。");
  const [authStatus, setAuthStatus] = useState<"idle" | "loading" | "failed">("idle");
  const [preferences, setPreferences] = useState<UserBriefPreferences>(DEFAULT_PREFERENCES);
  const [preferenceStatus, setPreferenceStatus] = useState<"idle" | "saving" | "failed">("idle");
  const [preferenceMessage, setPreferenceMessage] = useState("保存后，下一次手动或定时发送都会使用这些偏好。");
  const [customKeywordDrafts, setCustomKeywordDrafts] = useState<Record<string, string>>({});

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

  const selectedTopicKeys = useMemo(
    () => decodeTopicPreset(preferences.topicPreset),
    [preferences.topicPreset],
  );
  const selectedTopics = useMemo(
    () => selectedTopicKeys.map((key) => getTopicByKey(key)).filter((topic): topic is BriefTopic => Boolean(topic)),
    [selectedTopicKeys],
  );
  const includeKeywordSet = useMemo(
    () => new Set(parseKeywordText(preferences.includeKeywords)),
    [preferences.includeKeywords],
  );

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
      setCodeRequested(true);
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
      setCodeRequested(false);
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
    setCodeRequested(false);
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
    <div className="app-shell app-frame product-frame">
      <header className="site-nav glass-panel">
        <a className="brand-lockup" href="/">
          <span className="brand-mark">晨</span>
          <span>每日晨报</span>
        </a>
        <nav className="nav-links" aria-label="主导航">
          <a href="#sample">成果预览</a>
          {user ? <a href="#preferences">偏好设置</a> : null}
          <a href="/history">发送记录</a>
          <a href="/admin">管理后台</a>
        </nav>
        <span className="env-chip">{environmentLabel}</span>
      </header>

      <main className="landing-flow">
        <section className="hero-section">
          <div className="hero-copy">
            <div className="hero-date">{dateLabel}</div>
            <h1>
              每天早上，邮箱里只出现<em>真正该看</em>的重点
            </h1>
            <p>
              科技、全球要闻和足球动态会被整理成一封轻量晨报。先留下邮箱，之后再用偏好把内容调成你想看的样子。
            </p>
            <div className="hero-actions">
              <a className="primary-button state-transition" href={user ? "#send" : "#signup"}>
                {user ? "发送今日晨报" : "开始使用"}
              </a>
              <a className="secondary-button state-transition" href="#sample">
                查看示例
              </a>
            </div>
          </div>

          <section className="glass-panel signup-card" id="signup" aria-label="邮箱登录">
            {user ? (
              <>
                <div className="signup-status">
                  <span className="status-dot" data-status={user.subscriptionStatus} />
                  <span>{user.subscriptionStatus === "active" ? "订阅已启用" : "订阅已暂停"}</span>
                </div>
                <h2>欢迎回来</h2>
                <p className="body-copy">{user.email}</p>
                <div className="button-row">
                  <button className="secondary-button state-transition" type="button" onClick={toggleSubscription}>
                    {user.subscriptionStatus === "active" ? "暂停订阅" : "启用订阅"}
                  </button>
                  <button className="ghost-button state-transition" type="button" onClick={logout}>
                    退出
                  </button>
                </div>
              </>
            ) : (
              <>
                <h2>用邮箱开始</h2>
                <p className="body-copy">只需要一个邮箱。验证码通过后，你就可以保存偏好并接收晨报。</p>
                <label className="stack-sm" htmlFor="auth-email">
                  <span className="field-label">邮箱</span>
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
                {codeRequested ? (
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
                ) : null}
                <div className="button-row">
                  <button className="primary-button state-transition" type="button" onClick={codeRequested ? verifyLoginCode : requestLoginCode}>
                    {authStatus === "loading" ? "处理中" : codeRequested ? "登录" : "获取验证码"}
                  </button>
                  {codeRequested ? (
                    <button className="secondary-button state-transition" type="button" onClick={requestLoginCode}>
                      重新获取
                    </button>
                  ) : (
                    <a className="secondary-button state-transition" href="#sample">
                      先看效果
                    </a>
                  )}
                </div>
                <p className="helper-text" data-status={authStatus === "failed" ? "error" : "idle"}>
                  {authStatus === "loading" ? "处理中..." : authMessage}
                </p>
              </>
            )}
          </section>
        </section>

        <section className="value-strip" aria-label="产品能力">
          <div>
            <strong>3 分钟读完</strong>
            <span>先摘要，再细节</span>
          </div>
          <div>
            <strong>可定制偏好</strong>
            <span>主题、关键词、风格</span>
          </div>
          <div>
            <strong>可追踪记录</strong>
            <span>发送、失败、重发都有日志</span>
          </div>
        </section>

        {user ? (
          <section className="workspace-grid">
            <form className="glass-panel preference-box stack-md" id="preferences" onSubmit={savePreferences}>
              <div className="section-heading">
                <span className="section-kicker">Preferences</span>
                <h2 className="section-title">编辑你的晨报偏好</h2>
                <p className="body-copy">先选择你想覆盖的主题，再回答每个主题下的关键词问卷。最多选择 {MAX_SELECTED_TOPICS} 个主题。</p>
              </div>

              <div className="preference-block">
                <span className="field-label">主题选择</span>
                <div className="topic-choice-grid" role="group" aria-label="主题选择">
                  {BRIEF_TOPICS.map((topic) => {
                    const isSelected = selectedTopicKeys.includes(topic.key);
                    const wouldExceedLimit = !isSelected && selectedTopicKeys.length >= MAX_SELECTED_TOPICS;

                    return (
                    <button
                      key={topic.key}
                      className="topic-choice-button state-transition"
                      data-active={isSelected}
                      disabled={wouldExceedLimit}
                      type="button"
                      aria-pressed={isSelected}
                      onClick={() => toggleTopic(topic.key)}
                    >
                      <strong>{topic.title}</strong>
                      <span>{topic.description}</span>
                    </button>
                    );
                  })}
                </div>
                <p className="helper-text">已选择 {selectedTopicKeys.length} / {MAX_SELECTED_TOPICS} 个主题，可自由搭配。</p>
              </div>

              {selectedTopics.length > 0 ? (
                <div className="preference-block">
                  <span className="field-label">主题问卷</span>
                  <div className="questionnaire-list">
                    {selectedTopics.map((topic) => (
                      <section className="questionnaire-card" key={topic.key}>
                        <div>
                          <h3>{topic.title}</h3>
                          <p>{topic.description}</p>
                        </div>
                        <div className="keyword-chip-grid" role="group" aria-label={`${topic.title}关键词`}>
                          {topic.keywordSuggestions.map((keyword) => (
                            <button
                              key={`${topic.key}-${keyword}`}
                              className="keyword-chip state-transition"
                              data-active={includeKeywordSet.has(keyword)}
                              type="button"
                              aria-pressed={includeKeywordSet.has(keyword)}
                              onClick={() => toggleIncludeKeyword(keyword)}
                            >
                              {keyword}
                            </button>
                          ))}
                        </div>
                        <div className="custom-keyword-row">
                          <input
                            className="text-input state-transition"
                            value={customKeywordDrafts[topic.key] ?? ""}
                            onChange={(event) =>
                              setCustomKeywordDrafts((current) => ({
                                ...current,
                                [topic.key]: event.target.value,
                              }))
                            }
                            placeholder={`自定义${topic.title}关键词`}
                          />
                          <button className="secondary-button state-transition" type="button" onClick={() => addCustomKeywords(topic.key)}>
                            加入
                          </button>
                        </div>
                      </section>
                    ))}
                  </div>
                </div>
              ) : null}

              <div className="preference-block">
                <span className="field-label">内容风格</span>
                <div className="segmented-grid" role="group" aria-label="内容风格">
                  {STYLE_OPTIONS.map((option) => (
                    <button
                      key={option.value}
                      className="segment-button state-transition"
                      data-active={preferences.contentStyle === option.value}
                      type="button"
                      onClick={() =>
                        setPreferences((current) => ({
                          ...current,
                          contentStyle: option.value,
                        }))
                      }
                    >
                      {option.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="preference-grid">
                <label className="stack-sm" htmlFor="include-keywords">
                  <span className="field-label">已选关注关键词</span>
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
                    placeholder="例如：OpenAI，英伟达，签证，睡眠，巴塞罗那"
                    rows={3}
                  />
                </label>
                <label className="stack-sm" htmlFor="exclude-keywords">
                  <span className="field-label">不想看到的关键词</span>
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
              </div>

              <div className="button-row">
                <button className="primary-button state-transition" type="submit" disabled={preferenceStatus === "saving"}>
                  {preferenceStatus === "saving" ? "正在保存" : "保存偏好"}
                </button>
                <a className="secondary-button state-transition" href="/history">
                  查看发送记录
                </a>
              </div>
              <p className="helper-text" data-status={preferenceStatus === "failed" ? "error" : "idle"}>
                {preferenceMessage}
              </p>
            </form>

            <section className="glass-panel send-card stack-md" id="send">
              <div className="section-heading">
                <span className="section-kicker">Send</span>
                <h2 className="section-title">发送今日晨报</h2>
                <p className="body-copy">当前会发送到 {user.email}，并把结果绑定到你的发送记录。</p>
              </div>
              <form className="recipient-form" onSubmit={handleSubmit}>
                <label className="stack-sm" htmlFor="recipient-email">
                  <span className="field-label">当前用户邮箱</span>
                  <input
                    id="recipient-email"
                    className="text-input state-transition"
                    type="email"
                    value={user.email}
                    onChange={(event) => setRecipientEmail(event.target.value)}
                    autoComplete="email"
                    disabled
                  />
                </label>
                <p className="helper-text" data-status={inlineError ? "error" : "idle"} id="recipient-help">
                  {inlineError || "发送前会检查订阅状态，暂停订阅的用户不会收到邮件。"}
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

              <ol className="progress-list compact-progress">
                {progressStates.map((step, index) => (
                  <li key={step.label} className="progress-step state-transition" data-state={step.state}>
                    <span className="progress-step-badge">{index + 1}</span>
                    <div>
                      <p className="progress-step-title">{step.copy}</p>
                      <p className="progress-step-copy">{step.state}</p>
                    </div>
                  </li>
                ))}
              </ol>

              <div className="result-summary" aria-live="polite" data-status={result?.ok ? "success" : result ? "error" : "idle"}>
                <span>{result ? (result.ok ? "发送成功" : "发送失败") : "等待发送"}</span>
                <strong>{result ? (result.ok ? result.emailId : result.errorCode) : latestStatusLabel}</strong>
                <p>{result ? (result.ok ? `Run ID：${result.runId}` : result.message) : "发送后会在这里显示邮件 ID 和运行记录。"}</p>
              </div>
            </section>
          </section>
        ) : (
          <section className="glass-panel quiet-test-panel">
            <details>
              <summary>开发测试入口</summary>
              <form className="recipient-form" onSubmit={handleSubmit}>
                <label className="stack-sm" htmlFor="recipient-email">
                  <span className="field-label">测试收件邮箱</span>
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
                <p className="helper-text" data-status={inlineError ? "error" : "idle"}>
                  {inlineError || "未登录测试发送仍然保留，但首页主流程会优先引导用户注册邮箱。"}
                </p>
                <button type="submit" className="secondary-button state-transition" disabled={isPending(status)}>
                  {isPending(status) ? "正在发送" : "发送测试晨报"}
                </button>
              </form>
            </details>
          </section>
        )}

        <section className="glass-panel brief-preview outcome-preview stack-md" id="sample">
          <div className="outcome-header">
            <div className="section-heading">
              <span className="section-kicker">Outcome</span>
              <h2 className="section-title">{result?.ok ? "最近一次晨报" : "优秀成果预览"}</h2>
              <p className="body-copy">{brief.openingSummary}</p>
            </div>
            <div className="outcome-stamp">
              <span>3</span>
              <strong>columns</strong>
            </div>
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

  function toggleTopic(topicKey: string) {
    setPreferences((current) => {
      const currentKeys = decodeTopicPreset(current.topicPreset);
      const isSelected = currentKeys.includes(topicKey);
      const nextKeys = isSelected
        ? currentKeys.filter((key) => key !== topicKey)
        : [...currentKeys, topicKey].slice(0, MAX_SELECTED_TOPICS);

      return {
        ...current,
        topicPreset: encodeTopicPreset(nextKeys),
      };
    });
  }

  function toggleIncludeKeyword(keyword: string) {
    setPreferences((current) => {
      const keywords = parseKeywordText(current.includeKeywords);
      const nextKeywords = keywords.includes(keyword)
        ? keywords.filter((item) => item !== keyword)
        : [...keywords, keyword];

      return {
        ...current,
        includeKeywords: serializeKeywords(nextKeywords),
      };
    });
  }

  function addCustomKeywords(topicKey: string) {
    const draft = customKeywordDrafts[topicKey] ?? "";
    const customKeywords = parseKeywordText(draft);

    if (customKeywords.length === 0) {
      return;
    }

    setPreferences((current) => ({
      ...current,
      includeKeywords: serializeKeywords([...parseKeywordText(current.includeKeywords), ...customKeywords]),
    }));
    setCustomKeywordDrafts((current) => ({
      ...current,
      [topicKey]: "",
    }));
  }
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

function parseKeywordText(value: string) {
  return value
    .split(/[,，\n]/)
    .map((item) => item.trim())
    .filter(Boolean)
    .slice(0, 20);
}

function serializeKeywords(keywords: string[]) {
  return Array.from(new Set(keywords.map((keyword) => keyword.trim()).filter(Boolean)))
    .slice(0, 20)
    .join("，");
}

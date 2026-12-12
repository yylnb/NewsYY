"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type {
  MeResponse,
  PasswordLoginResponse,
  PublicUser,
  RequestLoginCodeResponse,
  UserBriefPreferences,
  VerifyLoginCodeResponse,
} from "@/lib/auth/types";
import type {
  BriefFailedStep,
  DailyBrief,
  SendBriefErrorCode,
  SendBriefResponse,
  SendBriefStatus,
  SendRecordDetail,
  SendRecordSummary,
  StepState,
} from "@/lib/brief/types";
import {
  decodeTopicPreset,
  encodeTopicPreset,
  getTopicByKey,
  type BriefTopic,
} from "@/lib/brief/topic-config";
import { UserNav } from "@/components/UserNav";

type SendQuota = {
  date: string;
  sentCount: number;
  limit: number;
  remaining: number;
  hasSentToday: boolean;
};

const STEP_DEFINITIONS = [
  { key: "searching", label: "Source", copy: "筛选近 24 小时高分素材" },
  { key: "generating", label: "Summarize", copy: "按主题生成分点晨报" },
  { key: "rendering", label: "Render", copy: "整理预览与邮件排版" },
  { key: "sending", label: "Send", copy: "发送邮件并返回结果" },
] as const;

const INITIAL_BRIEF: DailyBrief = {
  date: "示例预览",
  title: "AI、全球要闻与体育等个性化每日晨报",
  openingSummary: "一封适合早上 3 分钟读完的邮件：先给你今日重点，再按 AI、全球要闻、体育等主题拆成可快速扫读的条目。",
  sections: [
    {
      key: "ai",
      title: "AI",
      items: [
        {
          title: "AI 产品与芯片供应链继续成为科技主线",
          summary: "晨报会把产品发布、模型进展、芯片公司动态合并成少量高信噪比条目。",
          whyItMatters: "适合在通勤前快速判断哪些变化值得继续追踪。",
          impact: "标准型会继续补充这类变化对行业、产品路线或投资判断的影响。",
          sourceName: "示例来源",
          sourceUrl: "#",
        },
      ],
    },
    {
      key: "global_news",
      title: "全球要闻",
      items: [
        {
          title: "宏观、市场与公共事件按影响度排序",
          summary: "全球栏目会优先选取公开来源明确、对市场或日常判断有影响的新闻。",
          whyItMatters: "减少无关噪音，让你先看到最该知道的变化。",
          impact: "标准型会进一步说明这些变化可能如何影响市场、政策预期或日常决策。",
          sourceName: "示例来源",
          sourceUrl: "#",
        },
      ],
    },
    {
      key: "football",
      title: "体育",
      items: [
        {
          title: "足球、篮球、网球等赛程线索集中呈现",
          summary: "体育栏目保留比分、赛程和关键转会信息，不把邮件变成长篇赛评。",
          whyItMatters: "保持晨报节奏轻，适合每天连续阅读。",
          impact: "标准型会补充排名、资格、转会预算或后续赛程的连锁影响。",
          sourceName: "示例来源",
          sourceUrl: "#",
        },
      ],
    },
  ],
  finalTakeaway: "你只需要设置偏好，系统每天按同一结构把重点发到邮箱。",
};

const DEFAULT_PREFERENCES: UserBriefPreferences = {
  topicPreset: encodeTopicPreset(["ai", "global_news", "football"]),
  includeKeywords: "",
  selectedKeywordsByTopic: {},
  customKeywordsByTopic: {},
  excludeKeywords: "",
  contentStyle: "brief",
  scheduledSendTime: "08:00",
  promptAssistEnabled: false,
  preferenceSummary: "",
  preferredSources: "",
};

const DEFAULT_SEND_QUOTA: SendQuota = {
  date: "",
  sentCount: 0,
  limit: 2,
  remaining: 2,
  hasSentToday: false,
};

const ACTIVE_SEND_RUN_ID_KEY = "newsyy.activeSendRunId";
const ACTIVE_SEND_STARTED_AT_KEY = "newsyy.activeSendStartedAt";
const SEND_POLL_INTERVAL_MS = 3000;
const PROGRESS_STEP_DURATION_MS = 5000;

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

export function BriefingConsole({
  apiBaseUrl,
  environmentLabel,
  dateLabel,
}: {
  apiBaseUrl: string;
  environmentLabel: string;
  dateLabel: string;
}) {
  const [status, setStatus] = useState<SendBriefStatus>("idle");
  const [result, setResult] = useState<SendBriefResponse | null>(null);
  const [brief, setBrief] = useState<DailyBrief>(INITIAL_BRIEF);
  const [inlineError, setInlineError] = useState("");
  const [authEmail, setAuthEmail] = useState("");
  const [loginCode, setLoginCode] = useState("");
  const [loginPassword, setLoginPassword] = useState("");
  const [authMode, setAuthMode] = useState<"code" | "password">("code");
  const [authToken, setAuthToken] = useState("");
  const [codeRequested, setCodeRequested] = useState(false);
  const [user, setUser] = useState<PublicUser | null>(null);
  const [showPauseConfirm, setShowPauseConfirm] = useState(false);
  const pauseDialog = useRef<HTMLElement>(null);
  const [authMessage, setAuthMessage] = useState("登录后设置偏好，晨报将按北京时间定时送达。");
  const [authStatus, setAuthStatus] = useState<"idle" | "loading" | "failed">("idle");
  const [preferences, setPreferences] = useState<UserBriefPreferences>(DEFAULT_PREFERENCES);
  const [sendQuota, setSendQuota] = useState<SendQuota>(DEFAULT_SEND_QUOTA);
  const [quotaStatus, setQuotaStatus] = useState<"idle" | "loading" | "failed">("idle");
  const [activeSendRunId, setActiveSendRunId] = useState("");
  const [activeSendStartedAt, setActiveSendStartedAt] = useState(0);

  useEffect(() => {
    if (!showPauseConfirm) return;
    const previousFocus = document.activeElement as HTMLElement | null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    pauseDialog.current?.querySelector<HTMLButtonElement>("button")?.focus();

    function handleDialogKey(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        setShowPauseConfirm(false);
      }
      if (event.key !== "Tab") return;
      const controls = pauseDialog.current?.querySelectorAll<HTMLButtonElement>("button:not(:disabled)");
      if (!controls?.length) return;
      const first = controls[0];
      const last = controls[controls.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }

    document.addEventListener("keydown", handleDialogKey);
    return () => {
      document.removeEventListener("keydown", handleDialogKey);
      document.body.style.overflow = previousOverflow;
      previousFocus?.focus();
    };
  }, [showPauseConfirm]);

  useEffect(() => {
    const storedToken = window.localStorage.getItem("newsyy.authToken") ?? "";

    if (!storedToken) {
      return;
    }

    setAuthToken(storedToken);
    loadCurrentUser(storedToken);
  }, []);

  useEffect(() => {
    if (!authToken || !user || activeSendRunId) {
      return;
    }

    const storedRunId = window.localStorage.getItem(ACTIVE_SEND_RUN_ID_KEY) ?? "";
    if (!storedRunId) {
      return;
    }

    const storedStartedAt = Number(window.localStorage.getItem(ACTIVE_SEND_STARTED_AT_KEY) ?? "");
    beginActiveSend(storedRunId, Number.isFinite(storedStartedAt) && storedStartedAt > 0 ? storedStartedAt : Date.now());
    setInlineError("已恢复上次未完成的发送任务，正在同步状态。");
  }, [activeSendRunId, authToken, user]);

  useEffect(() => {
    if (!activeSendRunId) {
      return;
    }

    function updateProgressByElapsedTime() {
      const elapsed = Date.now() - activeSendStartedAt;

      if (elapsed >= PROGRESS_STEP_DURATION_MS * 3) {
        setStatus("sending");
      } else if (elapsed >= PROGRESS_STEP_DURATION_MS * 2) {
        setStatus("rendering");
      } else if (elapsed >= PROGRESS_STEP_DURATION_MS) {
        setStatus("generating");
      } else {
        setStatus("searching");
      }
    }

    updateProgressByElapsedTime();
    const timer = window.setInterval(updateProgressByElapsedTime, 1000);

    return () => {
      window.clearInterval(timer);
    };
  }, [activeSendRunId, activeSendStartedAt]);

  useEffect(() => {
    if (!authToken || !activeSendRunId) {
      return;
    }

    let cancelled = false;

    async function pollSendRecord() {
      try {
        const response = await fetch(
          toApiUrl(apiBaseUrl, `/api/send-records/${encodeURIComponent(activeSendRunId)}`),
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

        if (!payload.ok) {
          clearActiveSend();
          setStatus("failed");
          setResult({
            ok: false,
            runId: activeSendRunId,
            status: "failed",
            failedStep: "send",
            errorCode: "UNKNOWN_ERROR",
            message: response.status === 404 ? "发送记录已不可用，请重新发送。" : payload.message,
          });
          return;
        }

        applySendRecord(payload.record);
      } catch {
        if (!cancelled) {
          setInlineError("连接中断，正在尝试从发送记录恢复状态。");
        }
      }
    }

    pollSendRecord();
    const timer = window.setInterval(pollSendRecord, SEND_POLL_INTERVAL_MS);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [activeSendRunId, apiBaseUrl, authToken]);

  const latestStatusLabel = useMemo(() => {
    if (!result) {
      return "尚未发送";
    }

    if (result.ok) {
      return result.status === "sent" ? `成功 ${result.emailId}` : `发送中 ${result.runId}`;
    }

    return `失败 ${result.errorCode}`;
  }, [result]);

  const progressStates = useMemo(() => {
    return STEP_DEFINITIONS.map((step, index) => ({
      ...step,
      state: resolveStepState(index, status, result && !result.ok ? result.failedStep : null),
    }));
  }, [result, status]);

  const selectedTopicKeys = useMemo(
    () => decodeTopicPreset(preferences.topicPreset),
    [preferences.topicPreset],
  );
  const selectedTopics = useMemo(
    () => selectedTopicKeys.map((key) => getTopicByKey(key)).filter((topic): topic is BriefTopic => Boolean(topic)),
    [selectedTopicKeys],
  );
  const selectedKeywords = useMemo(() => parseKeywordText(preferences.includeKeywords), [preferences.includeKeywords]);
  const manualSendDisabled = isPending(status) || sendQuota.remaining <= 0 || user?.subscriptionStatus !== "active";

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setInlineError("");
    setResult(null);

    if (!user) {
      setInlineError("请先登录后再发送晨报。");
      return;
    }

    if (!authToken) {
      setInlineError("登录会话已失效，请重新登录。");
      return;
    }

    if (sendQuota.remaining <= 0) {
      setInlineError(`今日已成功发送 ${sendQuota.limit} 封晨报，明天可继续发送。`);
      return;
    }

    try {
      setStatus("searching");
      setResult({
        ok: true,
        runId: "starting",
        status: "pending",
      });

      const response = await fetch(toApiUrl(apiBaseUrl, "/api/send-brief"), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({}),
      });

      const payload = (await response.json()) as SendBriefResponse;
      setResult(payload);

      if (payload.ok) {
        if (payload.status === "pending") {
          beginActiveSend(payload.runId);
          setInlineError("");
          return;
        }

        completeActiveSend();
        setBrief(payload.brief);
        setStatus("sent");
        await loadSendQuota(authToken);
        return;
      }

      completeActiveSend();
      setStatus("failed");
    } catch {
      const recovered = await recoverPendingSend(authToken);

      if (recovered) {
        setInlineError("连接中断，正在尝试从发送记录恢复状态。");
        return;
      }

      completeActiveSend();
      setStatus("failed");
      setResult({
        ok: false,
        runId: "client_unknown",
        status: "failed",
        failedStep: "send",
        errorCode: "UNKNOWN_ERROR",
        message: "请求连接中断，且没有找到可恢复的发送任务。",
      });
    }
  }

  function beginActiveSend(runId: string, startedAt = Date.now()) {
    setActiveSendRunId(runId);
    setActiveSendStartedAt(startedAt);
    setStatus("searching");
    setResult({
      ok: true,
      runId,
      status: "pending",
    });

    if (runId !== "starting") {
      window.localStorage.setItem(ACTIVE_SEND_RUN_ID_KEY, runId);
      window.localStorage.setItem(ACTIVE_SEND_STARTED_AT_KEY, String(startedAt));
    }
  }

  function completeActiveSend() {
    setActiveSendRunId("");
    setActiveSendStartedAt(0);
    window.localStorage.removeItem(ACTIVE_SEND_RUN_ID_KEY);
    window.localStorage.removeItem(ACTIVE_SEND_STARTED_AT_KEY);
  }

  function clearActiveSend() {
    completeActiveSend();
  }

  async function recoverPendingSend(token: string) {
    try {
      const response = await fetch(toApiUrl(apiBaseUrl, "/api/send-records?limit=8"), {
        headers: {
          Authorization: `Bearer ${token}`,
        },
        cache: "no-store",
      });
      const payload = (await response.json()) as RecordsResponse;

      if (!payload.ok) {
        return false;
      }

      const pendingRecord = payload.records.find((record) => record.status === "pending");
      if (!pendingRecord) {
        return false;
      }

      const requestedAt = new Date(pendingRecord.requestedAt).getTime();
      beginActiveSend(pendingRecord.runId, Number.isFinite(requestedAt) ? requestedAt : Date.now());
      return true;
    } catch {
      return false;
    }
  }

  async function applySendRecord(record: SendRecordDetail) {
    if (record.status === "sent") {
      completeActiveSend();
      if (record.brief) {
        setBrief(record.brief);
      }
      setStatus("sent");
      setResult({
        ok: true,
        runId: record.runId,
        emailId: record.emailId ?? "sent",
        status: "sent",
        brief: record.brief ?? brief,
      });
      setInlineError("");
      await loadSendQuota(authToken);
      return;
    }

    if (record.status === "failed") {
      completeActiveSend();
      setStatus("failed");
      setResult({
        ok: false,
        runId: record.runId,
        status: "failed",
        failedStep: isBriefFailedStep(record.failedStep) ? record.failedStep : "send",
        errorCode: isSendBriefErrorCode(record.errorCode) ? record.errorCode : "UNKNOWN_ERROR",
        message: record.errorMessage ?? "发送任务失败，请查看发送记录。",
      });
      setInlineError("");
      return;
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
      setAuthEmail(payload.user.email);
      setAuthMessage("已恢复登录会话。");
      await loadSendQuota(token);
    } catch {
      window.localStorage.removeItem("newsyy.authToken");
      setAuthToken("");
      setUser(null);
      setPreferences(DEFAULT_PREFERENCES);
      setSendQuota(DEFAULT_SEND_QUOTA);
      setAuthMessage("登录会话已失效，请重新获取验证码。");
    }
  }

  async function loadSendQuota(token: string) {
    setQuotaStatus("loading");

    try {
      const response = await fetch(toApiUrl(apiBaseUrl, "/api/send-quota"), {
        headers: {
          Authorization: `Bearer ${token}`,
        },
        cache: "no-store",
      });
      const payload = (await response.json()) as ({ ok: true } & SendQuota) | { ok: false; message: string };

      if (!payload.ok) {
        throw new Error(payload.message);
      }

      setSendQuota({
        date: payload.date,
        sentCount: payload.sentCount,
        limit: payload.limit,
        remaining: payload.remaining,
        hasSentToday: payload.hasSentToday,
      });
      setQuotaStatus("idle");
    } catch {
      setQuotaStatus("failed");
      setSendQuota(DEFAULT_SEND_QUOTA);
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
      await loadSendQuota(payload.token);
      setLoginCode("");
      setCodeRequested(false);
      setAuthStatus("idle");
      setAuthMessage("登录成功，发送记录会绑定到当前用户。");
    } catch (error) {
      setAuthStatus("failed");
      setAuthMessage(error instanceof Error ? error.message : "登录失败");
    }
  }

  async function loginWithPassword() {
    setAuthStatus("loading");
    setAuthMessage("");

    try {
      const response = await fetch(toApiUrl(apiBaseUrl, "/api/auth/login-password"), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ email: authEmail, password: loginPassword }),
      });
      const payload = (await response.json()) as PasswordLoginResponse;

      if (!payload.ok) {
        throw new Error(payload.message);
      }

      window.localStorage.setItem("newsyy.authToken", payload.token);
      setAuthToken(payload.token);
      setUser(payload.user);
      setPreferences(payload.user.preferences);
      await loadSendQuota(payload.token);
      setLoginPassword("");
      setAuthStatus("idle");
      setAuthMessage("密码登录成功。");
    } catch (error) {
      setAuthStatus("failed");
      setAuthMessage(error instanceof Error ? error.message : "密码登录失败");
    }
  }

  async function toggleSubscription() {
    if (!authToken || !user) {
      return;
    }

    const nextStatus = user.subscriptionStatus === "active" ? "paused" : "active";
    if (nextStatus === "paused") {
      setShowPauseConfirm(true);
      return;
    }

    await updateSubscriptionStatus(nextStatus);
  }

  async function updateSubscriptionStatus(nextStatus: "active" | "paused") {
    if (!authToken || !user) {
      return;
    }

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
      await loadSendQuota(authToken);
      setAuthStatus("idle");
      setShowPauseConfirm(false);
      setAuthMessage(nextStatus === "active" ? "订阅已启用，连续订阅天数已重新开始计算。" : "订阅已暂停，连续订阅天数已清零。");
    } catch (error) {
      setAuthStatus("failed");
      setAuthMessage(error instanceof Error ? error.message : "订阅状态更新失败");
    }
  }

  function logout() {
    window.localStorage.removeItem("newsyy.authToken");
    completeActiveSend();
    setAuthToken("");
    setUser(null);
    setPreferences(DEFAULT_PREFERENCES);
    setSendQuota(DEFAULT_SEND_QUOTA);
    setCodeRequested(false);
    setLoginPassword("");
    setShowPauseConfirm(false);
    setAuthMessage("已退出登录。");
  }

  return (
    <div className="app-shell app-frame product-frame">
      <UserNav statusLabel={environmentLabel} />

      <main className="landing-flow">
        <div className="workspace-heading">
          <div>
            <h1>NewsYY</h1>
            <p>每日晨报</p>
          </div>
          <time className="hero-date">{dateLabel} · 北京时间</time>
        </div>
        <section className="hero-section">
          <div className="hero-copy">
            <span className="section-kicker">Daily Briefing</span>
            <h2>{user ? "今日阅读计划" : "你的每日晨报"}</h2>
            <div className="edition-topics" aria-label="晨报主题">
              {selectedTopics.map((topic) => (
                <span key={topic.key}>{topic.title}</span>
              ))}
            </div>
            <div className="edition-schedule">
              <div>
                <span>每天送达 · 北京时间</span>
                <strong>{preferences.scheduledSendTime || "08:00"}</strong>
              </div>
              <div>
                <span>内容风格</span>
                <strong>{describeContentStyle(preferences.contentStyle)}</strong>
              </div>
            </div>
            <p>
              {user
                ? preferences.preferenceSummary || "按你的主题与关键词筛选，整理近 24 小时的重点。"
                : "AI、全球要闻、体育等主题，按阅读偏好汇成一封邮件。"}
            </p>
            <div className="hero-actions">
              <a className="secondary-button state-transition" href={user ? "/preferences" : "#sample"}>
                {user ? "编辑阅读偏好" : "阅读晨报示例"}
              </a>
              {user && (
                <a className="primary-button state-transition" href="#send">发送今日晨报</a>
              )}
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
                <p className="body-copy">{user.displayName ? `${user.displayName}，${user.email}` : user.email}</p>
                <div className="preference-summary-grid">
                  <Detail label="连续订阅" value={formatSubscriptionStreak(user)} />
                  <Detail label="发送时间" value={`${user.preferences.scheduledSendTime || "08:00"} 北京时间`} />
                </div>
                <div className="button-row">
                  <a className="primary-button state-transition" href="/account">
                    账号管理
                  </a>
                  <button className="secondary-button state-transition" type="button" onClick={toggleSubscription}>
                    {user.subscriptionStatus === "active" ? "暂停订阅" : "启用订阅"}
                  </button>
                  <button className="ghost-button state-transition" type="button" onClick={logout}>
                    退出
                  </button>
                </div>
                <p className="helper-text" data-status={authStatus === "failed" ? "error" : "idle"}>
                  {authStatus === "loading" ? "处理中..." : authMessage}
                </p>
                {showPauseConfirm ? (
                  <div className="modal-backdrop" role="presentation">
                    <section ref={pauseDialog} className="panel confirm-dialog" role="dialog" aria-modal="true" aria-labelledby="pause-title">
                      <div className="section-heading">
                        <span className="section-kicker">Subscription</span>
                        <h2 id="pause-title" className="section-title">确认暂停订阅？</h2>
                        <p className="body-copy">
                          暂停后不会再收到定时晨报，连续订阅天数将清零。重新启用后会从 0 天重新开始计算。
                        </p>
                      </div>
                      <div className="button-row">
                        <button className="primary-button state-transition" type="button" onClick={() => setShowPauseConfirm(false)}>
                          继续订阅
                        </button>
                        <button
                          className="danger-button state-transition"
                          type="button"
                          onClick={() => updateSubscriptionStatus("paused")}
                          disabled={authStatus === "loading"}
                        >
                          确认暂停
                        </button>
                      </div>
                    </section>
                  </div>
                ) : null}
              </>
            ) : (
              <form
                className="stack-md"
                onSubmit={(event) => {
                  event.preventDefault();
                  if (authStatus === "loading") return;
                  if (authMode === "password") void loginWithPassword();
                  else if (codeRequested) void verifyLoginCode();
                  else void requestLoginCode();
                }}
              >
                <h2>登录 NewsYY</h2>
                <div className="segmented-grid auth-mode-grid" role="group" aria-label="登录方式">
                  <button
                    className="segment-button state-transition"
                    data-active={authMode === "code"}
                    aria-pressed={authMode === "code"}
                    type="button"
                    onClick={() => setAuthMode("code")}
                  >
                    验证码登录
                  </button>
                  <button
                    className="segment-button state-transition"
                    data-active={authMode === "password"}
                    aria-pressed={authMode === "password"}
                    type="button"
                    onClick={() => setAuthMode("password")}
                  >
                    密码登录
                  </button>
                </div>
                <label className="stack-sm" htmlFor="auth-email">
                  <span className="field-label">邮箱</span>
                  <input
                    id="auth-email"
                    className="text-input state-transition"
                    type="email"
                    required
                    value={authEmail}
                    onChange={(event) => setAuthEmail(event.target.value)}
                    placeholder="name@example.com"
                    autoComplete="email"
                  />
                </label>
                {authMode === "code" && codeRequested ? (
                  <label className="stack-sm" htmlFor="auth-code">
                    <span className="field-label">验证码</span>
                    <input
                      id="auth-code"
                      className="text-input state-transition"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      maxLength={6}
                      required
                      value={loginCode}
                      onChange={(event) => setLoginCode(event.target.value)}
                      placeholder="6 位数字"
                    />
                  </label>
                ) : null}
                {authMode === "password" ? (
                  <label className="stack-sm" htmlFor="auth-password">
                    <span className="field-label">密码</span>
                    <input
                      id="auth-password"
                      className="text-input state-transition"
                      type="password"
                      required
                      value={loginPassword}
                      onChange={(event) => setLoginPassword(event.target.value)}
                      placeholder="已设置的登录密码"
                      autoComplete="current-password"
                    />
                  </label>
                ) : null}
                <div className="button-row">
                  <button
                    className="primary-button state-transition"
                    type="submit"
                    disabled={authStatus === "loading"}
                    aria-busy={authStatus === "loading"}
                  >
                    {authStatus === "loading"
                      ? "处理中"
                      : authMode === "password"
                        ? "密码登录"
                        : codeRequested
                          ? "登录"
                          : "获取验证码"}
                  </button>
                  {authMode === "code" && codeRequested ? (
                    <button className="secondary-button state-transition" type="button" onClick={requestLoginCode} disabled={authStatus === "loading"}>
                      重新获取
                    </button>
                  ) : null}
                </div>
                <p className="helper-text" role="status" data-status={authStatus === "failed" ? "error" : "idle"}>
                  {authStatus === "loading" ? "处理中..." : authMessage}
                </p>
              </form>
            )}
          </section>
        </section>

        {user ? (
          <section className="workspace-grid">
            <section className="glass-panel preference-box stack-md" id="preferences">
              <div className="workspace-card-main">
                <div className="section-heading">
                  <span className="section-kicker">Preferences</span>
                  <h2 className="section-title">我的阅读偏好</h2>
                </div>
                <div className="preference-summary-grid">
                  <Detail label="当前主题" value={selectedTopics.map((topic) => topic.title).join("，") || "未设置"} />
                  <Detail label="关注关键词" value={selectedKeywords.slice(0, 12).join("，") || "未设置"} />
                  <Detail label="内容风格" value={describeContentStyle(preferences.contentStyle)} />
                  <Detail label="定时发送" value={`每天 ${preferences.scheduledSendTime || "08:00"} 北京时间自动发送`} />
                </div>
              </div>
              <div className="button-row workspace-card-actions">
                <a className="primary-button state-transition" href="/preferences">
                  编辑阅读偏好
                </a>
                <a className="secondary-button state-transition" href="/history">
                  查看发送记录
                </a>
              </div>
            </section>

            <section className="glass-panel send-card stack-md" id="send">
              <div className="workspace-card-main">
                <div className="section-heading">
                  <span className="section-kicker">Send</span>
                  <h2 className="section-title">手动发送今日晨报</h2>
                  <p className="body-copy">
                    系统会按固定时间自动发送；这里用于临时补发或测试，也计入每日 {sendQuota.limit} 封成功发送额度。
                  </p>
                </div>
                <div className="preference-summary-grid">
                  <Detail label="定时发送" value={`每天 ${preferences.scheduledSendTime || "08:00"} 北京时间自动发送`} />
                  <Detail label="今日是否已发送晨报" value={sendQuota.hasSentToday ? "已发送" : "尚未发送"} />
                  <Detail label="今日成功发送" value={formatSendQuota(sendQuota)} />
                  <Detail label="今日剩余额度" value={quotaStatus === "loading" ? "读取中" : `${sendQuota.remaining} 封`} />
                </div>
                <form className="recipient-form" onSubmit={handleSubmit}>
                  <label className="stack-sm" htmlFor="recipient-email">
                    <span className="field-label">当前用户邮箱</span>
                    <input
                      id="recipient-email"
                      className="text-input state-transition"
                      type="email"
                      value={user.email}
                      autoComplete="email"
                      disabled
                    />
                  </label>
                  <p className="helper-text" data-status={inlineError ? "error" : "idle"} id="recipient-help">
                    {inlineError ||
                      (quotaStatus === "failed"
                        ? "今日发送状态暂时读取失败，发送前后端仍会检查每日额度。"
                        : "")}
                  </p>
                  <button
                    type="submit"
                    className="primary-button state-transition"
                    disabled={manualSendDisabled}
                    aria-busy={isPending(status)}
                  >
                    {isPending(status)
                      ? "正在发送"
                      : sendQuota.remaining <= 0
                        ? "今日额度已用完"
                        : "手动发送今日晨报"}
                  </button>
                </form>
              </div>
              <div className="workspace-card-actions">
                <ol className="progress-list compact-progress">
                  {progressStates.map((step, index) => (
                    <li key={step.label} className="progress-step state-transition" data-state={step.state}>
                      <span className="progress-step-badge">{index + 1}</span>
                      <div>
                        <p className="progress-step-title">{step.copy}</p>
                        <p className="progress-step-copy">{{ pending: "等待处理", active: "处理中", done: "已完成", failed: "失败" }[step.state]}</p>
                      </div>
                    </li>
                  ))}
                </ol>

                <div className="result-summary" aria-live="polite" data-status={getResultDataStatus(result)}>
                  <span>{formatResultStatus(result)}</span>
                  <strong>{formatResultValue(result, latestStatusLabel)}</strong>
                  <p>{formatResultMessage(result)}</p>
                </div>
              </div>
            </section>
          </section>
        ) : null}

        <section className="glass-panel brief-preview outcome-preview stack-md" id="sample">
          <div className="outcome-header">
            <div className="section-heading">
              <span className="section-kicker">Reading</span>
              <h2 className="section-title">{result?.ok && result.status === "sent" ? "最近一次晨报" : "晨报示例"}</h2>
              <p className="body-copy">{brief.openingSummary}</p>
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
                      {/^https?:\/\//i.test(item.sourceUrl) ? (
                        <a href={item.sourceUrl} target="_blank" rel="noreferrer">{item.sourceName ?? "查看来源"}</a>
                      ) : <span className="meta-text">示例内容</span>}
                    </li>
                  ))}
                </ol>
              </section>
            ))}
          </div>

          <div className="sample-note">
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

function resolveStepState(index: number, status: SendBriefStatus, failedStep: BriefFailedStep | null): StepState {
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
    const failedIndex = failedStep ? activeIndexByStatus[mapFailedStepToStatus(failedStep)] : 3;

    if (index < failedIndex) {
      return "done";
    }

    return index === failedIndex ? "failed" : "pending";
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

function mapFailedStepToStatus(failedStep: BriefFailedStep): Exclude<SendBriefStatus, "idle" | "sent" | "failed"> {
  if (failedStep === "search" || failedStep === "validate") {
    return "searching";
  }

  if (failedStep === "generate") {
    return "generating";
  }

  if (failedStep === "render") {
    return "rendering";
  }

  return "sending";
}

function getResultDataStatus(result: SendBriefResponse | null) {
  if (!result) {
    return "idle";
  }

  if (!result.ok) {
    return "error";
  }

  return result.status === "sent" ? "success" : "pending";
}

function formatResultStatus(result: SendBriefResponse | null) {
  if (!result) {
    return "等待发送";
  }

  if (!result.ok) {
    return "发送失败";
  }

  return result.status === "sent" ? "发送成功" : "发送中";
}

function formatResultValue(result: SendBriefResponse | null, fallback: string) {
  if (!result) {
    return fallback;
  }

  if (!result.ok) {
    return result.errorCode;
  }

  return result.status === "sent" ? result.emailId : result.runId;
}

function formatResultMessage(result: SendBriefResponse | null) {
  if (!result) {
    return "";
  }

  if (!result.ok) {
    return result.message;
  }

  return result.status === "sent" ? `Run ID：${result.runId}` : "晨报正在生成并发送，请稍候。";
}

function isBriefFailedStep(value: string | null): value is BriefFailedStep {
  return value === "validate" || value === "search" || value === "generate" || value === "render" || value === "send";
}

function isSendBriefErrorCode(value: string | null): value is SendBriefErrorCode {
  return (
    value === "INVALID_RECIPIENT_EMAIL" ||
    value === "MISSING_RESEND_API_KEY" ||
    value === "MISSING_ZHIPU_API_KEY" ||
    value === "MISSING_ARTICLE_SOURCE_HUB_BASE_URL" ||
    value === "MISSING_DEEPSEEK_API_KEY" ||
    value === "MISSING_EMAIL_FROM" ||
    value === "DAILY_SEND_LIMIT_REACHED" ||
    value === "ZHIPU_SEARCH_FAILED" ||
    value === "DEEPSEEK_REQUEST_FAILED" ||
    value === "DEEPSEEK_INVALID_JSON" ||
    value === "BRIEF_SCHEMA_INVALID" ||
    value === "EMAIL_RENDER_FAILED" ||
    value === "RESEND_SEND_FAILED" ||
    value === "UNKNOWN_ERROR"
  );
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
    .slice(0, 120);
}

function formatSubscriptionStreak(user: PublicUser) {
  if (user.subscriptionStatus !== "active") {
    return "已暂停";
  }

  if (!user.subscriptionActivatedAt) {
    return "今天开始";
  }

  const activatedAt = new Date(user.subscriptionActivatedAt).getTime();
  if (!Number.isFinite(activatedAt)) {
    return "今天开始";
  }

  const elapsedDays = Math.max(0, Math.floor((Date.now() - activatedAt) / 86_400_000));
  return elapsedDays === 0 ? "今天开始" : `已连续订阅 ${elapsedDays} 天`;
}

function formatSendQuota(quota: SendQuota) {
  return `${quota.sentCount} / ${quota.limit}`;
}

function describeContentStyle(contentStyle: UserBriefPreferences["contentStyle"]) {
  if (contentStyle === "deep") {
    return "深度型";
  }

  if (contentStyle === "standard" || contentStyle === "investment" || contentStyle === "football") {
    return "标准型";
  }

  return "摘要型";
}

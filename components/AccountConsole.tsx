"use client";

import { useEffect, useState } from "react";
import type {
  AccountFeedbackResponse,
  AccountFeedbackSourceKind,
  AccountFeedbackType,
  AccountProfileResponse,
  ConfirmEmailChangeResponse,
  MeResponse,
  PublicUser,
  RequestEmailChangeCodeResponse,
  SetPasswordResponse,
} from "@/lib/auth/types";
import { UserNav } from "@/components/UserNav";

export function AccountConsole({ apiBaseUrl }: { apiBaseUrl: string }) {
  const [authToken, setAuthToken] = useState("");
  const [user, setUser] = useState<PublicUser | null>(null);
  const [displayName, setDisplayName] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [emailCode, setEmailCode] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [feedbackType, setFeedbackType] = useState<AccountFeedbackType>("liked_source");
  const [feedbackSourceKind, setFeedbackSourceKind] = useState<AccountFeedbackSourceKind>("wechat");
  const [feedbackSourceName, setFeedbackSourceName] = useState("");
  const [feedbackSourceUrl, setFeedbackSourceUrl] = useState("");
  const [feedbackMessage, setFeedbackMessage] = useState("");
  const [loadStatus, setLoadStatus] = useState<"loading" | "ready" | "failed">("loading");
  const [actionStatus, setActionStatus] = useState<"idle" | "loading" | "failed">("idle");
  const [feedbackStatus, setFeedbackStatus] = useState<"idle" | "loading" | "failed" | "succeeded">("idle");
  const [feedbackStatusMessage, setFeedbackStatusMessage] = useState("");
  const [message, setMessage] = useState("正在读取账号信息。");
  const [emailCodeRequested, setEmailCodeRequested] = useState(false);

  useEffect(() => {
    const storedToken = window.localStorage.getItem("newsyy.authToken") ?? "";

    if (!storedToken) {
      setLoadStatus("failed");
      setMessage("请先在首页用邮箱登录，再管理账号。");
      return;
    }

    setAuthToken(storedToken);
    loadCurrentUser(storedToken);
  }, []);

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
      setDisplayName(payload.user.displayName ?? "");
      setNewEmail(payload.user.email);
      setLoadStatus("ready");
      setMessage("");
    } catch (error) {
      window.localStorage.removeItem("newsyy.authToken");
      setAuthToken("");
      setUser(null);
      setLoadStatus("failed");
      setMessage(error instanceof Error ? error.message : "登录会话失效，请重新登录。");
    }
  }

  async function saveProfile(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!authToken) {
      return;
    }

    setActionStatus("loading");
    setMessage("");

    try {
      const response = await fetch(toApiUrl(apiBaseUrl, "/api/account/profile"), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ displayName }),
      });
      const payload = (await response.json()) as AccountProfileResponse;

      if (!payload.ok) {
        throw new Error(payload.message);
      }

      setUser(payload.user);
      setDisplayName(payload.user.displayName ?? "");
      setActionStatus("idle");
      setMessage(payload.message);
    } catch (error) {
      setActionStatus("failed");
      setMessage(error instanceof Error ? error.message : "昵称保存失败");
    }
  }

  async function requestEmailCode() {
    if (!authToken) {
      return;
    }

    setActionStatus("loading");
    setMessage("");

    try {
      const response = await fetch(toApiUrl(apiBaseUrl, "/api/account/email/request-code"), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ email: newEmail }),
      });
      const payload = (await response.json()) as RequestEmailChangeCodeResponse;

      if (!payload.ok) {
        throw new Error(payload.message);
      }

      setEmailCodeRequested(true);
      setActionStatus("idle");
      setMessage(payload.debugCode ? `${payload.message} 验证码：${payload.debugCode}` : payload.message);
    } catch (error) {
      setActionStatus("failed");
      setMessage(error instanceof Error ? error.message : "验证码发送失败");
    }
  }

  async function confirmEmailChange(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!authToken) {
      return;
    }

    setActionStatus("loading");
    setMessage("");

    try {
      const response = await fetch(toApiUrl(apiBaseUrl, "/api/account/email/confirm"), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ email: newEmail, code: emailCode }),
      });
      const payload = (await response.json()) as ConfirmEmailChangeResponse;

      if (!payload.ok) {
        throw new Error(payload.message);
      }

      setUser(payload.user);
      setNewEmail(payload.user.email);
      setEmailCode("");
      setEmailCodeRequested(false);
      setActionStatus("idle");
      setMessage(payload.message);
    } catch (error) {
      setActionStatus("failed");
      setMessage(error instanceof Error ? error.message : "绑定邮箱更新失败");
    }
  }

  async function setPassword(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!authToken) {
      return;
    }

    setActionStatus("loading");
    setMessage("");

    try {
      const response = await fetch(toApiUrl(apiBaseUrl, "/api/auth/set-password"), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ password: newPassword }),
      });
      const payload = (await response.json()) as SetPasswordResponse;

      if (!payload.ok) {
        throw new Error(payload.message);
      }

      setUser(payload.user);
      setNewPassword("");
      setActionStatus("idle");
      setMessage(payload.message);
    } catch (error) {
      setActionStatus("failed");
      setMessage(error instanceof Error ? error.message : "密码设置失败");
    }
  }

  async function submitFeedback(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!authToken) {
      return;
    }

    setFeedbackStatus("loading");
    setFeedbackStatusMessage("");

    try {
      const response = await fetch(toApiUrl(apiBaseUrl, "/api/account/feedback"), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          feedbackType,
          sourceKind: feedbackType === "bug" ? null : feedbackSourceKind,
          sourceName: feedbackSourceName,
          sourceUrl: feedbackSourceUrl,
          message: feedbackMessage,
        }),
      });
      const payload = (await response.json()) as AccountFeedbackResponse;

      if (!payload.ok) {
        throw new Error(payload.message);
      }

      setFeedbackType("liked_source");
      setFeedbackSourceKind("wechat");
      setFeedbackSourceName("");
      setFeedbackSourceUrl("");
      setFeedbackMessage("");
      setFeedbackStatus("succeeded");
      setFeedbackStatusMessage(payload.message);
    } catch (error) {
      setFeedbackStatus("failed");
      setFeedbackStatusMessage(error instanceof Error ? error.message : "反馈提交失败");
    }
  }

  return (
    <div className="app-shell app-frame product-frame">
      <UserNav statusLabel={user ? "账号管理" : "等待登录"} />

      <main className="account-page">
        <section className="page-intro">
          <div className="section-heading">
            <span className="section-kicker">Account</span>
            <h1>账号管理</h1>
            <p>管理站内昵称、绑定邮箱和登录密码。绑定邮箱会作为登录账号和晨报接收地址。</p>
          </div>
          <div className="intro-meta-card">
            <span>Status</span>
            <strong>{user ? user.email : loadStatus === "loading" ? "加载中" : "未登录"}</strong>
          </div>
        </section>

        {loadStatus !== "ready" ? (
          <section className="panel account-panel">
            <div className="status-message" data-status={loadStatus === "failed" ? "warning" : "success"}>
              {message}
            </div>
            <div className="button-row">
              <a className="primary-button state-transition" href="/">
                返回首页登录
              </a>
            </div>
          </section>
        ) : (
          <>
            {actionStatus === "loading" || message ? (
              <div className="status-message" data-status={actionStatus === "failed" ? "warning" : "success"}>
                {actionStatus === "loading" ? "处理中..." : message}
              </div>
            ) : null}

            <section className="account-grid">
              <form className="panel account-panel stack-md" onSubmit={saveProfile}>
                <div className="section-heading account-card-heading">
                  <span className="section-kicker">Profile</span>
                  <h2 className="section-title">昵称</h2>
                  <p className="body-copy">昵称只用于站内展示，不影响登录邮箱和发送记录。</p>
                </div>
                <label className="stack-sm" htmlFor="display-name">
                  <span className="field-label">昵称</span>
                  <input
                    id="display-name"
                    className="text-input state-transition"
                    value={displayName}
                    onChange={(event) => setDisplayName(event.target.value)}
                    placeholder="例如：主编"
                    maxLength={32}
                  />
                </label>
                <button className="primary-button state-transition" type="submit" disabled={actionStatus === "loading"}>
                  保存昵称
                </button>
              </form>

              <form className="panel account-panel stack-md" onSubmit={confirmEmailChange}>
                <div className="section-heading account-card-heading">
                  <span className="section-kicker">Email</span>
                  <h2 className="section-title">绑定邮箱</h2>
                  <p className="body-copy">更换邮箱需要先验证新邮箱。通过后，后续登录和晨报发送都会使用新邮箱。</p>
                </div>
                <label className="stack-sm" htmlFor="new-email">
                  <span className="field-label">新邮箱</span>
                  <input
                    id="new-email"
                    className="text-input state-transition"
                    type="email"
                    value={newEmail}
                    onChange={(event) => setNewEmail(event.target.value)}
                    autoComplete="email"
                  />
                </label>
                {emailCodeRequested ? (
                  <label className="stack-sm" htmlFor="email-code">
                    <span className="field-label">验证码</span>
                    <input
                      id="email-code"
                      className="text-input state-transition"
                      inputMode="numeric"
                      value={emailCode}
                      onChange={(event) => setEmailCode(event.target.value)}
                      placeholder="6 位数字"
                    />
                  </label>
                ) : null}
                <div className="button-row">
                  <button className="secondary-button state-transition" type="button" onClick={requestEmailCode} disabled={actionStatus === "loading"}>
                    {emailCodeRequested ? "重新发送验证码" : "发送验证码"}
                  </button>
                  <button className="primary-button state-transition" type="submit" disabled={!emailCodeRequested || actionStatus === "loading"}>
                    确认更换邮箱
                  </button>
                </div>
              </form>

              <form className="panel account-panel stack-md" onSubmit={setPassword}>
                <div className="section-heading account-card-heading">
                  <span className="section-kicker">Password</span>
                  <h2 className="section-title">{user?.hasPassword ? "更新密码" : "设置密码"}</h2>
                  <p className="body-copy">密码长度需要在 8 到 128 个字符之间。设置后可以用邮箱和密码登录。</p>
                </div>
                <label className="stack-sm" htmlFor="new-password">
                  <span className="field-label">新密码</span>
                  <input
                    id="new-password"
                    className="text-input state-transition"
                    type="password"
                    value={newPassword}
                    onChange={(event) => setNewPassword(event.target.value)}
                    placeholder="至少 8 个字符"
                    autoComplete="new-password"
                  />
                </label>
                <button className="primary-button state-transition" type="submit" disabled={actionStatus === "loading"}>
                  {user?.hasPassword ? "更新密码" : "设置密码"}
                </button>
              </form>
            </section>

            <section className="panel account-panel feedback-panel stack-md" aria-labelledby="feedback-title">
              <div className="section-heading">
                <span className="section-kicker">Feedback</span>
                <h2 className="section-title" id="feedback-title">
                  反馈
                </h2>
                <p className="body-copy">告诉我们你喜欢或不喜欢的公众号、网站，也可以反馈 Bug 和其它建议。</p>
              </div>

              <form className="stack-md" onSubmit={submitFeedback}>
                <div className="feedback-grid">
                  <label className="stack-sm" htmlFor="feedback-type">
                    <span className="field-label">反馈类型</span>
                    <select
                      id="feedback-type"
                      className="text-input state-transition"
                      value={feedbackType}
                      onChange={(event) => setFeedbackType(event.target.value as AccountFeedbackType)}
                    >
                      <option value="liked_source">喜欢的来源</option>
                      <option value="disliked_source">不喜欢的来源</option>
                      <option value="bug">Bug</option>
                      <option value="other">其它建议</option>
                    </select>
                  </label>

                  <label className="stack-sm" htmlFor="feedback-source-kind">
                    <span className="field-label">来源类型</span>
                    <select
                      id="feedback-source-kind"
                      className="text-input state-transition"
                      value={feedbackType === "bug" ? "other" : feedbackSourceKind}
                      onChange={(event) => setFeedbackSourceKind(event.target.value as AccountFeedbackSourceKind)}
                      disabled={feedbackType === "bug"}
                    >
                      <option value="wechat">公众号</option>
                      <option value="website">网站</option>
                      <option value="other">其它</option>
                    </select>
                  </label>

                  <label className="stack-sm" htmlFor="feedback-source-name">
                    <span className="field-label">来源名称</span>
                    <input
                      id="feedback-source-name"
                      className="text-input state-transition"
                      value={feedbackSourceName}
                      onChange={(event) => setFeedbackSourceName(event.target.value)}
                      placeholder="例如：机器之心"
                      maxLength={120}
                    />
                  </label>

                  <label className="stack-sm" htmlFor="feedback-source-url">
                    <span className="field-label">URL</span>
                    <input
                      id="feedback-source-url"
                      className="text-input state-transition"
                      type="url"
                      value={feedbackSourceUrl}
                      onChange={(event) => setFeedbackSourceUrl(event.target.value)}
                      placeholder="https://example.com"
                    />
                  </label>
                </div>

                <label className="stack-sm" htmlFor="feedback-message">
                  <span className="field-label">说明</span>
                  <textarea
                    id="feedback-message"
                    className="text-input textarea-input state-transition"
                    value={feedbackMessage}
                    onChange={(event) => setFeedbackMessage(event.target.value)}
                    placeholder="写下你希望我们加入、降低权重或修复的问题。"
                    maxLength={1200}
                    required
                  />
                </label>

                <div className="button-row">
                  <button className="primary-button state-transition" type="submit" disabled={feedbackStatus === "loading"}>
                    {feedbackStatus === "loading" ? "正在提交" : "提交反馈"}
                  </button>
                </div>

                {feedbackStatusMessage ? (
                  <div className="status-message feedback-status-message" data-status={feedbackStatus === "failed" ? "warning" : "success"}>
                    {feedbackStatusMessage}
                  </div>
                ) : null}
              </form>
            </section>
          </>
        )}
      </main>
    </div>
  );
}

function toApiUrl(baseUrl: string, pathname: string) {
  return `${baseUrl.replace(/\/$/, "")}${pathname}`;
}

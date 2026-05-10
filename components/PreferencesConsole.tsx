"use client";

import { useEffect, useState } from "react";
import { DEFAULT_PREFERENCES, STYLE_OPTIONS, TOPIC_OPTIONS } from "@/components/briefing-content";
import { useAuthSession } from "@/components/useAuthSession";
import type { PreferencesResponse, UserBriefPreferences } from "@/lib/auth/types";

export function PreferencesConsole({
  apiBaseUrl,
  defaultRecipientEmail,
}: {
  apiBaseUrl: string;
  defaultRecipientEmail: string;
}) {
  const {
    authEmail,
    setAuthEmail,
    loginCode,
    setLoginCode,
    authStatus,
    authMessage,
    authStage,
    requestLoginCode,
    verifyLoginCode,
    toggleSubscription,
    logout,
    user,
    authToken,
    setUser,
  } = useAuthSession({
    apiBaseUrl,
    defaultEmail: defaultRecipientEmail,
  });
  const [preferences, setPreferences] = useState<UserBriefPreferences>(DEFAULT_PREFERENCES);
  const [preferenceStatus, setPreferenceStatus] = useState<"idle" | "saving" | "failed">("idle");
  const [preferenceMessage, setPreferenceMessage] = useState("保存后，下一次手动或定时发送都会使用这些偏好。");

  useEffect(() => {
    if (user) {
      setPreferences(user.preferences);
    } else {
      setPreferences(DEFAULT_PREFERENCES);
    }
  }, [user]);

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
    <div className="page-shell">
      <header className="site-header glass-card">
        <div className="brand-lockup">
          <div className="brand-mark" aria-hidden="true" />
          <div>
            <p className="brand-name">Preferences</p>
            <p className="brand-copy">把晨报调整到更接近你的注意力</p>
          </div>
        </div>

        <nav className="site-nav">
          <a href="/">首页</a>
          <a href="/briefing">发送工作台</a>
          <a href="/history">发送记录</a>
          <a href="/admin">管理后台</a>
        </nav>
      </header>

      <main className="page-stack">
        <section className="page-grid-two page-grid-two--wide">
          <article className="glass-card section-card stack-lg">
            <div className="stack-sm">
              <p className="eyebrow">Preferences Studio</p>
              <h1 className="page-title">用选择和关键词，而不是 prompt，去调整你的晨报</h1>
              <p className="body-copy">
                这一页只做两件事：确认用户身份，以及保存真正会影响下一次发送的偏好。发送动作已经拆到独立工作台。
              </p>
            </div>

            {user ? (
              <section className="glass-subpanel stack-md">
                <div className="split-heading">
                  <div>
                    <p className="eyebrow">Account</p>
                    <h2 className="page-title page-title--compact">{user.email}</h2>
                  </div>
                  <span className="status-chip" data-status={user.subscriptionStatus === "active" ? "sent" : "failed"}>
                    {user.subscriptionStatus === "active" ? "已启用订阅" : "已暂停订阅"}
                  </span>
                </div>

                <div className="meta-board">
                  <div className="meta-board__item">
                    <span className="field-label">发送身份</span>
                    <strong>登录后，手动发送会绑定到当前账号邮箱</strong>
                  </div>
                  <div className="meta-board__item">
                    <span className="field-label">退订状态</span>
                    <strong>暂停订阅后，定时任务会自动跳过该用户</strong>
                  </div>
                </div>

                <div className="action-row">
                  <button className="button button--secondary" type="button" onClick={toggleSubscription}>
                    {user.subscriptionStatus === "active" ? "暂停订阅" : "恢复订阅"}
                  </button>
                  <a className="button button--ghost" href="/briefing">
                    去发送工作台
                  </a>
                  <button className="button button--ghost" type="button" onClick={logout}>
                    退出登录
                  </button>
                </div>

                <p className="helper-copy">{authMessage}</p>
              </section>
            ) : (
              <section className="glass-subpanel stack-md">
                <div className="inline-form">
                  <label className="field-stack" htmlFor="preferences-auth-email">
                    <span className="field-label">登录邮箱</span>
                    <input
                      id="preferences-auth-email"
                      className="field-input"
                      type="email"
                      value={authEmail}
                      onChange={(event) => setAuthEmail(event.target.value)}
                      placeholder="name@example.com"
                      autoComplete="email"
                    />
                  </label>
                  <button className="button button--primary button--stretch-mobile" type="button" onClick={requestLoginCode}>
                    获取验证码
                  </button>
                </div>

                {authStage === "verify" ? (
                  <div className="inline-form inline-form--verify">
                    <label className="field-stack" htmlFor="preferences-auth-code">
                      <span className="field-label">验证码</span>
                      <input
                        id="preferences-auth-code"
                        className="field-input"
                        inputMode="numeric"
                        value={loginCode}
                        onChange={(event) => setLoginCode(event.target.value)}
                        placeholder="6 位数字"
                      />
                    </label>
                    <button className="button button--secondary button--stretch-mobile" type="button" onClick={verifyLoginCode}>
                      登录
                    </button>
                  </div>
                ) : null}

                <p className="helper-copy" data-status={authStatus === "failed" ? "error" : "idle"}>
                  {authMessage}
                </p>
              </section>
            )}
          </article>

          <article className="glass-card section-card stack-md">
            <div className="stack-sm">
              <p className="eyebrow">How Preferences Work</p>
              <h2 className="page-title page-title--compact">这些偏好会在哪些环节生效</h2>
            </div>

            <div className="route-list route-list--compact">
              <div className="route-row route-row--static">
                <div>
                  <strong>主题取向</strong>
                  <span>影响搜索 query 的基础方向与栏目的权重。</span>
                </div>
                <em>search</em>
              </div>
              <div className="route-row route-row--static">
                <div>
                  <strong>关注关键词</strong>
                  <span>不直接拼进外部搜索词，而是用于本地排序和写作优先级。</span>
                </div>
                <em>rank</em>
              </div>
              <div className="route-row route-row--static">
                <div>
                  <strong>排除关键词</strong>
                  <span>先过滤搜索候选，再进入写作环节，避免明显不想看的内容进入晨报。</span>
                </div>
                <em>filter</em>
              </div>
              <div className="route-row route-row--static">
                <div>
                  <strong>内容风格</strong>
                  <span>只影响写作指令，不会改变最终 JSON 结构。</span>
                </div>
                <em>prompt</em>
              </div>
            </div>
          </article>
        </section>

        <section className="page-grid-two page-grid-two--wide">
          <form className="glass-card section-card stack-lg" onSubmit={savePreferences}>
            <div className="split-heading">
              <div>
                <p className="eyebrow">Preference Form</p>
                <h2 className="page-title page-title--compact">你的晨报偏好</h2>
              </div>
              <span className="micro-copy">保存后下一次发送生效</span>
            </div>

            <div className="selection-grid">
              <fieldset className="selection-panel">
                <legend className="field-label">主题取向</legend>
                <div className="option-list">
                  {TOPIC_OPTIONS.map((option) => (
                    <label key={option.value} className="option-card">
                      <input
                        checked={preferences.topicPreset === option.value}
                        className="option-card__input"
                        disabled={!user}
                        name="topicPreset"
                        onChange={() =>
                          setPreferences((current) => ({
                            ...current,
                            topicPreset: option.value,
                          }))
                        }
                        type="radio"
                      />
                      <span className="option-card__copy">
                        <strong>{option.label}</strong>
                        <small>{option.description}</small>
                      </span>
                    </label>
                  ))}
                </div>
              </fieldset>

              <fieldset className="selection-panel">
                <legend className="field-label">内容风格</legend>
                <div className="option-list">
                  {STYLE_OPTIONS.map((option) => (
                    <label key={option.value} className="option-card">
                      <input
                        checked={preferences.contentStyle === option.value}
                        className="option-card__input"
                        disabled={!user}
                        name="contentStyle"
                        onChange={() =>
                          setPreferences((current) => ({
                            ...current,
                            contentStyle: option.value,
                          }))
                        }
                        type="radio"
                      />
                      <span className="option-card__copy">
                        <strong>{option.label}</strong>
                        <small>{option.description}</small>
                      </span>
                    </label>
                  ))}
                </div>
              </fieldset>
            </div>

            <div className="selection-grid">
              <label className="field-stack" htmlFor="preferences-include">
                <span className="field-label">关注关键词</span>
                <textarea
                  id="preferences-include"
                  className="field-input field-input--textarea"
                  disabled={!user}
                  onChange={(event) =>
                    setPreferences((current) => ({
                      ...current,
                      includeKeywords: event.target.value,
                    }))
                  }
                  placeholder="例如：OpenAI，英伟达，利率，阿森纳"
                  rows={5}
                  value={preferences.includeKeywords}
                />
              </label>

              <label className="field-stack" htmlFor="preferences-exclude">
                <span className="field-label">排除关键词</span>
                <textarea
                  id="preferences-exclude"
                  className="field-input field-input--textarea"
                  disabled={!user}
                  onChange={(event) =>
                    setPreferences((current) => ({
                      ...current,
                      excludeKeywords: event.target.value,
                    }))
                  }
                  placeholder="例如：娱乐，博彩，八卦"
                  rows={5}
                  value={preferences.excludeKeywords}
                />
              </label>
            </div>

            <div className="action-row">
              <button className="button button--primary" disabled={!user || preferenceStatus === "saving"} type="submit">
                {preferenceStatus === "saving" ? "正在保存" : "保存偏好"}
              </button>
              <a className="button button--ghost" href="/briefing">
                去发送工作台
              </a>
            </div>

            <p className="helper-copy" data-status={preferenceStatus === "failed" ? "error" : "idle"}>
              {user ? preferenceMessage : "先登录，再保存偏好。"}
            </p>
          </form>

          <article className="glass-card section-card stack-md">
            <div className="stack-sm">
              <p className="eyebrow">Usage Notes</p>
              <h2 className="page-title page-title--compact">配置建议</h2>
            </div>

            <div className="feature-list">
              <div className="feature-list__item">
                <strong>刚开始先轻一点</strong>
                <p>建议先用“均衡覆盖 + 简报型”，确认整体体验后再逐渐加关键词。</p>
              </div>
              <div className="feature-list__item">
                <strong>关键词要短、要像名词</strong>
                <p>尽量填写公司、球队、行业词，而不是长句式要求。</p>
              </div>
              <div className="feature-list__item">
                <strong>排除词比关注词更稳定</strong>
                <p>它会直接参与结果过滤，能更明确地降低噪音。</p>
              </div>
            </div>
          </article>
        </section>
      </main>
    </div>
  );
}

function toApiUrl(baseUrl: string, pathname: string) {
  return `${baseUrl.replace(/\/$/, "")}${pathname}`;
}

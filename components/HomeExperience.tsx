"use client";

import { useAuthSession } from "@/components/useAuthSession";

export function HomeExperience({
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
  } = useAuthSession({
    apiBaseUrl,
    defaultEmail: defaultRecipientEmail,
  });

  return (
    <div className="page-shell">
      <header className="site-header glass-card">
        <div className="brand-lockup">
          <div className="brand-mark" aria-hidden="true" />
          <div>
            <p className="brand-name">NewsYY</p>
            <p className="brand-copy">每日晨报</p>
          </div>
        </div>

        <div className="site-header-actions">
          <a className="site-nav-link" href="/history">
            记录
          </a>
          <a className="button button--primary site-header-button" href={user ? "/briefing" : "#home-auth-panel"}>
            {user ? "进入工作台" : "开始使用"}
          </a>
        </div>
      </header>

      <main className="page-stack">
        <section className="landing-hero landing-hero--minimal">
          <div className="glass-card hero-card hero-card--minimal">
            <div className="hero-copy-column stack-md">
              <div className="hero-pill">
                <span className="hero-pill-dot" />
                先验证邮箱
              </div>
              <div className="stack-sm">
                <h1 className="hero-title">把每天要看的新闻，缩成一封晨报。</h1>
                <p className="body-copy hero-copy">首页只做开始。偏好、发送、记录都去各自页面完成。</p>
              </div>

              {user ? (
                <section className="glass-subpanel stack-md hero-auth-panel hero-auth-panel--signed">
                  <div className="hero-account-row">
                    <div className="stack-xs">
                      <p className="eyebrow">Signed In</p>
                      <h2 className="page-title page-title--compact">{user.email}</h2>
                    </div>
                    <span
                      className="status-chip"
                      data-status={user.subscriptionStatus === "active" ? "sent" : "failed"}
                    >
                      {user.subscriptionStatus === "active" ? "订阅已启用" : "订阅已暂停"}
                    </span>
                  </div>

                  <div className="action-row action-row--hero">
                    <a className="button button--primary" href="/briefing">
                      进入工作台
                    </a>
                    <a className="button button--secondary" href="/preferences">
                      调整偏好
                    </a>
                  </div>

                  <div className="hero-inline-actions">
                    <button className="hero-inline-button" type="button" onClick={toggleSubscription}>
                      {user.subscriptionStatus === "active" ? "暂停订阅" : "恢复订阅"}
                    </button>
                    <button className="hero-inline-button" type="button" onClick={logout}>
                      退出登录
                    </button>
                  </div>

                  {authMessage ? <p className="helper-copy">{authMessage}</p> : null}
                </section>
              ) : (
                <section className="glass-subpanel stack-md hero-auth-panel" id="home-auth-panel">
                  <div className="inline-form inline-form--hero">
                    <label className="field-stack" htmlFor="home-auth-email">
                      <span className="field-label">邮箱地址</span>
                      <input
                        id="home-auth-email"
                        className="field-input"
                        type="email"
                        value={authEmail}
                        onChange={(event) => setAuthEmail(event.target.value)}
                        placeholder="name@example.com"
                        autoComplete="email"
                      />
                    </label>

                    <button
                      className="button button--primary button--stretch-mobile"
                      type="button"
                      onClick={requestLoginCode}
                      disabled={authStatus === "loading"}
                    >
                      {authStatus === "loading" && authStage === "email" ? "发送中" : "发送验证码"}
                    </button>
                  </div>

                  {authStage === "verify" ? (
                    <div className="inline-form inline-form--verify">
                      <label className="field-stack" htmlFor="home-login-code">
                        <span className="field-label">验证码</span>
                        <input
                          id="home-login-code"
                          className="field-input"
                          inputMode="numeric"
                          value={loginCode}
                          onChange={(event) => setLoginCode(event.target.value)}
                          placeholder="6 位数字"
                        />
                      </label>

                      <button
                        className="button button--secondary button--stretch-mobile"
                        type="button"
                        onClick={verifyLoginCode}
                        disabled={authStatus === "loading"}
                      >
                        {authStatus === "loading" ? "验证中" : "进入"}
                      </button>
                    </div>
                  ) : null}

                  {authStage !== "email" || authStatus !== "idle" ? (
                    <p className="helper-copy" data-status={authStatus === "failed" ? "error" : "idle"}>
                      {authMessage}
                    </p>
                  ) : null}
                </section>
              )}

              <div className="hero-quiet-steps" aria-label="使用流程">
                <span>01 验证邮箱</span>
                <span>02 调整偏好</span>
                <span>03 发送晨报</span>
              </div>
            </div>
          </div>

          <aside className="glass-card story-card story-card--art">
            <div className="hero-art">
              <div className="hero-art__mist hero-art__mist--left" aria-hidden="true" />
              <div className="hero-art__mist hero-art__mist--right" aria-hidden="true" />
              <div className="hero-art__sheet">
                <div className="hero-art__sheet-header">
                  <span>{dateLabel}</span>
                </div>
                <div className="hero-art__headline-block">
                  <strong>今日晨报</strong>
                  <p>科技 / 全球 / 足球</p>
                </div>
                <div className="hero-art__lines" aria-hidden="true">
                  <span />
                  <span />
                  <span />
                  <span />
                </div>
              </div>

              <div className="hero-art__floating-card hero-art__floating-card--left">
                <span>更少选择</span>
                <strong>先开始</strong>
              </div>
              <div className="hero-art__floating-card hero-art__floating-card--right">
                <span>下一步</span>
                <strong>去工作台</strong>
              </div>
              <div className="hero-art__tags" aria-hidden="true">
                <span>科技</span>
                <span>全球</span>
                <span>足球</span>
              </div>
            </div>
          </aside>
        </section>

        <section className="home-route-strip">
          <a className="home-route-tile" href="/preferences">
            <span className="home-route-tile__index">01</span>
            <strong>偏好设置</strong>
          </a>
          <a className="home-route-tile" href="/briefing">
            <span className="home-route-tile__index">02</span>
            <strong>发送工作台</strong>
          </a>
          <a className="home-route-tile" href="/history">
            <span className="home-route-tile__index">03</span>
            <strong>发送记录</strong>
          </a>
        </section>
      </main>
    </div>
  );
}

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
            <p className="brand-copy">偏好驱动的晨报订阅</p>
          </div>
        </div>

        <nav className="site-nav">
          <a href="/briefing">发送工作台</a>
          <a href="/preferences">偏好设置</a>
          <a href="/history">发送记录</a>
          <a href="/admin">管理后台</a>
        </nav>
      </header>

      <main className="page-stack">
        <section className="landing-hero">
          <div className="glass-card hero-card stack-lg">
            <div className="stack-sm">
              <div className="hero-pill">
                <span className="hero-pill-dot" />
                先验证邮箱，再进入偏好和发送
              </div>
              <h1 className="hero-title">每天早上，一封更贴近你注意力的新闻摘要</h1>
              <p className="body-copy hero-copy">
                首页只负责把第一次进入做轻。你完成邮箱验证后，再去独立页面编辑偏好、发送晨报、查看记录。
              </p>
            </div>

            {user ? (
              <section className="glass-subpanel stack-md">
                <div className="split-heading">
                  <div>
                    <p className="eyebrow">Welcome Back</p>
                    <h2 className="page-title page-title--compact">{user.email}</h2>
                  </div>
                  <span className="status-chip" data-status={user.subscriptionStatus === "active" ? "sent" : "failed"}>
                    {user.subscriptionStatus === "active" ? "订阅已启用" : "订阅已暂停"}
                  </span>
                </div>

                <div className="action-row">
                  <a className="button button--primary" href="/preferences">
                    继续编辑偏好
                  </a>
                  <a className="button button--secondary" href="/briefing">
                    去发送工作台
                  </a>
                  <button className="button button--ghost" type="button" onClick={toggleSubscription}>
                    {user.subscriptionStatus === "active" ? "暂停订阅" : "恢复订阅"}
                  </button>
                  <button className="button button--ghost" type="button" onClick={logout}>
                    退出登录
                  </button>
                </div>

                <p className="helper-copy">{authMessage}</p>
              </section>
            ) : (
              <section className="glass-subpanel stack-md">
                <div className="inline-form">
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
                      {authStatus === "loading" ? "验证中" : "验证并进入"}
                    </button>
                  </div>
                ) : null}

                <p className="helper-copy" data-status={authStatus === "failed" ? "error" : "idle"}>
                  {authMessage}
                </p>
              </section>
            )}

            <div className="feature-triptych">
              <div className="mini-feature">
                <b>入口更轻</b>
                <span>首屏只保留邮箱验证，不再把所有控制台功能都堆进首页。</span>
              </div>
              <div className="mini-feature">
                <b>偏好更自然</b>
                <span>验证后再跳到偏好页，用选择和文本框完成配置，而不是写 prompt。</span>
              </div>
              <div className="mini-feature">
                <b>结果更可信</b>
                <span>每次发送都能追到记录、失败原因和可预览正文。</span>
              </div>
            </div>
          </div>

          <aside className="glass-card story-card stack-lg">
            <div className="stack-sm">
              <p className="eyebrow">What You Get</p>
              <h2 className="page-title page-title--compact">第一天就能理解的使用路径</h2>
            </div>

            <div className="step-list">
              <div className="step-card">
                <span className="step-index">01</span>
                <div>
                  <b>验证邮箱</b>
                  <p>只需要一个输入框，先把用户身份建立起来。</p>
                </div>
              </div>
              <div className="step-card">
                <span className="step-index">02</span>
                <div>
                  <b>编辑偏好</b>
                  <p>选择主题取向、内容风格，再用关键词轻量调焦。</p>
                </div>
              </div>
              <div className="step-card">
                <span className="step-index">03</span>
                <div>
                  <b>进入工作台</b>
                  <p>发送、查看最近一次结果，再去历史页追踪完整链路。</p>
                </div>
              </div>
            </div>

            <div className="sample-brief-card">
              <div className="sample-brief-highlight">
                <h3>成果示例</h3>
                <p>每条新闻包含标题、摘要、为什么重要、来源链接，最后给一句“今日重点”。</p>
              </div>

              <div className="sample-topic">
                <strong>科技：AI 芯片与模型进展</strong>
                <span>以 4-6 句讲清楚发生了什么，为什么值得你在早晨先看一眼。</span>
              </div>
              <div className="sample-topic">
                <strong>全球：宏观与市场要闻</strong>
                <span>保持中性检索与回退策略，降低外部搜索被拦截的概率。</span>
              </div>
              <div className="sample-topic">
                <strong>足球：比赛结果与转会动态</strong>
                <span>在同样结构下提高你真正关心的球队和联赛权重。</span>
              </div>
            </div>
          </aside>
        </section>

        <section className="page-grid-two">
          <article className="glass-card section-card stack-md">
            <div className="split-heading">
              <div>
                <p className="eyebrow">After Sign Up</p>
                <h2 className="page-title page-title--compact">接下来去哪</h2>
              </div>
              <span className="micro-copy">{dateLabel}</span>
            </div>

            <div className="route-list">
              <a className="route-row" href="/preferences">
                <div>
                  <strong>偏好设置</strong>
                  <span>主题取向、内容风格、关注关键词、排除关键词</span>
                </div>
                <em>配置下一次发送</em>
              </a>
              <a className="route-row" href="/briefing">
                <div>
                  <strong>发送工作台</strong>
                  <span>单次发送、进度状态、最近结果与晨报预览</span>
                </div>
                <em>进入核心动作</em>
              </a>
              <a className="route-row" href="/history">
                <div>
                  <strong>发送记录</strong>
                  <span>按 runId 查看完整链路、失败阶段与正文预览</span>
                </div>
                <em>追踪历史结果</em>
              </a>
            </div>
          </article>

          <article className="glass-card section-card stack-md">
            <div className="split-heading">
              <div>
                <p className="eyebrow">Environment</p>
                <h2 className="page-title page-title--compact">当前环境信息</h2>
              </div>
              <span className="micro-copy">{environmentLabel}</span>
            </div>

            <div className="meta-board">
              <div className="meta-board__item">
                <span className="field-label">Beijing Date</span>
                <strong>{dateLabel}</strong>
              </div>
              <div className="meta-board__item">
                <span className="field-label">Backend API</span>
                <strong className="meta-inline">{apiBaseUrl}</strong>
              </div>
              <div className="meta-board__item">
                <span className="field-label">Admin</span>
                <strong>已独立页面化，避免普通用户首页被打扰</strong>
              </div>
            </div>
          </article>
        </section>
      </main>
    </div>
  );
}

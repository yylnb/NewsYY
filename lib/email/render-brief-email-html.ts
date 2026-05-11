import type { DailyBrief } from "../brief/types.ts";

export type RenderBriefEmailOptions = {
  unsubscribeUrl?: string;
};

export function renderBriefEmailHtml(brief: DailyBrief, options: RenderBriefEmailOptions = {}) {
  const sectionsHtml = brief.sections
    .map(
      (section) => `
        <section style="margin: 28px 0;">
          <h2 style="margin: 0 0 14px; color: ${getSectionColor(section.key)}; font-size: 20px;">${escapeHtml(section.title)}</h2>
          ${section.items
            .map(
              (item) => `
                <article style="padding: 16px 0; border-top: 1px solid #e6ebe9;">
                  <h3 style="margin: 0 0 8px; font-size: 17px; line-height: 1.45;">${escapeHtml(item.title)}</h3>
                  <p style="margin: 0 0 8px; color: #30302d; line-height: 1.7;">${escapeHtml(item.summary)}</p>
                  <p style="margin: 0 0 8px; color: #5b5b55; line-height: 1.7;"><strong>为什么重要：</strong>${escapeHtml(item.whyItMatters)}</p>
                  <p style="margin: 0; font-size: 13px;"><a href="${escapeAttribute(item.sourceUrl)}" style="color: #175fd6;">${escapeHtml(item.sourceName || item.sourceUrl)}</a></p>
                </article>
              `,
            )
            .join("")}
        </section>
      `,
    )
    .join("");

  const sourcesHtml = brief.sections
    .flatMap((section) => section.items)
    .map(
      (item) => `
        <li style="margin: 0 0 8px;">
          <a href="${escapeAttribute(item.sourceUrl)}" style="color: #175fd6;">${escapeHtml(item.title)}</a>
        </li>
      `,
    )
    .join("");

  return `
    <!doctype html>
    <html lang="zh-CN">
      <body style="margin: 0; padding: 0; background: #fbfaf5; color: #151515; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', 'Microsoft YaHei', sans-serif;">
        <main style="max-width: 720px; margin: 0 auto; padding: 32px 20px;">
          <div style="background: #ffffff; border: 1px solid #e6ebe9; border-radius: 8px; padding: 28px;">
            <p style="margin: 0 0 8px; color: #88887f; font-size: 13px;">${escapeHtml(brief.date)}</p>
            <h1 style="margin: 0 0 18px; font-size: 28px; line-height: 1.25;">${escapeHtml(brief.title)}</h1>
            <p style="margin: 0 0 24px; color: #30302d; line-height: 1.8;">${escapeHtml(brief.openingSummary)}</p>
            ${sectionsHtml}
            <section style="margin-top: 28px; padding: 18px; background: #e6f5ee; border-radius: 6px;">
              <strong>今日重点：</strong>${escapeHtml(brief.finalTakeaway)}
            </section>
            <section style="margin-top: 28px;">
              <h2 style="margin: 0 0 12px; font-size: 18px;">来源链接</h2>
              <ol style="margin: 0; padding-left: 20px; color: #30302d;">${sourcesHtml}</ol>
            </section>
            ${renderUnsubscribeFooter(options.unsubscribeUrl)}
          </div>
        </main>
      </body>
    </html>
  `;
}

function renderUnsubscribeFooter(unsubscribeUrl: string | undefined) {
  if (!unsubscribeUrl) {
    return "";
  }

  return `
    <footer style="margin-top: 28px; padding-top: 18px; border-top: 1px solid #e6ebe9; color: #88887f; font-size: 12px; line-height: 1.7;">
      不想继续接收每日晨报？<a href="${escapeAttribute(unsubscribeUrl)}" style="color: #175fd6;">点击暂停订阅</a>。
    </footer>
  `;
}

function getSectionColor(key: DailyBrief["sections"][number]["key"]) {
  if (key === "tech") {
    return "#175fd6";
  }

  if (key === "world") {
    return "#17634a";
  }

  if (key === "football") {
    return "#b42335";
  }

  return "#7a1f2d";
}

function escapeHtml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

function escapeAttribute(value: string) {
  return escapeHtml(value).replace(/`/g, "&#096;");
}

import type { DailyBrief } from "../brief/types.ts";
import { getTopicThemeByKey } from "../brief/topic-taxonomy.ts";

export type RenderBriefEmailOptions = {
  unsubscribeUrl?: string;
};

export function renderBriefEmailHtml(brief: DailyBrief, options: RenderBriefEmailOptions = {}) {
  const sectionsHtml = brief.sections
    .map(
      (section) => `
        <section style="margin: 24px 0 0;">
          <div style="margin: 0 0 10px; padding: 0 0 8px; border-bottom: 2px solid ${getSectionColor(section.key)};">
            <p style="margin: 0; color: ${getSectionColor(section.key)}; font-size: 13px; font-weight: 700; letter-spacing: 0;">${escapeHtml(section.title)}</p>
          </div>
          ${section.items
            .map(
              (item) => `
                <article style="padding: 14px 0 13px; border-bottom: 1px solid #e8dfd4;">
                  <h3 style="margin: 0 0 7px; font-size: 16px; line-height: 1.42; font-weight: 700; color: #151515;">${escapeHtml(item.title)}</h3>
                  <p style="margin: 0 0 7px; color: #30302d; font-size: 14px; line-height: 1.62;">${escapeHtml(item.summary)}</p>
                  <p style="margin: 0 0 8px; color: #57534c; font-size: 13px; line-height: 1.58;"><strong style="color: #7a1f2d;">为什么重要：</strong>${escapeHtml(item.whyItMatters)}</p>
                  ${renderOptionalItemLine("有什么影响", item.impact)}
                  ${renderOptionalItemLine("主编判断", item.editorView)}
                  ${renderOptionalItemLine("后续观察", item.futureWatch)}
                  <p style="margin: 0; font-size: 12px; line-height: 1.4;"><a href="${escapeAttribute(item.sourceUrl)}" style="color: #175fd6; text-decoration: none;">${escapeHtml(item.sourceName || item.sourceUrl)}</a></p>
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
        <li style="margin: 0 0 7px; padding-left: 2px;">
          <a href="${escapeAttribute(item.sourceUrl)}" style="color: #175fd6; text-decoration: none;">${escapeHtml(item.title)}</a>
        </li>
      `,
    )
    .join("");

  return `
    <!doctype html>
    <html lang="zh-CN">
      <head>
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
      </head>
      <body style="margin: 0; padding: 0; background: #f5f0e8; color: #151515; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', 'Microsoft YaHei', sans-serif;">
        <div style="display: none; max-height: 0; overflow: hidden; opacity: 0;">${escapeHtml(brief.openingSummary.slice(0, 110))}</div>
        <main style="max-width: 680px; margin: 0 auto; padding: 28px 12px;">
          <div style="background: #fffaf3; border: 1px solid #ded2c4; border-radius: 10px; padding: 24px 18px 22px;">
            <p style="display: inline-block; margin: 0 0 16px; padding: 6px 10px; border-radius: 999px; background: #7a1f2d; color: #ffffff; font-size: 16px; line-height: 1.25; font-weight: 800; letter-spacing: 0;">${escapeHtml(brief.date)}</p>
            <h1 style="margin: 0 0 22px; padding: 2px 0 3px; font-size: 26px; line-height: 1.32; font-weight: 800; color: #101010; letter-spacing: 0;">${escapeHtml(brief.title)}</h1>
            <section style="margin: 0 0 26px; padding: 13px 14px; background: #f0e7dc; border-left: 4px solid #d06a2d; border-radius: 7px;">
              <p style="margin: 0; color: #302a24; font-size: 15px; line-height: 1.65;">${escapeHtml(brief.openingSummary)}</p>
            </section>
            ${sectionsHtml}
            <section style="margin-top: 24px; padding: 13px 14px; background: #e6f2ed; border: 1px solid #c7ded3; border-radius: 8px; color: #173f32; font-size: 14px; line-height: 1.6;">
              <strong style="color: #17634a;">今日重点：</strong>${escapeHtml(brief.finalTakeaway)}
            </section>
            <section style="margin-top: 22px;">
              <h2 style="margin: 0 0 10px; font-size: 16px; line-height: 1.35; color: #151515;">来源链接</h2>
              <ol style="margin: 0; padding-left: 18px; color: #30302d; font-size: 13px; line-height: 1.55;">${sourcesHtml}</ol>
            </section>
            ${renderUnsubscribeFooter(options.unsubscribeUrl)}
          </div>
        </main>
      </body>
    </html>
  `;
}

function renderOptionalItemLine(label: string, value: string | undefined) {
  if (!value) {
    return "";
  }

  return `<p style="margin: 0 0 8px; color: #57534c; font-size: 13px; line-height: 1.58;"><strong style="color: #7a1f2d;">${escapeHtml(label)}：</strong>${escapeHtml(value)}</p>`;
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
  const categoryKey = getTopicThemeByKey(key)?.categoryKey ?? key;

  if (categoryKey === "tech") {
    return "#175fd6";
  }

  if (categoryKey === "international" || categoryKey === "environment") {
    return "#17634a";
  }

  if (categoryKey === "sports") {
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

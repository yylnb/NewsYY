import type { DailyBrief } from "@/lib/brief/types";

export function BriefPreview({
  brief,
  title = "晨报预览",
  description,
}: {
  brief: DailyBrief;
  title?: string;
  description?: string;
}) {
  return (
    <article className="stack-md">
      <div className="stack-xs">
        <p className="eyebrow">Preview</p>
        <h2 className="page-title page-title--compact">{title}</h2>
        <p className="body-copy">{description ?? brief.openingSummary}</p>
      </div>

      <div className="brief-preview-grid">
        {brief.sections.map((section) => (
          <section key={section.key} className="preview-section stack-sm">
            <div className="stack-xs">
              <span className="category-badge" data-category={section.key}>
                {section.title}
              </span>
              <span className="micro-copy">{brief.date}</span>
            </div>

            <ol className="preview-list">
              {section.items.map((item) => (
                <li key={`${section.key}-${item.title}`} className="preview-item">
                  <div className="stack-xs">
                    <p className="preview-item-title">{item.title}</p>
                    <p className="preview-item-summary">{item.summary}</p>
                    <p className="helper-copy">{item.whyItMatters}</p>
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

      <div className="notice-banner notice-banner--success">今日重点：{brief.finalTakeaway}</div>
    </article>
  );
}

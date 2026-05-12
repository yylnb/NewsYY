import type { UserBriefPreferences } from "./types.ts";
import { isMockModeEnabled } from "../config/env.ts";
import { generateWithDeepSeek } from "../vendors/deepseek.ts";
import { getTopicsFromPreset } from "../brief/topic-config.ts";
import { summarizePreferredSources } from "../brief/preferred-sources.ts";

type SuggestionPayload = {
  keywords?: unknown;
  preferenceSummary?: unknown;
};

export async function suggestPreferenceExpansion(preferences: UserBriefPreferences) {
  const topics = getTopicsFromPreset(preferences.topicPreset);
  const topicTitles = topics.map((topic) => topic.title).join("、") || "科技、全球、足球";

  if (isMockModeEnabled()) {
    return {
      keywords: ["今日重点", "突发进展", "影响分析", "官方来源"],
      preferenceSummary: `优先覆盖${topicTitles}，只选择近 24 小时内有明确来源的新进展。`,
    };
  }

  const rawText = await generateWithDeepSeek([
    {
      role: "system",
      content: "你是中文资讯产品的偏好配置助手。只输出合法 JSON，不要输出 Markdown。",
    },
    {
      role: "user",
      content: `
请根据用户已有偏好，补充适合每日晨报检索和排序的关键词建议。

用户主题：${topicTitles}
已选关键词：${preferences.includeKeywords || "无"}
用户自定义来源：${summarizePreferredSources(preferences.preferredSources) || "无"}

输出 JSON：
{
  "keywords": ["最多 20 个短关键词"],
  "preferenceSummary": "100 字以内的偏好摘要"
}

要求：
1. keywords 必须是短词或实体名，不要写长句。
2. 不要加入敏感、夸张或无法稳定检索的词。
3. preferenceSummary 用于写作 prompt，不能要求模型编造搜索结果。
`,
    },
  ]);

  const parsed = JSON.parse(rawText) as SuggestionPayload;
  const keywords = Array.isArray(parsed.keywords)
    ? parsed.keywords
        .filter((item): item is string => typeof item === "string")
        .map((item) => item.trim())
        .filter(Boolean)
        .slice(0, 20)
    : [];

  const preferenceSummary =
    typeof parsed.preferenceSummary === "string" ? parsed.preferenceSummary.trim().slice(0, 300) : "";

  return {
    keywords,
    preferenceSummary,
  };
}

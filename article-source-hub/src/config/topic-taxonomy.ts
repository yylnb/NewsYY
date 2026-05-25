import { readFileSync } from "node:fs";

export type TopicKeyword = {
  label: string;
  aliases?: string[];
};

export type TopicKeywordGroup = {
  title: string;
  keywords: TopicKeyword[];
};

export type TopicTheme = {
  key: string;
  title: string;
  description: string;
  searchTerms: string[];
  keywordGroups: TopicKeywordGroup[];
  categoryKey: string;
  categoryTitle: string;
};

type RawKeyword = string | TopicKeyword;
type RawKeywordGroup = {
  title: string;
  keywords?: RawKeyword[];
};
type RawTheme = {
  key: string;
  title: string;
  description: string;
  searchTerms?: string[];
  keywordGroups?: RawKeywordGroup[];
};
type RawCategory = {
  key: string;
  title: string;
  description: string;
  themes?: RawTheme[];
};

const taxonomyPath = new URL("../../../config/topic-taxonomy.json", import.meta.url);
const rawTaxonomy = JSON.parse(readFileSync(taxonomyPath, "utf8")) as { categories: RawCategory[] };

export const TOPIC_THEMES: TopicTheme[] = rawTaxonomy.categories.flatMap((category) =>
  (category.themes ?? []).map((theme) => ({
    key: theme.key,
    title: theme.title,
    description: theme.description,
    searchTerms: theme.searchTerms ?? [],
    keywordGroups: (theme.keywordGroups ?? []).map((group) => ({
      title: group.title,
      keywords: (group.keywords ?? []).map(normalizeKeyword),
    })),
    categoryKey: category.key,
    categoryTitle: category.title,
  })),
);

export const TOPIC_THEME_KEYS = TOPIC_THEMES.map((theme) => theme.key);

const keywordIndex = new Map<string, string>();

for (const theme of TOPIC_THEMES) {
  for (const group of theme.keywordGroups) {
    for (const keyword of group.keywords) {
      for (const value of [keyword.label, ...(keyword.aliases ?? [])]) {
        keywordIndex.set(normalizeKeywordToken(value), keyword.label);
      }
    }
  }
}

export function getTopicThemeByKey(key: string) {
  return TOPIC_THEMES.find((theme) => theme.key === key);
}

export function getCanonicalKeyword(value: string) {
  return keywordIndex.get(normalizeKeywordToken(value)) ?? value.trim();
}

export function normalizeKeywordToken(value: string) {
  return value
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "")
    .replace(/[._-]+/g, "");
}

export function getStandardKeywordLabels(themeKey?: string) {
  const themes = themeKey ? TOPIC_THEMES.filter((theme) => theme.key === themeKey) : TOPIC_THEMES;
  return Array.from(
    new Set(
      themes.flatMap((theme) =>
        theme.keywordGroups.flatMap((group) => group.keywords.map((keyword) => keyword.label)),
      ),
    ),
  );
}

export function formatThemePromptReference() {
  return TOPIC_THEMES.map((theme) => {
    const groups = theme.keywordGroups
      .map((group) => {
        const keywords = group.keywords
          .map((keyword) =>
            keyword.aliases?.length
              ? `${keyword.label}（别名：${keyword.aliases.join("、")}）`
              : keyword.label,
          )
          .join("、");
        return `${group.title}：${keywords}`;
      })
      .join("\n  ");

    return `- ${theme.key}：${theme.categoryTitle} > ${theme.title}。${theme.description}\n  标准关键词池：${groups}`;
  }).join("\n");
}

function normalizeKeyword(keyword: RawKeyword): TopicKeyword {
  return typeof keyword === "string" ? { label: keyword } : keyword;
}

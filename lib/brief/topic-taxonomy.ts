import taxonomy from "../../config/topic-taxonomy.json" with { type: "json" };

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
  suggestedSources?: string[];
  categoryKey: string;
  categoryTitle: string;
};

export type TopicCategory = {
  key: string;
  title: string;
  description: string;
  themes: TopicTheme[];
};

type RawKeyword = string | TopicKeyword;
type RawKeywordGroup = {
  title: string;
  keywords: RawKeyword[];
};
type RawTheme = {
  key: string;
  title: string;
  description: string;
  searchTerms?: string[];
  keywordGroups?: RawKeywordGroup[];
  suggestedSources?: string[];
};
type RawCategory = {
  key: string;
  title: string;
  description: string;
  themes?: RawTheme[];
};

const rawCategories = (taxonomy as { categories: RawCategory[] }).categories;

export const TOPIC_CATEGORIES: TopicCategory[] = rawCategories.map((category) => ({
  key: category.key,
  title: category.title,
  description: category.description,
  themes: (category.themes ?? []).map((theme) => ({
    key: theme.key,
    title: theme.title,
    description: theme.description,
    searchTerms: theme.searchTerms ?? [],
    keywordGroups: (theme.keywordGroups ?? []).map((group) => ({
      title: group.title,
      keywords: group.keywords.map(normalizeKeyword),
    })),
    suggestedSources: theme.suggestedSources,
    categoryKey: category.key,
    categoryTitle: category.title,
  })),
}));

export const TOPIC_THEMES: TopicTheme[] = TOPIC_CATEGORIES.flatMap((category) => category.themes);

const keywordIndex = new Map<string, string>();
const keywordAliases = new Map<string, string[]>();

for (const theme of TOPIC_THEMES) {
  for (const group of theme.keywordGroups) {
    for (const keyword of group.keywords) {
      const values = [keyword.label, ...(keyword.aliases ?? [])];
      keywordAliases.set(keyword.label, values);

      for (const value of values) {
        keywordIndex.set(normalizeKeywordToken(value), keyword.label);
      }
    }
  }
}

export function getTopicThemeByKey(key: string) {
  return TOPIC_THEMES.find((theme) => theme.key === key);
}

export function getTopicCategoryByKey(key: string) {
  return TOPIC_CATEGORIES.find((category) => category.key === key);
}

export function getCanonicalKeyword(value: string) {
  return keywordIndex.get(normalizeKeywordToken(value)) ?? value.trim();
}

export function getKeywordAliases(label: string) {
  return keywordAliases.get(label) ?? [label];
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

function normalizeKeyword(keyword: RawKeyword): TopicKeyword {
  return typeof keyword === "string" ? { label: keyword } : keyword;
}

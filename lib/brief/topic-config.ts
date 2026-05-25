import {
  TOPIC_CATEGORIES,
  TOPIC_THEMES,
  type TopicCategory,
  type TopicKeyword,
  type TopicKeywordGroup,
  type TopicTheme,
} from "./topic-taxonomy.ts";

export const MAX_SELECTED_TOPICS = 5;

export type KeywordGroup = TopicKeywordGroup;

export type BriefTopic = TopicTheme;

export type BriefTopicCategory = TopicCategory;

export type { TopicKeyword };

export const BRIEF_TOPIC_CATEGORIES = TOPIC_CATEGORIES;

export const BRIEF_TOPICS: BriefTopic[] = TOPIC_THEMES;

export const DEFAULT_TOPIC_KEYS = ["ai", "global_news", "football"];

export function getTopicByKey(key: string) {
  return BRIEF_TOPICS.find((topic) => topic.key === key);
}

export function getDefaultTopics() {
  return DEFAULT_TOPIC_KEYS.map((key) => getTopicByKey(key)).filter((topic): topic is BriefTopic => Boolean(topic));
}

export function encodeTopicPreset(topicKeys: string[]) {
  const normalizedKeys = normalizeTopicKeys(topicKeys);
  return `topics:${normalizedKeys.join(",")}`;
}

export function decodeTopicPreset(topicPreset: string | undefined) {
  if (!topicPreset || topicPreset === "balanced") {
    return DEFAULT_TOPIC_KEYS;
  }

  if (!topicPreset.startsWith("topics:")) {
    return DEFAULT_TOPIC_KEYS;
  }

  return normalizeTopicKeys(topicPreset.slice("topics:".length).split(","));
}

export function normalizeTopicKeys(topicKeys: string[]) {
  const allowedKeys = new Set(BRIEF_TOPICS.map((topic) => topic.key));
  const uniqueKeys = topicKeys.map((key) => key.trim()).filter((key) => allowedKeys.has(key));
  const deduped = Array.from(new Set(uniqueKeys)).slice(0, MAX_SELECTED_TOPICS);
  return deduped.length > 0 ? deduped : DEFAULT_TOPIC_KEYS;
}

export function getTopicsFromPreset(topicPreset: string | undefined) {
  return decodeTopicPreset(topicPreset)
    .map((key) => getTopicByKey(key))
    .filter((topic): topic is BriefTopic => Boolean(topic));
}

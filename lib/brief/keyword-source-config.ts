import type { TopicKeyword } from "./topic-taxonomy.ts";

export function getTopicKeywordLabel(keyword: string | TopicKeyword) {
  return typeof keyword === "string" ? keyword : keyword.label;
}

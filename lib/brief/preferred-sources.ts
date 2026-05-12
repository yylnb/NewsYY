import { BRIEF_TOPICS } from "./topic-config.ts";

export type PreferredSourcesByTopic = Record<string, string[]>;

const SOURCE_LIMIT_PER_TOPIC = 12;
const SOURCE_TOTAL_LIMIT = 120;
const TOPIC_KEY_SET = new Set(BRIEF_TOPICS.map((topic) => topic.key));

export function parsePreferredSourcesByTopic(value: string | undefined | null): PreferredSourcesByTopic {
  if (!value?.trim()) {
    return {};
  }

  const trimmed = value.trim();

  try {
    const parsed = JSON.parse(trimmed) as unknown;

    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return {};
    }

    const result: PreferredSourcesByTopic = {};
    let total = 0;

    for (const [topicKey, rawSources] of Object.entries(parsed)) {
      if (!TOPIC_KEY_SET.has(topicKey) || total >= SOURCE_TOTAL_LIMIT) {
        continue;
      }

      const sources = normalizeSourceList(rawSources).slice(0, SOURCE_LIMIT_PER_TOPIC);

      if (sources.length > 0) {
        result[topicKey] = sources.slice(0, SOURCE_TOTAL_LIMIT - total);
        total += result[topicKey].length;
      }
    }

    return result;
  } catch {
    return {};
  }
}

export function serializePreferredSourcesByTopic(sourcesByTopic: PreferredSourcesByTopic) {
  const normalized: PreferredSourcesByTopic = {};
  let total = 0;

  for (const topic of BRIEF_TOPICS) {
    if (total >= SOURCE_TOTAL_LIMIT) {
      break;
    }

    const sources = normalizeSourceList(sourcesByTopic[topic.key]).slice(0, SOURCE_LIMIT_PER_TOPIC);

    if (sources.length > 0) {
      normalized[topic.key] = sources.slice(0, SOURCE_TOTAL_LIMIT - total);
      total += normalized[topic.key].length;
    }
  }

  return Object.keys(normalized).length > 0 ? JSON.stringify(normalized) : "";
}

export function getPreferredSourcesForTopic(value: string | undefined | null, topicKey: string) {
  return parsePreferredSourcesByTopic(value)[topicKey] ?? [];
}

export function formatPreferredSourcesForDisplay(value: string | undefined | null, topicKey: string) {
  return getPreferredSourcesForTopic(value, topicKey).join("\n");
}

export function updatePreferredSourcesForTopic(
  value: string | undefined | null,
  topicKey: string,
  rawSources: string,
) {
  const sourcesByTopic = parsePreferredSourcesByTopic(value);
  const sources = normalizeSourceList(rawSources);

  if (sources.length > 0) {
    sourcesByTopic[topicKey] = sources;
  } else {
    delete sourcesByTopic[topicKey];
  }

  return serializePreferredSourcesByTopic(sourcesByTopic);
}

export function summarizePreferredSources(value: string | undefined | null) {
  const sourcesByTopic = parsePreferredSourcesByTopic(value);
  const parts = BRIEF_TOPICS
    .map((topic) => {
      const sources = sourcesByTopic[topic.key] ?? [];
      return sources.length > 0 ? `${topic.title}: ${sources.join(", ")}` : "";
    })
    .filter(Boolean);

  return parts.join("; ");
}

export function normalizePreferredSourcesValue(value: unknown) {
  if (typeof value !== "string") {
    return "";
  }

  const fromJson = serializePreferredSourcesByTopic(parsePreferredSourcesByTopic(value));

  if (fromJson) {
    return fromJson;
  }

  return "";
}

export function getSourceDomainForSearch(source: string) {
  const normalized = normalizeSourceValue(source);

  if (!normalized) {
    return "";
  }

  try {
    const withProtocol = /^[a-z]+:\/\//i.test(normalized) ? normalized : `https://${normalized}`;
    const url = new URL(withProtocol);
    return url.hostname.replace(/^www\./, "");
  } catch {
    return normalized.replace(/^www\./, "").replace(/\/.*$/, "");
  }
}

function normalizeSourceList(value: unknown) {
  const rawItems = Array.isArray(value)
    ? value
    : typeof value === "string"
      ? value.split(/[,，\n]/)
      : [];

  return Array.from(
    new Set(
      rawItems
        .filter((item): item is string => typeof item === "string")
        .map(normalizeSourceValue)
        .filter(Boolean),
    ),
  ).slice(0, SOURCE_LIMIT_PER_TOPIC);
}

function normalizeSourceValue(value: string) {
  const trimmed = value.trim().replace(/\/$/, "");

  if (!trimmed || trimmed.length > 240) {
    return "";
  }

  try {
    const withProtocol = /^[a-z]+:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    const url = new URL(withProtocol);
    const hostname = url.hostname.replace(/^www\./, "");

    if (!isValidDomain(hostname)) {
      return "";
    }

    if (url.pathname && url.pathname !== "/") {
      return `${hostname}${url.pathname.replace(/\/$/, "")}`;
    }

    return hostname;
  } catch {
    const normalized = trimmed
      .replace(/^https?:\/\//i, "")
      .replace(/^www\./i, "")
      .replace(/\s+/g, "");
    const domain = normalized.replace(/\/.*$/, "");

    return isValidDomain(domain) ? normalized : "";
  }
}

function isValidDomain(value: string) {
  return /^[a-z0-9.-]+\.[a-z]{2,}$/i.test(value);
}

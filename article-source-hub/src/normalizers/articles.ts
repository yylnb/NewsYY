import { createHash } from "node:crypto";
import type { NormalizedArticle, RawArticleCandidate } from "../types.ts";

const TRACKING_PARAMS = new Set([
  "utm_source",
  "utm_medium",
  "utm_campaign",
  "utm_term",
  "utm_content",
  "from",
  "scene",
  "clicktime",
  "enterid",
]);

export function normalizeArticle(candidate: RawArticleCandidate): NormalizedArticle | null {
  const title = normalizeText(candidate.title);
  const url = normalizeUrl(candidate.url);

  if (!title || !url) {
    return null;
  }

  const canonicalUrl = normalizeCanonicalUrl(url);

  const summary = normalizeText(candidate.rawSummary);
  const contentText = normalizeText(candidate.rawContent);
  const assessmentText = contentText || summary;

  return {
    sourceId: candidate.sourceId,
    sourceType: candidate.sourceType,
    sourceName: normalizeText(candidate.sourceName) || candidate.sourceName,
    title,
    url,
    canonicalUrl,
    dedupeKey: createDedupeKey(canonicalUrl ?? url, title, candidate.publishedAt),
    publishedAt: parsePublishedAt(candidate.publishedAt),
    author: normalizeText(candidate.author),
    summary,
    contentText,
    rawPayload: candidate.rawPayload,
    assessmentStatus: assessmentText ? "pending" : "missing_content",
  };
}

export function getSourceDomain(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./i, "");
  } catch {
    return undefined;
  }
}

function createDedupeKey(url: string, title: string, publishedAt: string | undefined) {
  const base = url || `${title}|${publishedAt ?? ""}`;
  return createHash("sha256").update(base).digest("hex");
}

function normalizeUrl(value: string) {
  const trimmed = value.trim();

  if (!trimmed) {
    return "";
  }

  try {
    return new URL(trimmed).toString();
  } catch {
    return trimmed;
  }
}

function normalizeCanonicalUrl(value: string) {
  try {
    const url = new URL(value);
    for (const key of [...url.searchParams.keys()]) {
      if (TRACKING_PARAMS.has(key.toLowerCase())) {
        url.searchParams.delete(key);
      }
    }
    url.hash = "";
    return url.toString();
  } catch {
    return value;
  }
}

function normalizeText(value: string | undefined) {
  return value?.replace(/\s+/g, " ").trim() || undefined;
}

function parsePublishedAt(value: string | undefined) {
  if (!value) {
    return undefined;
  }

  const numeric = Number(value);
  if (Number.isFinite(numeric) && numeric > 0) {
    return new Date(numeric < 10_000_000_000 ? numeric * 1000 : numeric);
  }

  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? undefined : parsed;
}


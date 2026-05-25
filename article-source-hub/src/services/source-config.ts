import { Prisma } from "@prisma/client";
import { getPrismaClient } from "../db/prisma.ts";

type SourceConfigPayload = {
  wechatSources?: unknown;
  websiteSources?: unknown;
  mappings?: unknown;
};

type WechatSourceInput = {
  accountName: string;
  fakeid?: string;
  enabled: boolean;
  priority: number;
  maxPagesPerRun: number;
};

type WebsiteSourceInput = {
  name: string;
  feedUrl: string;
  enabled: boolean;
  priority: number;
};

export async function syncSourceConfig(input: unknown) {
  const prisma = getPrismaClient();
  const { wechatSources, websiteSources } = normalizePayload(input);
  let wechatSourcesUpserted = 0;
  let websiteSourcesUpserted = 0;

  for (const source of wechatSources) {
    const existing = await prisma.source.findUnique({
      where: {
        type_name: {
          type: "wechat",
          name: source.accountName,
        },
      },
      select: {
        configJson: true,
      },
    });
    const configJson = buildWechatConfig(source, existing?.configJson);

    await prisma.source.upsert({
      where: {
        type_name: {
          type: "wechat",
          name: source.accountName,
        },
      },
      create: {
        name: source.accountName,
        type: "wechat",
        enabled: source.enabled,
        priority: source.priority,
        configJson,
      },
      update: {
        enabled: source.enabled,
        priority: source.priority,
        configJson,
      },
    });
    wechatSourcesUpserted += 1;
  }

  for (const source of websiteSources) {
    await prisma.source.upsert({
      where: {
        type_name: {
          type: "rss",
          name: source.name,
        },
      },
      create: {
        name: source.name,
        type: "rss",
        enabled: source.enabled,
        priority: source.priority,
        homepageUrl: source.feedUrl,
        configJson: buildWebsiteConfig(source),
      },
      update: {
        enabled: source.enabled,
        priority: source.priority,
        homepageUrl: source.feedUrl,
        configJson: buildWebsiteConfig(source),
      },
    });
    websiteSourcesUpserted += 1;
  }

  return {
    wechatSourcesUpserted,
    websiteSourcesUpserted,
  };
}

function normalizePayload(input: unknown) {
  const payload = input as SourceConfigPayload;

  return {
    wechatSources: normalizeWechatSources(payload?.wechatSources, payload?.mappings),
    websiteSources: normalizeWebsiteSources(payload?.websiteSources, payload?.mappings),
  };
}

function normalizeWechatSources(value: unknown, legacyMappings: unknown) {
  const rawSources = Array.isArray(value) ? value : extractLegacyArray(legacyMappings, "wechatAccounts");

  return rawSources
    .map(normalizeWechatSource)
    .filter((source): source is WechatSourceInput => Boolean(source))
    .slice(0, 120);
}

function normalizeWebsiteSources(value: unknown, legacyMappings: unknown) {
  const rawSources = Array.isArray(value) ? value : extractLegacyArray(legacyMappings, "directedSites");

  return rawSources
    .map(normalizeWebsiteSource)
    .filter((source): source is WebsiteSourceInput => Boolean(source))
    .slice(0, 120);
}

function normalizeWechatSource(value: unknown): WechatSourceInput | null {
  if (typeof value === "string") {
    const accountName = value.trim();
    return accountName ? { accountName, enabled: true, priority: 85, maxPagesPerRun: 1 } : null;
  }

  if (!isRecord(value)) {
    return null;
  }

  const accountName = readString(value.accountName).slice(0, 120);
  if (!accountName) {
    return null;
  }

  return {
    accountName,
    fakeid: readString(value.fakeid).slice(0, 120) || undefined,
    enabled: value.enabled !== false,
    priority: clampInt(value.priority, 0, 100, 85),
    maxPagesPerRun: clampInt(value.maxPagesPerRun, 1, 5, 1),
  };
}

function normalizeWebsiteSource(value: unknown): WebsiteSourceInput | null {
  if (typeof value === "string") {
    const feedUrl = normalizeFeedUrl(value);
    return feedUrl ? { name: feedUrl, feedUrl, enabled: true, priority: 70 } : null;
  }

  if (!isRecord(value)) {
    return null;
  }

  const feedUrl = normalizeFeedUrl(readString(value.feedUrl));
  if (!feedUrl) {
    return null;
  }

  return {
    name: readString(value.name).slice(0, 120) || feedUrl,
    feedUrl,
    enabled: value.enabled !== false,
    priority: clampInt(value.priority, 0, 100, 70),
  };
}

function extractLegacyArray(mappings: unknown, key: "wechatAccounts" | "directedSites") {
  if (!Array.isArray(mappings)) {
    return [];
  }

  return mappings.flatMap((mapping) => (isRecord(mapping) ? readStringArray(mapping[key], 20) : []));
}

function buildWechatConfig(source: WechatSourceInput, existingConfig?: unknown): Prisma.InputJsonValue {
  const existingFakeid = isRecord(existingConfig) ? readString(existingConfig.fakeid) : "";
  const fakeid = source.fakeid || existingFakeid;

  return {
    accountName: source.accountName,
    ...(fakeid ? { fakeid } : {}),
    fetchBody: true,
    maxPagesPerRun: source.maxPagesPerRun,
  };
}

function buildWebsiteConfig(source: WebsiteSourceInput): Prisma.InputJsonValue {
  return {
    feedUrl: source.feedUrl,
  };
}

function normalizeFeedUrl(value: string) {
  const trimmed = value.trim();
  if (!trimmed || /\s/.test(trimmed)) {
    return "";
  }

  return /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
}

function readString(value: unknown) {
  return typeof value === "string" ? value.trim() : "";
}

function readStringArray(value: unknown, maxItems: number) {
  if (Array.isArray(value)) {
    return value
      .map((item) => (typeof item === "string" ? item.trim() : ""))
      .filter(Boolean)
      .slice(0, maxItems);
  }

  if (typeof value === "string") {
    return value.split(/[,，\n]/).map((item) => item.trim()).filter(Boolean).slice(0, maxItems);
  }

  return [];
}

function clampInt(value: unknown, min: number, max: number, fallback: number) {
  const parsed = Number(value);
  return Number.isInteger(parsed) ? Math.max(min, Math.min(max, parsed)) : fallback;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

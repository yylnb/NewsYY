import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";

export type AdminWechatSourceConfig = {
  id: string;
  accountName: string;
  fakeid?: string;
  enabled: boolean;
  priority: number;
  maxPagesPerRun: number;
};

export type AdminWebsiteSourceConfig = {
  id: string;
  name: string;
  feedUrl: string;
  enabled: boolean;
  priority: number;
};

export type AdminSourceConfig = {
  wechatSources: AdminWechatSourceConfig[];
  websiteSources: AdminWebsiteSourceConfig[];
  updatedAt?: string;
};

export type ArticleHubSyncResult = {
  ok: boolean;
  skipped?: boolean;
  status?: number;
  message?: string;
  wechatSourcesUpserted?: number;
  websiteSourcesUpserted?: number;
};

const CONFIG_PATH = path.join(process.cwd(), "config", "source-config.json");

const DEFAULT_SOURCE_CONFIG: AdminSourceConfig = {
  wechatSources: [
    { id: "machine-heart", accountName: "机器之心", enabled: true, priority: 90, maxPagesPerRun: 1 },
    { id: "qbitai", accountName: "量子位", enabled: true, priority: 90, maxPagesPerRun: 1 },
    { id: "jazzyear", accountName: "甲子光年", enabled: true, priority: 85, maxPagesPerRun: 1 },
    { id: "yicai", accountName: "第一财经", enabled: true, priority: 85, maxPagesPerRun: 1 },
    { id: "caixin", accountName: "财新", enabled: true, priority: 85, maxPagesPerRun: 1 },
    { id: "stcn", accountName: "证券时报", enabled: true, priority: 80, maxPagesPerRun: 1 },
    { id: "dongqiudi", accountName: "懂球帝", enabled: true, priority: 80, maxPagesPerRun: 1 },
    { id: "football-news", accountName: "足球报", enabled: true, priority: 80, maxPagesPerRun: 1 },
    { id: "cctv-news", accountName: "央视新闻", enabled: true, priority: 85, maxPagesPerRun: 1 },
    { id: "xinhua", accountName: "新华社", enabled: true, priority: 85, maxPagesPerRun: 1 },
    { id: "global-times", accountName: "环球时报", enabled: true, priority: 75, maxPagesPerRun: 1 },
  ],
  websiteSources: [
    { id: "openai-news", name: "OpenAI News", feedUrl: "https://openai.com/news/rss.xml", enabled: true, priority: 100 },
  ],
};

export async function getAdminSourceConfig(): Promise<AdminSourceConfig> {
  try {
    const raw = await readFile(CONFIG_PATH, "utf8");
    return normalizeConfig(JSON.parse(raw));
  } catch {
    return DEFAULT_SOURCE_CONFIG;
  }
}

export async function saveAdminSourceConfig(input: unknown) {
  const config = {
    ...normalizeConfig(input),
    updatedAt: new Date().toISOString(),
  };

  await writeFile(CONFIG_PATH, `${JSON.stringify(config, null, 2)}\n`, "utf8");
  return config;
}

export async function syncSourceConfigToArticleHub(config: AdminSourceConfig): Promise<ArticleHubSyncResult> {
  const baseUrl = process.env.ARTICLE_SOURCE_HUB_BASE_URL?.trim();

  if (!baseUrl) {
    return {
      ok: false,
      skipped: true,
      message: "ARTICLE_SOURCE_HUB_BASE_URL is not configured; saved local source pools only.",
    };
  }

  const apiKey = process.env.ARTICLE_SOURCE_HUB_API_KEY?.trim() || process.env.ARTICLE_HUB_API_KEY?.trim();
  const url = new URL("/api/source-config", baseUrl.replace(/\/$/, ""));
  const response = await fetch(url, {
    method: "POST",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      ...(apiKey ? { "X-Article-Hub-Key": apiKey } : {}),
    },
    body: JSON.stringify(config),
  });
  const payload = (await response.json().catch(() => null)) as Partial<ArticleHubSyncResult> | null;

  if (!response.ok || payload?.ok === false) {
    return {
      ok: false,
      status: response.status,
      message: payload?.message || `Article Source Hub sync failed: HTTP ${response.status}`,
    };
  }

  return {
    ok: true,
    wechatSourcesUpserted: payload?.wechatSourcesUpserted ?? 0,
    websiteSourcesUpserted: payload?.websiteSourcesUpserted ?? 0,
  };
}

export function getConfiguredSourceTargetsForKeyword(_keyword: string) {
  return [];
}

function normalizeConfig(value: unknown): AdminSourceConfig {
  if (!isRecord(value)) {
    return DEFAULT_SOURCE_CONFIG;
  }

  const fromMappings = normalizeLegacyMappings(value);
  const wechatSources = Array.isArray(value.wechatSources)
    ? value.wechatSources.map(normalizeWechatSource).filter((item): item is AdminWechatSourceConfig => Boolean(item))
    : fromMappings.wechatSources;
  const websiteSources = Array.isArray(value.websiteSources)
    ? value.websiteSources.map(normalizeWebsiteSource).filter((item): item is AdminWebsiteSourceConfig => Boolean(item))
    : fromMappings.websiteSources;

  return {
    wechatSources: wechatSources.length ? wechatSources.slice(0, 120) : DEFAULT_SOURCE_CONFIG.wechatSources,
    websiteSources: websiteSources.length ? websiteSources.slice(0, 120) : DEFAULT_SOURCE_CONFIG.websiteSources,
    ...(typeof value.updatedAt === "string" ? { updatedAt: value.updatedAt } : {}),
  };
}

function normalizeLegacyMappings(value: Record<string, unknown>) {
  const wechatSources: AdminWechatSourceConfig[] = [];
  const websiteSources: AdminWebsiteSourceConfig[] = [];

  if (!Array.isArray(value.mappings)) {
    return { wechatSources, websiteSources };
  }

  for (const mapping of value.mappings) {
    if (!isRecord(mapping)) {
      continue;
    }

    for (const accountName of readStringArray(mapping.wechatAccounts, 20)) {
      wechatSources.push({
        id: createId(accountName),
        accountName,
        enabled: true,
        priority: 85,
        maxPagesPerRun: 1,
      });
    }

    for (const site of readStringArray(mapping.directedSites, 20)) {
      const normalized = normalizeFeedUrl(site);
      if (!normalized) {
        continue;
      }
      websiteSources.push({
        id: createId(normalized),
        name: site.replace(/^https?:\/\//, "").replace(/\/$/, ""),
        feedUrl: normalized,
        enabled: true,
        priority: 70,
      });
    }
  }

  return {
    wechatSources: dedupeBy(wechatSources, (item) => item.accountName),
    websiteSources: dedupeBy(websiteSources, (item) => item.feedUrl),
  };
}

function normalizeWechatSource(value: unknown): AdminWechatSourceConfig | null {
  if (!isRecord(value)) {
    return null;
  }

  const accountName = readString(value.accountName).slice(0, 120);
  if (!accountName) {
    return null;
  }

  return {
    id: normalizeId(readString(value.id), accountName),
    accountName,
    fakeid: readString(value.fakeid).slice(0, 120) || undefined,
    enabled: value.enabled !== false,
    priority: clampInt(value.priority, 0, 100, 85),
    maxPagesPerRun: clampInt(value.maxPagesPerRun, 1, 5, 1),
  };
}

function normalizeWebsiteSource(value: unknown): AdminWebsiteSourceConfig | null {
  if (!isRecord(value)) {
    return null;
  }

  const feedUrl = normalizeFeedUrl(readString(value.feedUrl));
  if (!feedUrl) {
    return null;
  }

  return {
    id: normalizeId(readString(value.id), feedUrl),
    name: readString(value.name).slice(0, 120) || feedUrl,
    feedUrl,
    enabled: value.enabled !== false,
    priority: clampInt(value.priority, 0, 100, 70),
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
    return value.map(readString).filter(Boolean).slice(0, maxItems);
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

function normalizeId(id: string, fallback: string) {
  return (id || createId(fallback)).replace(/[^a-zA-Z0-9_-]/g, "-").slice(0, 80) || createId(fallback);
}

function createId(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "").slice(0, 80) || "source";
}

function dedupeBy<T>(items: T[], getKey: (item: T) => string) {
  const seen = new Set<string>();
  const result: T[] = [];

  for (const item of items) {
    const key = getKey(item).toLowerCase();
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    result.push(item);
  }

  return result;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

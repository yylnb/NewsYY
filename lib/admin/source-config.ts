import { mkdir, readFile, writeFile } from "node:fs/promises";
import { readFileSync } from "node:fs";
import path from "node:path";

export type AdminSourceConfigMapping = {
  id: string;
  keyword: string;
  wechatAccounts: string[];
  directedSites: string[];
};

export type AdminSourceConfig = {
  mappings: AdminSourceConfigMapping[];
  updatedAt?: string;
};

export type ArticleHubSyncResult = {
  ok: boolean;
  skipped?: boolean;
  status?: number;
  message?: string;
  wechatSourcesUpserted?: number;
  tagsUpserted?: number;
};

const CONFIG_PATH = path.join(process.cwd(), "config", "source-config.json");
const DEFAULT_SOURCE_CONFIG: AdminSourceConfig = {
  mappings: [
    {
      id: "ai-tech",
      keyword: "AI, 科技, OpenAI, 大模型, 人工智能",
      wechatAccounts: ["机器之心", "量子位", "甲子光年"],
      directedSites: ["openai.com/news", "deepmind.google", "theverge.com", "techcrunch.com"],
    },
    {
      id: "finance-semiconductor",
      keyword: "财经, 半导体, 芯片, 市场, 宏观经济",
      wechatAccounts: ["第一财经", "财新", "证券时报"],
      directedSites: ["ft.com", "reuters.com/markets", "bloomberg.com", "semianalysis.com"],
    },
    {
      id: "football",
      keyword: "足球, 巴萨, 欧冠, 五大联赛, 转会",
      wechatAccounts: ["懂球帝", "足球报"],
      directedSites: ["uefa.com", "fifa.com", "the-afc.com", "espn.com/soccer"],
    },
    {
      id: "world-news",
      keyword: "全球, 国际新闻, 政策, 公共事务, 全球要闻",
      wechatAccounts: ["央视新闻", "新华社", "环球时报"],
      directedSites: ["news.cn", "cctv.com", "reuters.com/world", "bbc.com/news/world"],
    },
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

  await mkdir(path.dirname(CONFIG_PATH), { recursive: true });
  await writeFile(CONFIG_PATH, `${JSON.stringify(config, null, 2)}\n`, "utf8");

  return config;
}

export function getConfiguredSourceTargetsForKeyword(keyword: string) {
  const config = readConfigSyncFallback();
  const normalizedKeyword = normalizeKeyword(keyword);

  return config.mappings
    .filter((mapping) => getMappingKeywords(mapping).some((item) => normalizeKeyword(item) === normalizedKeyword))
    .flatMap((mapping) =>
      mapping.directedSites.map((site) => ({
        value: site,
        sourceName: site,
      })),
    );
}

export async function syncSourceConfigToArticleHub(config: AdminSourceConfig): Promise<ArticleHubSyncResult> {
  const baseUrl = process.env.ARTICLE_SOURCE_HUB_BASE_URL?.trim();

  if (!baseUrl) {
    return {
      ok: false,
      skipped: true,
      message: "未配置 ARTICLE_SOURCE_HUB_BASE_URL，已保存本地配置但未同步到 Article Source Hub。",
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
      message: payload?.message || `Article Source Hub 同步失败：HTTP ${response.status}`,
    };
  }

  return {
    ok: true,
    wechatSourcesUpserted: payload?.wechatSourcesUpserted ?? 0,
    tagsUpserted: payload?.tagsUpserted ?? 0,
  };
}

function normalizeConfig(value: unknown): AdminSourceConfig {
  if (!isRecord(value) || !Array.isArray(value.mappings)) {
    return DEFAULT_SOURCE_CONFIG;
  }

  const mappings = value.mappings
    .map((item, index) => normalizeMapping(item, index))
    .filter((item): item is AdminSourceConfigMapping => Boolean(item))
    .slice(0, 80);

  return {
    mappings: mappings.length ? mappings : DEFAULT_SOURCE_CONFIG.mappings,
    ...(typeof value.updatedAt === "string" ? { updatedAt: value.updatedAt } : {}),
  };
}

function normalizeMapping(value: unknown, index: number): AdminSourceConfigMapping | null {
  if (!isRecord(value)) {
    return null;
  }

  const keyword = readString(value.keyword).slice(0, 240);

  if (!keyword) {
    return null;
  }

  const id = readString(value.id) || `source-${index + 1}`;

  return {
    id: id.replace(/[^a-zA-Z0-9_-]/g, "-").slice(0, 80) || `source-${index + 1}`,
    keyword,
    wechatAccounts: readStringArray(value.wechatAccounts, 20),
    directedSites: readStringArray(value.directedSites, 20).map(normalizeSite).filter(Boolean),
  };
}

function readConfigSyncFallback() {
  try {
    const raw = readFileSync(CONFIG_PATH, "utf8");
    return normalizeConfig(JSON.parse(raw));
  } catch {
    return DEFAULT_SOURCE_CONFIG;
  }
}

function getMappingKeywords(mapping: AdminSourceConfigMapping) {
  return mapping.keyword.split(/[,，\n]/).map((item) => item.trim()).filter(Boolean);
}

function normalizeKeyword(value: string) {
  return value.toLowerCase().replace(/\s+/g, "");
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

function normalizeSite(value: string) {
  const trimmed = value.trim().replace(/^https?:\/\//, "").replace(/\/$/, "");
  return trimmed && !trimmed.includes(" ") ? trimmed : "";
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

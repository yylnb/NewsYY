import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";

export const SUPPORTED_CHAT_MODELS = [
  "deepseek-v4-flash",
  "deepseek-v4-pro",
  "mimo-v2.5",
  "mimo-v2.5-pro",
] as const;

export type ChatModelId = (typeof SUPPORTED_CHAT_MODELS)[number];
export type ModelProviderId = "deepseek" | "mimo";
export type ArticleAssessmentMode = "single" | "double";

export type ModelProviderConfig = {
  enabled: boolean;
};

export type ModelRuntimeConfig = {
  providers: Record<ModelProviderId, ModelProviderConfig>;
  articleAssessment: {
    mode: ArticleAssessmentMode;
    models: ChatModelId[];
  };
  sectionGeneration: {
    model: ChatModelId;
  };
  summaryGeneration: {
    model: ChatModelId;
  };
  updatedAt?: string | null;
};

export type ModelConfigSyncResult = {
  ok: boolean;
  skipped?: boolean;
  status?: number;
  message?: string;
};

const CONFIG_PATH = path.join(process.cwd(), "config", "model-config.json");
const DEFAULT_MODEL_CONFIG: ModelRuntimeConfig = {
  providers: {
    deepseek: { enabled: true },
    mimo: { enabled: false },
  },
  articleAssessment: {
    mode: "single",
    models: ["deepseek-v4-flash"],
  },
  sectionGeneration: {
    model: "deepseek-v4-pro",
  },
  summaryGeneration: {
    model: "deepseek-v4-pro",
  },
  updatedAt: null,
};

export async function getModelRuntimeConfig(): Promise<ModelRuntimeConfig> {
  try {
    const raw = await readFile(CONFIG_PATH, "utf8");
    return normalizeModelConfig(JSON.parse(raw), false);
  } catch {
    return getLegacyModelConfigFallback();
  }
}

export async function saveModelRuntimeConfig(input: unknown): Promise<ModelRuntimeConfig> {
  const config = {
    ...normalizeModelConfig(input, true),
    updatedAt: new Date().toISOString(),
  };

  await writeFile(CONFIG_PATH, `${JSON.stringify(config, null, 2)}\n`, "utf8");
  return config;
}

export async function syncModelConfigToArticleHub(config: ModelRuntimeConfig): Promise<ModelConfigSyncResult> {
  const baseUrl = process.env.ARTICLE_SOURCE_HUB_BASE_URL?.trim();

  if (!baseUrl) {
    return {
      ok: false,
      skipped: true,
      message: "ARTICLE_SOURCE_HUB_BASE_URL is not configured; saved main model config only.",
    };
  }

  const apiKey = process.env.ARTICLE_SOURCE_HUB_API_KEY?.trim() || process.env.ARTICLE_HUB_API_KEY?.trim();
  const url = new URL("/api/model-config", baseUrl.replace(/\/$/, ""));
  const response = await fetch(url, {
    method: "POST",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      ...(apiKey ? { "X-Article-Hub-Key": apiKey } : {}),
    },
    body: JSON.stringify(config),
  });
  const payload = (await response.json().catch(() => null)) as Partial<ModelConfigSyncResult> | null;

  if (!response.ok || payload?.ok === false) {
    return {
      ok: false,
      status: response.status,
      message: payload?.message || `Article Source Hub model config sync failed: HTTP ${response.status}`,
    };
  }

  return { ok: true };
}

export function getModelProvider(model: string): ModelProviderId | null {
  if (model.startsWith("deepseek-")) {
    return "deepseek";
  }

  if (model.startsWith("mimo-")) {
    return "mimo";
  }

  return null;
}

export function isSupportedChatModel(value: unknown): value is ChatModelId {
  return typeof value === "string" && SUPPORTED_CHAT_MODELS.includes(value as ChatModelId);
}

export function isModelProviderEnabled(config: ModelRuntimeConfig, model: ChatModelId) {
  const provider = getModelProvider(model);
  return Boolean(provider && config.providers[provider]?.enabled);
}

export function assertModelReady(config: ModelRuntimeConfig, model: ChatModelId) {
  const provider = getModelProvider(model);

  if (!provider) {
    throw new Error(`不支持的模型：${model}`);
  }

  if (!config.providers[provider]?.enabled) {
    throw new Error(`${formatProviderName(provider)} 未在模型配置中启用，不能使用 ${model}`);
  }

  if (provider === "deepseek" && !process.env.DEEPSEEK_API_KEY?.trim()) {
    throw new Error("缺少 DEEPSEEK_API_KEY");
  }

  if (provider === "mimo") {
    if (!process.env.MIMO_API_KEY?.trim()) {
      throw new Error("缺少 MIMO_API_KEY");
    }

    if (!process.env.MIMO_CHAT_COMPLETIONS_URL?.trim()) {
      throw new Error("缺少 MIMO_CHAT_COMPLETIONS_URL");
    }
  }
}

export function getModelConfigHealthStatus() {
  return getModelRuntimeConfig()
    .then((config) => {
      const configuredModels = [
        ...config.articleAssessment.models,
        config.sectionGeneration.model,
        config.summaryGeneration.model,
      ];
      const invalidModel = configuredModels.find((model) => {
        try {
          assertModelReady(config, model);
          return false;
        } catch {
          return true;
        }
      });

      return invalidModel ? "needs_attention" : "configured";
    })
    .catch(() => "missing");
}

export function normalizeModelConfig(input: unknown, strict: boolean): ModelRuntimeConfig {
  if (!isRecord(input)) {
    if (strict) {
      throw new Error("模型配置格式不合法。");
    }
    return getLegacyModelConfigFallback();
  }

  const providers = normalizeProviders(input.providers);
  const articleAssessment = normalizeArticleAssessment(input.articleAssessment, strict);
  const sectionGeneration = {
    model: normalizeModel(readRecord(input.sectionGeneration)?.model, getLegacySectionModel(), strict),
  };
  const summaryGeneration = {
    model: normalizeModel(readRecord(input.summaryGeneration)?.model, getLegacySummaryModel(), strict),
  };
  const config: ModelRuntimeConfig = {
    providers,
    articleAssessment,
    sectionGeneration,
    summaryGeneration,
    updatedAt: typeof input.updatedAt === "string" ? input.updatedAt : null,
  };

  if (strict) {
    validateEnabledModel(config, sectionGeneration.model, "主题整合模型");
    validateEnabledModel(config, summaryGeneration.model, "最终整合模型");
    for (const model of articleAssessment.models) {
      validateEnabledModel(config, model, "评分模型");
    }
  }

  return config;
}

function getLegacyModelConfigFallback(): ModelRuntimeConfig {
  return {
    ...DEFAULT_MODEL_CONFIG,
    articleAssessment: {
      mode: "single",
      models: [normalizeModel(process.env.ARTICLE_ASSESSMENT_MODEL, "deepseek-v4-flash", false)],
    },
    sectionGeneration: {
      model: getLegacySectionModel(),
    },
    summaryGeneration: {
      model: getLegacySummaryModel(),
    },
  };
}

function normalizeProviders(input: unknown): ModelRuntimeConfig["providers"] {
  const value = readRecord(input);
  const deepseek = readRecord(value?.deepseek);
  const mimo = readRecord(value?.mimo);

  return {
    deepseek: { enabled: deepseek?.enabled !== false },
    mimo: { enabled: mimo?.enabled === true },
  };
}

function normalizeArticleAssessment(input: unknown, strict: boolean): ModelRuntimeConfig["articleAssessment"] {
  const value = readRecord(input);
  const mode = value?.mode === "double" ? "double" : "single";
  const rawModels = Array.isArray(value?.models) ? value.models : [];
  const models = rawModels
    .map((item) => normalizeModel(item, "", strict))
    .filter((item): item is ChatModelId => Boolean(item));
  const requiredCount = mode === "double" ? 2 : 1;
  const normalizedModels = models.length ? models.slice(0, requiredCount) : [normalizeModel(process.env.ARTICLE_ASSESSMENT_MODEL, "deepseek-v4-flash", false)];
  const deduped = Array.from(new Set(normalizedModels));

  if (strict && mode === "double" && deduped.length !== 2) {
    throw new Error("双评模式必须选择两个不同模型。");
  }

  if (strict && mode === "single" && deduped.length !== 1) {
    throw new Error("单评模式必须选择一个模型。");
  }

  return {
    mode,
    models: mode === "double" ? deduped.slice(0, 2) : deduped.slice(0, 1),
  };
}

function normalizeModel(value: unknown, fallback: ChatModelId | "", strict: boolean): ChatModelId {
  if (isSupportedChatModel(value)) {
    return value;
  }

  if (strict) {
    throw new Error(`不支持的模型：${String(value || "空")}`);
  }

  return fallback || "deepseek-v4-flash";
}

function getLegacySectionModel() {
  return normalizeModel(
    process.env.DEEPSEEK_SECTION_MODEL?.trim() || process.env.DEEPSEEK_MODEL?.trim(),
    DEFAULT_MODEL_CONFIG.sectionGeneration.model,
    false,
  );
}

function getLegacySummaryModel() {
  return normalizeModel(
    process.env.DEEPSEEK_SUMMARY_MODEL?.trim() || process.env.DEEPSEEK_MODEL?.trim(),
    DEFAULT_MODEL_CONFIG.summaryGeneration.model,
    false,
  );
}

function validateEnabledModel(config: ModelRuntimeConfig, model: ChatModelId, label: string) {
  if (!isModelProviderEnabled(config, model)) {
    const provider = getModelProvider(model);
    throw new Error(`${label} ${model} 所属的 ${provider ? formatProviderName(provider) : "供应商"} 未启用。`);
  }
}

function formatProviderName(provider: ModelProviderId) {
  return provider === "deepseek" ? "DeepSeek" : "MiMo";
}

function readRecord(value: unknown): Record<string, unknown> | null {
  return isRecord(value) ? value : null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

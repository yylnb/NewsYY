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

export type ModelRuntimeConfig = {
  providers: Record<ModelProviderId, { enabled: boolean }>;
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
    throw new Error(`Unsupported model: ${model}`);
  }

  if (!config.providers[provider]?.enabled) {
    throw new Error(`${formatProviderName(provider)} is disabled for model ${model}.`);
  }

  if (provider === "deepseek" && !process.env.DEEPSEEK_API_KEY?.trim()) {
    throw new Error("DEEPSEEK_API_KEY is required.");
  }

  if (provider === "mimo") {
    if (!process.env.MIMO_API_KEY?.trim()) {
      throw new Error("MIMO_API_KEY is required.");
    }

    if (!process.env.MIMO_CHAT_COMPLETIONS_URL?.trim()) {
      throw new Error("MIMO_CHAT_COMPLETIONS_URL is required.");
    }
  }
}

export function normalizeModelConfig(input: unknown, strict: boolean): ModelRuntimeConfig {
  if (!isRecord(input)) {
    if (strict) {
      throw new Error("Invalid model config.");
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
    for (const model of articleAssessment.models) {
      validateEnabledModel(config, model, "Article assessment model");
    }
    validateEnabledModel(config, sectionGeneration.model, "Section generation model");
    validateEnabledModel(config, summaryGeneration.model, "Summary generation model");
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
    throw new Error("Double assessment requires two different models.");
  }

  if (strict && mode === "single" && deduped.length !== 1) {
    throw new Error("Single assessment requires one model.");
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
    throw new Error(`Unsupported model: ${String(value || "empty")}`);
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
    throw new Error(`${label} ${model} uses disabled provider ${provider ? formatProviderName(provider) : "unknown"}.`);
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

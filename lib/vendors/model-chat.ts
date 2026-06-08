import type { ChatModelId, ModelProviderId } from "../config/model-config.ts";
import { getModelProvider } from "../config/model-config.ts";

export type ChatMessage = {
  role: "system" | "user" | "assistant";
  content: string;
};

export type ChatJsonRequestOptions = {
  model: ChatModelId;
  temperature?: number;
  maxTokens?: number;
};

type ChatCompletionResponse = {
  choices?: Array<{
    finish_reason?: string | null;
    message?: {
      content?: string | null;
    };
  }>;
  error?: {
    message?: string;
  };
  usage?: {
    completion_tokens?: number;
    prompt_tokens?: number;
    total_tokens?: number;
  };
};

export async function generateJsonWithModel(
  messages: ChatMessage[],
  options: ChatJsonRequestOptions,
): Promise<string> {
  const provider = getModelProvider(options.model);

  if (!provider) {
    throw new Error(`不支持的模型：${options.model}`);
  }

  const { apiKey, url } = getProviderCredentials(provider);
  const response = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: options.model,
      messages,
      temperature: options.temperature ?? 0.2,
      stream: false,
      max_tokens: getMaxTokens(options.maxTokens),
      response_format: {
        type: "json_object",
      },
    }),
  });
  const payload = (await response.json().catch(() => null)) as ChatCompletionResponse | null;

  if (!response.ok) {
    throw new Error(payload?.error?.message || `${formatProviderName(provider)} 请求失败：HTTP ${response.status}`);
  }

  const content = payload?.choices?.[0]?.message?.content;

  if (!content) {
    const finishReason = payload?.choices?.[0]?.finish_reason ?? "unknown";
    const choiceCount = payload?.choices?.length ?? 0;
    console.error("[model-chat] empty response content", {
      provider,
      model: options.model,
      finishReason,
      choiceCount,
      usage: payload?.usage,
    });
    throw new Error(`${formatProviderName(provider)} 未返回正文内容（finish_reason=${finishReason}, choices=${choiceCount}）`);
  }

  return content;
}

function getProviderCredentials(provider: ModelProviderId) {
  if (provider === "deepseek") {
    const apiKey = process.env.DEEPSEEK_API_KEY?.trim();
    if (!apiKey) {
      throw new Error("缺少 DEEPSEEK_API_KEY");
    }

    return {
      apiKey,
      url: process.env.DEEPSEEK_CHAT_COMPLETIONS_URL?.trim() || "https://api.deepseek.com/chat/completions",
    };
  }

  const apiKey = process.env.MIMO_API_KEY?.trim();
  const url = process.env.MIMO_CHAT_COMPLETIONS_URL?.trim();

  if (!apiKey) {
    throw new Error("缺少 MIMO_API_KEY");
  }

  if (!url) {
    throw new Error("缺少 MIMO_CHAT_COMPLETIONS_URL");
  }

  return { apiKey, url };
}

function getMaxTokens(input?: number) {
  if (typeof input === "number" && Number.isFinite(input) && input >= 1000) {
    return Math.floor(input);
  }

  const rawValue = process.env.MODEL_MAX_TOKENS?.trim() || process.env.DEEPSEEK_MAX_TOKENS?.trim();
  const parsed = rawValue ? Number(rawValue) : NaN;

  if (Number.isFinite(parsed) && parsed >= 1000) {
    return Math.floor(parsed);
  }

  return 8000;
}

function formatProviderName(provider: ModelProviderId) {
  return provider === "deepseek" ? "DeepSeek" : "MiMo";
}

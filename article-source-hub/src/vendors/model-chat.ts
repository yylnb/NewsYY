import type { ChatModelId, ModelProviderId } from "../config/model-config.ts";
import { getModelProvider } from "../config/model-config.ts";

export type ChatMessage = {
  role: "system" | "user" | "assistant";
  content: string;
};

type ChatCompletionResponse = {
  choices?: Array<{
    message?: {
      content?: string | null;
    };
  }>;
  error?: {
    message?: string;
  };
};

export async function generateJsonWithModel(input: {
  messages: ChatMessage[];
  model: ChatModelId;
  maxTokens?: number;
  temperature?: number;
}) {
  const provider = getModelProvider(input.model);

  if (!provider) {
    throw new Error(`Unsupported model: ${input.model}`);
  }

  const { apiKey, url } = getProviderCredentials(provider);
  const response = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: input.model,
      messages: input.messages,
      temperature: input.temperature ?? 0.1,
      stream: false,
      max_tokens: input.maxTokens ?? 1400,
      response_format: {
        type: "json_object",
      },
    }),
  });
  const payload = (await response.json().catch(() => null)) as ChatCompletionResponse | null;

  if (!response.ok) {
    throw new Error(payload?.error?.message || `${formatProviderName(provider)} assessment request failed: HTTP ${response.status}`);
  }

  const content = payload?.choices?.[0]?.message?.content?.trim();

  if (!content) {
    throw new Error(`${formatProviderName(provider)} assessment returned empty content.`);
  }

  return content;
}

function getProviderCredentials(provider: ModelProviderId) {
  if (provider === "deepseek") {
    const apiKey = process.env.DEEPSEEK_API_KEY?.trim();
    if (!apiKey) {
      throw new Error("DEEPSEEK_API_KEY is required.");
    }

    return {
      apiKey,
      url: process.env.DEEPSEEK_CHAT_COMPLETIONS_URL?.trim() || "https://api.deepseek.com/chat/completions",
    };
  }

  const apiKey = process.env.MIMO_API_KEY?.trim();
  const url = process.env.MIMO_CHAT_COMPLETIONS_URL?.trim();

  if (!apiKey) {
    throw new Error("MIMO_API_KEY is required.");
  }

  if (!url) {
    throw new Error("MIMO_CHAT_COMPLETIONS_URL is required.");
  }

  return { apiKey, url };
}

function formatProviderName(provider: ModelProviderId) {
  return provider === "deepseek" ? "DeepSeek" : "MiMo";
}

export type DeepSeekMessage = {
  role: "system" | "user" | "assistant";
  content: string;
};

export type DeepSeekRequestOptions = {
  model?: string;
  temperature?: number;
  maxTokens?: number;
};

type DeepSeekResponse = {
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

export async function generateWithDeepSeek(
  messages: DeepSeekMessage[],
  options: DeepSeekRequestOptions = {},
): Promise<string> {
  const apiKey = process.env.DEEPSEEK_API_KEY?.trim();

  if (!apiKey) {
    throw new Error("缺少 DEEPSEEK_API_KEY");
  }

  const response = await fetch(process.env.DEEPSEEK_CHAT_COMPLETIONS_URL?.trim() || "https://api.deepseek.com/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: options.model?.trim() || process.env.DEEPSEEK_MODEL?.trim() || "deepseek-v4-flash",
      messages,
      temperature: options.temperature ?? 0.2,
      stream: false,
      max_tokens: getDeepSeekMaxTokens(options.maxTokens),
      response_format: {
        type: "json_object",
      },
    }),
  });

  const payload = (await response.json().catch(() => null)) as DeepSeekResponse | null;

  if (!response.ok) {
    throw new Error(payload?.error?.message || `DeepSeek 请求失败：HTTP ${response.status}`);
  }

  const content = payload?.choices?.[0]?.message?.content;

  if (!content) {
    const finishReason = payload?.choices?.[0]?.finish_reason ?? "unknown";
    const choiceCount = payload?.choices?.length ?? 0;
    const usage = payload?.usage;
    console.error("[deepseek] empty response content", {
      finishReason,
      choiceCount,
      usage,
    });
    throw new Error(`DeepSeek 未返回正文内容（finish_reason=${finishReason}, choices=${choiceCount}）`);
  }

  return content;
}

function getDeepSeekMaxTokens(input?: number) {
  if (typeof input === "number" && Number.isFinite(input) && input >= 1000) {
    return Math.floor(input);
  }

  const rawValue = process.env.DEEPSEEK_MAX_TOKENS?.trim();
  const parsed = rawValue ? Number(rawValue) : NaN;

  if (Number.isFinite(parsed) && parsed >= 1000) {
    return Math.floor(parsed);
  }

  return 8000;
}

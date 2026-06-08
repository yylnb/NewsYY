export type DeepSeekMessage = {
  role: "system" | "user" | "assistant";
  content: string;
};

type DeepSeekResponse = {
  choices?: Array<{
    message?: {
      content?: string | null;
    };
  }>;
  error?: {
    message?: string;
  };
};

export async function generateJsonWithDeepSeek(input: {
  messages: DeepSeekMessage[];
  model?: string;
  maxTokens?: number;
}) {
  const apiKey = process.env.DEEPSEEK_API_KEY?.trim();

  if (!apiKey) {
    throw new Error("DEEPSEEK_API_KEY is required for article assessment.");
  }

  const response = await fetch(process.env.DEEPSEEK_CHAT_COMPLETIONS_URL?.trim() || "https://api.deepseek.com/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: input.model?.trim() || process.env.ARTICLE_ASSESSMENT_MODEL?.trim() || "deepseek-v4-flash",
      messages: input.messages,
      temperature: 0.1,
      stream: false,
      max_tokens: input.maxTokens ?? 1400,
      response_format: {
        type: "json_object",
      },
    }),
  });
  const payload = (await response.json().catch(() => null)) as DeepSeekResponse | null;

  if (!response.ok) {
    throw new Error(payload?.error?.message || `DeepSeek assessment request failed: HTTP ${response.status}`);
  }

  const content = payload?.choices?.[0]?.message?.content?.trim();

  if (!content) {
    throw new Error("DeepSeek assessment returned empty content.");
  }

  return content;
}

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

export async function generateWithDeepSeek(messages: DeepSeekMessage[]): Promise<string> {
  const apiKey = process.env.DEEPSEEK_API_KEY?.trim();

  if (!apiKey) {
    throw new Error("缺少 DEEPSEEK_API_KEY");
  }

  const response = await fetch("https://api.deepseek.com/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: process.env.DEEPSEEK_MODEL?.trim() || "deepseek-v4-flash",
      messages,
      temperature: 0.2,
      stream: false,
      max_tokens: 3200,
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
    throw new Error("DeepSeek 未返回正文内容");
  }

  return content;
}

export type SendEmailInput = {
  from: string;
  to: string;
  subject: string;
  html: string;
  idempotencyKey?: string;
};

export type SendEmailResult = {
  emailId: string;
};

type ResendResponse = {
  id?: string;
  message?: string;
  error?: {
    message?: string;
  };
};

export async function sendWithResend(input: SendEmailInput): Promise<SendEmailResult> {
  const apiKey = process.env.RESEND_API_KEY?.trim();

  if (!apiKey) {
    throw new Error("缺少 RESEND_API_KEY");
  }

  const headers: Record<string, string> = {
    Authorization: `Bearer ${apiKey}`,
    "Content-Type": "application/json",
  };

  if (input.idempotencyKey) {
    headers["Idempotency-Key"] = input.idempotencyKey;
  }

  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers,
    body: JSON.stringify({
      from: input.from,
      to: [input.to],
      subject: input.subject,
      html: input.html,
    }),
  });

  const payload = (await response.json().catch(() => null)) as ResendResponse | null;

  if (!response.ok) {
    throw new Error(payload?.error?.message || payload?.message || `Resend 发送失败：HTTP ${response.status}`);
  }

  if (!payload?.id) {
    throw new Error("Resend 未返回邮件 ID");
  }

  return {
    emailId: payload.id,
  };
}

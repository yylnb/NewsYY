import { pathToFileURL } from "node:url";
import { runScheduledBriefSend } from "./send-scheduled-brief.ts";

type ArticleHubCollectionResponse = {
  ok?: boolean;
  error?: string;
  runs?: unknown[];
  assessment?: unknown;
  tagging?: unknown;
};

export async function collectSourcesAndSendBrief() {
  const collection = await runArticleSourceHubCollection();
  const send = await runScheduledBriefSend();

  return {
    ok: Boolean(collection.ok && send.ok),
    collection,
    send,
  };
}

async function runArticleSourceHubCollection() {
  const baseUrl = process.env.ARTICLE_SOURCE_HUB_BASE_URL?.trim();

  if (!baseUrl) {
    return {
      ok: false,
      skipped: true,
      reason: "missing_article_source_hub_base_url",
    };
  }

  const url = new URL("/api/collect/run", baseUrl.replace(/\/$/, ""));
  const apiKey = process.env.ARTICLE_SOURCE_HUB_API_KEY?.trim() || process.env.ARTICLE_HUB_API_KEY?.trim();
  const response = await fetch(url, {
    method: "POST",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      ...(apiKey ? { "X-Article-Hub-Key": apiKey } : {}),
    },
    body: JSON.stringify({}),
  });
  const payload = (await response.json().catch(() => null)) as ArticleHubCollectionResponse | null;

  if (!response.ok || payload?.ok === false) {
    return {
      ok: false,
      status: response.status,
      error: payload?.error || `Article Source Hub collection failed with HTTP ${response.status}`,
    };
  }

  return {
    ok: true,
    runs: payload?.runs ?? [],
    assessment: payload?.assessment ?? null,
    tagging: payload?.tagging ?? null,
  };
}

const entryFileUrl = process.argv[1] ? pathToFileURL(process.argv[1]).href : null;

if (entryFileUrl && import.meta.url === entryFileUrl) {
  collectSourcesAndSendBrief()
    .then((result) => {
      console.log(JSON.stringify(result, null, 2));
      process.exit(result.ok ? 0 : 1);
    })
    .catch((error) => {
      console.error(
        JSON.stringify(
          {
            ok: false,
            status: "failed",
            message: error instanceof Error ? error.message : "Unknown collect-and-send error",
          },
          null,
          2,
        ),
      );
      process.exit(1);
    });
}

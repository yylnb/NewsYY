import { pathToFileURL } from "node:url";
import { collectArticleSources } from "./collect-sources.ts";
import { runScheduledBriefSend } from "./send-scheduled-brief.ts";

export async function collectSourcesAndSendBrief() {
  const collection = await collectArticleSources();
  const send = await runScheduledBriefSend();

  return {
    ok: Boolean(collection.ok && send.ok),
    collection,
    send,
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

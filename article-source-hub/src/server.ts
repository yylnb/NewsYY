import { serve } from "@hono/node-server";
import { getEnv } from "./config/env.ts";
import { createApp } from "./api/app.ts";

const env = getEnv();

serve(
  {
    fetch: createApp().fetch,
    port: env.port,
  },
  (info) => {
    console.log(`[article-source-hub] listening on http://127.0.0.1:${info.port}`);
  },
);


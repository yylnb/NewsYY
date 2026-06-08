import { Hono } from "hono";
import { getEnv } from "../config/env.ts";
import { getPrismaClient } from "../db/prisma.ts";
import { listCandidateArticles, listRatedArticles, searchArticles } from "../services/articles.ts";
import { runCollection } from "../services/collection.ts";
import { seedDefaults } from "../services/seed.ts";
import { syncSourceConfig } from "../services/source-config.ts";
import { getModelRuntimeConfig, saveModelRuntimeConfig } from "../config/model-config.ts";

export function createApp() {
  const app = new Hono();

  app.get("/health", (context) =>
    context.json({
      ok: true,
      service: "article-source-hub",
    }),
  );

  app.use("/api/*", async (context, next) => {
    const apiKey = getEnv().articleHubApiKey;

    if (apiKey && context.req.header("X-Article-Hub-Key") !== apiKey) {
      return context.json({ ok: false, error: "UNAUTHORIZED" }, 401);
    }

    await next();
  });

  app.get("/api/sources", async (context) => {
    const prisma = getPrismaClient();
    const sources = await prisma.source.findMany({
      orderBy: [{ priority: "desc" }, { name: "asc" }],
      select: {
        id: true,
        name: true,
        type: true,
        enabled: true,
        priority: true,
        homepageUrl: true,
        configJson: true,
        lastCollectedAt: true,
        lastSuccessAt: true,
        lastErrorAt: true,
        lastErrorMessage: true,
      },
    });

    return context.json({ ok: true, items: sources });
  });

  app.post("/api/seed", async (context) => {
    await seedDefaults();
    return context.json({ ok: true });
  });

  app.post("/api/collect/run", async (context) => {
    const body = await context.req.json().catch(() => ({})) as { sourceId?: string };
    const result = await runCollection({
      sourceId: typeof body.sourceId === "string" ? body.sourceId : undefined,
    });

    return context.json({ ok: true, ...result });
  });

  app.post("/api/source-config", async (context) => {
    const body = await context.req.json().catch(() => ({}));
    const result = await syncSourceConfig(body);

    return context.json({ ok: true, ...result });
  });

  app.get("/api/model-config", async (context) => {
    const config = await getModelRuntimeConfig();
    return context.json({ ok: true, config });
  });

  app.post("/api/model-config", async (context) => {
    try {
      const body = await context.req.json().catch(() => ({}));
      const config = await saveModelRuntimeConfig(body);
      return context.json({ ok: true, config });
    } catch (error) {
      return context.json({ ok: false, message: error instanceof Error ? error.message : "Model config update failed" }, 400);
    }
  });

  app.get("/api/articles/search", async (context) => {
    const keyword = context.req.query("keyword")?.trim();

    if (!keyword) {
      return context.json({ ok: false, error: "keyword is required" }, 400);
    }

    const items = await searchArticles({
      keyword,
      since: context.req.query("since"),
      limit: Number(context.req.query("limit") ?? "20"),
      sourceType: context.req.query("sourceType"),
    });

    return context.json({ ok: true, items });
  });

  app.get("/api/articles/by-tag", async (context) => {
    const tag = context.req.query("tag")?.trim();

    if (!tag) {
      return context.json({ ok: false, error: "tag is required" }, 400);
    }

    const items = await searchArticles({
      keyword: tag,
      since: context.req.query("since"),
      limit: Number(context.req.query("limit") ?? "20"),
      sourceType: context.req.query("sourceType"),
    });

    return context.json({ ok: true, items });
  });

  app.get("/api/articles/candidates", async (context) => {
    const themeKey = context.req.query("themeKey")?.trim();

    if (!themeKey) {
      return context.json({ ok: false, error: "themeKey is required" }, 400);
    }

    const items = await listCandidateArticles({
      themeKey,
      since: context.req.query("since") ?? "24h",
      limit: Number(context.req.query("limit") ?? "20"),
    });

    return context.json({ ok: true, items });
  });

  app.get("/api/articles/rated", async (context) => {
    const items = await listRatedArticles({
      sourceId: context.req.query("sourceId")?.trim(),
      sourceType: context.req.query("sourceType")?.trim(),
      sortBy: context.req.query("sortBy")?.trim(),
      limit: Number(context.req.query("limit") ?? "50"),
    });

    return context.json({ ok: true, items });
  });

  return app;
}


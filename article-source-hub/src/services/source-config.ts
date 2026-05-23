import { Prisma } from "@prisma/client";
import { getPrismaClient } from "../db/prisma.ts";
import { slugify } from "./articles.ts";

type SourceConfigMapping = {
  keyword?: string;
  wechatAccounts?: unknown;
};

type SourceConfigPayload = {
  mappings?: SourceConfigMapping[];
};

export async function syncSourceConfig(input: unknown) {
  const prisma = getPrismaClient();
  const mappings = normalizeMappings(input);
  let wechatSourcesUpserted = 0;
  let tagsUpserted = 0;

  for (const mapping of mappings) {
    const aliases = getKeywords(mapping.keyword);

    if (aliases.length > 0) {
      const name = aliases[0];
      await prisma.tag.upsert({
        where: { slug: slugify(name) },
        create: {
          name,
          slug: slugify(name),
          type: "keyword",
          aliasesJson: aliases,
        },
        update: {
          name,
          type: "keyword",
          aliasesJson: aliases,
          enabled: true,
        },
      });
      tagsUpserted += 1;
    }

    for (const accountName of mapping.wechatAccounts) {
      await prisma.source.upsert({
        where: {
          type_name: {
            type: "wechat",
            name: accountName,
          },
        },
        create: {
          name: accountName,
          type: "wechat",
          priority: 85,
          configJson: buildWechatConfig(accountName),
        },
        update: {
          enabled: true,
          priority: 85,
          configJson: buildWechatConfig(accountName),
        },
      });
      wechatSourcesUpserted += 1;
    }
  }

  return {
    wechatSourcesUpserted,
    tagsUpserted,
  };
}

function normalizeMappings(input: unknown) {
  const payload = input as SourceConfigPayload;

  if (!Array.isArray(payload?.mappings)) {
    return [];
  }

  return payload.mappings
    .map((mapping) => ({
      keyword: typeof mapping.keyword === "string" ? mapping.keyword.trim() : "",
      wechatAccounts: readStringArray(mapping.wechatAccounts, 20),
    }))
    .filter((mapping) => mapping.keyword || mapping.wechatAccounts.length > 0)
    .slice(0, 80);
}

function getKeywords(value: string) {
  return value.split(/[,，\n]/).map((item) => item.trim()).filter(Boolean).slice(0, 40);
}

function buildWechatConfig(accountName: string): Prisma.InputJsonValue {
  return {
    accountName,
    fetchBody: false,
    maxPagesPerRun: 1,
  };
}

function readStringArray(value: unknown, maxItems: number) {
  if (Array.isArray(value)) {
    return value
      .map((item) => (typeof item === "string" ? item.trim() : ""))
      .filter(Boolean)
      .slice(0, maxItems);
  }

  if (typeof value === "string") {
    return value.split(/[,，\n]/).map((item) => item.trim()).filter(Boolean).slice(0, maxItems);
  }

  return [];
}

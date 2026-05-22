import { Prisma } from "@prisma/client";
import { getPrismaClient } from "../db/prisma.ts";
import { slugify } from "./articles.ts";

const DEFAULT_SOURCES = [
  {
    name: "OpenAI News",
    type: "rss",
    priority: 100,
    homepageUrl: "https://openai.com/news/",
    configJson: {
      feedUrl: "https://openai.com/news/rss.xml",
    },
  },
  {
    name: "央视新闻",
    type: "wechat",
    priority: 80,
    configJson: {
      accountName: "央视新闻",
      fakeid: "MTI0MDU3NDYwMQ==",
      fetchBody: false,
      maxPagesPerRun: 1,
    },
  },
] satisfies Array<{
  name: string;
  type: string;
  priority: number;
  homepageUrl?: string;
  configJson: Prisma.InputJsonValue;
}>;

const DEFAULT_TAGS = [
  { name: "OpenAI", type: "company", aliases: ["OpenAI", "ChatGPT", "Sora", "GPT", "GPT-5"] },
  { name: "NVIDIA", type: "company", aliases: ["NVIDIA", "英伟达", "CUDA", "Blackwell"] },
  { name: "央视新闻", type: "source", aliases: ["央视新闻", "央视", "中央广播电视总台"] },
];

export async function seedDefaults() {
  const prisma = getPrismaClient();

  for (const source of DEFAULT_SOURCES) {
    await prisma.source.upsert({
      where: {
        type_name: {
          type: source.type,
          name: source.name,
        },
      },
      create: source,
      update: {
        enabled: true,
        priority: source.priority,
        homepageUrl: source.homepageUrl,
        configJson: source.configJson,
      },
    });
  }

  for (const tag of DEFAULT_TAGS) {
    const slug = slugify(tag.name);
    await prisma.tag.upsert({
      where: { slug },
      create: {
        name: tag.name,
        slug,
        type: tag.type,
        aliasesJson: tag.aliases,
      },
      update: {
        name: tag.name,
        type: tag.type,
        aliasesJson: tag.aliases,
        enabled: true,
      },
    });
  }
}


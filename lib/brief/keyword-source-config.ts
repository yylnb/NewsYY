export type ImplicitSourceConfig = {
  type: "site" | "rss";
  value: string;
  priority?: number;
};

export type TopicKeywordKind = "entity" | "generic";

export type TopicKeyword = {
  label: string;
  aliases?: string[];
  kind?: TopicKeywordKind;
  implicitSources?: ImplicitSourceConfig[];
};

export type MatchedImplicitSource = {
  topicKey: string;
  keywordLabel: string;
  matchedLabel: string;
  sourceType: "site" | "rss";
  value: string;
  priority: number;
};

type TopicKeywordMetadata = Omit<TopicKeyword, "label">;

type TopicKeywordGroupInput = {
  title: string;
  keywords: string[];
};

const KEYWORD_SOURCE_METADATA: Record<string, Record<string, TopicKeywordMetadata>> = {
  tech: {
    OpenAI: {
      kind: "entity",
      aliases: ["openai", "OpenAI Blog"],
      implicitSources: [
        { type: "site", value: "openai.com/blog", priority: 100 },
        { type: "rss", value: "https://openai.com/news/rss.xml", priority: 90 },
      ],
    },
    Anthropic: {
      kind: "entity",
      aliases: ["anthropic", "Claude"],
      implicitSources: [
        { type: "site", value: "anthropic.com/news", priority: 100 },
      ],
    },
    "Google DeepMind": {
      kind: "entity",
      aliases: ["DeepMind", "deepmind"],
      implicitSources: [
        { type: "site", value: "deepmind.google/discover/blog", priority: 100 },
      ],
    },
    "Meta AI": {
      kind: "entity",
      aliases: ["Meta", "meta ai"],
      implicitSources: [
        { type: "site", value: "ai.meta.com/blog", priority: 90 },
      ],
    },
    DeepSeek: {
      kind: "entity",
      aliases: ["deepseek", "深度求索"],
      implicitSources: [
        { type: "site", value: "deepseek.com", priority: 80 },
      ],
    },
    智谱: {
      kind: "entity",
      aliases: ["zhipu", "智谱AI"],
      implicitSources: [
        { type: "site", value: "zhipuai.cn", priority: 80 },
      ],
    },
    苹果: {
      kind: "entity",
      aliases: ["Apple", "apple"],
      implicitSources: [
        { type: "site", value: "apple.com/newsroom", priority: 85 },
      ],
    },
    微软: {
      kind: "entity",
      aliases: ["Microsoft", "microsoft"],
      implicitSources: [
        { type: "site", value: "blogs.microsoft.com", priority: 85 },
      ],
    },
    谷歌: {
      kind: "entity",
      aliases: ["Google", "google"],
      implicitSources: [
        { type: "site", value: "blog.google", priority: 85 },
      ],
    },
    Meta: {
      kind: "entity",
      aliases: ["meta"],
      implicitSources: [
        { type: "site", value: "about.fb.com/news", priority: 85 },
      ],
    },
    亚马逊: {
      kind: "entity",
      aliases: ["Amazon", "amazon"],
      implicitSources: [
        { type: "site", value: "aboutamazon.com/news", priority: 80 },
      ],
    },
    腾讯: {
      kind: "entity",
      aliases: ["Tencent", "tencent"],
      implicitSources: [
        { type: "site", value: "news.qq.com", priority: 70 },
      ],
    },
    阿里: {
      kind: "entity",
      aliases: ["阿里巴巴", "Alibaba", "alibaba"],
      implicitSources: [
        { type: "site", value: "alibabagroup.com", priority: 75 },
      ],
    },
    字节跳动: {
      kind: "entity",
      aliases: ["ByteDance", "bytedance"],
      implicitSources: [
        { type: "site", value: "bytedance.com", priority: 75 },
      ],
    },
    GitHub: {
      kind: "entity",
      aliases: ["github"],
      implicitSources: [
        { type: "site", value: "github.blog", priority: 85 },
      ],
    },
  },
  ai: {
    OpenAI: {
      kind: "entity",
      aliases: ["openai", "ChatGPT"],
      implicitSources: [
        { type: "site", value: "openai.com/blog", priority: 100 },
        { type: "rss", value: "https://openai.com/news/rss.xml", priority: 90 },
      ],
    },
    Anthropic: {
      kind: "entity",
      aliases: ["anthropic", "Claude"],
      implicitSources: [
        { type: "site", value: "anthropic.com/news", priority: 100 },
      ],
    },
    DeepSeek: {
      kind: "entity",
      aliases: ["deepseek", "深度求索"],
      implicitSources: [
        { type: "site", value: "deepseek.com", priority: 90 },
      ],
    },
    "Google Gemini": {
      kind: "entity",
      aliases: ["Gemini", "google gemini"],
      implicitSources: [
        { type: "site", value: "blog.google/technology/ai", priority: 90 },
      ],
    },
    "Meta Llama": {
      kind: "entity",
      aliases: ["Llama", "llama"],
      implicitSources: [
        { type: "site", value: "ai.meta.com/blog", priority: 90 },
      ],
    },
    Mistral: {
      kind: "entity",
      aliases: ["mistral"],
      implicitSources: [
        { type: "site", value: "mistral.ai/news", priority: 90 },
      ],
    },
    xAI: {
      kind: "entity",
      aliases: ["xai", "Grok"],
      implicitSources: [
        { type: "site", value: "x.ai/news", priority: 90 },
      ],
    },
    智谱: {
      kind: "entity",
      aliases: ["zhipu", "智谱AI"],
      implicitSources: [
        { type: "site", value: "zhipuai.cn", priority: 80 },
      ],
    },
    ChatGPT: {
      kind: "entity",
      aliases: ["chatgpt"],
      implicitSources: [
        { type: "site", value: "openai.com/blog", priority: 85 },
      ],
    },
    Claude: {
      kind: "entity",
      aliases: ["claude"],
      implicitSources: [
        { type: "site", value: "anthropic.com/news", priority: 85 },
      ],
    },
    Cursor: {
      kind: "entity",
      aliases: ["cursor"],
      implicitSources: [
        { type: "site", value: "cursor.com/changelog", priority: 75 },
      ],
    },
    Perplexity: {
      kind: "entity",
      aliases: ["perplexity"],
      implicitSources: [
        { type: "site", value: "perplexity.ai/hub/blog", priority: 75 },
      ],
    },
  },
  world: {
    美联储: {
      kind: "entity",
      aliases: ["Federal Reserve", "Fed"],
      implicitSources: [
        { type: "site", value: "federalreserve.gov/newsevents", priority: 95 },
      ],
    },
    IMF: {
      kind: "entity",
      aliases: ["imf", "国际货币基金组织"],
      implicitSources: [
        { type: "site", value: "imf.org/en/News", priority: 85 },
      ],
    },
    OPEC: {
      kind: "entity",
      aliases: ["opec"],
      implicitSources: [
        { type: "site", value: "opec.org/opec_web/en/press_room", priority: 85 },
      ],
    },
  },
  football: {
    欧冠: {
      kind: "entity",
      aliases: ["UEFA Champions League", "Champions League"],
      implicitSources: [
        { type: "site", value: "uefa.com/uefachampionsleague", priority: 100 },
      ],
    },
    巴萨: {
      kind: "entity",
      aliases: ["巴塞罗那", "Barcelona", "FC Barcelona"],
      implicitSources: [
        { type: "site", value: "fcbarcelona.com", priority: 100 },
      ],
    },
    皇马: {
      kind: "entity",
      aliases: ["皇家马德里", "Real Madrid"],
      implicitSources: [
        { type: "site", value: "realmadrid.com", priority: 100 },
      ],
    },
    马竞: {
      kind: "entity",
      aliases: ["马德里竞技", "Atletico Madrid"],
      implicitSources: [
        { type: "site", value: "atleticodemadrid.com", priority: 95 },
      ],
    },
    曼城: {
      kind: "entity",
      aliases: ["Manchester City", "Man City"],
      implicitSources: [
        { type: "site", value: "mancity.com/news", priority: 95 },
      ],
    },
    利物浦: {
      kind: "entity",
      aliases: ["Liverpool"],
      implicitSources: [
        { type: "site", value: "liverpoolfc.com/news", priority: 95 },
      ],
    },
    阿森纳: {
      kind: "entity",
      aliases: ["Arsenal"],
      implicitSources: [
        { type: "site", value: "arsenal.com/news", priority: 95 },
      ],
    },
    曼联: {
      kind: "entity",
      aliases: ["Manchester United", "Man United"],
      implicitSources: [
        { type: "site", value: "manutd.com/en/news", priority: 95 },
      ],
    },
    切尔西: {
      kind: "entity",
      aliases: ["Chelsea"],
      implicitSources: [
        { type: "site", value: "chelseafc.com/en/news", priority: 95 },
      ],
    },
    热刺: {
      kind: "entity",
      aliases: ["Tottenham", "Spurs"],
      implicitSources: [
        { type: "site", value: "tottenhamhotspur.com/news", priority: 95 },
      ],
    },
    拜仁: {
      kind: "entity",
      aliases: ["Bayern", "Bayern Munich"],
      implicitSources: [
        { type: "site", value: "fcbayern.com/en/news", priority: 95 },
      ],
    },
    "国际米兰": {
      kind: "entity",
      aliases: ["Inter", "Inter Milan"],
      implicitSources: [
        { type: "site", value: "inter.it/en/news", priority: 95 },
      ],
    },
    国足: {
      kind: "entity",
      aliases: ["中国男足", "Chinese national team"],
      implicitSources: [
        { type: "site", value: "thecfa.cn", priority: 90 },
      ],
    },
  },
  finance: {
    "A 股": {
      kind: "entity",
      aliases: ["A股", "中国股市"],
      implicitSources: [
        { type: "site", value: "cninfo.com.cn", priority: 80 },
      ],
    },
    港股: {
      kind: "entity",
      aliases: ["Hong Kong stocks", "HK stocks"],
      implicitSources: [
        { type: "site", value: "hkexnews.hk", priority: 80 },
      ],
    },
    美股: {
      kind: "entity",
      aliases: ["US stocks", "U.S. stocks"],
      implicitSources: [
        { type: "site", value: "sec.gov/news", priority: 75 },
      ],
    },
    美联储: {
      kind: "entity",
      aliases: ["Federal Reserve", "Fed"],
      implicitSources: [
        { type: "site", value: "federalreserve.gov/newsevents", priority: 100 },
      ],
    },
    央行: {
      kind: "entity",
      aliases: ["中国人民银行", "PBOC"],
      implicitSources: [
        { type: "site", value: "pbc.gov.cn", priority: 95 },
      ],
    },
    比特币: {
      kind: "entity",
      aliases: ["Bitcoin", "BTC"],
      implicitSources: [
        { type: "site", value: "coindesk.com", priority: 75 },
      ],
    },
    以太坊: {
      kind: "entity",
      aliases: ["Ethereum", "ETH"],
      implicitSources: [
        { type: "site", value: "coindesk.com", priority: 75 },
      ],
    },
  },
};

export function createTopicKeywordGroups(topicKey: string, groups: TopicKeywordGroupInput[]) {
  return groups.map((group) => ({
    title: group.title,
    keywords: group.keywords.map((label) => createTopicKeyword(topicKey, label)),
  }));
}

export function getTopicKeywordLabel(keyword: string | TopicKeyword) {
  return typeof keyword === "string" ? keyword : keyword.label;
}

export function matchImplicitSourcesForTopic(topicKey: string, selectedKeywords: string[]) {
  const topicMetadata = KEYWORD_SOURCE_METADATA[topicKey] ?? {};
  const normalizedSelections = new Set(selectedKeywords.map(normalizeKeywordToken));
  const matches: MatchedImplicitSource[] = [];

  for (const [keywordLabel, metadata] of Object.entries(topicMetadata)) {
    if (metadata.kind !== "entity" || !metadata.implicitSources?.length) {
      continue;
    }

    const candidates = [keywordLabel, ...(metadata.aliases ?? [])];
    const matchedLabel = candidates.find((candidate) => normalizedSelections.has(normalizeKeywordToken(candidate)));

    if (!matchedLabel) {
      continue;
    }

    for (const source of metadata.implicitSources) {
      matches.push({
        topicKey,
        keywordLabel,
        matchedLabel,
        sourceType: source.type,
        value: source.value,
        priority: source.priority ?? 0,
      });
    }
  }

  return matches.sort((left, right) => right.priority - left.priority);
}

function createTopicKeyword(topicKey: string, label: string): TopicKeyword {
  const metadata = KEYWORD_SOURCE_METADATA[topicKey]?.[label];

  if (!metadata) {
    return {
      label,
      kind: "generic",
    };
  }

  return {
    label,
    kind: metadata.kind ?? "generic",
    aliases: metadata.aliases,
    implicitSources: metadata.implicitSources,
  };
}

function normalizeKeywordToken(value: string) {
  return value.trim().toLowerCase().replace(/\s+/g, "");
}

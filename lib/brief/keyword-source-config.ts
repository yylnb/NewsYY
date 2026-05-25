export type ImplicitSourceConfig = {
  type: "site" | "rss";
  value: string;
  queryHint?: string;
  sourceName?: string;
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
  queryHint?: string;
  sourceName?: string;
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
        { type: "site", value: "openai.com/news", sourceName: "OpenAI News", priority: 100 },
        { type: "site", value: "openai.com/blog", sourceName: "OpenAI Blog", priority: 95 },
        { type: "rss", value: "https://openai.com/news/rss.xml", sourceName: "OpenAI RSS", priority: 90 },
        {
          type: "site",
          value: "mp.weixin.qq.com",
          queryHint: "机器之心 OpenAI",
          sourceName: "微信公众号：机器之心",
          priority: 60,
        },
      ],
    },
    Anthropic: {
      kind: "entity",
      aliases: ["anthropic", "Claude"],
      implicitSources: [
        { type: "site", value: "anthropic.com/news", sourceName: "Anthropic News", priority: 100 },
        {
          type: "site",
          value: "mp.weixin.qq.com",
          queryHint: "机器之心 Anthropic Claude",
          sourceName: "微信公众号：机器之心",
          priority: 60,
        },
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
        {
          type: "site",
          value: "mp.weixin.qq.com",
          queryHint: "智谱AI",
          sourceName: "微信公众号：智谱AI",
          priority: 65,
        },
      ],
    },
    英伟达: {
      kind: "entity",
      aliases: ["NVIDIA", "nvidia"],
      implicitSources: [
        { type: "site", value: "nvidianews.nvidia.com", sourceName: "NVIDIA Newsroom", priority: 95 },
        { type: "site", value: "blogs.nvidia.com", sourceName: "NVIDIA Blog", priority: 85 },
        {
          type: "site",
          value: "mp.weixin.qq.com",
          queryHint: "半导体行业观察 英伟达",
          sourceName: "微信公众号：半导体行业观察",
          priority: 60,
        },
      ],
    },
    AMD: {
      kind: "entity",
      aliases: ["Advanced Micro Devices"],
      implicitSources: [
        { type: "site", value: "amd.com/en/newsroom", sourceName: "AMD Newsroom", priority: 90 },
      ],
    },
    台积电: {
      kind: "entity",
      aliases: ["TSMC"],
      implicitSources: [
        { type: "site", value: "tsmc.com/english/news-events/news", sourceName: "TSMC News", priority: 90 },
        {
          type: "site",
          value: "mp.weixin.qq.com",
          queryHint: "半导体行业观察 台积电",
          sourceName: "微信公众号：半导体行业观察",
          priority: 60,
        },
      ],
    },
    华为昇腾: {
      kind: "entity",
      aliases: ["Ascend", "昇腾"],
      implicitSources: [
        { type: "site", value: "hiascend.com", queryHint: "昇腾 新闻", sourceName: "华为昇腾", priority: 85 },
      ],
    },
    寒武纪: {
      kind: "entity",
      aliases: ["Cambricon"],
      implicitSources: [
        { type: "site", value: "cambricon.com", queryHint: "寒武纪 新闻", sourceName: "寒武纪", priority: 80 },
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
        { type: "site", value: "tencent.com/zh-cn/media/news.html", sourceName: "腾讯新闻稿", priority: 85 },
        {
          type: "site",
          value: "mp.weixin.qq.com",
          queryHint: "腾讯科技 腾讯",
          sourceName: "微信公众号：腾讯科技",
          priority: 60,
        },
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
        {
          type: "site",
          value: "mp.weixin.qq.com",
          queryHint: "晚点LatePost 字节跳动",
          sourceName: "微信公众号：晚点LatePost",
          priority: 60,
        },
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
        { type: "site", value: "openai.com/news", sourceName: "OpenAI News", priority: 100 },
        { type: "site", value: "openai.com/blog", sourceName: "OpenAI Blog", priority: 95 },
        { type: "rss", value: "https://openai.com/news/rss.xml", sourceName: "OpenAI RSS", priority: 90 },
        {
          type: "site",
          value: "mp.weixin.qq.com",
          queryHint: "机器之心 OpenAI",
          sourceName: "微信公众号：机器之心",
          priority: 60,
        },
      ],
    },
    Anthropic: {
      kind: "entity",
      aliases: ["anthropic", "Claude"],
      implicitSources: [
        { type: "site", value: "anthropic.com/news", sourceName: "Anthropic News", priority: 100 },
        {
          type: "site",
          value: "mp.weixin.qq.com",
          queryHint: "机器之心 Anthropic Claude",
          sourceName: "微信公众号：机器之心",
          priority: 60,
        },
      ],
    },
    DeepSeek: {
      kind: "entity",
      aliases: ["deepseek", "深度求索"],
      implicitSources: [
        { type: "site", value: "deepseek.com", sourceName: "DeepSeek", priority: 90 },
        {
          type: "site",
          value: "mp.weixin.qq.com",
          queryHint: "机器之心 DeepSeek",
          sourceName: "微信公众号：机器之心",
          priority: 60,
        },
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
        {
          type: "site",
          value: "mp.weixin.qq.com",
          queryHint: "智谱AI",
          sourceName: "微信公众号：智谱AI",
          priority: 65,
        },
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
    Midjourney: {
      kind: "entity",
      aliases: ["midjourney"],
      implicitSources: [
        { type: "site", value: "midjourney.com/updates", sourceName: "Midjourney Updates", priority: 80 },
      ],
    },
    Sora: {
      kind: "entity",
      aliases: ["OpenAI Sora"],
      implicitSources: [
        { type: "site", value: "openai.com/sora", sourceName: "OpenAI Sora", priority: 80 },
        { type: "site", value: "openai.com/news", queryHint: "Sora", sourceName: "OpenAI News", priority: 75 },
      ],
    },
  },
  politics: {
    欧盟: {
      kind: "entity",
      aliases: ["European Union", "EU"],
      implicitSources: [
        { type: "site", value: "ec.europa.eu/commission/presscorner", sourceName: "European Commission Press Corner", priority: 85 },
        { type: "site", value: "consilium.europa.eu/en/press", sourceName: "Council of the EU Press", priority: 80 },
      ],
    },
  },
  world: {
    美联储: {
      kind: "entity",
      aliases: ["Federal Reserve", "Fed"],
      implicitSources: [
        { type: "site", value: "federalreserve.gov/newsevents", sourceName: "Federal Reserve News", priority: 95 },
      ],
    },
    联合国: {
      kind: "entity",
      aliases: ["UN", "United Nations"],
      implicitSources: [
        { type: "site", value: "news.un.org/zh", sourceName: "联合国新闻", priority: 90 },
        { type: "site", value: "news.un.org/en", sourceName: "UN News", priority: 80 },
      ],
    },
    IMF: {
      kind: "entity",
      aliases: ["imf", "国际货币基金组织"],
      implicitSources: [
        { type: "site", value: "imf.org/en/News", sourceName: "IMF News", priority: 85 },
      ],
    },
    世界银行: {
      kind: "entity",
      aliases: ["World Bank"],
      implicitSources: [
        { type: "site", value: "worldbank.org/en/news", sourceName: "World Bank News", priority: 85 },
      ],
    },
    WTO: {
      kind: "entity",
      aliases: ["World Trade Organization", "世界贸易组织"],
      implicitSources: [
        { type: "site", value: "wto.org/english/news_e/news_e.htm", sourceName: "WTO News", priority: 85 },
      ],
    },
    OPEC: {
      kind: "entity",
      aliases: ["opec"],
      implicitSources: [
        { type: "site", value: "opec.org/opec_web/en/press_room", sourceName: "OPEC Press Room", priority: 85 },
      ],
    },
    北约: {
      kind: "entity",
      aliases: ["NATO"],
      implicitSources: [
        { type: "site", value: "nato.int/cps/en/natohq/news.htm", sourceName: "NATO News", priority: 80 },
      ],
    },
  },
  football: {
    欧冠: {
      kind: "entity",
      aliases: ["UEFA Champions League", "Champions League", "UEFA"],
      implicitSources: [
        { type: "site", value: "uefa.com/uefachampionsleague", sourceName: "UEFA Champions League", priority: 100 },
      ],
    },
    欧联: {
      kind: "entity",
      aliases: ["UEFA Europa League", "Europa League"],
      implicitSources: [
        { type: "site", value: "uefa.com/uefaeuropaleague", sourceName: "UEFA Europa League", priority: 90 },
      ],
    },
    世俱杯: {
      kind: "entity",
      aliases: ["FIFA Club World Cup"],
      implicitSources: [
        { type: "site", value: "fifa.com/en/tournaments/mens/club-world-cup", sourceName: "FIFA Club World Cup", priority: 90 },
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
    多特蒙德: {
      kind: "entity",
      aliases: ["Borussia Dortmund", "BVB"],
      implicitSources: [
        { type: "site", value: "bvb.de/eng/News", sourceName: "Borussia Dortmund News", priority: 90 },
      ],
    },
    勒沃库森: {
      kind: "entity",
      aliases: ["Bayer Leverkusen", "Bayer 04"],
      implicitSources: [
        { type: "site", value: "bayer04.de/en-us/news", sourceName: "Bayer 04 News", priority: 90 },
      ],
    },
    莱比锡: {
      kind: "entity",
      aliases: ["RB Leipzig"],
      implicitSources: [
        { type: "site", value: "rbleipzig.com/en/news", sourceName: "RB Leipzig News", priority: 90 },
      ],
    },
    "国际米兰": {
      kind: "entity",
      aliases: ["Inter", "Inter Milan"],
      implicitSources: [
        { type: "site", value: "inter.it/en/news", priority: 95 },
      ],
    },
    "AC 米兰": {
      kind: "entity",
      aliases: ["AC Milan"],
      implicitSources: [
        { type: "site", value: "acmilan.com/en/news", sourceName: "AC Milan News", priority: 90 },
      ],
    },
    尤文图斯: {
      kind: "entity",
      aliases: ["Juventus"],
      implicitSources: [
        { type: "site", value: "juventus.com/en/news", sourceName: "Juventus News", priority: 90 },
      ],
    },
    那不勒斯: {
      kind: "entity",
      aliases: ["Napoli"],
      implicitSources: [
        { type: "site", value: "sscnapoli.it/en/news", sourceName: "Napoli News", priority: 85 },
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
        { type: "site", value: "cninfo.com.cn", sourceName: "巨潮资讯", priority: 85 },
        { type: "site", value: "sse.com.cn/disclosure", sourceName: "上交所披露", priority: 80 },
        { type: "site", value: "szse.cn/disclosure", sourceName: "深交所披露", priority: 80 },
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
      aliases: ["US stocks", "U.S. stocks", "SEC"],
      implicitSources: [
        { type: "site", value: "sec.gov/newsroom", sourceName: "SEC Newsroom", priority: 80 },
        { type: "site", value: "sec.gov/news", sourceName: "SEC News", priority: 75 },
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
        { type: "site", value: "pbc.gov.cn", sourceName: "中国人民银行", priority: 95 },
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
        { type: "site", value: "ethereum.org/en/blog", sourceName: "Ethereum Blog", priority: 85 },
        { type: "site", value: "coindesk.com", sourceName: "CoinDesk", priority: 75 },
      ],
    },
    世界银行: {
      kind: "entity",
      aliases: ["World Bank"],
      implicitSources: [
        { type: "site", value: "worldbank.org/en/news", sourceName: "World Bank News", priority: 85 },
      ],
    },
    OPEC: {
      kind: "entity",
      aliases: ["opec"],
      implicitSources: [
        { type: "site", value: "opec.org/opec_web/en/press_room", sourceName: "OPEC Press Room", priority: 85 },
      ],
    },
  },
  sports: {
    NBA: {
      kind: "entity",
      aliases: ["National Basketball Association"],
      implicitSources: [
        { type: "site", value: "nba.com/news", sourceName: "NBA News", priority: 95 },
      ],
    },
    CBA: {
      kind: "entity",
      aliases: ["中国男子篮球职业联赛"],
      implicitSources: [
        { type: "site", value: "cba.net.cn", queryHint: "CBA 新闻", sourceName: "CBA", priority: 80 },
      ],
    },
    F1: {
      kind: "entity",
      aliases: ["Formula 1", "FIA Formula One"],
      implicitSources: [
        { type: "site", value: "formula1.com/en/latest", sourceName: "Formula 1 Latest", priority: 95 },
      ],
    },
    法拉利: {
      kind: "entity",
      aliases: ["Ferrari"],
      implicitSources: [
        { type: "site", value: "ferrari.com/en-EN/formula1", sourceName: "Scuderia Ferrari", priority: 85 },
      ],
    },
    红牛: {
      kind: "entity",
      aliases: ["Red Bull Racing"],
      implicitSources: [
        { type: "site", value: "redbullracing.com/int-en", sourceName: "Red Bull Racing", priority: 85 },
      ],
    },
    梅赛德斯: {
      kind: "entity",
      aliases: ["Mercedes-AMG Petronas"],
      implicitSources: [
        { type: "site", value: "mercedesamgf1.com/news", sourceName: "Mercedes-AMG F1 News", priority: 85 },
      ],
    },
    迈凯伦: {
      kind: "entity",
      aliases: ["McLaren"],
      implicitSources: [
        { type: "site", value: "mclaren.com/racing/latest-news", sourceName: "McLaren Racing", priority: 85 },
      ],
    },
    奥运: {
      kind: "entity",
      aliases: ["Olympics", "IOC"],
      implicitSources: [
        { type: "site", value: "olympics.com/en/news", sourceName: "Olympics News", priority: 90 },
      ],
    },
  },
  auto: {
    特斯拉: {
      kind: "entity",
      aliases: ["Tesla"],
      implicitSources: [
        { type: "site", value: "tesla.com/blog", sourceName: "Tesla Blog", priority: 90 },
        { type: "site", value: "tesla.com/support/recall", sourceName: "Tesla Recall", priority: 75 },
      ],
    },
    比亚迪: {
      kind: "entity",
      aliases: ["BYD"],
      implicitSources: [
        { type: "site", value: "bydglobal.com/en/News", sourceName: "BYD Global News", priority: 90 },
        {
          type: "site",
          value: "mp.weixin.qq.com",
          queryHint: "比亚迪汽车",
          sourceName: "微信公众号：比亚迪汽车",
          priority: 65,
        },
      ],
    },
    蔚来: {
      kind: "entity",
      aliases: ["NIO"],
      implicitSources: [
        { type: "site", value: "nio.com/news", sourceName: "NIO News", priority: 85 },
      ],
    },
    小鹏: {
      kind: "entity",
      aliases: ["XPeng", "小鹏汽车"],
      implicitSources: [
        { type: "site", value: "heyxpeng.com/newsroom", sourceName: "XPeng Newsroom", priority: 85 },
      ],
    },
    理想: {
      kind: "entity",
      aliases: ["Li Auto", "理想汽车"],
      implicitSources: [
        { type: "site", value: "lixiang.com/news", sourceName: "理想汽车新闻", priority: 80 },
      ],
    },
    小米汽车: {
      kind: "entity",
      aliases: ["Xiaomi EV", "小米 EV"],
      implicitSources: [
        { type: "site", value: "mi.com", queryHint: "小米汽车 新闻", sourceName: "小米", priority: 80 },
      ],
    },
    奔驰: {
      kind: "entity",
      aliases: ["Mercedes-Benz"],
      implicitSources: [
        { type: "site", value: "media.mercedes-benz.com", sourceName: "Mercedes-Benz Media", priority: 85 },
      ],
    },
    宝马: {
      kind: "entity",
      aliases: ["BMW"],
      implicitSources: [
        { type: "site", value: "press.bmwgroup.com", sourceName: "BMW Group PressClub", priority: 85 },
      ],
    },
    宁德时代: {
      kind: "entity",
      aliases: ["CATL"],
      implicitSources: [
        { type: "site", value: "catl.com/en/news", sourceName: "CATL News", priority: 85 },
      ],
    },
  },
  science: {
    NASA: {
      kind: "entity",
      aliases: ["美国国家航空航天局"],
      implicitSources: [
        { type: "site", value: "nasa.gov/news", sourceName: "NASA News", priority: 95 },
      ],
    },
    ESA: {
      kind: "entity",
      aliases: ["European Space Agency"],
      implicitSources: [
        { type: "site", value: "esa.int/Newsroom", sourceName: "ESA Newsroom", priority: 90 },
      ],
    },
    中科院: {
      kind: "entity",
      aliases: ["中国科学院", "CAS"],
      implicitSources: [
        { type: "site", value: "cas.cn", queryHint: "中国科学院 新闻", sourceName: "中国科学院", priority: 85 },
        { type: "site", value: "english.cas.cn/newsroom", sourceName: "CAS Newsroom", priority: 80 },
      ],
    },
    Nature: {
      kind: "entity",
      aliases: ["nature"],
      implicitSources: [
        { type: "site", value: "nature.com/news", sourceName: "Nature News", priority: 90 },
      ],
    },
    Science: {
      kind: "entity",
      aliases: ["science"],
      implicitSources: [
        { type: "site", value: "science.org/news", sourceName: "Science News", priority: 90 },
      ],
    },
    arXiv: {
      kind: "entity",
      aliases: ["arxiv"],
      implicitSources: [
        { type: "site", value: "arxiv.org", queryHint: "arXiv", sourceName: "arXiv", priority: 75 },
      ],
    },
  },
  health: {
    WHO: {
      kind: "entity",
      aliases: ["世界卫生组织", "World Health Organization"],
      implicitSources: [
        { type: "site", value: "who.int/news", sourceName: "WHO News", priority: 95 },
      ],
    },
    NIH: {
      kind: "entity",
      aliases: ["美国国立卫生研究院"],
      implicitSources: [
        { type: "site", value: "nih.gov/news-events/news-releases", sourceName: "NIH News Releases", priority: 85 },
      ],
    },
    FDA: {
      kind: "entity",
      aliases: ["美国食品药品监督管理局"],
      implicitSources: [
        { type: "site", value: "fda.gov/news-events", sourceName: "FDA News & Events", priority: 90 },
      ],
    },
  },
  energy: {
    OPEC: {
      kind: "entity",
      aliases: ["opec", "欧佩克"],
      implicitSources: [
        { type: "site", value: "opec.org/opec_web/en/press_room", sourceName: "OPEC Press Room", priority: 90 },
      ],
    },
    国家能源局: {
      kind: "entity",
      aliases: ["NEA"],
      implicitSources: [
        { type: "site", value: "nea.gov.cn", queryHint: "国家能源局", sourceName: "国家能源局", priority: 90 },
      ],
    },
  },
  gaming: {
    腾讯游戏: {
      kind: "entity",
      aliases: ["Tencent Games"],
      implicitSources: [
        { type: "site", value: "game.qq.com", queryHint: "腾讯游戏 新闻", sourceName: "腾讯游戏", priority: 85 },
        {
          type: "site",
          value: "mp.weixin.qq.com",
          queryHint: "腾讯游戏",
          sourceName: "微信公众号：腾讯游戏",
          priority: 65,
        },
      ],
    },
    网易游戏: {
      kind: "entity",
      aliases: ["NetEase Games"],
      implicitSources: [
        { type: "site", value: "neteasegames.com/news", sourceName: "NetEase Games News", priority: 85 },
      ],
    },
    米哈游: {
      kind: "entity",
      aliases: ["miHoYo", "HoYoverse"],
      implicitSources: [
        { type: "site", value: "mihoyo.com/news", sourceName: "miHoYo News", priority: 85 },
        { type: "site", value: "hoyoverse.com/news", sourceName: "HoYoverse News", priority: 80 },
      ],
    },
    Steam: {
      kind: "entity",
      aliases: ["Valve Steam"],
      implicitSources: [
        { type: "site", value: "store.steampowered.com/news", sourceName: "Steam News", priority: 80 },
      ],
    },
    任天堂: {
      kind: "entity",
      aliases: ["Nintendo"],
      implicitSources: [
        { type: "site", value: "nintendo.com/us/whatsnew", sourceName: "Nintendo News", priority: 85 },
      ],
    },
    索尼: {
      kind: "entity",
      aliases: ["Sony", "PlayStation"],
      implicitSources: [
        { type: "site", value: "sonyinteractive.com/en/news/blog", sourceName: "Sony Interactive Entertainment", priority: 80 },
        { type: "site", value: "blog.playstation.com", sourceName: "PlayStation Blog", priority: 75 },
      ],
    },
    "微软 Xbox": {
      kind: "entity",
      aliases: ["Xbox"],
      implicitSources: [
        { type: "site", value: "news.xbox.com", sourceName: "Xbox Wire", priority: 85 },
      ],
    },
    Epic: {
      kind: "entity",
      aliases: ["Epic Games"],
      implicitSources: [
        { type: "site", value: "epicgames.com/site/en-US/news", sourceName: "Epic Games News", priority: 80 },
      ],
    },
  },
  law: {
    最高法: {
      kind: "entity",
      aliases: ["最高人民法院", "SPC"],
      implicitSources: [
        { type: "site", value: "court.gov.cn", queryHint: "最高人民法院", sourceName: "最高人民法院", priority: 90 },
      ],
    },
    检察院: {
      kind: "entity",
      aliases: ["最高人民检察院", "SPP"],
      implicitSources: [
        { type: "site", value: "spp.gov.cn", queryHint: "最高人民检察院", sourceName: "最高人民检察院", priority: 90 },
      ],
    },
  },
  real_estate: {
    万科: {
      kind: "entity",
      aliases: ["Vanke", "万科集团"],
      implicitSources: [
        { type: "site", value: "vanke.com", queryHint: "万科 新闻", sourceName: "万科", priority: 75 },
      ],
    },
    保利: {
      kind: "entity",
      aliases: ["保利发展"],
      implicitSources: [
        { type: "site", value: "polycn.com", queryHint: "保利发展 新闻", sourceName: "保利发展", priority: 75 },
      ],
    },
    绿城: {
      kind: "entity",
      aliases: ["绿城中国"],
      implicitSources: [
        { type: "site", value: "chinagreentown.com", queryHint: "绿城中国 新闻", sourceName: "绿城中国", priority: 75 },
      ],
    },
    龙湖: {
      kind: "entity",
      aliases: ["龙湖集团"],
      implicitSources: [
        { type: "site", value: "longfor.com", queryHint: "龙湖集团 新闻", sourceName: "龙湖集团", priority: 75 },
      ],
    },
    华润置地: {
      kind: "entity",
      aliases: ["China Resources Land"],
      implicitSources: [
        { type: "site", value: "crland.com.hk", queryHint: "华润置地 新闻", sourceName: "华润置地", priority: 75 },
      ],
    },
  },
  food_safety: {
    市场监管: {
      kind: "entity",
      aliases: ["国家市场监督管理总局", "SAMR"],
      implicitSources: [
        { type: "site", value: "samr.gov.cn", queryHint: "食品安全 市场监管", sourceName: "国家市场监督管理总局", priority: 90 },
      ],
    },
  },
};

Object.assign(KEYWORD_SOURCE_METADATA.sports, KEYWORD_SOURCE_METADATA.football);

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
        queryHint: source.queryHint,
        sourceName: source.sourceName,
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

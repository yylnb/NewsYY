export const MAX_SELECTED_TOPICS = 5;

export type BriefTopic = {
  key: string;
  title: string;
  description: string;
  searchTerms: string[];
  keywordSuggestions: string[];
};

export const BRIEF_TOPICS: BriefTopic[] = [
  {
    key: "tech",
    title: "科技",
    description: "AI、硬件、平台公司和新产品",
    searchTerms: ["AI", "互联网", "芯片", "创业公司", "重要科技新闻"],
    keywordSuggestions: ["OpenAI", "机器人", "新能源", "英伟达", "大模型", "AI 应用"],
  },
  {
    key: "politics",
    title: "政治",
    description: "政策、选举、外交和公共治理",
    searchTerms: ["政策", "公共事务", "政府公开信息", "国际新闻", "重要政策"],
    keywordSuggestions: ["选举", "外交", "监管", "政策变化", "国会", "公共治理"],
  },
  {
    key: "world",
    title: "全球",
    description: "国际新闻、宏观经济和全球要闻",
    searchTerms: ["国际新闻", "宏观经济", "政策", "市场", "全球要闻"],
    keywordSuggestions: ["美联储", "欧洲", "中东", "供应链", "能源", "全球市场"],
  },
  {
    key: "football",
    title: "足球",
    description: "联赛、欧冠、国家队和转会",
    searchTerms: ["五大联赛", "欧冠", "国家队", "转会", "足球新闻", "比赛结果", "赛程"],
    keywordSuggestions: ["欧冠", "巴塞罗那", "巴西", "英超", "皇马", "转会"],
  },
  {
    key: "finance",
    title: "财经",
    description: "市场、公司、宏观变量和资产价格",
    searchTerms: ["财经新闻", "宏观经济", "公司财报", "市场动态", "金融市场"],
    keywordSuggestions: ["美联储", "A 股", "港股", "比特币", "财报", "利率"],
  },
  {
    key: "business",
    title: "商业",
    description: "公司经营、消费品牌、并购和行业变化",
    searchTerms: ["商业新闻", "公司动态", "消费市场", "并购", "行业趋势"],
    keywordSuggestions: ["创业公司", "电商", "消费品牌", "并购", "管理层", "出海"],
  },
  {
    key: "health",
    title: "健康",
    description: "医疗、公共卫生、运动和生活方式",
    searchTerms: ["健康新闻", "医疗科技", "公共卫生", "新药", "运动健康"],
    keywordSuggestions: ["新药", "医疗 AI", "睡眠", "健身", "营养", "心理健康"],
  },
  {
    key: "travel",
    title: "旅游",
    description: "航线、签证、目的地和旅行消费",
    searchTerms: ["旅游新闻", "航线", "签证", "酒店", "目的地", "旅行消费"],
    keywordSuggestions: ["签证", "航线", "酒店", "日本", "欧洲旅行", "城市周末"],
  },
  {
    key: "science",
    title: "科学",
    description: "航天、气候、生物技术和科研突破",
    searchTerms: ["科学新闻", "科研突破", "航天", "气候", "生物技术"],
    keywordSuggestions: ["航天", "气候", "天文", "生物技术", "量子", "科研论文"],
  },
  {
    key: "sports",
    title: "体育",
    description: "篮球、网球、赛车和综合赛事",
    searchTerms: ["体育新闻", "NBA", "网球", "F1", "综合赛事", "比赛结果"],
    keywordSuggestions: ["NBA", "F1", "网球", "奥运", "电竞", "斯诺克"],
  },
  {
    key: "culture",
    title: "文化",
    description: "电影、图书、音乐、展览和流媒体",
    searchTerms: ["文化新闻", "电影", "图书", "音乐", "展览", "流媒体"],
    keywordSuggestions: ["电影", "图书", "展览", "音乐", "流媒体", "票房"],
  },
  {
    key: "education",
    title: "教育",
    description: "学校、考试、在线学习和教育政策",
    searchTerms: ["教育新闻", "学校", "考试", "在线学习", "教育政策"],
    keywordSuggestions: ["留学", "AI 教育", "考试", "高校", "在线课程", "职业教育"],
  },
];

export const DEFAULT_TOPIC_KEYS = ["tech", "world", "football"];

export function getTopicByKey(key: string) {
  return BRIEF_TOPICS.find((topic) => topic.key === key);
}

export function getDefaultTopics() {
  return DEFAULT_TOPIC_KEYS.map((key) => getTopicByKey(key)).filter((topic): topic is BriefTopic => Boolean(topic));
}

export function encodeTopicPreset(topicKeys: string[]) {
  const normalizedKeys = normalizeTopicKeys(topicKeys);
  return `topics:${normalizedKeys.join(",")}`;
}

export function decodeTopicPreset(topicPreset: string | undefined) {
  if (!topicPreset || topicPreset === "balanced") {
    return DEFAULT_TOPIC_KEYS;
  }

  if (topicPreset === "tech_focus") {
    return ["tech", "world", "football"];
  }

  if (topicPreset === "world_focus") {
    return ["world", "tech", "football"];
  }

  if (topicPreset === "football_focus") {
    return ["football", "tech", "world"];
  }

  if (!topicPreset.startsWith("topics:")) {
    return DEFAULT_TOPIC_KEYS;
  }

  return normalizeTopicKeys(topicPreset.slice("topics:".length).split(","));
}

export function normalizeTopicKeys(topicKeys: string[]) {
  const allowedKeys = new Set(BRIEF_TOPICS.map((topic) => topic.key));
  const uniqueKeys = topicKeys
    .map((key) => key.trim())
    .filter((key) => allowedKeys.has(key));

  const deduped = Array.from(new Set(uniqueKeys)).slice(0, MAX_SELECTED_TOPICS);
  return deduped.length > 0 ? deduped : DEFAULT_TOPIC_KEYS;
}

export function getTopicsFromPreset(topicPreset: string | undefined) {
  return decodeTopicPreset(topicPreset)
    .map((key) => getTopicByKey(key))
    .filter((topic): topic is BriefTopic => Boolean(topic));
}

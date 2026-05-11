export const MAX_SELECTED_TOPICS = 5;

export type KeywordGroup = {
  title: string;
  keywords: string[];
};

export type BriefTopic = {
  key: string;
  title: string;
  description: string;
  searchTerms: string[];
  keywordGroups: KeywordGroup[];
};

export const BRIEF_TOPICS: BriefTopic[] = [
  {
    key: "tech",
    title: "科技",
    description: "AI、硬件、平台公司和新产品",
    searchTerms: ["AI", "互联网", "芯片", "创业公司", "重要科技新闻"],
    keywordGroups: [
      { title: "AI 公司", keywords: ["OpenAI", "Anthropic", "Google DeepMind", "Meta AI", "DeepSeek", "智谱"] },
      { title: "硬件与芯片", keywords: ["英伟达", "AMD", "台积电", "华为昇腾", "寒武纪", "AI 芯片"] },
      { title: "应用方向", keywords: ["机器人", "自动驾驶", "AI 搜索", "AI 编程", "多模态", "企业 AI"] },
      { title: "能源与基础设施", keywords: ["新能源", "数据中心", "算力", "电网", "储能", "液冷"] },
    ],
  },
  {
    key: "politics",
    title: "政治",
    description: "政策、选举、外交和公共治理",
    searchTerms: ["政策", "公共事务", "政府公开信息", "国际新闻", "重要政策"],
    keywordGroups: [
      { title: "公共政策", keywords: ["监管", "财政政策", "产业政策", "公共治理", "税收", "移民"] },
      { title: "选举与政党", keywords: ["选举", "民调", "国会", "议会", "竞选", "政党"] },
      { title: "外交", keywords: ["外交", "峰会", "双边关系", "多边组织", "制裁", "条约"] },
      { title: "区域关注", keywords: ["美国", "欧盟", "中国", "日本", "印度", "东南亚"] },
    ],
  },
  {
    key: "world",
    title: "全球",
    description: "国际新闻、宏观经济和全球要闻",
    searchTerms: ["国际新闻", "宏观经济", "政策", "市场", "全球要闻"],
    keywordGroups: [
      { title: "宏观", keywords: ["美联储", "通胀", "利率", "就业", "GDP", "汇率"] },
      { title: "区域", keywords: ["欧洲", "中东", "东南亚", "拉美", "非洲", "日韩"] },
      { title: "产业链", keywords: ["供应链", "能源", "航运", "粮食", "半导体", "制造业"] },
      { title: "市场", keywords: ["全球市场", "大宗商品", "债券", "美元", "黄金", "油价"] },
    ],
  },
  {
    key: "football",
    title: "足球",
    description: "联赛、欧冠、国家队和转会",
    searchTerms: ["五大联赛", "欧冠", "国家队", "转会", "足球新闻", "比赛结果", "赛程"],
    keywordGroups: [
      { title: "欧洲赛事", keywords: ["欧冠", "欧联", "欧协联", "世俱杯", "欧洲杯", "欧预赛"] },
      { title: "西甲", keywords: ["巴萨", "皇马", "马竞", "毕尔巴鄂竞技", "皇家社会", "塞维利亚"] },
      { title: "英超", keywords: ["曼城", "利物浦", "阿森纳", "曼联", "切尔西", "热刺"] },
      { title: "德甲", keywords: ["拜仁", "多特蒙德", "勒沃库森", "莱比锡", "斯图加特", "法兰克福"] },
      { title: "意甲", keywords: ["国际米兰", "AC 米兰", "尤文图斯", "那不勒斯", "罗马", "拉齐奥"] },
      { title: "中超与国家队", keywords: ["中超", "国足", "上海海港", "上海申花", "山东泰山", "北京国安"] },
      { title: "国家队", keywords: ["巴西", "阿根廷", "法国", "英格兰", "德国", "西班牙"] },
      { title: "转会与球员", keywords: ["转会", "梅西", "C罗", "姆巴佩", "哈兰德", "亚马尔"] },
    ],
  },
  {
    key: "finance",
    title: "财经",
    description: "市场、公司、宏观变量和资产价格",
    searchTerms: ["财经新闻", "宏观经济", "公司财报", "市场动态", "金融市场"],
    keywordGroups: [
      { title: "市场", keywords: ["A 股", "港股", "美股", "债券", "黄金", "原油"] },
      { title: "宏观变量", keywords: ["美联储", "利率", "通胀", "汇率", "财政", "央行"] },
      { title: "公司", keywords: ["财报", "IPO", "并购", "回购", "分红", "评级"] },
      { title: "数字资产", keywords: ["比特币", "以太坊", "ETF", "稳定币", "链上数据", "监管"] },
    ],
  },
  {
    key: "business",
    title: "商业",
    description: "公司经营、消费品牌、并购和行业变化",
    searchTerms: ["商业新闻", "公司动态", "消费市场", "并购", "行业趋势"],
    keywordGroups: [
      { title: "公司动作", keywords: ["创业公司", "并购", "裁员", "融资", "上市", "管理层"] },
      { title: "消费", keywords: ["消费品牌", "新零售", "餐饮", "美妆", "服饰", "会员制"] },
      { title: "平台", keywords: ["电商", "本地生活", "短视频", "直播", "云服务", "广告"] },
      { title: "全球化", keywords: ["出海", "供应链", "跨境电商", "海外市场", "关税", "本地化"] },
    ],
  },
  {
    key: "health",
    title: "健康",
    description: "医疗、公共卫生、运动和生活方式",
    searchTerms: ["健康新闻", "医疗科技", "公共卫生", "新药", "运动健康"],
    keywordGroups: [
      { title: "医疗", keywords: ["新药", "临床试验", "疫苗", "医保", "医院", "罕见病"] },
      { title: "科技", keywords: ["医疗 AI", "可穿戴设备", "基因检测", "远程医疗", "手术机器人", "数字疗法"] },
      { title: "生活方式", keywords: ["睡眠", "健身", "营养", "心理健康", "减脂", "抗衰"] },
      { title: "公共卫生", keywords: ["流感", "传染病", "空气质量", "食品安全", "老龄化", "慢病管理"] },
    ],
  },
  {
    key: "travel",
    title: "旅游",
    description: "航线、签证、目的地和旅行消费",
    searchTerms: ["旅游新闻", "航线", "签证", "酒店", "目的地", "旅行消费"],
    keywordGroups: [
      { title: "出行政策", keywords: ["签证", "免签", "入境政策", "海关", "退税", "旅行保险"] },
      { title: "交通住宿", keywords: ["航线", "机票", "高铁", "邮轮", "酒店", "民宿"] },
      { title: "目的地", keywords: ["日本", "泰国", "欧洲旅行", "新加坡", "澳洲", "新疆"] },
      { title: "旅行方式", keywords: ["城市周末", "亲子游", "自驾", "徒步", "海岛", "滑雪"] },
    ],
  },
  {
    key: "science",
    title: "科学",
    description: "航天、气候、生物技术和科研突破",
    searchTerms: ["科学新闻", "科研突破", "航天", "气候", "生物技术"],
    keywordGroups: [
      { title: "宇宙与航天", keywords: ["航天", "火星", "月球", "卫星", "天文", "深空探测"] },
      { title: "生命科学", keywords: ["生物技术", "基因编辑", "脑科学", "疫苗", "细胞疗法", "蛋白质"] },
      { title: "地球科学", keywords: ["气候", "海洋", "极端天气", "地震", "碳捕集", "生态"] },
      { title: "前沿物理", keywords: ["量子", "核聚变", "粒子物理", "材料科学", "科研论文", "诺奖"] },
    ],
  },
  {
    key: "sports",
    title: "体育",
    description: "篮球、网球、赛车和综合赛事",
    searchTerms: ["体育新闻", "NBA", "网球", "F1", "综合赛事", "比赛结果"],
    keywordGroups: [
      { title: "篮球", keywords: ["NBA", "CBA", "季后赛", "湖人", "勇士", "中国男篮"] },
      { title: "网球", keywords: ["网球", "大满贯", "郑钦文", "德约科维奇", "阿尔卡拉斯", "辛纳"] },
      { title: "赛车", keywords: ["F1", "法拉利", "红牛", "梅赛德斯", "迈凯伦", "分站赛"] },
      { title: "综合", keywords: ["奥运", "电竞", "斯诺克", "羽毛球", "乒乓球", "田径"] },
    ],
  },
  {
    key: "culture",
    title: "文化",
    description: "电影、图书、音乐、展览和流媒体",
    searchTerms: ["文化新闻", "电影", "图书", "音乐", "展览", "流媒体"],
    keywordGroups: [
      { title: "影视", keywords: ["电影", "剧集", "票房", "奥斯卡", "戛纳", "流媒体"] },
      { title: "阅读", keywords: ["图书", "出版", "文学奖", "非虚构", "科幻", "漫画"] },
      { title: "艺术", keywords: ["展览", "博物馆", "当代艺术", "拍卖", "设计", "建筑"] },
      { title: "音乐", keywords: ["音乐", "演唱会", "音乐节", "古典乐", "独立音乐", "专辑"] },
    ],
  },
  {
    key: "education",
    title: "教育",
    description: "学校、考试、在线学习和教育政策",
    searchTerms: ["教育新闻", "学校", "考试", "在线学习", "教育政策"],
    keywordGroups: [
      { title: "升学考试", keywords: ["高考", "考研", "中考", "考试", "招生", "录取"] },
      { title: "高等教育", keywords: ["高校", "大学排名", "科研", "学科建设", "就业", "奖学金"] },
      { title: "国际教育", keywords: ["留学", "签证", "托福", "雅思", "海外大学", "交换项目"] },
      { title: "学习方式", keywords: ["AI 教育", "在线课程", "职业教育", "终身学习", "编程教育", "素质教育"] },
    ],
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

import { createTopicKeywordGroups, type TopicKeyword } from "./keyword-source-config.ts";

export const MAX_SELECTED_TOPICS = 5;

export type KeywordGroup = {
  title: string;
  keywords: TopicKeyword[];
};

export type BriefTopic = {
  key: string;
  title: string;
  description: string;
  searchTerms: string[];
  keywordGroups: KeywordGroup[];
  suggestedSources?: string[];
};

export const BRIEF_TOPICS: BriefTopic[] = [
  {
    key: "tech",
    title: "科技",
    description: "AI、硬件、平台公司和新产品",
    searchTerms: ["AI", "互联网", "芯片", "创业公司", "重要科技新闻"],
    keywordGroups: createTopicKeywordGroups("tech", [
      { title: "AI 公司", keywords: ["OpenAI", "Anthropic", "Google DeepMind", "Meta AI", "DeepSeek", "智谱"] },
      { title: "硬件与芯片", keywords: ["英伟达", "AMD", "台积电", "华为昇腾", "寒武纪", "AI 芯片"] },
      { title: "应用方向", keywords: ["机器人", "自动驾驶", "AI 搜索", "AI 编程", "多模态", "企业 AI"] },
      { title: "能源与基础设施", keywords: ["新能源", "数据中心", "算力", "电网", "储能", "液冷"] },
      { title: "产品与平台", keywords: ["苹果", "微软", "谷歌", "Meta", "亚马逊", "腾讯", "阿里", "字节跳动"] },
      { title: "开发者生态", keywords: ["开源", "GitHub", "云计算", "数据库", "安全漏洞", "开发工具"] },
    ]),
    suggestedSources: ["openai.com", "deepmind.google", "theverge.com", "techcrunch.com"],
  },
  {
    key: "ai",
    title: "AI",
    description: "模型、智能体、AI 产品和产业落地",
    searchTerms: ["人工智能", "大模型", "AI 产品", "智能体", "AI 最新新闻"],
    keywordGroups: createTopicKeywordGroups("ai", [
      { title: "模型公司", keywords: ["OpenAI", "Anthropic", "DeepSeek", "Google Gemini", "Meta Llama", "Mistral", "xAI", "智谱"] },
      { title: "模型能力", keywords: ["推理模型", "多模态", "语音模型", "视频生成", "长上下文", "Agent", "工具调用", "RAG"] },
      { title: "应用产品", keywords: ["ChatGPT", "Claude", "Cursor", "Perplexity", "Midjourney", "Sora", "AI 搜索", "AI 办公"] },
      { title: "产业落地", keywords: ["企业 AI", "AI 医疗", "AI 教育", "AI 金融", "AI 客服", "智能制造", "AI 营销", "AI 法律"] },
      { title: "基础设施", keywords: ["GPU", "推理成本", "数据中心", "模型蒸馏", "向量数据库", "MCP", "算力租赁", "边缘 AI"] },
      { title: "治理与风险", keywords: ["AI 安全", "版权", "监管", "模型评测", "幻觉", "隐私", "水印", "开源协议"] },
    ]),
    suggestedSources: ["openai.com", "anthropic.com", "deepmind.google", "artificialanalysis.ai"],
  },
  {
    key: "politics",
    title: "政治",
    description: "政策、选举、外交和公共治理",
    searchTerms: ["政策", "公共事务", "政府公开信息", "国际新闻", "重要政策"],
    keywordGroups: createTopicKeywordGroups("politics", [
      { title: "公共政策", keywords: ["监管", "财政政策", "产业政策", "公共治理", "税收", "移民"] },
      { title: "选举与政党", keywords: ["选举", "民调", "国会", "议会", "竞选", "政党"] },
      { title: "外交", keywords: ["外交", "峰会", "双边关系", "多边组织", "制裁", "条约"] },
      { title: "区域关注", keywords: ["美国", "欧盟", "中国", "日本", "印度", "东南亚"] },
      { title: "治理议题", keywords: ["数据安全", "反垄断", "气候政策", "公共预算", "城市治理", "司法"] },
      { title: "政策执行", keywords: ["听证会", "白皮书", "法案", "行政令", "监管处罚", "试点政策"] },
    ]),
  },
  {
    key: "world",
    title: "全球",
    description: "国际新闻、宏观经济和全球要闻",
    searchTerms: ["国际新闻", "宏观经济", "政策", "市场", "全球要闻"],
    keywordGroups: createTopicKeywordGroups("world", [
      { title: "宏观", keywords: ["美联储", "通胀", "利率", "就业", "GDP", "汇率"] },
      { title: "区域", keywords: ["欧洲", "中东", "东南亚", "拉美", "非洲", "日韩"] },
      { title: "产业链", keywords: ["供应链", "能源", "航运", "粮食", "半导体", "制造业"] },
      { title: "市场", keywords: ["全球市场", "大宗商品", "债券", "美元", "黄金", "油价"] },
      { title: "国际组织", keywords: ["联合国", "IMF", "世界银行", "WTO", "OPEC", "G7", "G20", "北约"] },
      { title: "突发事件", keywords: ["自然灾害", "停电", "罢工", "公共安全", "航空事故", "港口拥堵"] },
    ]),
  },
  {
    key: "football",
    title: "足球",
    description: "联赛、欧冠、国家队和转会",
    searchTerms: ["五大联赛", "欧冠", "国家队", "转会", "足球新闻", "比赛结果", "赛程"],
    keywordGroups: createTopicKeywordGroups("football", [
      { title: "欧洲赛事", keywords: ["欧冠", "欧联", "欧协联", "世俱杯", "欧洲杯", "欧预赛"] },
      { title: "西甲", keywords: ["巴萨", "皇马", "马竞", "毕尔巴鄂竞技", "皇家社会", "塞维利亚"] },
      { title: "英超", keywords: ["曼城", "利物浦", "阿森纳", "曼联", "切尔西", "热刺"] },
      { title: "德甲", keywords: ["拜仁", "多特蒙德", "勒沃库森", "莱比锡", "斯图加特", "法兰克福"] },
      { title: "意甲", keywords: ["国际米兰", "AC 米兰", "尤文图斯", "那不勒斯", "罗马", "拉齐奥"] },
      { title: "中超与国家队", keywords: ["中超", "国足", "上海海港", "上海申花", "山东泰山", "北京国安"] },
      { title: "国家队", keywords: ["巴西", "阿根廷", "法国", "英格兰", "德国", "西班牙"] },
      { title: "转会与球员", keywords: ["转会", "梅西", "C罗", "姆巴佩", "哈兰德", "亚马尔"] },
      { title: "赛程与数据", keywords: ["赛程", "积分榜", "伤病", "首发", "VAR", "射手榜", "助攻榜", "战术"] },
      { title: "亚洲足球", keywords: ["亚冠", "日本队", "韩国队", "J 联赛", "K 联赛", "沙特联"] },
    ]),
    suggestedSources: ["uefa.com", "fifa.com", "espn.com", "bbc.com/sport/football"],
  },
  {
    key: "finance",
    title: "财经",
    description: "市场、公司、宏观变量和资产价格",
    searchTerms: ["财经新闻", "宏观经济", "公司财报", "市场动态", "金融市场"],
    keywordGroups: createTopicKeywordGroups("finance", [
      { title: "市场", keywords: ["A 股", "港股", "美股", "债券", "黄金", "原油"] },
      { title: "宏观变量", keywords: ["美联储", "利率", "通胀", "汇率", "财政", "央行"] },
      { title: "公司", keywords: ["财报", "IPO", "并购", "回购", "分红", "评级"] },
      { title: "数字资产", keywords: ["比特币", "以太坊", "ETF", "稳定币", "链上数据", "监管"] },
      { title: "行业", keywords: ["银行", "保险", "券商", "房地产", "新能源车", "半导体", "医药", "消费"] },
      { title: "风险", keywords: ["债务", "违约", "裁员", "现金流", "汇兑损益", "减值", "诉讼", "审计"] },
    ]),
    suggestedSources: ["reuters.com", "bloomberg.com", "cnbc.com", "ft.com"],
  },
  {
    key: "business",
    title: "商业",
    description: "公司经营、消费品牌、并购和行业变化",
    searchTerms: ["商业新闻", "公司动态", "消费市场", "并购", "行业趋势"],
    keywordGroups: createTopicKeywordGroups("business", [
      { title: "公司动作", keywords: ["创业公司", "并购", "裁员", "融资", "上市", "管理层"] },
      { title: "消费", keywords: ["消费品牌", "新零售", "餐饮", "美妆", "服饰", "会员制"] },
      { title: "平台", keywords: ["电商", "本地生活", "短视频", "直播", "云服务", "广告"] },
      { title: "全球化", keywords: ["出海", "供应链", "跨境电商", "海外市场", "关税", "本地化"] },
      { title: "组织管理", keywords: ["CEO", "董事会", "组织调整", "薪酬", "股权激励", "战略发布"] },
      { title: "行业变化", keywords: ["价格战", "渠道", "库存", "品牌升级", "加盟", "私域"] },
    ]),
    suggestedSources: ["reuters.com/business", "cnbc.com/business", "ft.com/companies", "wsj.com/business"],
  },
  {
    key: "health",
    title: "健康",
    description: "医疗、公共卫生、运动和生活方式",
    searchTerms: ["健康新闻", "医疗科技", "公共卫生", "新药", "运动健康"],
    keywordGroups: createTopicKeywordGroups("health", [
      { title: "医疗", keywords: ["新药", "临床试验", "疫苗", "医保", "医院", "罕见病"] },
      { title: "科技", keywords: ["医疗 AI", "可穿戴设备", "基因检测", "远程医疗", "手术机器人", "数字疗法"] },
      { title: "生活方式", keywords: ["睡眠", "健身", "营养", "心理健康", "减脂", "抗衰"] },
      { title: "公共卫生", keywords: ["流感", "传染病", "空气质量", "食品安全", "老龄化", "慢病管理"] },
      { title: "疾病关注", keywords: ["癌症", "糖尿病", "心血管", "阿尔茨海默病", "抑郁症", "过敏"] },
      { title: "医疗产业", keywords: ["药企", "医疗器械", "医保谈判", "创新药", "仿制药", "互联网医院"] },
    ]),
    suggestedSources: ["who.int", "nih.gov", "nejm.org", "thelancet.com"],
  },
  {
    key: "travel",
    title: "旅游",
    description: "航线、签证、目的地和旅行消费",
    searchTerms: ["旅游新闻", "航线", "签证", "酒店", "目的地", "旅行消费"],
    keywordGroups: createTopicKeywordGroups("travel", [
      { title: "出行政策", keywords: ["签证", "免签", "入境政策", "海关", "退税", "旅行保险"] },
      { title: "交通住宿", keywords: ["航线", "机票", "高铁", "邮轮", "酒店", "民宿"] },
      { title: "目的地", keywords: ["日本", "泰国", "欧洲旅行", "新加坡", "澳洲", "新疆"] },
      { title: "旅行方式", keywords: ["城市周末", "亲子游", "自驾", "徒步", "海岛", "滑雪"] },
      { title: "价格趋势", keywords: ["机票价格", "酒店价格", "旺季", "淡季", "汇率", "旅游消费"] },
      { title: "体验主题", keywords: ["美食", "博物馆", "演唱会旅行", "温泉", "露营", "摄影"] },
    ]),
  },
  {
    key: "science",
    title: "科学",
    description: "航天、气候、生物技术和科研突破",
    searchTerms: ["科学新闻", "科研突破", "航天", "气候", "生物技术"],
    keywordGroups: createTopicKeywordGroups("science", [
      { title: "宇宙与航天", keywords: ["航天", "火星", "月球", "卫星", "天文", "深空探测"] },
      { title: "生命科学", keywords: ["生物技术", "基因编辑", "脑科学", "疫苗", "细胞疗法", "蛋白质"] },
      { title: "地球科学", keywords: ["气候", "海洋", "极端天气", "地震", "碳捕集", "生态"] },
      { title: "前沿物理", keywords: ["量子", "核聚变", "粒子物理", "材料科学", "科研论文", "诺奖"] },
      { title: "科研机构", keywords: ["NASA", "ESA", "中科院", "Nature", "Science", "arXiv"] },
      { title: "科学政策", keywords: ["科研经费", "学术诚信", "开放获取", "论文撤稿", "人才计划", "实验室"] },
    ]),
    suggestedSources: ["nature.com", "science.org", "nasa.gov", "esa.int"],
  },
  {
    key: "sports",
    title: "体育",
    description: "篮球、网球、赛车和综合赛事",
    searchTerms: ["体育新闻", "NBA", "网球", "F1", "综合赛事", "比赛结果"],
    keywordGroups: createTopicKeywordGroups("sports", [
      { title: "篮球", keywords: ["NBA", "CBA", "季后赛", "湖人", "勇士", "中国男篮"] },
      { title: "网球", keywords: ["网球", "大满贯", "郑钦文", "德约科维奇", "阿尔卡拉斯", "辛纳"] },
      { title: "赛车", keywords: ["F1", "法拉利", "红牛", "梅赛德斯", "迈凯伦", "分站赛"] },
      { title: "综合", keywords: ["奥运", "电竞", "斯诺克", "羽毛球", "乒乓球", "田径"] },
      { title: "足球以外赛事", keywords: ["排球", "游泳", "体操", "格斗", "马拉松", "冰雪运动"] },
      { title: "赛事运营", keywords: ["转播权", "赞助", "票务", "商业价值", "伤病报告", "禁赛"] },
    ]),
  },
  {
    key: "culture",
    title: "文化",
    description: "电影、图书、音乐、展览和流媒体",
    searchTerms: ["文化新闻", "电影", "图书", "音乐", "展览", "流媒体"],
    keywordGroups: createTopicKeywordGroups("culture", [
      { title: "影视", keywords: ["电影", "剧集", "票房", "奥斯卡", "戛纳", "流媒体"] },
      { title: "阅读", keywords: ["图书", "出版", "文学奖", "非虚构", "科幻", "漫画"] },
      { title: "艺术", keywords: ["展览", "博物馆", "当代艺术", "拍卖", "设计", "建筑"] },
      { title: "音乐", keywords: ["音乐", "演唱会", "音乐节", "古典乐", "独立音乐", "专辑"] },
      { title: "内容产业", keywords: ["版权", "院线", "短剧", "播客", "游戏改编", "IP"] },
      { title: "城市文化", keywords: ["书店", "剧场", "公共艺术", "文化遗产", "非遗", "艺术节"] },
    ]),
  },
  {
    key: "education",
    title: "教育",
    description: "学校、考试、在线学习和教育政策",
    searchTerms: ["教育新闻", "学校", "考试", "在线学习", "教育政策"],
    keywordGroups: createTopicKeywordGroups("education", [
      { title: "升学考试", keywords: ["高考", "考研", "中考", "考试", "招生", "录取"] },
      { title: "高等教育", keywords: ["高校", "大学排名", "科研", "学科建设", "就业", "奖学金"] },
      { title: "国际教育", keywords: ["留学", "签证", "托福", "雅思", "海外大学", "交换项目"] },
      { title: "学习方式", keywords: ["AI 教育", "在线课程", "职业教育", "终身学习", "编程教育", "素质教育"] },
      { title: "学校治理", keywords: ["校园安全", "教师招聘", "学费", "双减", "教材", "教育公平"] },
      { title: "就业衔接", keywords: ["实习", "校招", "职业资格", "产教融合", "技能培训", "就业率"] },
    ]),
  },
  {
    key: "auto",
    title: "汽车",
    description: "新能源车、智能驾驶、车企和供应链",
    searchTerms: ["汽车新闻", "新能源车", "智能驾驶", "车企", "汽车供应链"],
    keywordGroups: createTopicKeywordGroups("auto", [
      { title: "车企", keywords: ["特斯拉", "比亚迪", "蔚来", "小鹏", "理想", "小米汽车", "奔驰", "宝马"] },
      { title: "新能源", keywords: ["电动车", "插混", "固态电池", "充电桩", "换电", "续航", "电池回收", "宁德时代"] },
      { title: "智能驾驶", keywords: ["自动驾驶", "辅助驾驶", "Robotaxi", "激光雷达", "高阶智驾", "车机系统", "芯片", "地图"] },
      { title: "市场", keywords: ["销量", "价格战", "出口", "召回", "补贴", "二手车", "经销商", "车险"] },
      { title: "供应链", keywords: ["零部件", "轮胎", "座舱", "电机", "热管理", "轻量化", "车规芯片", "工厂"] },
    ]),
    suggestedSources: ["autonews.com", "electrek.co", "insideevs.com"],
  },
  {
    key: "energy",
    title: "能源",
    description: "电力、油气、储能、光伏和能源政策",
    searchTerms: ["能源新闻", "电力", "油气", "储能", "光伏", "能源政策"],
    keywordGroups: createTopicKeywordGroups("energy", [
      { title: "电力", keywords: ["电网", "电价", "火电", "水电", "核电", "虚拟电厂", "用电负荷", "输配电"] },
      { title: "新能源", keywords: ["光伏", "风电", "储能", "氢能", "海上风电", "逆变器", "硅料", "组件"] },
      { title: "传统能源", keywords: ["原油", "天然气", "煤炭", "炼化", "LNG", "OPEC", "油价", "页岩油"] },
      { title: "政策与市场", keywords: ["碳交易", "绿电", "补贴", "电力市场化", "容量电价", "能耗双控", "碳关税", "ESG"] },
    ]),
  },
  {
    key: "consumer",
    title: "消费",
    description: "餐饮、零售、品牌、价格和消费趋势",
    searchTerms: ["消费新闻", "零售", "餐饮", "消费品牌", "消费趋势"],
    keywordGroups: createTopicKeywordGroups("consumer", [
      { title: "餐饮", keywords: ["咖啡", "茶饮", "火锅", "快餐", "预制菜", "外卖", "米其林", "连锁餐饮"] },
      { title: "零售", keywords: ["超市", "便利店", "会员店", "折扣店", "奥特莱斯", "免税", "百货", "即时零售"] },
      { title: "品牌", keywords: ["美妆", "服饰", "运动品牌", "奢侈品", "家居", "母婴", "宠物", "潮玩"] },
      { title: "价格与人群", keywords: ["性价比", "高端化", "下沉市场", "年轻人", "银发消费", "国货", "价格战", "消费券"] },
    ]),
  },
  {
    key: "gaming",
    title: "游戏",
    description: "游戏产品、电竞、平台和行业监管",
    searchTerms: ["游戏新闻", "电竞", "游戏行业", "新游", "游戏公司"],
    keywordGroups: createTopicKeywordGroups("gaming", [
      { title: "公司平台", keywords: ["腾讯游戏", "网易游戏", "米哈游", "Steam", "任天堂", "索尼", "微软 Xbox", "Epic"] },
      { title: "产品", keywords: ["新游", "手游", "主机游戏", "独立游戏", "开放世界", "二次元", "买断制", "内购"] },
      { title: "电竞", keywords: ["英雄联盟", "DOTA2", "王者荣耀", "CS2", "Valorant", "战队", "赛事", "转会"] },
      { title: "行业", keywords: ["版号", "流水", "出海", "云游戏", "游戏引擎", "AI NPC", "反作弊", "直播"] },
    ]),
  },
  {
    key: "law",
    title: "法律",
    description: "法律政策、司法案例、合规和消费者权益",
    searchTerms: ["法律新闻", "司法", "合规", "消费者权益", "法律政策"],
    keywordGroups: createTopicKeywordGroups("law", [
      { title: "领域", keywords: ["劳动法", "合同", "知识产权", "数据合规", "反垄断", "消费者权益", "公司法", "税法"] },
      { title: "司法", keywords: ["判决", "案例", "最高法", "检察院", "仲裁", "诉讼", "执行", "行政处罚"] },
      { title: "行业合规", keywords: ["平台合规", "金融合规", "医疗合规", "广告法", "隐私政策", "网络安全", "出海合规", "制裁"] },
      { title: "个人权益", keywords: ["租房", "劳动仲裁", "社保", "交通事故", "消费维权", "个人信息", "婚姻家事", "遗产"] },
    ]),
  },
  {
    key: "career",
    title: "职场",
    description: "招聘、薪酬、组织变化和职业发展",
    searchTerms: ["职场新闻", "招聘", "薪酬", "裁员", "职业发展"],
    keywordGroups: createTopicKeywordGroups("career", [
      { title: "招聘市场", keywords: ["校招", "社招", "实习", "远程办公", "灵活用工", "猎头", "岗位需求", "人才缺口"] },
      { title: "薪酬福利", keywords: ["薪资", "年终奖", "期权", "福利", "社保", "个税", "涨薪", "降薪"] },
      { title: "组织变化", keywords: ["裁员", "组织调整", "并岗", "外包", "管理层", "绩效", "工时", "劳动争议"] },
      { title: "技能", keywords: ["AI 技能", "编程", "英语", "数据分析", "产品经理", "销售", "管理", "职业资格"] },
    ]),
  },
  {
    key: "parenting",
    title: "亲子",
    description: "育儿、教育、儿童健康和家庭消费",
    searchTerms: ["亲子新闻", "育儿", "儿童健康", "家庭教育", "亲子消费"],
    keywordGroups: createTopicKeywordGroups("parenting", [
      { title: "成长健康", keywords: ["儿童健康", "疫苗", "近视", "睡眠", "身高", "过敏", "心理健康", "运动"] },
      { title: "教育陪伴", keywords: ["幼儿园", "小学", "阅读", "英语启蒙", "数学思维", "兴趣班", "研学", "家庭教育"] },
      { title: "家庭消费", keywords: ["母婴", "奶粉", "玩具", "童装", "安全座椅", "儿童食品", "亲子游", "儿童保险"] },
      { title: "政策安全", keywords: ["生育政策", "托育", "校园安全", "未成年人保护", "儿童用药", "网络沉迷", "校外培训", "食品安全"] },
    ]),
  },
  {
    key: "real_estate",
    title: "房产",
    description: "楼市政策、租房、城市更新和地产公司",
    searchTerms: ["房产新闻", "楼市", "租房", "房地产政策", "城市更新"],
    keywordGroups: createTopicKeywordGroups("real_estate", [
      { title: "市场", keywords: ["房价", "成交量", "新房", "二手房", "租金", "土地拍卖", "库存", "去化"] },
      { title: "政策", keywords: ["限购", "房贷利率", "公积金", "保障房", "城中村改造", "契税", "首付比例", "认房不认贷"] },
      { title: "公司", keywords: ["万科", "保利", "绿城", "龙湖", "华润置地", "物业", "债务重组", "交付"] },
      { title: "居住", keywords: ["租房", "长租公寓", "学区房", "装修", "旧改", "社区商业", "通勤", "城市更新"] },
    ]),
  },
  {
    key: "city_life",
    title: "城市生活",
    description: "本地政策、交通、公共服务和生活消费",
    searchTerms: ["城市新闻", "本地生活", "公共服务", "交通", "城市政策"],
    keywordGroups: createTopicKeywordGroups("city_life", [
      { title: "交通", keywords: ["地铁", "公交", "高铁", "机场", "限行", "停车", "共享单车", "道路施工"] },
      { title: "公共服务", keywords: ["医保", "社保", "公积金", "户籍", "居住证", "政务服务", "学校", "医院"] },
      { title: "城市更新", keywords: ["商圈", "公园", "图书馆", "体育场馆", "老旧小区", "夜经济", "社区", "市集"] },
      { title: "生活安全", keywords: ["天气预警", "停水停电", "消防", "食品抽检", "治安", "应急", "噪音", "垃圾分类"] },
    ]),
  },
  {
    key: "food_safety",
    title: "食品安全",
    description: "食品监管、品牌召回、营养和餐饮安全",
    searchTerms: ["食品安全", "食品监管", "食品召回", "餐饮安全", "营养"],
    keywordGroups: createTopicKeywordGroups("food_safety", [
      { title: "监管", keywords: ["抽检", "召回", "处罚", "市场监管", "添加剂", "农残", "标签", "进口食品"] },
      { title: "品类", keywords: ["乳制品", "肉类", "水产", "预制菜", "饮料", "保健品", "零食", "外卖"] },
      { title: "健康", keywords: ["营养", "控糖", "反式脂肪", "盐摄入", "蛋白质", "过敏原", "儿童食品", "减脂餐"] },
      { title: "餐饮", keywords: ["后厨", "连锁餐饮", "学校食堂", "团餐", "卫生", "冷链", "保质期", "明厨亮灶"] },
    ]),
  },
  {
    key: "climate",
    title: "气候",
    description: "极端天气、减排、环境和气候政策",
    searchTerms: ["气候新闻", "极端天气", "减排", "环境", "气候政策"],
    keywordGroups: createTopicKeywordGroups("climate", [
      { title: "天气事件", keywords: ["高温", "暴雨", "台风", "洪水", "干旱", "山火", "寒潮", "厄尔尼诺"] },
      { title: "政策市场", keywords: ["碳中和", "碳交易", "碳关税", "减排", "COP", "绿色金融", "ESG", "气候披露"] },
      { title: "环境", keywords: ["空气质量", "水污染", "塑料污染", "生物多样性", "垃圾处理", "生态修复", "海洋", "森林"] },
      { title: "产业", keywords: ["清洁能源", "储能", "电动车", "低碳建筑", "绿色航运", "CCUS", "循环经济", "环保设备"] },
    ]),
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

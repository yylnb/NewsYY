import type { DailyBrief } from "@/lib/brief/types";

export function createMockBrief(date: string): DailyBrief {
  return {
    date,
    title: "AI、全球要闻与足球每日晨报",
    openingSummary:
      "今天的示例晨报用于打通第 0 版页面和接口结构。正式版本会接入智谱搜索、DeepSeek 生成和 Resend 邮件发送。",
    sections: [
      {
        key: "ai",
        title: "AI",
        items: [
          {
            title: "AI 应用开发进入更强调工作流整合的新阶段",
            summary: "行业焦点从单点模型能力转向完整流程、成本控制和稳定交付。",
            whyItMatters: "这决定了晨报产品后续应该优先建设端到端链路，而不是孤立能力演示。",
            sourceName: "Mock Source",
            sourceUrl: "https://example.com/ai",
          },
          {
            title: "前端工程重新强调可观测性和接口边界",
            summary: "从一开始定义状态、错误码和预览结构，可以明显降低后续返工成本。",
            whyItMatters: "这正对应当前项目第 0 版的核心目标。",
            sourceName: "Mock Source",
            sourceUrl: "https://example.com/ai-2",
          },
          {
            title: "邮件型产品更依赖模板稳定性而不是炫技 UI",
            summary: "高可读性和明确反馈比复杂交互更重要。",
            whyItMatters: "这会直接影响晨报发送结果的理解成本。",
            sourceName: "Mock Source",
            sourceUrl: "https://example.com/ai-3",
          },
        ],
      },
      {
        key: "global_news",
        title: "全球要闻",
        items: [
          {
            title: "全球新闻产品继续竞争信息筛选效率",
            summary: "用户更看重可信来源和摘要质量，而不是海量内容堆叠。",
            whyItMatters: "晨报的产品价值在于替用户做第一轮筛选。",
            sourceName: "Mock Source",
            sourceUrl: "https://example.com/global-news",
          },
          {
            title: "宏观与地缘议题推动每日资讯场景稳定增长",
            summary: "早间快速阅读需求持续存在，尤其适合固定栏目化输出。",
            whyItMatters: "这为 AI、全球要闻、足球三分区结构提供了合理性。",
            sourceName: "Mock Source",
            sourceUrl: "https://example.com/global-news-2",
          },
          {
            title: "结构化摘要成为跨平台分发的基础格式",
            summary: "一份结构化内容既能发邮件，也能复用到网页和归档页面。",
            whyItMatters: "这会影响后续第二版的历史记录设计。",
            sourceName: "Mock Source",
            sourceUrl: "https://example.com/global-news-3",
          },
        ],
      },
      {
        key: "football",
        title: "足球",
        items: [
          {
            title: "赛事资讯更适合短摘要和来源直链",
            summary: "比赛结果、赛程变动和转会消息需要高密度、低废话表达。",
            whyItMatters: "足球栏目最能检验晨报对“快读”的执行力。",
            sourceName: "Mock Source",
            sourceUrl: "https://example.com/football",
          },
          {
            title: "栏目化展示能降低读者切换主题的认知负担",
            summary: "按 AI、全球要闻、足球拆栏，比时间线式混排更稳定。",
            whyItMatters: "这与文档规定的固定邮件结构一致。",
            sourceName: "Mock Source",
            sourceUrl: "https://example.com/football-2",
          },
          {
            title: "预览区优先展示标题、摘要和来源链接",
            summary: "第一版不需要复杂统计或互动，只需要让用户确认内容是否成型。",
            whyItMatters: "这决定了当前首页的功能取舍。",
            sourceName: "Mock Source",
            sourceUrl: "https://example.com/football-3",
          },
        ],
      },
    ],
    finalTakeaway: "第 0 版的重点不是把服务接通，而是把前后端结构、状态流和开发边界先压实。",
  };
}

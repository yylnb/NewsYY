import type { UserBriefPreferences } from "@/lib/auth/types";
import type { DailyBrief, SendBriefStatus, StepState } from "@/lib/brief/types";

export const STEP_DEFINITIONS = [
  { key: "searching", label: "Search", copy: "检索候选新闻并准备素材" },
  { key: "generating", label: "Generate", copy: "生成结构化晨报内容" },
  { key: "rendering", label: "Render", copy: "整理 HTML 与预览排版" },
  { key: "sending", label: "Send", copy: "发送邮件并记录结果" },
] as const;

export const INITIAL_BRIEF: DailyBrief = {
  date: "等待生成",
  title: "更贴近你注意力的每日晨报",
  openingSummary: "工作台发送成功后，最近一次晨报会显示在这里。",
  sections: [
    {
      key: "tech",
      title: "科技",
      items: [
        {
          title: "等待生成内容",
          summary: "这里会展示最近一次晨报中的科技条目。",
          whyItMatters: "你可以先在首页完成邮箱注册，再到偏好页调节输出方向。",
          sourceName: "系统占位",
          sourceUrl: "#",
        },
      ],
    },
    {
      key: "world",
      title: "全球",
      items: [
        {
          title: "等待生成内容",
          summary: "全球栏目会保持中性检索与稳定回退策略。",
          whyItMatters: "这样能减少外部搜索被拦截的概率。",
          sourceName: "系统占位",
          sourceUrl: "#",
        },
      ],
    },
    {
      key: "football",
      title: "足球",
      items: [
        {
          title: "等待生成内容",
          summary: "足球栏目会根据你的偏好提高相关内容权重。",
          whyItMatters: "不同用户可以在同样结构下得到不同重心。",
          sourceName: "系统占位",
          sourceUrl: "#",
        },
      ],
    },
  ],
  finalTakeaway: "先把入口做轻，把工作流拆开，整个产品会更顺手。",
};

export const DEFAULT_PREFERENCES: UserBriefPreferences = {
  topicPreset: "balanced",
  includeKeywords: "",
  excludeKeywords: "",
  contentStyle: "brief",
};

export const TOPIC_OPTIONS = [
  { value: "balanced", label: "均衡覆盖", description: "科技、全球、足球保持平衡。" },
  { value: "tech_focus", label: "科技优先", description: "提高 AI、芯片、产品发布相关内容的权重。" },
  { value: "world_focus", label: "全球优先", description: "更偏宏观、政策、市场动态。" },
  { value: "football_focus", label: "足球优先", description: "更偏比赛、转会、赛程与球队动态。" },
] as const;

export const STYLE_OPTIONS = [
  { value: "brief", label: "简报型", description: "适合早晨快速读完。" },
  { value: "deep", label: "深读型", description: "会保留更多背景与解释。" },
  { value: "investment", label: "投资型", description: "更强调市场与商业影响。" },
  { value: "football", label: "足球专版", description: "明显提高足球线索和语气比重。" },
] as const;

export function resolveStepState(index: number, status: SendBriefStatus): StepState {
  const activeIndexByStatus: Record<Exclude<SendBriefStatus, "idle" | "sent" | "failed">, number> = {
    searching: 0,
    generating: 1,
    rendering: 2,
    sending: 3,
  };

  if (status === "idle") {
    return "pending";
  }

  if (status === "sent") {
    return "done";
  }

  if (status === "failed") {
    return index === 3 ? "failed" : "done";
  }

  const activeIndex = activeIndexByStatus[status];

  if (index < activeIndex) {
    return "done";
  }

  if (index === activeIndex) {
    return "active";
  }

  return "pending";
}

export function isPending(status: SendBriefStatus) {
  return status === "searching" || status === "generating" || status === "rendering" || status === "sending";
}

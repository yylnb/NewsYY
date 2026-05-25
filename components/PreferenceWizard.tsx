"use client";

import { useEffect, useMemo, useState } from "react";
import type { Dispatch, SetStateAction } from "react";
import type {
  MeResponse,
  PreferenceSuggestionsResponse,
  PreferencesResponse,
  PublicUser,
  UserBriefPreferences,
} from "@/lib/auth/types";
import {
  BRIEF_TOPIC_CATEGORIES,
  MAX_SELECTED_TOPICS,
  decodeTopicPreset,
  encodeTopicPreset,
  getTopicByKey,
  type BriefTopic,
} from "@/lib/brief/topic-config";
import { getTopicKeywordLabel } from "@/lib/brief/keyword-source-config";

const DEFAULT_PREFERENCES: UserBriefPreferences = {
  topicPreset: encodeTopicPreset(["ai", "global_news", "football"]),
  includeKeywords: "",
  excludeKeywords: "",
  contentStyle: "brief",
  promptAssistEnabled: false,
  preferenceSummary: "",
  preferredSources: "",
};

const STYLE_OPTIONS = [
  { value: "brief", label: "摘要型", copy: "每个主题 2 条，适合早上快速扫读。" },
  { value: "standard", label: "标准型", copy: "每个主题 4 条，兼顾覆盖和可读性。" },
  { value: "deep", label: "深度型", copy: "每个主题 6 条，保留更多背景和后续观察。" },
] as const;

export function PreferenceWizard({ apiBaseUrl }: { apiBaseUrl: string }) {
  const [authToken, setAuthToken] = useState("");
  const [user, setUser] = useState<PublicUser | null>(null);
  const [preferences, setPreferences] = useState<UserBriefPreferences>(DEFAULT_PREFERENCES);
  const [stepIndex, setStepIndex] = useState(0);
  const [keywordRows, setKeywordRows] = useState<string[]>([]);
  const [loadStatus, setLoadStatus] = useState<"loading" | "ready" | "failed">("loading");
  const [saveStatus, setSaveStatus] = useState<"idle" | "saving" | "failed">("idle");
  const [suggestionStatus, setSuggestionStatus] = useState<"idle" | "loading" | "failed">("idle");
  const [suggestedKeywords, setSuggestedKeywords] = useState<string[]>([]);
  const [suggestedSummary, setSuggestedSummary] = useState("");
  const [message, setMessage] = useState("正在读取登录状态。");

  useEffect(() => {
    const storedToken = window.localStorage.getItem("newsyy.authToken") ?? "";

    if (!storedToken) {
      setLoadStatus("failed");
      setMessage("请先在发送台用邮箱登录，再回来设置偏好。");
      return;
    }

    setAuthToken(storedToken);
    loadCurrentUser(storedToken);
  }, []);

  const selectedTopicKeys = useMemo(() => decodeTopicPreset(preferences.topicPreset), [preferences.topicPreset]);
  const selectedTopics = useMemo(
    () => selectedTopicKeys.map((key) => getTopicByKey(key)).filter((topic): topic is BriefTopic => Boolean(topic)),
    [selectedTopicKeys],
  );
  const selectedKeywordSet = useMemo(
    () => new Set(parseKeywordText(preferences.includeKeywords)),
    [preferences.includeKeywords],
  );
  const topicStepCount = selectedTopics.length;
  const finalStepIndex = topicStepCount + 1;
  const totalSteps = finalStepIndex + 1;
  const currentTopic = stepIndex > 0 && stepIndex <= topicStepCount ? selectedTopics[stepIndex - 1] : null;

  async function loadCurrentUser(token: string) {
    try {
      const response = await fetch(toApiUrl(apiBaseUrl, "/api/me"), {
        headers: {
          Authorization: `Bearer ${token}`,
        },
        cache: "no-store",
      });
      const payload = (await response.json()) as MeResponse;

      if (!payload.ok) {
        throw new Error(payload.message);
      }

      setUser(payload.user);
      setPreferences(payload.user.preferences);
      setKeywordRows(parseKeywordText(payload.user.preferences.includeKeywords));
      setLoadStatus("ready");
      setMessage("偏好已载入。");
    } catch (error) {
      window.localStorage.removeItem("newsyy.authToken");
      setAuthToken("");
      setUser(null);
      setLoadStatus("failed");
      setMessage(error instanceof Error ? error.message : "登录会话失效，请重新登录。");
    }
  }

  async function savePreferences() {
    if (!authToken || !user) {
      return;
    }

    setSaveStatus("saving");
    setMessage("");

    try {
      const response = await fetch(toApiUrl(apiBaseUrl, "/api/preferences"), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify(preferences),
      });
      const payload = (await response.json()) as PreferencesResponse;

      if (!payload.ok) {
        throw new Error(payload.message);
      }

      setUser(payload.user);
      setPreferences(payload.preferences);
      setKeywordRows(parseKeywordText(payload.preferences.includeKeywords));
      setSaveStatus("idle");
      setMessage("偏好已保存，下一次发送会按这套问卷结果生成。");
    } catch (error) {
      setSaveStatus("failed");
      setMessage(error instanceof Error ? error.message : "偏好保存失败");
    }
  }

  async function requestPreferenceSuggestions() {
    if (!authToken || !user) {
      return;
    }

    setSuggestionStatus("loading");
    setMessage("");

    try {
      const response = await fetch(toApiUrl(apiBaseUrl, "/api/preferences/suggestions"), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify(preferences),
      });
      const payload = (await response.json()) as PreferenceSuggestionsResponse;

      if (!payload.ok) {
        throw new Error(payload.message);
      }

      setSuggestedKeywords(payload.keywords);
      setSuggestedSummary(payload.preferenceSummary);
      setSuggestionStatus("idle");
      setMessage("AI 已生成建议，确认后可以应用到偏好。");
    } catch (error) {
      setSuggestionStatus("failed");
      setMessage(error instanceof Error ? error.message : "AI 偏好建议生成失败");
    }
  }

  function applyPreferenceSuggestions() {
    const nextKeywords = dedupeKeywords([...parseKeywordText(preferences.includeKeywords), ...suggestedKeywords]);

    setPreferences((current) => ({
      ...current,
      includeKeywords: serializeKeywords(nextKeywords),
      preferenceSummary: suggestedSummary,
    }));
    setKeywordRows(nextKeywords);
    setSuggestedKeywords([]);
    setSuggestedSummary("");
    setMessage("AI 建议已应用到关键词和偏好摘要。");
  }

  function toggleTopic(topicKey: string) {
    setPreferences((current) => {
      const currentKeys = decodeTopicPreset(current.topicPreset);
      const isSelected = currentKeys.includes(topicKey);
      const nextKeys = isSelected
        ? currentKeys.filter((key) => key !== topicKey)
        : [...currentKeys, topicKey].slice(0, MAX_SELECTED_TOPICS);

      return {
        ...current,
        topicPreset: encodeTopicPreset(nextKeys),
      };
    });
  }

  function toggleKeyword(keyword: string) {
    setPreferences((current) => {
      const keywords = parseKeywordText(current.includeKeywords);
      const nextKeywords = keywords.includes(keyword)
        ? keywords.filter((item) => item !== keyword)
        : [...keywords, keyword];

      setKeywordRows(nextKeywords);
      return {
        ...current,
        includeKeywords: serializeKeywords(nextKeywords),
      };
    });
  }

  function addKeywordRow() {
    setKeywordRows((rows) => [...rows, ""]);
  }

  function updateKeywordRow(index: number, value: string) {
    const nextKeywords = keywordRows.map((keyword, keywordIndex) => (keywordIndex === index ? value : keyword));
    setKeywordRows(nextKeywords);
    setPreferences((current) => ({
      ...current,
      includeKeywords: serializeKeywords(nextKeywords),
    }));
  }

  function removeKeywordRow(index: number) {
    const nextKeywords = keywordRows.filter((_, keywordIndex) => keywordIndex !== index);
    setKeywordRows(nextKeywords);
    setPreferences((current) => ({
      ...current,
      includeKeywords: serializeKeywords(nextKeywords),
    }));
  }

  function goNext() {
    setStepIndex((current) => Math.min(current + 1, finalStepIndex));
  }

  function goBack() {
    setStepIndex((current) => Math.max(current - 1, 0));
  }

  return (
    <div className="app-shell app-frame product-frame">
      <header className="site-nav glass-panel">
        <a className="brand-lockup" href="/">
          <span className="brand-mark">晨</span>
          <span>每日晨报</span>
        </a>
        <nav className="nav-links" aria-label="主导航">
          <a href="/">发送台</a>
          <a href="/preferences">偏好问卷</a>
          <a href="/history">发送记录</a>
          <a href="/admin">管理后台</a>
        </nav>
        <span className="env-chip">{user ? "偏好设置" : "等待登录"}</span>
      </header>

      <main className="preference-page">
        <section className="page-intro">
          <div className="section-heading">
            <span className="section-kicker">Preference Survey</span>
            <h1>一页一页选出你真正想看的晨报</h1>
            <p>不用自己想关键词。先选大方向，再在每个主题里点选具体板块和关键词。</p>
          </div>
          <div className="intro-meta-card">
            <span>Progress</span>
            <strong>{loadStatus === "ready" ? `${stepIndex + 1} / ${totalSteps}` : "未开始"}</strong>
          </div>
        </section>

        {loadStatus !== "ready" ? (
          <section className="panel preference-wizard-panel">
            <div className="status-message" data-status={loadStatus === "failed" ? "warning" : "success"}>
              {message}
            </div>
            <div className="button-row">
              <a className="primary-button state-transition" href="/">
                返回发送台
              </a>
            </div>
          </section>
        ) : (
          <section className="preference-wizard-layout">
            <aside className="panel wizard-sidebar">
              <div className="stack-sm">
                <p className="meta-text">当前用户</p>
                <strong>{user?.email}</strong>
              </div>
              <ol className="wizard-step-list">
                <li data-active={stepIndex === 0}>选择主题</li>
                {selectedTopics.map((topic, index) => (
                  <li key={topic.key} data-active={stepIndex === index + 1}>
                    {topic.title}
                  </li>
                ))}
                <li data-active={stepIndex === finalStepIndex}>确认保存</li>
              </ol>
              <div className="selected-keyword-box">
                <span className="field-label">已选关键词</span>
                <p>{parseKeywordText(preferences.includeKeywords).join("，") || "还没有选择关键词"}</p>
              </div>
            </aside>

            <section className="panel preference-wizard-panel">
              {stepIndex === 0 ? (
                <TopicSelectionStep
                  selectedTopicKeys={selectedTopicKeys}
                  onToggleTopic={toggleTopic}
                />
              ) : null}

              {currentTopic ? (
                <TopicKeywordStep
                  topic={currentTopic}
                  selectedKeywordSet={selectedKeywordSet}
                  keywordRows={keywordRows}
                  onToggleKeyword={toggleKeyword}
                  onAddKeywordRow={addKeywordRow}
                  onUpdateKeywordRow={updateKeywordRow}
                  onRemoveKeywordRow={removeKeywordRow}
                />
              ) : null}

              {stepIndex === finalStepIndex ? (
                <FinalStep
                  preferences={preferences}
                  selectedTopics={selectedTopics}
                  saveStatus={saveStatus}
                  suggestionStatus={suggestionStatus}
                  message={message}
                  suggestedKeywords={suggestedKeywords}
                  suggestedSummary={suggestedSummary}
                  onChangePreferences={setPreferences}
                  onRequestSuggestions={requestPreferenceSuggestions}
                  onApplySuggestions={applyPreferenceSuggestions}
                  onSave={savePreferences}
                />
              ) : null}

              <div className="wizard-footer">
                <button className="secondary-button state-transition" type="button" onClick={goBack} disabled={stepIndex === 0}>
                  上一步
                </button>
                {stepIndex < finalStepIndex ? (
                  <button className="primary-button state-transition" type="button" onClick={goNext}>
                    确定，继续
                  </button>
                ) : (
                  <a className="secondary-button state-transition" href="/">
                    回到发送台
                  </a>
                )}
              </div>
            </section>
          </section>
        )}
      </main>
    </div>
  );
}

function TopicSelectionStep({
  selectedTopicKeys,
  onToggleTopic,
}: {
  selectedTopicKeys: string[];
  onToggleTopic: (topicKey: string) => void;
}) {
  return (
    <div className="stack-lg">
      <div className="section-heading">
        <span className="section-kicker">Step 1</span>
        <h2 className="section-title">先选你想覆盖的大主题</h2>
        <p className="body-copy">最多选择 {MAX_SELECTED_TOPICS} 个。后面会逐个主题询问更具体的关键词。</p>
      </div>
      <div className="topic-choice-grid large-topic-grid" role="group" aria-label="主题选择">
        {BRIEF_TOPIC_CATEGORIES.map((category) => (
          <section className="topic-category-card" key={category.key}>
            <div className="stack-sm">
              <h3>{category.title}</h3>
              <p>{category.description}</p>
            </div>
            <div className="topic-choice-grid nested-topic-grid" role="group" aria-label={category.title}>
              {category.themes.map((topic) => {
                const isSelected = selectedTopicKeys.includes(topic.key);
                const wouldExceedLimit = !isSelected && selectedTopicKeys.length >= MAX_SELECTED_TOPICS;

                return (
                  <button
                    key={topic.key}
                    className="topic-choice-button state-transition"
                    data-active={isSelected}
                    disabled={wouldExceedLimit}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => onToggleTopic(topic.key)}
                  >
                    <strong>{topic.title}</strong>
                    <span>{topic.description}</span>
                  </button>
                );
              })}
            </div>
          </section>
        ))}
      </div>
      <p className="helper-text">已选择 {selectedTopicKeys.length} / {MAX_SELECTED_TOPICS} 个主题。</p>
    </div>
  );
}

function TopicKeywordStep({
  topic,
  selectedKeywordSet,
  keywordRows,
  onToggleKeyword,
  onAddKeywordRow,
  onUpdateKeywordRow,
  onRemoveKeywordRow,
}: {
  topic: BriefTopic;
  selectedKeywordSet: Set<string>;
  keywordRows: string[];
  onToggleKeyword: (keyword: string) => void;
  onAddKeywordRow: () => void;
  onUpdateKeywordRow: (index: number, value: string) => void;
  onRemoveKeywordRow: (index: number) => void;
}) {
  return (
    <div className="stack-lg">
      <div className="section-heading">
        <span className="section-kicker">Topic</span>
        <h2 className="section-title">{topic.title}</h2>
        <p className="body-copy">{topic.description}</p>
      </div>
      <div className="keyword-group-grid">
        {topic.keywordGroups.map((group) => (
          <section className="keyword-group-card" key={`${topic.key}-${group.title}`}>
            <h3>{group.title}</h3>
            <div className="keyword-chip-grid" role="group" aria-label={`${topic.title}-${group.title}`}>
              {group.keywords.map((keyword) => {
                const keywordLabel = getTopicKeywordLabel(keyword);

                return (
                  <button
                    key={`${topic.key}-${group.title}-${keywordLabel}`}
                    className="keyword-chip state-transition"
                    data-active={selectedKeywordSet.has(keywordLabel)}
                    type="button"
                    aria-pressed={selectedKeywordSet.has(keywordLabel)}
                    onClick={() => onToggleKeyword(keywordLabel)}
                  >
                    {keywordLabel}
                  </button>
                );
              })}
            </div>
          </section>
        ))}
      </div>
      <div className="custom-keyword-editor">
        <div className="admin-section-toolbar">
          <div className="stack-sm">
            <h3 className="section-title">自定义关键词</h3>
            <p className="body-copy">可以写入你常看的球队、公司、城市或人物。每行一个，支持编辑和删除。</p>
          </div>
        </div>
        {keywordRows.length === 0 ? (
          <p className="helper-text">还没有自定义或已选关键词。</p>
        ) : null}
        {keywordRows.map((keyword, index) => (
          <div className="custom-keyword-row" key={`keyword-row-${index}`}>
            <input
              className="text-input state-transition"
              value={keyword}
              onChange={(event) => onUpdateKeywordRow(index, event.target.value)}
              placeholder={`自定义${topic.title}关键词，例如你常看的球队、公司或城市`}
            />
            <button className="secondary-button state-transition" type="button" onClick={() => onRemoveKeywordRow(index)}>
              删除
            </button>
          </div>
        ))}
        <div className="button-row">
          <button className="secondary-button state-transition" type="button" onClick={onAddKeywordRow}>
            加入
          </button>
        </div>
      </div>
    </div>
  );
}

function FinalStep({
  preferences,
  selectedTopics,
  saveStatus,
  suggestionStatus,
  message,
  suggestedKeywords,
  suggestedSummary,
  onChangePreferences,
  onRequestSuggestions,
  onApplySuggestions,
  onSave,
}: {
  preferences: UserBriefPreferences;
  selectedTopics: BriefTopic[];
  saveStatus: "idle" | "saving" | "failed";
  suggestionStatus: "idle" | "loading" | "failed";
  message: string;
  suggestedKeywords: string[];
  suggestedSummary: string;
  onChangePreferences: Dispatch<SetStateAction<UserBriefPreferences>>;
  onRequestSuggestions: () => void;
  onApplySuggestions: () => void;
  onSave: () => void;
}) {
  return (
    <div className="stack-lg">
      <div className="section-heading">
        <span className="section-kicker">Final</span>
        <h2 className="section-title">确认你的晨报口味</h2>
        <p className="body-copy">保存后，下一次手动发送和定时发送都会使用这套偏好。</p>
      </div>
      <div className="preference-review-grid">
        <Detail label="主题" value={selectedTopics.map((topic) => topic.title).join("，")} />
        <Detail label="关键词" value={preferences.includeKeywords || "未选择"} />
      </div>
      <div className="preference-block">
        <span className="field-label">内容风格</span>
        <div className="style-choice-grid" role="group" aria-label="内容风格">
          {STYLE_OPTIONS.map((option) => (
            <button
              key={option.value}
              className="topic-choice-button state-transition"
              data-active={preferences.contentStyle === option.value}
              type="button"
              onClick={() =>
                onChangePreferences((current) => ({
                  ...current,
                  contentStyle: option.value,
                }))
              }
            >
              <strong>{option.label}</strong>
              <span>{option.copy}</span>
            </button>
          ))}
        </div>
      </div>
      <div className="preference-block">
        <span className="field-label">AI 细化偏好</span>
        <div className="preference-ai-box">
          <button
            className="topic-choice-button state-transition"
            data-active={preferences.promptAssistEnabled}
            type="button"
            onClick={() =>
              onChangePreferences((current) => ({
                ...current,
                promptAssistEnabled: !current.promptAssistEnabled,
              }))
            }
          >
            <strong>AI 帮我细化偏好</strong>
            <span>根据已选主题和关键词生成建议词，确认后才会应用。</span>
          </button>
          <button
            className="secondary-button state-transition"
            type="button"
            onClick={onRequestSuggestions}
            disabled={!preferences.promptAssistEnabled || suggestionStatus === "loading"}
          >
            {suggestionStatus === "loading" ? "生成中" : "生成建议"}
          </button>
        </div>
        {suggestedKeywords.length > 0 || suggestedSummary ? (
          <div className="suggestion-review">
            <Detail label="建议关键词" value={suggestedKeywords.join("，") || "无"} />
            <Detail label="偏好摘要" value={suggestedSummary || "无"} />
            <button className="primary-button state-transition" type="button" onClick={onApplySuggestions}>
              应用 AI 建议
            </button>
          </div>
        ) : null}
      </div>
      <label className="stack-sm" htmlFor="preference-summary">
        <span className="field-label">偏好摘要</span>
        <textarea
          id="preference-summary"
          className="text-input textarea-input state-transition"
          value={preferences.preferenceSummary}
          onChange={(event) =>
            onChangePreferences((current) => ({
              ...current,
              preferenceSummary: event.target.value,
            }))
          }
          placeholder="例如：优先看近 24 小时内对行业和日常判断有影响的变化"
          rows={3}
        />
      </label>
      <label className="stack-sm" htmlFor="exclude-keywords">
        <span className="field-label">不想看到的关键词</span>
        <textarea
          id="exclude-keywords"
          className="text-input textarea-input state-transition"
          value={preferences.excludeKeywords}
          onChange={(event) =>
            onChangePreferences((current) => ({
              ...current,
              excludeKeywords: event.target.value,
            }))
          }
          placeholder="例如：娱乐，博彩，八卦"
          rows={3}
        />
      </label>
      <div className="button-row">
        <button className="primary-button state-transition" type="button" onClick={onSave} disabled={saveStatus === "saving"}>
          {saveStatus === "saving" ? "正在保存" : "保存偏好"}
        </button>
      </div>
      <p className="helper-text" data-status={saveStatus === "failed" ? "error" : "idle"}>
        {message}
      </p>
    </div>
  );
}

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <div className="detail-item">
      <span className="result-key">{label}</span>
      <span className="result-value">{value}</span>
    </div>
  );
}

function parseKeywordText(value: string) {
  return value
    .split(/[,，\n]/)
    .map((item) => item.trim())
    .filter(Boolean)
    .slice(0, 120);
}

function serializeKeywords(keywords: string[]) {
  return dedupeKeywords(keywords).join("，");
}

function dedupeKeywords(keywords: string[]) {
  return Array.from(new Set(keywords.map((keyword) => keyword.trim()).filter(Boolean))).slice(0, 120);
}

function toApiUrl(baseUrl: string, pathname: string) {
  return `${baseUrl.replace(/\/$/, "")}${pathname}`;
}

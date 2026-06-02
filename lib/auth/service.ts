import { createHash, randomBytes, randomInt, scryptSync, timingSafeEqual } from "node:crypto";
import type { Prisma } from "@prisma/client";
import type {
  AccountFeedbackInput,
  AccountFeedbackItem,
  AccountFeedbackSourceKind,
  AccountFeedbackType,
  ContentStyle,
  KeywordMapByTopic,
  PublicUser,
  SubscriptionStatus,
  UserBriefPreferences,
} from "./types.ts";
import { encodeTopicPreset, normalizeTopicKeys } from "../brief/topic-config.ts";
import { getCanonicalKeyword, getTopicThemeByKey } from "../brief/topic-taxonomy.ts";
import { normalizePreferredSourcesValue } from "../brief/preferred-sources.ts";
import { hasDatabaseConnectionString } from "../brief/send-records.ts";
import { getAuthSecret, getVerifyEmailFrom, isMockModeEnabled } from "../config/env.ts";
import { getPrismaClient } from "../db/prisma.ts";
import { sendWithResend } from "../vendors/resend.ts";

const LOGIN_CODE_TTL_MS = 10 * 60 * 1000;
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;

type BriefPreferencesInput = Partial<{
  topicPreset: unknown;
  includeKeywords: unknown;
  selectedKeywordsByTopic: unknown;
  customKeywordsByTopic: unknown;
  excludeKeywords: unknown;
  contentStyle: unknown;
  scheduledSendTime: unknown;
  promptAssistEnabled: unknown;
  preferenceSummary: unknown;
  preferredSources: unknown;
}>;

export class AuthError extends Error {
  constructor(
    message: string,
    public readonly statusCode = 400,
  ) {
    super(message);
  }
}

export async function requestEmailLoginCode(emailInput: string) {
  ensureDatabaseConfigured();
  const email = normalizeAndValidateEmail(emailInput);
  const code = randomInt(100000, 1000000).toString();
  const prisma = getPrismaClient();
  const existingUser = await prisma.user.findUnique({
    where: {
      email,
    },
  });

  await prisma.emailLoginCode.create({
    data: {
      email,
      userId: existingUser?.id,
      codeHash: hashSecretValue(`${email}:${code}`),
      expiresAt: new Date(Date.now() + LOGIN_CODE_TTL_MS),
    },
  });

  if (isMockModeEnabled()) {
    return {
      message: "验证码已生成。mock 模式下会直接返回验证码。",
      debugCode: code,
    };
  }

  await sendLoginCodeEmail(email, code);

  return {
    message: "验证码已发送，请在 10 分钟内完成登录。",
  };
}

export async function verifyEmailLoginCode(emailInput: string, codeInput: string) {
  ensureDatabaseConfigured();
  const email = normalizeAndValidateEmail(emailInput);
  const code = codeInput.trim();

  if (!/^\d{6}$/.test(code)) {
    throw new AuthError("验证码格式不合法");
  }

  const prisma = getPrismaClient();
  const loginCode = await prisma.emailLoginCode.findFirst({
    where: {
      email,
      consumedAt: null,
      expiresAt: {
        gt: new Date(),
      },
    },
    orderBy: {
      createdAt: "desc",
    },
  });

  if (!loginCode || loginCode.codeHash !== hashSecretValue(`${email}:${code}`)) {
    throw new AuthError("验证码无效或已过期");
  }

  const now = new Date();
  const user = await prisma.user.upsert({
    where: {
      email,
    },
    create: {
      email,
      unsubscribeToken: createToken(),
      subscriptionActivatedAt: now,
      lastLoginAt: now,
    },
    update: {
      lastLoginAt: now,
    },
  });

  const token = createToken();
  await prisma.$transaction([
    prisma.emailLoginCode.update({
      where: {
        id: loginCode.id,
      },
      data: {
        userId: user.id,
        consumedAt: now,
      },
    }),
    prisma.userSession.create({
      data: {
        userId: user.id,
        tokenHash: hashSecretValue(token),
        expiresAt: new Date(Date.now() + SESSION_TTL_MS),
      },
    }),
  ]);

  return {
    token,
    user: toPublicUser(user),
  };
}

export async function loginWithPassword(emailInput: string, passwordInput: string) {
  ensureDatabaseConfigured();
  const email = normalizeAndValidateEmail(emailInput);
  const password = normalizePasswordInput(passwordInput);
  const prisma = getPrismaClient();
  const user = await prisma.user.findUnique({
    where: {
      email,
    },
  });

  if (!user?.passwordHash) {
    throw new AuthError("请先用验证码登录后设置密码", 401);
  }

  if (!verifyPassword(password, user.passwordHash)) {
    throw new AuthError("邮箱或密码不正确", 401);
  }

  const token = createToken();
  const updatedUser = await prisma.user.update({
    where: {
      id: user.id,
    },
    data: {
      lastLoginAt: new Date(),
      sessions: {
        create: {
          tokenHash: hashSecretValue(token),
          expiresAt: new Date(Date.now() + SESSION_TTL_MS),
        },
      },
    },
  });

  return {
    token,
    user: toPublicUser(updatedUser),
  };
}

export async function authenticateSession(authHeader: string | undefined) {
  ensureDatabaseConfigured();
  const token = readBearerToken(authHeader);

  if (!token) {
    throw new AuthError("缺少登录会话", 401);
  }

  const prisma = getPrismaClient();
  const session = await prisma.userSession.findUnique({
    where: {
      tokenHash: hashSecretValue(token),
    },
    include: {
      user: true,
    },
  });

  if (!session || session.revokedAt || session.expiresAt <= new Date()) {
    throw new AuthError("登录会话无效或已过期", 401);
  }

  return toPublicUser(session.user);
}

export async function setUserSubscriptionStatus(
  userId: string,
  subscriptionStatus: SubscriptionStatus,
) {
  ensureDatabaseConfigured();
  const prisma = getPrismaClient();
  const currentUser = await prisma.user.findUnique({
    where: {
      id: userId,
    },
  });

  if (!currentUser) {
    throw new AuthError("用户不存在", 404);
  }

  const user = await prisma.user.update({
    where: {
      id: userId,
    },
    data: {
      subscriptionStatus,
      subscriptionActivatedAt:
        subscriptionStatus === "active"
          ? currentUser.subscriptionStatus === "active"
            ? currentUser.subscriptionActivatedAt ?? new Date()
            : new Date()
          : null,
    },
  });

  return toPublicUser(user);
}

export async function updateUserProfile(userId: string, displayNameInput: string) {
  ensureDatabaseConfigured();
  const displayName = normalizeDisplayName(displayNameInput);
  const prisma = getPrismaClient();
  const user = await prisma.user.update({
    where: {
      id: userId,
    },
    data: {
      displayName,
    },
  });

  return toPublicUser(user);
}

export async function createUserFeedback(userId: string, feedbackInput: Partial<AccountFeedbackInput>) {
  ensureDatabaseConfigured();
  const feedback = normalizeAccountFeedback(feedbackInput);
  const prisma = getPrismaClient();
  const created = await prisma.userFeedback.create({
    data: {
      userId,
      feedbackType: feedback.feedbackType,
      sourceKind: feedback.sourceKind,
      sourceName: feedback.sourceName,
      sourceUrl: feedback.sourceUrl,
      message: feedback.message,
    },
  });

  return toAccountFeedbackItem(created);
}

export async function requestUserEmailChangeCode(userId: string, emailInput: string) {
  ensureDatabaseConfigured();
  const email = normalizeAndValidateEmail(emailInput);
  const prisma = getPrismaClient();
  const currentUser = await prisma.user.findUnique({
    where: {
      id: userId,
    },
  });

  if (!currentUser) {
    throw new AuthError("用户不存在", 404);
  }

  if (currentUser.email === email) {
    throw new AuthError("新邮箱不能和当前邮箱相同");
  }

  const existingUser = await prisma.user.findUnique({
    where: {
      email,
    },
  });

  if (existingUser) {
    throw new AuthError("该邮箱已经绑定其他账号", 409);
  }

  const code = randomInt(100000, 1000000).toString();
  await prisma.emailLoginCode.create({
    data: {
      email,
      userId,
      codeHash: hashSecretValue(`${email}:${code}`),
      expiresAt: new Date(Date.now() + LOGIN_CODE_TTL_MS),
    },
  });

  if (isMockModeEnabled()) {
    return {
      message: "新邮箱验证码已生成。mock 模式下会直接返回验证码。",
      debugCode: code,
    };
  }

  await sendAccountEmailChangeCodeEmail(email, code);

  return {
    message: "验证码已发送到新邮箱，请在 10 分钟内完成绑定。",
  };
}

export async function confirmUserEmailChange(userId: string, emailInput: string, codeInput: string) {
  ensureDatabaseConfigured();
  const email = normalizeAndValidateEmail(emailInput);
  const code = codeInput.trim();

  if (!/^\d{6}$/.test(code)) {
    throw new AuthError("验证码格式不合法");
  }

  const prisma = getPrismaClient();
  const currentUser = await prisma.user.findUnique({
    where: {
      id: userId,
    },
  });

  if (!currentUser) {
    throw new AuthError("用户不存在", 404);
  }

  if (currentUser.email === email) {
    throw new AuthError("新邮箱不能和当前邮箱相同");
  }

  const existingUser = await prisma.user.findUnique({
    where: {
      email,
    },
  });

  if (existingUser) {
    throw new AuthError("该邮箱已经绑定其他账号", 409);
  }

  const loginCode = await prisma.emailLoginCode.findFirst({
    where: {
      email,
      userId,
      consumedAt: null,
      expiresAt: {
        gt: new Date(),
      },
    },
    orderBy: {
      createdAt: "desc",
    },
  });

  if (!loginCode || loginCode.codeHash !== hashSecretValue(`${email}:${code}`)) {
    throw new AuthError("验证码无效或已过期");
  }

  const now = new Date();
  const updatedUser = await prisma.$transaction(async (tx) => {
    await tx.emailLoginCode.update({
      where: {
        id: loginCode.id,
      },
      data: {
        consumedAt: now,
      },
    });

    return tx.user.update({
      where: {
        id: userId,
      },
      data: {
        email,
      },
    });
  });

  return toPublicUser(updatedUser);
}

export async function updateUserBriefPreferences(
  userId: string,
  preferencesInput: BriefPreferencesInput,
) {
  ensureDatabaseConfigured();
  const preferences = normalizeBriefPreferences(preferencesInput);
  const prisma = getPrismaClient();
  const user = await prisma.user.update({
    where: {
      id: userId,
    },
    data: {
      topicPreset: preferences.topicPreset,
      includeKeywords: preferences.includeKeywords,
      selectedKeywordsJson: toJsonInput(preferences.selectedKeywordsByTopic),
      customKeywordsJson: toJsonInput(preferences.customKeywordsByTopic),
      excludeKeywords: preferences.excludeKeywords,
      contentStyle: preferences.contentStyle,
      scheduledSendTime: preferences.scheduledSendTime,
      promptAssistEnabled: preferences.promptAssistEnabled,
      preferenceSummary: preferences.preferenceSummary,
      preferredSources: preferences.preferredSources,
    },
  });

  return toPublicUser(user);
}

export async function setUserPassword(userId: string, passwordInput: string) {
  ensureDatabaseConfigured();
  const password = normalizePasswordInput(passwordInput);
  const prisma = getPrismaClient();
  const user = await prisma.user.update({
    where: {
      id: userId,
    },
    data: {
      passwordHash: hashPassword(password),
      passwordUpdatedAt: new Date(),
    },
  });

  return toPublicUser(user);
}

export async function unsubscribeByToken(token: string) {
  ensureDatabaseConfigured();
  const normalizedToken = token.trim();

  if (!normalizedToken) {
    throw new AuthError("退订链接无效", 400);
  }

  const prisma = getPrismaClient();
  const user = await prisma.user.update({
    where: {
      unsubscribeToken: normalizedToken,
    },
    data: {
      subscriptionStatus: "paused",
      subscriptionActivatedAt: null,
    },
  });

  return toPublicUser(user);
}

export async function listActiveSubscribedUsers(limit = 100) {
  ensureDatabaseConfigured();
  const prisma = getPrismaClient();
  const users = await prisma.user.findMany({
    where: {
      subscriptionStatus: "active",
    },
    orderBy: {
      createdAt: "asc",
    },
    take: Math.min(Math.max(limit, 1), 500),
  });

  return users.map(toPublicUser);
}

function ensureDatabaseConfigured() {
  if (!hasDatabaseConnectionString()) {
    throw new AuthError("后端进程未加载 DATABASE_URL，请重启后端服务。", 503);
  }
}

function normalizeAndValidateEmail(emailInput: string) {
  const email = emailInput.trim().toLowerCase();
  const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

  if (!emailPattern.test(email)) {
    throw new AuthError("邮箱格式不合法");
  }

  return email;
}

function normalizeDisplayName(value: string) {
  const displayName = value.trim();

  if (displayName.length > 32) {
    throw new AuthError("昵称不能超过 32 个字符");
  }

  return displayName || null;
}

function normalizeAccountFeedback(input: Partial<AccountFeedbackInput>): AccountFeedbackInput {
  const feedbackType = normalizeFeedbackType(input.feedbackType);
  const sourceKind = feedbackType === "bug" ? null : normalizeFeedbackSourceKind(input.sourceKind);
  const sourceName = normalizeOptionalText(input.sourceName, 120);
  const sourceUrl = normalizeOptionalUrl(input.sourceUrl);
  const message = normalizeRequiredText(input.message, 1200, "反馈说明不能为空");

  return {
    feedbackType,
    sourceKind,
    sourceName,
    sourceUrl,
    message,
  };
}

function normalizeFeedbackType(value: unknown): AccountFeedbackType {
  if (value === "liked_source" || value === "disliked_source" || value === "bug" || value === "other") {
    return value;
  }

  throw new AuthError("反馈类型不合法");
}

function normalizeFeedbackSourceKind(value: unknown): AccountFeedbackSourceKind | null {
  if (value === "wechat" || value === "website" || value === "other") {
    return value;
  }

  if (value === null || value === undefined || value === "") {
    return null;
  }

  throw new AuthError("来源类型不合法");
}

function normalizeOptionalText(value: unknown, maxLength: number) {
  if (typeof value !== "string") {
    return null;
  }

  const text = value.trim();
  if (!text) {
    return null;
  }

  if (text.length > maxLength) {
    throw new AuthError(`文本长度不能超过 ${maxLength} 个字符`);
  }

  return text;
}

function normalizeRequiredText(value: unknown, maxLength: number, emptyMessage: string) {
  if (typeof value !== "string") {
    throw new AuthError(emptyMessage);
  }

  const text = value.trim();
  if (!text) {
    throw new AuthError(emptyMessage);
  }

  if (text.length > maxLength) {
    throw new AuthError(`反馈说明不能超过 ${maxLength} 个字符`);
  }

  return text;
}

function normalizeOptionalUrl(value: unknown) {
  if (typeof value !== "string") {
    return null;
  }

  const text = value.trim();
  if (!text) {
    return null;
  }

  if (text.length > 1000) {
    throw new AuthError("URL 不能超过 1000 个字符");
  }

  let url: URL;
  try {
    url = new URL(text);
  } catch {
    throw new AuthError("URL 格式不合法");
  }

  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new AuthError("URL 必须使用 http 或 https");
  }

  return url.toString();
}

function normalizeBriefPreferences(input: BriefPreferencesInput): UserBriefPreferences {
  const hasTopicKeywordMaps =
    Object.hasOwn(input, "selectedKeywordsByTopic") || Object.hasOwn(input, "customKeywordsByTopic");
  const selectedKeywordsByTopic = normalizeKeywordMap(input.selectedKeywordsByTopic);
  const customKeywordsByTopic = normalizeKeywordMap(input.customKeywordsByTopic);
  const includeKeywords = hasTopicKeywordMaps
    ? serializeKeywordList(flattenKeywordMaps(selectedKeywordsByTopic, customKeywordsByTopic))
    : normalizeKeywordText(input.includeKeywords);

  return {
    topicPreset: normalizeTopicPreset(input.topicPreset),
    includeKeywords,
    selectedKeywordsByTopic,
    customKeywordsByTopic,
    excludeKeywords: normalizeKeywordText(input.excludeKeywords),
    contentStyle: normalizeContentStyle(input.contentStyle),
    scheduledSendTime: normalizeScheduledSendTime(input.scheduledSendTime),
    promptAssistEnabled: input.promptAssistEnabled === true,
    preferenceSummary: normalizeLongText(input.preferenceSummary, 1200),
    preferredSources: normalizePreferredSources(input.preferredSources),
  };
}

function normalizeTopicPreset(value: unknown) {
  if (typeof value !== "string") {
    return "balanced";
  }

  if (value === "balanced") {
    return value;
  }

  if (value.startsWith("topics:")) {
    return encodeTopicPreset(normalizeTopicKeys(value.slice("topics:".length).split(",")));
  }

  return "balanced";
}

function normalizeContentStyle(value: unknown): ContentStyle {
  if (value === "deep" || value === "standard" || value === "brief") {
    return value;
  }

  if (value === "investment" || value === "football") {
    return "standard";
  }

  return "brief";
}

function normalizeScheduledSendTime(value: unknown) {
  if (typeof value !== "string") {
    return "08:00";
  }

  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(value.trim());
  return match ? `${match[1]}:${match[2]}` : "08:00";
}

function normalizeKeywordText(value: unknown) {
  if (typeof value !== "string") {
    return "";
  }

  return value
    .split(/[,，\n]/)
    .map((item) => item.trim())
    .filter(Boolean)
    .map(getCanonicalKeyword)
    .slice(0, 120)
    .join("，")
    .slice(0, 1800);
}

function normalizeKeywordMap(value: unknown): KeywordMapByTopic {
  if (!isPlainRecord(value)) {
    return {};
  }

  const result: KeywordMapByTopic = {};

  for (const [themeKey, rawKeywords] of Object.entries(value)) {
    if (!getTopicThemeByKey(themeKey) || !Array.isArray(rawKeywords)) {
      continue;
    }

    const keywords = dedupeKeywords(
      rawKeywords
        .filter((keyword): keyword is string => typeof keyword === "string")
        .map((keyword) => getCanonicalKeyword(keyword.trim()))
        .filter(Boolean),
    ).slice(0, 80);

    if (keywords.length > 0) {
      result[themeKey] = keywords;
    }
  }

  return result;
}

function flattenKeywordMaps(...maps: KeywordMapByTopic[]) {
  return dedupeKeywords(maps.flatMap((map) => Object.values(map).flat()));
}

function serializeKeywordList(keywords: string[]) {
  return dedupeKeywords(keywords).slice(0, 120).join("，").slice(0, 1800);
}

function dedupeKeywords(keywords: string[]) {
  const seen = new Set<string>();
  const result: string[] = [];

  for (const keyword of keywords) {
    const canonical = getCanonicalKeyword(keyword.trim());

    if (!canonical || seen.has(canonical)) {
      continue;
    }

    seen.add(canonical);
    result.push(canonical);
  }

  return result;
}

function normalizeLongText(value: unknown, maxLength: number) {
  if (typeof value !== "string") {
    return "";
  }

  return value.trim().slice(0, maxLength);
}

function normalizePreferredSources(value: unknown) {
  return normalizePreferredSourcesValue(value);
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

function toJsonInput(value: unknown): Prisma.InputJsonValue {
  return JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
}

function readBearerToken(authHeader: string | undefined) {
  if (!authHeader?.startsWith("Bearer ")) {
    return "";
  }

  return authHeader.slice("Bearer ".length).trim();
}

function createToken() {
  return randomBytes(32).toString("hex");
}

function hashSecretValue(value: string) {
  return createHash("sha256").update(`${value}:${getAuthSecret()}`).digest("hex");
}

function normalizePasswordInput(value: string) {
  const password = value.trim();

  if (password.length < 8 || password.length > 128) {
    throw new AuthError("密码长度需要在 8 到 128 个字符之间");
  }

  return password;
}

function hashPassword(password: string) {
  const salt = randomBytes(16).toString("hex");
  const hash = scryptSync(`${password}:${getAuthSecret()}`, salt, 64).toString("hex");
  return `scrypt:${salt}:${hash}`;
}

function verifyPassword(password: string, storedHash: string) {
  const [, salt, expectedHash] = storedHash.split(":");

  if (!salt || !expectedHash) {
    return false;
  }

  const expected = Buffer.from(expectedHash, "hex");
  const actual = scryptSync(`${password}:${getAuthSecret()}`, salt, expected.length);

  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

async function sendLoginCodeEmail(email: string, code: string) {
  const from = getVerifyEmailFrom();

  if (!from) {
    throw new AuthError("缺少 VERIFY_EMAIL_FROM 或 EMAIL_FROM，无法发送登录验证码", 503);
  }

  await sendWithResend({
    from,
    to: email,
    subject: "每日晨报登录验证码",
    html: `
      <!doctype html>
      <html lang="zh-CN">
        <body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', 'Microsoft YaHei', sans-serif; background: #fbfaf5; color: #151515; padding: 24px;">
          <main style="max-width: 560px; margin: 0 auto; background: #ffffff; border: 1px solid #e6ebe9; border-radius: 8px; padding: 24px;">
            <p style="margin: 0 0 12px; color: #88887f;">每日晨报登录</p>
            <h1 style="margin: 0 0 16px; font-size: 24px;">验证码：${code}</h1>
            <p style="margin: 0; line-height: 1.7; color: #30302d;">验证码 10 分钟内有效。如果不是你本人操作，可以忽略这封邮件。</p>
          </main>
        </body>
      </html>
    `,
  });
}

async function sendAccountEmailChangeCodeEmail(email: string, code: string) {
  const from = getVerifyEmailFrom();

  if (!from) {
    throw new AuthError("缺少 VERIFY_EMAIL_FROM 或 EMAIL_FROM，无法发送邮箱变更验证码", 503);
  }

  await sendWithResend({
    from,
    to: email,
    subject: "每日晨报绑定邮箱验证码",
    html: `
      <!doctype html>
      <html lang="zh-CN">
        <body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', 'Microsoft YaHei', sans-serif; background: #fbfaf5; color: #151515; padding: 24px;">
          <main style="max-width: 560px; margin: 0 auto; background: #ffffff; border: 1px solid #e6ebe9; border-radius: 8px; padding: 24px;">
            <p style="margin: 0 0 12px; color: #88887f;">每日晨报绑定邮箱</p>
            <h1 style="margin: 0 0 16px; font-size: 24px;">验证码：${code}</h1>
            <p style="margin: 0; line-height: 1.7; color: #30302d;">验证码 10 分钟内有效。通过后，这个邮箱会成为新的登录邮箱和晨报接收邮箱。</p>
          </main>
        </body>
      </html>
    `,
  });
}

function toPublicUser(user: {
  id: string;
  email: string;
  displayName?: string | null;
  subscriptionStatus: string;
  subscriptionActivatedAt?: Date | null;
  unsubscribeToken: string;
  topicPreset?: string;
  includeKeywords?: string | null;
  selectedKeywordsJson?: unknown;
  customKeywordsJson?: unknown;
  excludeKeywords?: string | null;
  contentStyle?: string;
  scheduledSendTime?: string;
  promptAssistEnabled?: boolean;
  preferenceSummary?: string | null;
  preferredSources?: string | null;
  passwordHash?: string | null;
  createdAt: Date;
  lastLoginAt: Date | null;
}): PublicUser {
  const preferences = normalizeBriefPreferences({
    topicPreset: user.topicPreset,
    includeKeywords: user.includeKeywords ?? "",
    ...(user.selectedKeywordsJson ? { selectedKeywordsByTopic: user.selectedKeywordsJson } : {}),
    ...(user.customKeywordsJson ? { customKeywordsByTopic: user.customKeywordsJson } : {}),
    excludeKeywords: user.excludeKeywords ?? "",
    contentStyle: user.contentStyle,
    scheduledSendTime: user.scheduledSendTime,
    promptAssistEnabled: user.promptAssistEnabled ?? false,
    preferenceSummary: user.preferenceSummary ?? "",
    preferredSources: user.preferredSources ?? "",
  });

  return {
    id: user.id,
    email: user.email,
    displayName: user.displayName?.trim() || null,
    subscriptionStatus: user.subscriptionStatus === "paused" ? "paused" : "active",
    subscriptionActivatedAt: user.subscriptionActivatedAt?.toISOString() ?? null,
    unsubscribeToken: user.unsubscribeToken,
    preferences,
    hasPassword: Boolean(user.passwordHash),
    createdAt: user.createdAt.toISOString(),
    lastLoginAt: user.lastLoginAt?.toISOString() ?? null,
  };
}

function toAccountFeedbackItem(feedback: {
  id: string;
  feedbackType: string;
  sourceKind: string | null;
  sourceName: string | null;
  sourceUrl: string | null;
  message: string;
  createdAt: Date;
}): AccountFeedbackItem {
  return {
    id: feedback.id,
    feedbackType: normalizeFeedbackType(feedback.feedbackType),
    sourceKind:
      feedback.sourceKind === "wechat" || feedback.sourceKind === "website" || feedback.sourceKind === "other" ? feedback.sourceKind : null,
    sourceName: feedback.sourceName,
    sourceUrl: feedback.sourceUrl,
    message: feedback.message,
    createdAt: feedback.createdAt.toISOString(),
  };
}

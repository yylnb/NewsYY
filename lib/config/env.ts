import { existsSync } from "node:fs";
import path from "node:path";

const REQUIRED_ENV_KEYS = [
  "RESEND_API_KEY",
  "ZHIPU_API_KEY",
  "DEEPSEEK_API_KEY",
  "DATABASE_URL",
  "AUTH_SECRET",
] as const;

type RequiredEnvKey = (typeof REQUIRED_ENV_KEYS)[number];

export function getRequiredEnvStatus() {
  return REQUIRED_ENV_KEYS.reduce<Record<RequiredEnvKey, boolean>>((acc, key) => {
    acc[key] = Boolean(process.env[key]?.trim());
    return acc;
  }, {} as Record<RequiredEnvKey, boolean>);
}

export function getHealthChecks() {
  const envStatus = getRequiredEnvStatus();

  return {
    resend: envStatus.RESEND_API_KEY ? "configured" : "missing",
    zhipu: envStatus.ZHIPU_API_KEY ? "configured" : "missing",
    deepseek: envStatus.DEEPSEEK_API_KEY ? "configured" : "missing",
    mimo: getMimoHealthStatus(),
    modelConfig: existsSync(path.join(process.cwd(), "config", "model-config.json")) ? "configured" : "fallback",
    briefEmailFrom: getBriefEmailFrom() ? "configured" : "missing",
    verifyEmailFrom: getVerifyEmailFrom() ? "configured" : "missing",
    database: envStatus.DATABASE_URL ? "configured" : "missing",
    authSecret: envStatus.AUTH_SECRET ? "configured" : "missing",
    mockMode: isMockModeEnabled() ? "enabled" : "disabled",
    adminApiToken: isAdminApiTokenConfigured() ? "configured" : "missing",
    searchProvider: getSearchProvider(),
    searxng: getSearxngBaseUrl() ? "configured" : "missing",
    articleSourceHub: getArticleSourceHubBaseUrl() ? "configured" : "missing",
  };
}

function getMimoHealthStatus() {
  const apiKey = process.env.MIMO_API_KEY?.trim();
  const url = process.env.MIMO_CHAT_COMPLETIONS_URL?.trim();

  if (apiKey && url) {
    return "configured";
  }

  if (apiKey || url) {
    return "partial";
  }

  return "missing";
}

export function isMockModeEnabled() {
  return process.env.USE_MOCK_SERVICES?.trim().toLowerCase() === "true";
}

export function getAppEnvironmentLabel() {
  if (process.env.VERCEL_ENV) {
    return process.env.VERCEL_ENV;
  }

  return process.env.NODE_ENV ?? "development";
}

export function getBackendPort() {
  const rawPort = process.env.BACKEND_PORT?.trim();
  const parsedPort = Number(rawPort);

  if (!rawPort || Number.isNaN(parsedPort) || parsedPort <= 0) {
    return 3001;
  }

  return parsedPort;
}

export function getAllowedOrigins() {
  const value = process.env.FRONTEND_ORIGIN?.trim();

  if (!value) {
    return ["http://localhost:3000"];
  }

  return value
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);
}

export function getPublicApiBaseUrl() {
  return process.env.NEXT_PUBLIC_API_BASE_URL?.trim() || `http://localhost:${getBackendPort()}`;
}

export function getBackendPublicUrl() {
  return process.env.BACKEND_PUBLIC_URL?.trim() || getPublicApiBaseUrl();
}

export function getAdminApiToken() {
  return process.env.ADMIN_API_TOKEN?.trim() ?? "";
}

export function isAdminApiTokenConfigured() {
  return Boolean(getAdminApiToken());
}

export function getSearchProvider() {
  return process.env.SEARCH_PROVIDER?.trim().toLowerCase() || "zhipu";
}

export function getSearxngBaseUrl() {
  return process.env.SEARXNG_BASE_URL?.trim() ?? "";
}

export function getArticleSourceHubBaseUrl() {
  return process.env.ARTICLE_SOURCE_HUB_BASE_URL?.trim() ?? "";
}

export function getBriefEmailFrom() {
  return process.env.BRIEF_EMAIL_FROM?.trim() || getLegacyEmailFrom();
}

export function getVerifyEmailFrom() {
  return process.env.VERIFY_EMAIL_FROM?.trim() || getLegacyEmailFrom();
}

function getLegacyEmailFrom() {
  return process.env.EMAIL_FROM?.trim() ?? "";
}

export function getAuthSecret() {
  const value = process.env.AUTH_SECRET?.trim();

  if (value) {
    return value;
  }

  if (process.env.NODE_ENV === "production") {
    throw new Error("生产环境必须配置 AUTH_SECRET");
  }

  return "development-auth-secret";
}

import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { pathToFileURL } from "node:url";
import {
  AdminError,
  authenticateAdminRequest,
  getAdminOverview,
  getAdminModelConfiguration,
  listAdminRatedArticles,
  listAdminFeedback,
  getAdminSendRecord,
  getAdminSourceConfiguration,
  listAdminSendRecords,
  resendBriefFromRecord,
  updateAdminModelConfiguration,
  updateAdminSourceConfiguration,
} from "../lib/admin/service.ts";
import {
  AuthError,
  authenticateSession,
  confirmUserEmailChange,
  createUserFeedback,
  loginWithPassword,
  requestEmailLoginCode,
  requestUserEmailChangeCode,
  setUserPassword,
  setUserSubscriptionStatus,
  unsubscribeByToken,
  updateUserProfile,
  updateUserBriefPreferences,
  verifyEmailLoginCode,
} from "../lib/auth/service.ts";
import { suggestPreferenceExpansion } from "../lib/auth/preference-suggestions.ts";
import type { AccountFeedbackInput, UserBriefPreferences } from "../lib/auth/types.ts";
import { createRunId, sendDailyBrief } from "../lib/brief/send-daily-brief.ts";
import {
  DAILY_SUCCESSFUL_SEND_LIMIT,
  createSendRecord,
  findPendingUserSendOnBeijingDate,
  getUserDailySendQuota,
  getSendRecord,
  getUserSendRecord,
  hasDatabaseConnectionString,
  listSendRecords,
  listUserSendRecords,
} from "../lib/brief/send-records.ts";
import { getBeijingDate } from "../lib/brief/date.ts";
import { getBackendPublicUrl, getHealthChecks, getAllowedOrigins, getBackendPort } from "../lib/config/env.ts";

type JsonBody = Record<string, unknown> | null;

export function createBackendServer() {
  return createServer(async (request, response) => {
    try {
      const requestUrl = new URL(request.url ?? "/", "http://localhost");

      if (handleCors(request, response)) {
        return;
      }

      if (request.method === "GET" && requestUrl.pathname === "/api/health") {
        return sendJson(response, 200, {
          ok: true,
          service: "daily-brief",
          checks: getHealthChecks(),
        });
      }

      if (request.method === "POST" && requestUrl.pathname === "/api/auth/request-code") {
        const body = (await readJsonBody(request)) as { email?: string } | null;
        const result = await requestEmailLoginCode(body?.email ?? "");
        return sendJson(response, 200, {
          ok: true,
          ...result,
        });
      }

      if (request.method === "POST" && requestUrl.pathname === "/api/auth/verify-code") {
        const body = (await readJsonBody(request)) as { email?: string; code?: string } | null;
        const result = await verifyEmailLoginCode(body?.email ?? "", body?.code ?? "");
        return sendJson(response, 200, {
          ok: true,
          ...result,
        });
      }

      if (request.method === "POST" && requestUrl.pathname === "/api/auth/login-password") {
        const body = (await readJsonBody(request)) as { email?: string; password?: string } | null;
        const result = await loginWithPassword(body?.email ?? "", body?.password ?? "");
        return sendJson(response, 200, {
          ok: true,
          ...result,
        });
      }

      if (request.method === "POST" && requestUrl.pathname === "/api/auth/set-password") {
        const user = await authenticateSession(readHeader(request, "authorization"));
        const body = (await readJsonBody(request)) as { password?: string } | null;
        const updatedUser = await setUserPassword(user.id, body?.password ?? "");
        return sendJson(response, 200, {
          ok: true,
          user: updatedUser,
          message: "密码已设置，之后可以使用邮箱和密码登录。",
        });
      }

      if (request.method === "POST" && requestUrl.pathname === "/api/account/profile") {
        const user = await authenticateSession(readHeader(request, "authorization"));
        const body = (await readJsonBody(request)) as { displayName?: string } | null;
        const updatedUser = await updateUserProfile(user.id, body?.displayName ?? "");
        return sendJson(response, 200, {
          ok: true,
          user: updatedUser,
          message: "账号资料已更新。",
        });
      }

      if (request.method === "POST" && requestUrl.pathname === "/api/account/email/request-code") {
        const user = await authenticateSession(readHeader(request, "authorization"));
        const body = (await readJsonBody(request)) as { email?: string } | null;
        const result = await requestUserEmailChangeCode(user.id, body?.email ?? "");
        return sendJson(response, 200, {
          ok: true,
          ...result,
        });
      }

      if (request.method === "POST" && requestUrl.pathname === "/api/account/email/confirm") {
        const user = await authenticateSession(readHeader(request, "authorization"));
        const body = (await readJsonBody(request)) as { email?: string; code?: string } | null;
        const updatedUser = await confirmUserEmailChange(user.id, body?.email ?? "", body?.code ?? "");
        return sendJson(response, 200, {
          ok: true,
          user: updatedUser,
          message: "绑定邮箱已更新。",
        });
      }

      if (request.method === "POST" && requestUrl.pathname === "/api/account/feedback") {
        const user = await authenticateSession(readHeader(request, "authorization"));
        const body = (await readJsonBody(request)) as Partial<AccountFeedbackInput> | null;
        const feedback = await createUserFeedback(user.id, body ?? {});
        return sendJson(response, 200, {
          ok: true,
          feedback,
          message: "反馈已提交。谢谢你帮我们改进每日晨报。",
        });
      }

      if (request.method === "GET" && requestUrl.pathname === "/api/me") {
        const user = await authenticateSession(readHeader(request, "authorization"));
        return sendJson(response, 200, {
          ok: true,
          user,
        });
      }

      if (request.method === "POST" && requestUrl.pathname === "/api/subscription") {
        const user = await authenticateSession(readHeader(request, "authorization"));
        const body = (await readJsonBody(request)) as { status?: string } | null;
        const status = body?.status === "paused" ? "paused" : body?.status === "active" ? "active" : null;

        if (!status) {
          return sendJson(response, 400, {
            ok: false,
            message: "订阅状态不合法",
          });
        }

        const updatedUser = await setUserSubscriptionStatus(user.id, status);
        return sendJson(response, 200, {
          ok: true,
          user: updatedUser,
        });
      }

      if (request.method === "GET" && requestUrl.pathname === "/api/preferences") {
        const user = await authenticateSession(readHeader(request, "authorization"));
        return sendJson(response, 200, {
          ok: true,
          preferences: user.preferences,
          user,
        });
      }

      if (request.method === "POST" && requestUrl.pathname === "/api/preferences") {
        const user = await authenticateSession(readHeader(request, "authorization"));
        const body = (await readJsonBody(request)) as Partial<UserBriefPreferences> | null;
        const updatedUser = await updateUserBriefPreferences(user.id, body ?? {});
        return sendJson(response, 200, {
          ok: true,
          preferences: updatedUser.preferences,
          user: updatedUser,
        });
      }

      if (request.method === "POST" && requestUrl.pathname === "/api/preferences/suggestions") {
        const user = await authenticateSession(readHeader(request, "authorization"));
        const body = (await readJsonBody(request)) as Partial<UserBriefPreferences> | null;
        const suggestions = await suggestPreferenceExpansion({
          ...user.preferences,
          ...body,
        });
        return sendJson(response, 200, {
          ok: true,
          ...suggestions,
        });
      }

      if (request.method === "GET" && requestUrl.pathname === "/api/unsubscribe") {
        const token = requestUrl.searchParams.get("token") ?? "";
        const user = await unsubscribeByToken(token);
        return sendJson(response, 200, {
          ok: true,
          message: "已暂停每日晨报邮件。",
          user,
        });
      }

      if (request.method === "GET" && requestUrl.pathname === "/api/send-records") {
        if (!hasDatabaseConnectionString()) {
          return sendJson(response, 503, {
            ok: false,
            message: "后端进程未加载 DATABASE_URL，请重启后端服务。",
          });
        }

        const user = await authenticateSession(readHeader(request, "authorization"));
        const limit = Number(requestUrl.searchParams.get("limit") ?? "20");
        const records = await listUserSendRecords(user.id, Number.isFinite(limit) ? limit : 20);
        return sendJson(response, 200, {
          ok: true,
          records,
        });
      }

      if (request.method === "GET" && requestUrl.pathname === "/api/send-quota") {
        if (!hasDatabaseConnectionString()) {
          return sendJson(response, 503, {
            ok: false,
            message: "后端进程未加载 DATABASE_URL，请重启后端服务。",
          });
        }

        const user = await authenticateSession(readHeader(request, "authorization"));
        const quota = await getUserDailySendQuota(user.id, getBeijingDate());
        return sendJson(response, 200, {
          ok: true,
          ...quota,
        });
      }

      if (request.method === "GET" && requestUrl.pathname.startsWith("/api/send-records/")) {
        if (!hasDatabaseConnectionString()) {
          return sendJson(response, 503, {
            ok: false,
            message: "后端进程未加载 DATABASE_URL，请重启后端服务。",
          });
        }

        const runId = decodeURIComponent(requestUrl.pathname.replace("/api/send-records/", ""));
        const user = await authenticateSession(readHeader(request, "authorization"));
        const record = await getUserSendRecord(runId, user.id);

        if (!record) {
          return sendJson(response, 404, {
            ok: false,
            message: "发送记录不存在",
          });
        }

        return sendJson(response, 200, {
          ok: true,
          record,
        });
      }

      if (requestUrl.pathname.startsWith("/api/admin/")) {
        authenticateAdminRequest(readHeader(request, "authorization"));

        if (request.method === "GET" && requestUrl.pathname === "/api/admin/overview") {
          const overview = await getAdminOverview();
          return sendJson(response, 200, {
            ok: true,
            overview,
          });
        }

        if (request.method === "GET" && requestUrl.pathname === "/api/admin/source-config") {
          const config = await getAdminSourceConfiguration();
          return sendJson(response, 200, {
            ok: true,
            config,
          });
        }

        if (request.method === "POST" && requestUrl.pathname === "/api/admin/source-config") {
          const body = await readJsonBody(request);
          const result = await updateAdminSourceConfiguration(body);
          return sendJson(response, 200, {
            ok: true,
            ...result,
          });
        }

        if (request.method === "GET" && requestUrl.pathname === "/api/admin/model-config") {
          const config = await getAdminModelConfiguration();
          return sendJson(response, 200, {
            ok: true,
            config,
          });
        }

        if (request.method === "POST" && requestUrl.pathname === "/api/admin/model-config") {
          const body = await readJsonBody(request);
          const result = await updateAdminModelConfiguration(body);
          return sendJson(response, 200, {
            ok: true,
            ...result,
          });
        }

        if (request.method === "GET" && requestUrl.pathname === "/api/admin/rated-articles") {
          const limit = Number(requestUrl.searchParams.get("limit") ?? "50");
          const result = await listAdminRatedArticles({
            sourceId: requestUrl.searchParams.get("sourceId") ?? undefined,
            sourceType: requestUrl.searchParams.get("sourceType") ?? undefined,
            sortBy: requestUrl.searchParams.get("sortBy") ?? undefined,
            limit: Number.isFinite(limit) ? limit : 50,
          });

          return sendJson(response, 200, {
            ok: true,
            ...result,
          });
        }

        if (request.method === "GET" && requestUrl.pathname === "/api/admin/feedback") {
          const limit = Number(requestUrl.searchParams.get("limit") ?? "50");
          const feedbackItems = await listAdminFeedback({
            limit: Number.isFinite(limit) ? limit : 50,
            type: requestUrl.searchParams.get("type") ?? undefined,
          });
          return sendJson(response, 200, {
            ok: true,
            feedbackItems,
          });
        }

        if (request.method === "GET" && requestUrl.pathname === "/api/admin/send-records") {
          const limit = Number(requestUrl.searchParams.get("limit") ?? "20");
          const status = requestUrl.searchParams.get("status") ?? undefined;
          const records = await listAdminSendRecords({
            limit: Number.isFinite(limit) ? limit : 20,
            status,
          });
          return sendJson(response, 200, {
            ok: true,
            records,
          });
        }

        if (request.method === "GET" && requestUrl.pathname.startsWith("/api/admin/send-records/")) {
          const runId = decodeURIComponent(requestUrl.pathname.replace("/api/admin/send-records/", ""));
          const record = await getAdminSendRecord(runId);

          if (!record) {
            return sendJson(response, 404, {
              ok: false,
              message: "发送记录不存在",
            });
          }

          return sendJson(response, 200, {
            ok: true,
            record,
          });
        }

        if (request.method === "POST" && requestUrl.pathname === "/api/admin/resend") {
          const body = (await readJsonBody(request)) as { runId?: string } | null;

          if (!body?.runId?.trim()) {
            return sendJson(response, 400, {
              ok: false,
              message: "缺少要重发的 runId",
            });
          }

          const result = await resendBriefFromRecord(body.runId.trim());
          return sendJson(response, result.ok ? 200 : 400, {
            ok: true,
            originalRunId: body.runId.trim(),
            result,
          });
        }
      }

      if (request.method === "POST" && requestUrl.pathname === "/api/send-brief") {
        if (!hasDatabaseConnectionString()) {
          return sendJson(response, 503, {
            ok: false,
            runId: "database_required",
            status: "failed",
            failedStep: "validate",
            errorCode: "UNKNOWN_ERROR",
            message: "后端进程未加载 DATABASE_URL，请重启后端服务。",
          });
        }

        const authHeader = readHeader(request, "authorization");

        if (!authHeader) {
          return sendJson(response, 401, {
            ok: false,
            runId: "auth_required",
            status: "failed",
            failedStep: "validate",
            errorCode: "UNKNOWN_ERROR",
            message: "请先登录后再发送晨报。",
          });
        }

        const user = await authenticateSession(authHeader);

        if (user.subscriptionStatus !== "active") {
          return sendJson(response, 403, {
            ok: false,
            runId: "subscription_paused",
            status: "failed",
            failedStep: "validate",
            errorCode: "UNKNOWN_ERROR",
            message: "当前用户已暂停订阅，请先启用订阅后再发送。",
          });
        }

        const date = getBeijingDate();
        const quota = await getUserDailySendQuota(user.id, date);
        if (quota.sentCount >= DAILY_SUCCESSFUL_SEND_LIMIT) {
          return sendJson(response, 429, {
            ok: false,
            runId: "daily_limit_reached",
            status: "failed",
            failedStep: "validate",
            errorCode: "DAILY_SEND_LIMIT_REACHED",
            message: `今日已成功发送 ${DAILY_SUCCESSFUL_SEND_LIMIT} 封晨报，明天可继续发送。`,
          });
        }

        const pendingRecord = await findPendingUserSendOnBeijingDate(user.id, date);
        if (pendingRecord) {
          return sendJson(response, 202, {
            ok: true,
            runId: pendingRecord.runId,
            status: "pending",
          });
        }

        const runId = createRunId();
        const recordCreated = await createSendRecord(runId, user.email, user.id);

        if (!recordCreated) {
          return sendJson(response, 500, {
            ok: false,
            runId,
            status: "failed",
            failedStep: "validate",
            errorCode: "UNKNOWN_ERROR",
            message: "发送任务创建失败，请稍后重试。",
          });
        }

        setTimeout(() => {
          void sendDailyBrief(user.email, {
            runId,
            userId: user.id,
            preferences: user.preferences,
            skipCreateRecord: true,
            unsubscribeUrl: createUnsubscribeUrl(user.unsubscribeToken),
          }).then((result) => {
            console.log("[send-brief] async task completed", {
              runId,
              ok: result.ok,
              status: result.status,
            });
          });
        }, 0);

        return sendJson(response, 202, {
          ok: true,
          runId,
          status: "pending",
        });
      }

      return sendJson(response, 404, {
        ok: false,
        message: "Not Found",
      });
    } catch (error) {
      if (error instanceof AuthError) {
        return sendJson(response, error.statusCode, {
          ok: false,
          message: error.message,
        });
      }

      if (error instanceof AdminError) {
        return sendJson(response, error.statusCode, {
          ok: false,
          message: error.message,
        });
      }

      return sendJson(response, 500, {
        ok: false,
        message: error instanceof Error ? error.message : "Unknown server error",
      });
    }
  });
}

async function readJsonBody(request: IncomingMessage): Promise<JsonBody> {
  const chunks: Buffer[] = [];

  for await (const chunk of request) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }

  if (chunks.length === 0) {
    return null;
  }

  const raw = Buffer.concat(chunks).toString("utf8").trim();
  if (!raw) {
    return null;
  }

  return JSON.parse(raw) as JsonBody;
}

function sendJson(response: ServerResponse, statusCode: number, payload: unknown) {
  response.statusCode = statusCode;
  response.setHeader("Content-Type", "application/json; charset=utf-8");
  response.end(JSON.stringify(payload));
}

function handleCors(request: IncomingMessage, response: ServerResponse) {
  const origin = request.headers.origin;
  const allowedOrigin = resolveAllowedOrigin(origin);

  if (allowedOrigin) {
    response.setHeader("Access-Control-Allow-Origin", allowedOrigin);
    response.setHeader("Vary", "Origin");
    response.setHeader("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
    response.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
  }

  if (request.method === "OPTIONS") {
    response.statusCode = 204;
    response.end();
    return true;
  }

  return false;
}

function readHeader(request: IncomingMessage, key: string) {
  const value = request.headers[key];

  if (Array.isArray(value)) {
    return value[0];
  }

  return value;
}

function createUnsubscribeUrl(token: string) {
  return `${getBackendPublicUrl().replace(/\/$/, "")}/api/unsubscribe?token=${encodeURIComponent(token)}`;
}

function resolveAllowedOrigin(origin: string | undefined) {
  if (!origin) {
    return null;
  }

  const allowedOrigins = getAllowedOrigins();
  return allowedOrigins.includes(origin) ? origin : null;
}

export function startBackendServer() {
  const port = getBackendPort();
  const server = createBackendServer();

  server.listen(port, () => {
    console.log(`[backend] listening on http://localhost:${port}`);
  });

  return server;
}

const entryFileUrl = process.argv[1] ? pathToFileURL(process.argv[1]).href : null;

if (entryFileUrl && import.meta.url === entryFileUrl) {
  startBackendServer();
}

import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { pathToFileURL } from "node:url";
import { sendDailyBrief } from "../lib/brief/send-daily-brief.ts";
import { getSendRecord, hasDatabaseConnectionString, listSendRecords } from "../lib/brief/send-records.ts";
import { getHealthChecks, getAllowedOrigins, getBackendPort } from "../lib/config/env.ts";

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

      if (request.method === "GET" && requestUrl.pathname === "/api/send-records") {
        if (!hasDatabaseConnectionString()) {
          return sendJson(response, 503, {
            ok: false,
            message: "后端进程未加载 DATABASE_URL，请重启后端服务。",
          });
        }

        const limit = Number(requestUrl.searchParams.get("limit") ?? "20");
        const records = await listSendRecords(Number.isFinite(limit) ? limit : 20);
        return sendJson(response, 200, {
          ok: true,
          records,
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
        const record = await getSendRecord(runId);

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

      if (request.method === "POST" && requestUrl.pathname === "/api/send-brief") {
        const body = (await readJsonBody(request)) as { recipientEmail?: string } | null;
        const result = await sendDailyBrief(body?.recipientEmail ?? "");
        return sendJson(response, result.ok ? 200 : 400, result);
      }

      return sendJson(response, 404, {
        ok: false,
        message: "Not Found",
      });
    } catch (error) {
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
    response.setHeader("Access-Control-Allow-Headers", "Content-Type");
  }

  if (request.method === "OPTIONS") {
    response.statusCode = 204;
    response.end();
    return true;
  }

  return false;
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

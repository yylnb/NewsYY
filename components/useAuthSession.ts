"use client";

import { useEffect, useState } from "react";
import type {
  MeResponse,
  PublicUser,
  RequestLoginCodeResponse,
  VerifyLoginCodeResponse,
} from "@/lib/auth/types";

const AUTH_TOKEN_STORAGE_KEY = "newsyy.authToken";

type AuthStage = "email" | "verify" | "authenticated";

export function useAuthSession({
  apiBaseUrl,
  defaultEmail,
}: {
  apiBaseUrl: string;
  defaultEmail: string;
}) {
  const [authEmail, setAuthEmail] = useState(defaultEmail);
  const [loginCode, setLoginCode] = useState("");
  const [authToken, setAuthToken] = useState("");
  const [user, setUser] = useState<PublicUser | null>(null);
  const [authStatus, setAuthStatus] = useState<"idle" | "loading" | "failed">("idle");
  const [authMessage, setAuthMessage] = useState("先验证邮箱，再去配置偏好。");
  const [authStage, setAuthStage] = useState<AuthStage>("email");

  useEffect(() => {
    const storedToken = window.localStorage.getItem(AUTH_TOKEN_STORAGE_KEY) ?? "";

    if (!storedToken) {
      return;
    }

    setAuthToken(storedToken);
    void loadCurrentUser(storedToken);
  }, []);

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
      setAuthEmail(payload.user.email);
      setAuthStage("authenticated");
      setAuthStatus("idle");
      setAuthMessage("已恢复登录会话。");
      return payload.user;
    } catch {
      window.localStorage.removeItem(AUTH_TOKEN_STORAGE_KEY);
      setAuthToken("");
      setUser(null);
      setAuthStage("email");
      setAuthStatus("failed");
      setAuthMessage("登录会话已失效，请重新获取验证码。");
      return null;
    }
  }

  async function requestLoginCode() {
    setAuthStatus("loading");
    setAuthMessage("");

    try {
      const response = await fetch(toApiUrl(apiBaseUrl, "/api/auth/request-code"), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ email: authEmail }),
      });
      const payload = (await response.json()) as RequestLoginCodeResponse;

      if (!payload.ok) {
        throw new Error(payload.message);
      }

      setAuthStage("verify");
      setAuthStatus("idle");
      setAuthMessage(payload.debugCode ? `${payload.message} 验证码：${payload.debugCode}` : payload.message);
    } catch (error) {
      setAuthStatus("failed");
      setAuthMessage(error instanceof Error ? error.message : "验证码发送失败");
    }
  }

  async function verifyLoginCode() {
    setAuthStatus("loading");
    setAuthMessage("");

    try {
      const response = await fetch(toApiUrl(apiBaseUrl, "/api/auth/verify-code"), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ email: authEmail, code: loginCode }),
      });
      const payload = (await response.json()) as VerifyLoginCodeResponse;

      if (!payload.ok) {
        throw new Error(payload.message);
      }

      window.localStorage.setItem(AUTH_TOKEN_STORAGE_KEY, payload.token);
      setAuthToken(payload.token);
      setUser(payload.user);
      setAuthEmail(payload.user.email);
      setLoginCode("");
      setAuthStage("authenticated");
      setAuthStatus("idle");
      setAuthMessage("登录成功，现在可以进入偏好页和发送工作台。");
    } catch (error) {
      setAuthStatus("failed");
      setAuthMessage(error instanceof Error ? error.message : "登录失败");
    }
  }

  async function toggleSubscription() {
    if (!authToken || !user) {
      return;
    }

    const nextStatus = user.subscriptionStatus === "active" ? "paused" : "active";
    setAuthStatus("loading");

    try {
      const response = await fetch(toApiUrl(apiBaseUrl, "/api/subscription"), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ status: nextStatus }),
      });
      const payload = (await response.json()) as MeResponse;

      if (!payload.ok) {
        throw new Error(payload.message);
      }

      setUser(payload.user);
      setAuthStatus("idle");
      setAuthMessage(nextStatus === "active" ? "订阅已启用。" : "订阅已暂停，定时任务会跳过该用户。");
    } catch (error) {
      setAuthStatus("failed");
      setAuthMessage(error instanceof Error ? error.message : "订阅状态更新失败");
    }
  }

  function logout() {
    window.localStorage.removeItem(AUTH_TOKEN_STORAGE_KEY);
    setAuthToken("");
    setUser(null);
    setLoginCode("");
    setAuthStage("email");
    setAuthStatus("idle");
    setAuthMessage("已退出登录。");
  }

  return {
    authEmail,
    setAuthEmail,
    loginCode,
    setLoginCode,
    authToken,
    user,
    setUser,
    authStatus,
    authMessage,
    authStage,
    requestLoginCode,
    verifyLoginCode,
    toggleSubscription,
    logout,
    loadCurrentUser,
  };
}

function toApiUrl(baseUrl: string, pathname: string) {
  return `${baseUrl.replace(/\/$/, "")}${pathname}`;
}

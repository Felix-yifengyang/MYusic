import type {
  AppSettings,
  CookieStatuses,
  DiagnosticsReport,
  RuntimeStatus
} from "@myusic/shared";
import { ApiConnectionError, ApiError } from "./api/client";

export function canUseFrontendPreview(caught: unknown) {
  return isFrontendDevServer() && (
    caught instanceof ApiConnectionError ||
    (caught instanceof ApiError && caught.status === 504)
  );
}

function isFrontendDevServer() {
  const host = window.location.hostname;
  return window.location.port === "3000" && (host === "127.0.0.1" || host === "localhost");
}

export function createPreviewStatus(): RuntimeStatus {
  return {
    ok: true,
    collectorUrl: "",
    navidromeUrl: "",
    musicDir: "前端预览模式",
    audioFormat: "mp3",
    cookies: {
      bilibili: { path: "", exists: false },
      youtube: { path: "", exists: false }
    },
    tools: {
      ytdlpPath: "",
      ffmpegPath: "",
      ytdlpExists: false,
      ffmpegExists: false
    },
    lan: [],
    requestHost: window.location.host
  };
}

export function createPreviewSettings(): AppSettings {
  return {
    musicDir: "",
    ytdlpPath: "",
    ffmpegPath: "",
    audioFormat: "mp3",
    audioQuality: "0",
    bilibiliCookiesPath: "",
    navidromeBaseUrl: "",
    navidromeUsername: "",
    navidromePassword: "",
    maxJobs: 50
  };
}

export function createPreviewDiagnostics(): DiagnosticsReport {
  return {
    ok: true,
    checks: [
      {
        id: "frontend-preview",
        label: "前端预览",
        level: "warning",
        message: "当前只运行了 web 开发服务器，后端接口已跳过。"
      }
    ]
  };
}

export function createPreviewCookieStatuses(): CookieStatuses {
  return {
    bilibili: { path: "", exists: false, size: 0 },
    youtube: { path: "", exists: false, size: 0 }
  };
}

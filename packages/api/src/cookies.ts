import fs from "node:fs";
import path from "node:path";
import type { CookieFileStatus, CookieSite, CookieStatuses } from "@myusic/shared";
import type { ApiConfig } from "./config";

const COOKIE_SITE_META: Record<CookieSite, { filename: string; domains: string[]; domainLabel: string }> = {
  bilibili: {
    filename: "bilibili.txt",
    domains: ["bilibili.com"],
    domainLabel: "bilibili.com"
  },
  youtube: {
    filename: "youtube.txt",
    domains: ["youtube.com", "google.com"],
    domainLabel: "youtube.com"
  }
};

export function isCookieSite(value: string): value is CookieSite {
  return value === "bilibili" || value === "youtube";
}

export function getCookiePath(config: ApiConfig, site: CookieSite, userId?: string) {
  if (userId) {
    return path.join(getCookiesRootDir(config), "users", sanitizePathSegment(userId), COOKIE_SITE_META[site].filename);
  }
  const configured = config.cookies[site];
  if (configured) return path.resolve(configured);
  return path.join(getCookiesRootDir(config), COOKIE_SITE_META[site].filename);
}

export function getUserCookiesConfig(config: ApiConfig, userId?: string): Record<CookieSite, string> {
  return {
    bilibili: getCookiePath(config, "bilibili", userId),
    youtube: getCookiePath(config, "youtube", userId)
  };
}

export function getCookieStatuses(config: ApiConfig, userId?: string): CookieStatuses {
  return {
    bilibili: getCookieFileStatus(getCookiePath(config, "bilibili", userId)),
    youtube: getCookieFileStatus(getCookiePath(config, "youtube", userId))
  };
}

function getCookiesRootDir(config: ApiConfig) {
  return path.join(path.dirname(path.dirname(config.configPath)), "cookies");
}

function sanitizePathSegment(value: string) {
  return value.replace(/[^a-zA-Z0-9_-]/g, "_");
}

export function getCookieFileStatus(filePath: string): CookieFileStatus {
  if (!filePath || !fs.existsSync(filePath)) {
    return {
      path: filePath,
      exists: false,
      size: 0
    };
  }

  const stat = fs.statSync(filePath);
  return {
    path: filePath,
    exists: true,
    size: stat.size,
    updatedAt: stat.mtime.toISOString()
  };
}

export function normalizeCookieText(value: string) {
  const normalized = value.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n").trim();
  return normalized ? `${normalized}\n` : "";
}

export function validateCookieContent(site: CookieSite, content: string) {
  const lines = content.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  const cookieLines = lines.filter((line) => !line.startsWith("#"));
  const meta = COOKIE_SITE_META[site];

  if (!cookieLines.length) return "Cookie 内容为空。";
  if (!cookieLines.some((line) => meta.domains.some((domain) => line.includes(domain)))) {
    return `Cookie 内容中没有 ${meta.domainLabel} 域名。`;
  }
  if (!cookieLines.some((line) => line.split("\t").length >= 7)) {
    return "Cookie 内容不是 yt-dlp 可读取的 Netscape cookies.txt 格式。";
  }
  return "";
}

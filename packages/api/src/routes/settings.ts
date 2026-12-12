import fs from "node:fs";
import path from "node:path";
import type { FastifyInstance } from "fastify";
import type { AppSettings, CookieFileStatus, CookieSaveResult, CookieStatuses } from "@myusic/shared";
import type { ApiConfig } from "../config";
import { saveApiConfig } from "../config";
import {
  getCookieFileStatus,
  getCookiePath,
  getCookieStatuses,
  isCookieSite,
  normalizeCookieText,
  validateCookieContent
} from "../cookies";
import { getDiagnostics } from "../diagnostics";
import { getSettings, getUserAudioFormat, setUserAudioFormat, updateSettings } from "../settings";

export function registerSettingsRoutes(app: FastifyInstance, config: ApiConfig, authEnabled: boolean) {
  app.addHook("preHandler", async (request, reply) => {
    const path = request.url.split("?")[0];
    if (!path.startsWith("/api/settings") && !path.startsWith("/api/cookies") && path !== "/api/diagnostics") return;
    if (!authEnabled) return;
    if (!request.auth) {
      reply.code(401).send({ error: "请先登录。" });
      return;
    }
    if (request.auth.user.role === "admin") return;

    if (path.startsWith("/api/cookies")) return;
    if (path === "/api/settings" && request.method === "PATCH") {
      const body = (request.body && typeof request.body === "object") ? request.body as Record<string, unknown> : {};
      const keys = Object.keys(body);
      if (keys.length > 0 && keys.every((key) => key === "audioFormat" || key === "audioQuality")) {
        return;
      }
    }

    reply.code(403).send({ error: "需要管理员权限。" });
  });

  app.get("/api/settings", async () => getSettings(config));

  app.patch<{ Body: Partial<AppSettings> }>("/api/settings", async (request) => {
    const userId = authEnabled ? request.auth?.user.id : undefined;
    const isMember = Boolean(authEnabled && request.auth?.user.role !== "admin");
    if (isMember && userId) {
      const nextFormat = typeof request.body?.audioFormat === "string"
        ? setUserAudioFormat(config, userId, request.body.audioFormat)
        : getUserAudioFormat(config, userId);
      return {
        settings: memberSettingsSnapshot(config, nextFormat),
        restartRequired: false,
        restartReasons: []
      };
    }
    return updateSettings(config, request.body || {});
  });

  app.get("/api/cookies", async (request): Promise<CookieStatuses> => {
    const userId = authEnabled ? request.auth?.user.id : undefined;
    return getCookieStatuses(config, userId);
  });

  app.get<{ Params: { site: string } }>("/api/cookies/:site", async (request, reply): Promise<CookieFileStatus | { error: string }> => {
    const { site } = request.params;
    if (!isCookieSite(site)) {
      reply.code(404);
      return { error: "不支持的站点凭证。" };
    }
    const userId = authEnabled ? request.auth?.user.id : undefined;
    return getCookieFileStatus(getCookiePath(config, site, userId));
  });

  app.post<{ Params: { site: string }; Body: { content?: string } }>(
    "/api/cookies/:site",
    async (request, reply): Promise<CookieSaveResult | { error: string }> => {
      const { site } = request.params;
      if (!isCookieSite(site)) {
        reply.code(404);
        return { error: "不支持的站点凭证。" };
      }

      const normalized = normalizeCookieText(String(request.body?.content || ""));
      const validationError = validateCookieContent(site, normalized);
      if (validationError) {
        reply.code(400);
        return { error: validationError };
      }

      const userId = authEnabled ? request.auth?.user.id : undefined;
      const targetPath = getCookiePath(config, site, userId);
      fs.mkdirSync(path.dirname(targetPath), { recursive: true });
      fs.writeFileSync(targetPath, normalized, "utf8");
      if (!userId) {
        config.cookies = { ...config.cookies, [site]: targetPath };
        saveApiConfig(config);
      }

      const status = getCookieFileStatus(targetPath);
      const isMember = Boolean(authEnabled && request.auth?.user.role !== "admin");
      return {
        path: status.path,
        size: status.size,
        updatedAt: status.updatedAt,
        settings: isMember
          ? memberSettingsSnapshot(config, getUserAudioFormat(config, userId))
          : getSettings(config)
      };
    }
  );

  app.delete<{ Params: { site: string } }>("/api/cookies/:site", async (request, reply): Promise<CookieFileStatus | { error: string }> => {
    const { site } = request.params;
    if (!isCookieSite(site)) {
      reply.code(404);
      return { error: "不支持的站点凭证。" };
    }

    const userId = authEnabled ? request.auth?.user.id : undefined;
    const targetPath = getCookiePath(config, site, userId);
    if (fs.existsSync(targetPath)) {
      fs.rmSync(targetPath, { force: true });
    }
    if (!userId) {
      config.cookies = { ...config.cookies, [site]: targetPath };
      saveApiConfig(config);
    }
    return getCookieFileStatus(targetPath);
  });

  app.get("/api/diagnostics", async () => getDiagnostics(config));
}

function memberSettingsSnapshot(config: ApiConfig, audioFormat: string): AppSettings {
  return {
    musicDir: "",
    ytdlpPath: "",
    ffmpegPath: "",
    audioFormat,
    audioQuality: config.audioQuality,
    bilibiliCookiesPath: "",
    navidromeBaseUrl: "",
    navidromeUsername: "",
    navidromePassword: "",
    maxJobs: config.maxJobs
  };
}

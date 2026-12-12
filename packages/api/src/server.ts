import fs from "node:fs";
import type { ChildProcessWithoutNullStreams } from "node:child_process";
import Fastify from "fastify";
import type { DownloadJob, IngestionRecord, Playlist, RuntimeStatus } from "@myusic/shared";
import type { ApiConfig } from "./config";
import { AuthError, createAuthService } from "./auth";
import { getCookieStatuses } from "./cookies";
import { seedIngestionsFromJobs } from "./ingestion-store";
import { getLanAddresses } from "./network";
import { getUserAudioFormat } from "./settings";
import { createRepository } from "./persistence";
import type { AppStateRepository } from "./persistence/repository";
import { createStatePersister } from "./persistence/state-persister";
import { registerAuthGuard, registerAuthRoutes } from "./routes/auth";
import { registerAgentRoutes } from "./routes/agent";
import { registerIngestionRoutes } from "./routes/ingestions";
import { registerJobRoutes } from "./routes/jobs";
import { registerNavidromeRoutes } from "./routes/navidrome";
import { registerPlaylistRoutes } from "./routes/playlists";
import { registerSettingsRoutes } from "./routes/settings";
import { registerUserRoutes } from "./routes/users";
import { registerStaticRoutes } from "./static";
import { findDuplicateIngestion, startDownload, stopRunningJob } from "./services/download-service";
import { rematchIngestion, syncDownloadedJobToNavidrome } from "./services/ingestion-service";

export interface CreateApiServerOptions {
  config: ApiConfig;
  repository?: AppStateRepository;
}

export async function createApiServer(options: CreateApiServerOptions) {
  const { config } = options;
  const repository = options.repository || createRepository(config);
  const auth = createAuthService(config);
  const jobs: DownloadJob[] = await repository.loadJobs(config.maxJobs);
  const ingestions: IngestionRecord[] = await repository.loadIngestions();
  const playlists: Playlist[] = await repository.loadPlaylists();
  const runningProcesses = new Map<string, ChildProcessWithoutNullStreams>();
  const jobClients = new Set<(jobs: DownloadJob[]) => void>();
  const app = Fastify({ logger: false });
  app.setErrorHandler((error, _request, reply) => {
    const statusCode = error instanceof AuthError ? error.statusCode : 500;
    reply.code(statusCode).send({ error: error instanceof Error ? error.message : "Internal Server Error" });
  });
  const persister = createStatePersister({
    repository,
    jobs,
    ingestions,
    playlists,
    jobClients,
    maxJobs: config.maxJobs
  });
  app.addHook("onClose", async () => {
    persister.dispose();
  });
  seedIngestionsFromJobs(ingestions, jobs);
  await persister.save({ jobs: true, ingestions: true, playlists: true });

  registerAuthRoutes(app, auth);
  registerAuthGuard(app, auth);
  registerUserRoutes(app, auth, config);
  registerAgentRoutes(app, config);

  app.get("/api/health", async (request): Promise<RuntimeStatus> => {
    const navidromeUrl = config.navidrome.baseUrl || "http://127.0.0.1:4533";
    const navidromePort = readPortFromUrl(navidromeUrl);
    const collectorUrl = `http://127.0.0.1:${config.port}`;
    const userId = auth ? request.auth?.user.id : undefined;
    const cookies = getCookieStatuses(config, userId);

    return {
      ok: true,
      collectorUrl,
      navidromeUrl,
      musicDir: config.musicDir,
      audioFormat: getUserAudioFormat(config, userId),
      cookies,
      tools: {
        ytdlpPath: config.ytdlpPath,
        ffmpegPath: config.ffmpegPath,
        ytdlpExists: fs.existsSync(config.ytdlpPath),
        ffmpegExists: Boolean(config.ffmpegPath && fs.existsSync(config.ffmpegPath))
      },
      lan: getLanAddresses().map((address) => ({
        address,
        collectorUrl: `http://${address}:${config.port}`,
        navidromeUrl: `http://${address}:${navidromePort}`
      })),
      requestHost: request.headers.host || ""
    };
  });

  registerSettingsRoutes(app, config, Boolean(auth));
  registerNavidromeRoutes(app, { config, jobs, ingestions, playlists, persister });
  registerPlaylistRoutes(app, {
    config,
    playlists,
    persist: () => persister.save({ playlists: true })
  });
  registerIngestionRoutes(app, {
    config,
    jobs,
    ingestions,
    persist: () => persister.save({ jobs: true, ingestions: true }),
    rematchIngestion
  });
  registerJobRoutes(app, {
    config,
    jobs,
    ingestions,
    runningProcesses,
    jobClients,
    persister,
    onDownloadDone: (job, context) => {
      void syncDownloadedJobToNavidrome(job, config, ingestions, () => {
        void persister.save({ jobs: true, ingestions: true });
      }, context);
    },
    startDownload,
    findDuplicateIngestion,
    stopRunningJob
  });
  registerStaticRoutes(app, config.webDir);

  return app;
}

function readPortFromUrl(url: string) {
  const parsed = new URL(url);
  if (parsed.port) return Number(parsed.port);
  return parsed.protocol === "https:" ? 443 : 80;
}

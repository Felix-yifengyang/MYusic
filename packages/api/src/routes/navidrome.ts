import fs from "node:fs";
import path from "node:path";
import type { FastifyInstance } from "fastify";
import type { DownloadJob, IngestionRecord, Playlist } from "@myusic/shared";
import type { ApiConfig } from "../config";
import type { StatePersister } from "../persistence/state-persister";
import {
  getNavidromeSong,
  getNavidromeSongs,
  pingNavidrome,
  proxyNavidromeCover,
  proxyNavidromeStream,
  getNavidromeScanStatus,
  startNavidromeScan
} from "../navidrome";
import { getUserMusicDir } from "../services/download-service";
import { getUserNavidromeContext } from "../services/user-library-service";

export interface RegisterNavidromeRoutesOptions {
  config: ApiConfig;
  jobs: DownloadJob[];
  ingestions: IngestionRecord[];
  playlists: Playlist[];
  persister: StatePersister;
}

export function registerNavidromeRoutes(app: FastifyInstance, options: RegisterNavidromeRoutesOptions) {
  const { config, jobs, ingestions, playlists, persister } = options;

  app.get("/api/navidrome/ping", async (request) => {
    const context = getUserNavidromeContext(config, request.auth?.user);
    return pingNavidrome(config, context);
  });

  app.get<{ Querystring: { q?: string } }>("/api/navidrome/songs", async (request) => {
    const context = getUserNavidromeContext(config, request.auth?.user);
    return getNavidromeSongs(config, request.query.q || "", context);
  });

  app.get<{ Params: { id: string } }>("/api/navidrome/stream/:id", async (request, reply) => {
    const context = getUserNavidromeContext(config, request.auth?.user);
    if (!(await canAccessSong(config, request.params.id, context))) {
      reply.code(404);
      return { error: "Song not found." };
    }
    await proxyNavidromeStream(config, request, reply, context);
  });

  app.get<{ Params: { id: string }; Querystring: { songId?: string } }>("/api/navidrome/cover/:id", async (request, reply) => {
    const context = getUserNavidromeContext(config, request.auth?.user);
    if (!(await canAccessSong(config, request.query.songId || request.params.id, context))) {
      reply.code(404);
      return { error: "Song not found." };
    }
    await proxyNavidromeCover(config, request, reply, context);
  });

  app.delete<{ Params: { id: string } }>("/api/navidrome/songs/:id", async (request, reply) => {
    const context = getUserNavidromeContext(config, request.auth?.user);
    const song = await getNavidromeSong(config, request.params.id, context);
    if (!song) {
      reply.code(404);
      return { error: "Song not found." };
    }

    const userId = request.auth?.user.id;
    const libraryRoot = path.resolve(getUserMusicDir(config, userId));
    const resolved = locateSongFile(libraryRoot, song.path || "");
    if (!resolved) {
      reply.code(409);
      return { error: "Cannot locate this song in the local music library." };
    }

    await unlinkIfExists(resolved.filePath);
    if (context?.libraryId) songAccessCache.delete(`${context.libraryId}:${song.id}`);
    await cleanupAfterDelete(song.id, userId, libraryRoot, resolved.filePath, resolved.relativePath, jobs, ingestions, playlists, persister);

    await startNavidromeScan(config, context);
    for (let attempt = 0; attempt < 8; attempt += 1) {
      await delay(1500);
      const status = await getNavidromeScanStatus(config, context);
      if (!status.scanning) break;
    }

    return { ok: true };
  });
}

function locateSongFile(root: string, songPath: string) {
  const parts = songPath.replace(/\\/g, "/").split("/").filter(Boolean);
  const candidates = parts.length >= 3 ? [[parts[0], ...parts.slice(2)], parts] : [parts];

  for (const segments of candidates) {
    if (!segments.length) continue;
    const filePath = path.resolve(root, ...segments);
    const relativePath = path.relative(root, filePath);
    if (!isInside(root, filePath) || !fs.existsSync(filePath)) continue;
    return { filePath, relativePath };
  }
  return null;
}

async function cleanupAfterDelete(
  songId: string,
  userId: string | undefined,
  root: string,
  filePath: string,
  relativePath: string,
  jobs: DownloadJob[],
  ingestions: IngestionRecord[],
  playlists: Playlist[],
  persister: StatePersister
) {
  const targetFile = pathKey(filePath);
  const targetRel = pathKey(relativePath);
  const removedIds = new Set<string>();
  const infoFiles = new Set<string>([filePath.replace(/\.[^.\\/]+$/, ".info.json")]);
  const owned = (item: { userId?: string }) => !userId || item.userId === userId;

  let ingestionsChanged = false;
  for (let i = ingestions.length - 1; i >= 0; i -= 1) {
    const item = ingestions[i];
    if (!owned(item)) continue;
    const matched = item.navidromeSongId === songId
      || (item.outputPath && pathKey(path.resolve(item.outputPath)) === targetFile)
      || (item.relativeOutputPath && pathKey(item.relativeOutputPath) === targetRel);
    if (!matched) continue;

    removedIds.add(item.id);
    if (item.infoJsonPath) infoFiles.add(path.resolve(item.infoJsonPath));
    ingestions.splice(i, 1);
    ingestionsChanged = true;
  }

  let jobsChanged = false;
  for (const job of jobs) {
    if (!owned(job)) continue;
    const matched = (job.ingestionId && removedIds.has(job.ingestionId))
      || (job.ingestion && (removedIds.has(job.ingestion.id) || job.ingestion.navidromeSongId === songId));
    if (!matched) continue;

    job.ingestionId = undefined;
    job.ingestion = undefined;
    job.updatedAt = new Date().toISOString();
    jobsChanged = true;
  }

  let playlistsChanged = false;
  for (const playlist of playlists) {
    if (!owned(playlist) || !playlist.songIds.includes(songId)) continue;
    playlist.songIds = playlist.songIds.filter((id) => id !== songId);
    playlistsChanged = true;
  }

  for (const infoFile of infoFiles) {
    if (infoFile !== filePath && infoFile.toLowerCase().endsWith(".info.json") && isInside(root, infoFile)) {
      await unlinkIfExists(infoFile);
    }
  }

  await persister.save({
    jobs: jobsChanged,
    ingestions: ingestionsChanged,
    playlists: playlistsChanged
  });
}

function isInside(root: string, target: string) {
  const rel = path.relative(root, path.resolve(target));
  return Boolean(rel) && !rel.startsWith("..") && !path.isAbsolute(rel);
}

function pathKey(value: string) {
  const normalized = value.replace(/\\/g, "/").replace(/^\/+/, "");
  return process.platform === "win32" ? normalized.toLowerCase() : normalized;
}

async function unlinkIfExists(filePath: string) {
  await fs.promises.unlink(filePath).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== "ENOENT") throw error;
  });
}

const SONG_ACCESS_TTL_MS = 60_000;
const songAccessCache = new Map<string, number>();

async function canAccessSong(config: ApiConfig, songId: string, context: ReturnType<typeof getUserNavidromeContext>) {
  if (context && !context.libraryId) return false;
  if (!context) return true;

  const key = `${context.libraryId}:${songId}`;
  const now = Date.now();
  if ((songAccessCache.get(key) || 0) > now) return true;

  const allowed = Boolean(await getNavidromeSong(config, songId, context));
  if (allowed) {
    if (songAccessCache.size > 2000) songAccessCache.clear();
    songAccessCache.set(key, now + SONG_ACCESS_TTL_MS);
  }
  return allowed;
}

function delay(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

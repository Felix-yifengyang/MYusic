import fs from "node:fs";
import path from "node:path";

export interface DownloadConfig {
  musicDir: string;
  audioFormat: string;
  audioQuality: string;
  ffmpegPath?: string;
  cookies?: {
    bilibili?: string;
    youtube?: string;
  };
}

export interface DownloadArgsResult {
  args: string[];
  notes: string[];
}

export interface MetadataArgsResult {
  args: string[];
  notes: string[];
}

export function createAudioDownloadArgs(url: string, config: DownloadConfig): DownloadArgsResult {
  const outputTemplate = path.join(
    config.musicDir,
    "%(uploader,creator,artist|Unknown)s",
    "%(title).200B.%(ext)s"
  );

  const args = [
    "--no-playlist",
    "-x",
    "--audio-format",
    config.audioFormat,
    "--audio-quality",
    config.audioQuality,
    "--embed-thumbnail",
    "--add-metadata",
    "--write-info-json",
    "--print",
    "after_move:__MYUSIC_FILE__:%(filepath)j",
    "--print",
    "after_move:__MYUSIC_INFO__:%(infojson_filename)j",
    "-o",
    outputTemplate,
    url
  ];
  const notes: string[] = [];

  const matchedCookie = resolveSiteCookie(url, config.cookies);
  if (matchedCookie) {
    args.unshift("--cookies", matchedCookie.filePath);
    notes.push(`Using ${matchedCookie.label} cookies: ${matchedCookie.filePath}`);
  }

  if (config.ffmpegPath) {
    args.unshift("--ffmpeg-location", config.ffmpegPath);
  }

  return { args, notes };
}

export function createMetadataArgs(url: string, config: Pick<DownloadConfig, "cookies">): MetadataArgsResult {
  const args = [
    "--no-playlist",
    "--dump-single-json",
    "--skip-download",
    url
  ];
  const notes: string[] = [];

  const matchedCookie = resolveSiteCookie(url, config.cookies);
  if (matchedCookie) {
    args.unshift("--cookies", matchedCookie.filePath);
    notes.push(`Using ${matchedCookie.label} cookies: ${matchedCookie.filePath}`);
  }

  return { args, notes };
}

function resolveSiteCookie(url: string, cookies?: DownloadConfig["cookies"]) {
  if (!cookies) return null;

  if (/^https?:\/\/([^/]+\.)?(bilibili\.com|b23\.tv)\//i.test(url)) {
    if (cookies.bilibili && fs.existsSync(cookies.bilibili)) {
      return { label: "Bilibili", filePath: cookies.bilibili };
    }
    return null;
  }

  if (/^https?:\/\/([^/]+\.)?(youtube\.com|youtu\.be)\//i.test(url)) {
    if (cookies.youtube && fs.existsSync(cookies.youtube)) {
      return { label: "YouTube", filePath: cookies.youtube };
    }
    return null;
  }

  return null;
}

export function decodeProcessOutput(value: Buffer): string {
  const utf8 = value.toString("utf8");
  if (!utf8.includes("\uFFFD")) {
    return utf8;
  }

  return new TextDecoder("gbk").decode(value);
}

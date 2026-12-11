import type { DownloadJob, IngestionRecord } from "@myusic/shared";
import type { ApiConfig } from "../config";
import { upsertIngestion } from "../ingestion-store";
import {
  type NavidromeContext,
  findNavidromeSongForIngestion,
  getNavidromeScanStatus,
  startNavidromeScan
} from "../navidrome";

export async function syncDownloadedJobToNavidrome(
  job: DownloadJob,
  config: ApiConfig,
  ingestions: IngestionRecord[],
  onChange: () => void,
  context?: NavidromeContext
) {
  const requestedAt = new Date().toISOString();
  job.librarySync = {
    status: "pending",
    message: "正在同步到唱片柜...",
    requestedAt
  };
  job.updatedAt = requestedAt;
  onChange();

  try {
    const startStatus = await startNavidromeScan(config, context);
    job.librarySync = {
      status: "scanning",
      message: "正在扫描唱片柜...",
      requestedAt
    };
    job.updatedAt = new Date().toISOString();
    onChange();

    if (startStatus.scanning) {
      await waitForNavidromeScan(config, context);
    }

    await linkIngestionToNavidrome(job, config, ingestions, requestedAt, context);
  } catch (error) {
    job.librarySync = {
      status: "failed",
      message: error instanceof Error ? error.message : "同步到唱片柜失败。",
      requestedAt,
      finishedAt: new Date().toISOString()
    };
  }

  job.updatedAt = new Date().toISOString();
  onChange();
}

export async function rematchIngestion(
  config: ApiConfig,
  jobs: DownloadJob[],
  ingestions: IngestionRecord[],
  ingestion: IngestionRecord,
  context?: NavidromeContext
) {
  const match = await findNavidromeSongForIngestion(config, ingestion, context);
  const now = new Date().toISOString();
  const updated = upsertIngestion(ingestions, match ? {
    ...ingestion,
    navidromeSongId: match.song.id,
    navidromeMatchMethod: match.method,
    navidromeMatchedAt: now,
    navidromeLastMatchAttemptAt: now,
    navidromeMatchError: undefined,
    updatedAt: now
  } : {
    ...ingestion,
    navidromeLastMatchAttemptAt: now,
    navidromeMatchError: "No matching Navidrome song was found.",
    updatedAt: now
  });

  updateJobIngestionSnapshots(jobs, updated);
  return {
    matched: Boolean(match),
    ingestion: updated
  };
}

async function linkIngestionToNavidrome(
  job: DownloadJob,
  config: ApiConfig,
  ingestions: IngestionRecord[],
  requestedAt: string,
  context?: NavidromeContext
) {
  if (!job.ingestion) {
    job.librarySync = {
      status: "failed",
      message: "下载已完成，但未能识别音频文件。",
      requestedAt,
      finishedAt: new Date().toISOString()
    };
    return;
  }

  let match = await findNavidromeSongForIngestion(config, job.ingestion, context);
  for (let retry = 0; !match && retry < 2; retry += 1) {
    await delay(2000);
    match = await findNavidromeSongForIngestion(config, job.ingestion, context);
  }

  if (!match) {
    job.librarySync = {
      status: "failed",
      message: "音频已下载，但唱片柜暂未识别到这首歌，请重试。",
      requestedAt,
      finishedAt: new Date().toISOString()
    };
    return;
  }

  const updatedIngestion = upsertIngestion(ingestions, {
    ...job.ingestion,
    navidromeSongId: match.song.id,
    navidromeMatchMethod: match.method,
    navidromeMatchedAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  });
  job.ingestionId = updatedIngestion.id;
  job.ingestion = updatedIngestion;
  job.librarySync = {
    status: "synced",
    message: "已收入唱片柜",
    requestedAt,
    finishedAt: new Date().toISOString()
  };
}

function updateJobIngestionSnapshots(jobs: DownloadJob[], ingestion: IngestionRecord) {
  for (const job of jobs) {
    if (job.ingestionId === ingestion.id || job.ingestion?.id === ingestion.id) {
      job.ingestionId = ingestion.id;
      job.ingestion = ingestion;
      job.updatedAt = new Date().toISOString();
    }
  }
}

async function waitForNavidromeScan(config: ApiConfig, context?: NavidromeContext) {
  for (let attempt = 0; attempt < 12; attempt += 1) {
    await delay(1500);
    const status = await getNavidromeScanStatus(config, context);
    if (!status.scanning) return status;
  }

  return getNavidromeScanStatus(config, context);
}

function delay(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

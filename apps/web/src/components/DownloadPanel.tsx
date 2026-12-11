import type { FormEvent } from "react";
import type { DownloadJob, IngestionRecord } from "@myusic/shared";
import { Button, EmptyState } from "./ui";

export interface DownloadPanelProps {
  jobs: DownloadJob[];
  url: string;
  error: string;
  submitting: boolean;
  duplicateIngestion: IngestionRecord | null;
  onUrlChange: (value: string) => void;
  onSubmit: (event: FormEvent) => void;
  onClearJobs: () => void;
  onCancelJob: (id: string) => void;
  onRetryJob: (id: string) => void;
}

export function DownloadPanel({
  jobs,
  url,
  error,
  submitting,
  duplicateIngestion,
  onUrlChange,
  onSubmit,
  onClearJobs,
  onCancelJob,
  onRetryJob
}: DownloadPanelProps) {
  const hasClearable = jobs.some((job) => job.status !== "running");

  return (
    <section className="collect-panel">
      <form className="collect-form" onSubmit={onSubmit}>
        <input
          aria-label="下载链接"
          id="download-url"
          name="url"
          type="url"
          placeholder="粘贴音乐链接"
          value={url}
          onChange={(event) => onUrlChange(event.target.value)}
          required
        />
        <Button className="collect-submit" type="submit" disabled={submitting} aria-label={submitting ? "提交中" : "开始下载"}>
          <svg aria-hidden="true" viewBox="0 0 24 24">
            <path d="M5 12h13" />
            <path d="m13 6 6 6-6 6" />
          </svg>
        </Button>
      </form>

      {duplicateIngestion ? (
        <p className="duplicate-notice">
          {duplicateIngestion.title ? `《${duplicateIngestion.title}》已经在唱片柜里了` : "这首歌已经在唱片柜里了"}
        </p>
      ) : error ? (
        <p className="error">{error}</p>
      ) : null}

      <div className="section-heading">
        <h3>下载记录</h3>
        <Button variant="secondary" type="button" onClick={onClearJobs} disabled={!hasClearable}>清空记录</Button>
      </div>

      {!jobs.length ? <EmptyState>暂无下载记录</EmptyState> : (
        <div className="jobs">
          {jobs.map((job) => {
            const state = resolveJobState(job);
            const title = job.ingestion?.title || extractTitle(job.output) || job.url;
            const failureText = state.kind === "failed" ? humanFailureHint(job) : "";
            const detailLog = state.kind === "failed" ? (job.librarySync?.status === "failed" ? job.librarySync.message : job.error || job.output) : "";

            return (
              <article className={`job collect-job ${state.tone}`} key={job.id}>
                <div className="collect-job-row">
                  <div className="collect-job-main">
                    <div className="collect-job-title">{title}</div>
                    <div className="collect-job-sub">
                      <span className={`status ${state.tone}`}>{state.label}</span>
                      <span className="meta">{formatDate(job.createdAt)}</span>
                    </div>
                    {failureText ? <div className="collect-job-hint">{failureText}</div> : null}
                  </div>
                  {job.status === "running" ? (
                    <Button variant="secondary" size="compact" type="button" onClick={() => onCancelJob(job.id)}>取消</Button>
                  ) : state.canRetry ? (
                    <Button variant="secondary" size="compact" type="button" onClick={() => onRetryJob(job.id)}>重试</Button>
                  ) : null}
                </div>
                {detailLog ? (
                  <details className="job-details">
                    <summary>查看详情</summary>
                    <pre>{detailLog}</pre>
                  </details>
                ) : null}
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}

function resolveJobState(job: DownloadJob): {
  kind: "running" | "done" | "failed" | "canceled";
  tone: "running" | "done" | "failed" | "canceled";
  label: string;
  canRetry: boolean;
} {
  if (job.status === "running") {
    const progress = extractProgress(job.output);
    return {
      kind: "running",
      tone: "running",
      label: progress ? `正在下载 ${progress}` : "正在下载…",
      canRetry: false
    };
  }

  if (job.status === "canceled") {
    return { kind: "canceled", tone: "canceled", label: "已取消", canRetry: true };
  }

  if (job.status === "failed" || job.librarySync?.status === "failed") {
    return { kind: "failed", tone: "failed", label: "下载失败", canRetry: true };
  }

  if (job.librarySync?.status === "pending" || job.librarySync?.status === "scanning") {
    return { kind: "running", tone: "running", label: "正在入柜…", canRetry: false };
  }

  return { kind: "done", tone: "done", label: "已入柜", canRetry: false };
}

function extractProgress(output: string) {
  const matches = output.match(/\[download\]\s+(\d+(?:\.\d+)?)%/g);
  if (!matches?.length) return "";
  const pct = matches[matches.length - 1].match(/(\d+(?:\.\d+)?)%/)?.[1];
  return pct ? `${Math.round(Number(pct))}%` : "";
}

function extractTitle(output: string) {
  const match = output.match(/Destination:\s+.*[/\\]([^/\\\r\n]+)\.[^./\\\r\n]+/);
  return match?.[1]?.trim() || "";
}

function humanFailureHint(job: DownloadJob) {
  const raw = `${job.error || ""}\n${job.output || ""}\n${job.librarySync?.message || ""}`;
  if (/bilibili/i.test(job.url) && /412|cookie|login|sign in|风控|需要登录/i.test(raw)) {
    return "B 站 Cookie 可能已失效，可到“设置”里更新后再重试。";
  }
  if (job.librarySync?.status === "failed") {
    return job.librarySync.message || "音频已下载，但暂未同步到唱片柜，请重试。";
  }
  if (/timed out|timeout|network|ECONN|ENOTFOUND/i.test(raw)) {
    return "网络连接异常，请稍后重试。";
  }
  return "";
}

function formatDate(value?: string) {
  if (!value) return "";
  return new Date(value).toLocaleString();
}

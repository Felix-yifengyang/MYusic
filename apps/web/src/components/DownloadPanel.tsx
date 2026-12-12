import type { FormEvent } from "react";
import type { DownloadJob, IngestionRecord } from "@myusic/shared";

const METER_BARS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];

export interface DownloadPanelProps {
  jobs: DownloadJob[];
  url: string;
  error: string;
  submitting: boolean;
  duplicateIngestion: IngestionRecord | null;
  onUrlChange: (value: string) => void;
  onSubmit: (event: FormEvent) => void;
  onDeleteJob: (id: string) => void;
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
  onDeleteJob,
  onCancelJob,
  onRetryJob
}: DownloadPanelProps) {
  const isBusy = submitting || jobs.some((job) => job.status === "running");

  return (
    <section className="hifi-download-view">
      <form className="hifi-slot-bar" onSubmit={onSubmit}>
        <span className={`hifi-slot-led-wrap ${isBusy ? "busy" : ""}`} aria-hidden="true">
          <span className="hifi-slot-led" />
        </span>
        <div className="hifi-slot-input-wrap">
          <input
            aria-label="下载链接"
            id="download-url"
            name="url"
            type="url"
            placeholder="粘贴音乐链接…"
            value={url}
            onChange={(event) => onUrlChange(event.target.value)}
            required
          />
        </div>
        <span className="hifi-trigger-socket">
          <button
            className="hifi-trigger-key"
            type="submit"
            disabled={submitting}
            aria-label={submitting ? "提交中" : "开始下载"}
          >
            <PixelArrowIcon />
          </button>
        </span>
      </form>

      {duplicateIngestion ? (
        <p className="console-notice warn">
          {duplicateIngestion.title ? `《${duplicateIngestion.title}》已经在唱片柜里了` : "这首歌已经在唱片柜里了"}
        </p>
      ) : error ? (
        <p className="console-notice danger">{error}</p>
      ) : null}

      <div className="hifi-lcd-panel">
        {!jobs.length ? (
          <div className="hifi-lcd-empty">暂无记录</div>
        ) : (
          <div className="hifi-lcd-scroll">
            {jobs.map((job, index) => {
              const state = resolveJobState(job);
              const title = job.ingestion?.title || extractTitle(job.output) || job.url;
              const failureText = state.kind === "failed" ? humanFailureHint(job) : "";
              const detailLog = state.kind === "failed"
                ? (job.librarySync?.status === "failed" ? job.librarySync.message : job.error || job.output)
                : "";

              return (
                <article className={`hifi-track-row ${state.tone}`} key={job.id}>
                  <div className="hifi-track-main">
                    <span className={`hifi-track-no ${state.tone}`}>
                      {String(index + 1).padStart(2, "0")}
                    </span>
                    <span className={`hifi-meter ${state.tone}`} aria-hidden="true">
                      {METER_BARS.map((bar) => (
                        <i key={bar} className={bar < state.litBars ? "lit" : ""} />
                      ))}
                    </span>
                    <span className="hifi-track-title" title={title}>{title}</span>
                    <span className="hifi-track-right">
                      {job.status === "running" ? (
                        <>
                          <span className="hifi-track-status running">{state.label}</span>
                          <span className="hifi-key-socket">
                            <button
                              className="hifi-row-key cancel"
                              type="button"
                              onClick={() => onCancelJob(job.id)}
                            >
                              取消
                            </button>
                          </span>
                        </>
                      ) : state.canRetry ? (
                        <>
                          <span className={`hifi-track-status ${state.tone}`}>{state.label}</span>
                          <span className="hifi-key-socket">
                            <button
                              className="hifi-row-key retry"
                              type="button"
                              onClick={() => onRetryJob(job.id)}
                            >
                              重试
                            </button>
                          </span>
                          <span className="hifi-key-socket hifi-row-delete-slot">
                            <button
                              className="hifi-row-key delete"
                              type="button"
                              aria-label="删除记录"
                              title="删除记录"
                              onClick={() => onDeleteJob(job.id)}
                            >
                              <PixelClearIcon />
                            </button>
                          </span>
                        </>
                      ) : (
                        <span className="hifi-track-end-swap">
                          <span className={`hifi-track-status ${state.tone}`}>{state.label}</span>
                          <span className="hifi-key-socket hifi-row-delete-swap">
                            <button
                              className="hifi-row-key delete"
                              type="button"
                              aria-label="删除记录"
                              title="删除记录"
                              onClick={() => onDeleteJob(job.id)}
                            >
                              <PixelClearIcon />
                            </button>
                          </span>
                        </span>
                      )}
                    </span>
                  </div>
                  {failureText ? <div className="hifi-track-hint">{failureText}</div> : null}
                  {detailLog ? (
                    <details className="console-log">
                      <summary>查看报错</summary>
                      <pre>{detailLog}</pre>
                    </details>
                  ) : null}
                </article>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}

function PixelClearIcon() {
  return (
    <svg className="pixel-clear-icon" viewBox="0 0 12 12" shapeRendering="crispEdges" aria-hidden="true">
      <rect x="4" y="1" width="4" height="1" fill="currentColor" />
      <rect x="2" y="2" width="8" height="2" fill="currentColor" />
      <rect x="3" y="4" width="1" height="7" fill="currentColor" />
      <rect x="8" y="4" width="1" height="7" fill="currentColor" />
      <rect x="5" y="5" width="2" height="4" fill="currentColor" />
      <rect x="3" y="10" width="6" height="1" fill="currentColor" />
    </svg>
  );
}

function PixelArrowIcon() {
  return (
    <svg className="pixel-arrow-icon" viewBox="0 0 12 10" shapeRendering="crispEdges" aria-hidden="true">
      <rect x="1" y="4" width="7" height="2" fill="currentColor" />
      <rect x="6" y="1" width="2" height="2" fill="currentColor" />
      <rect x="8" y="2" width="2" height="2" fill="currentColor" />
      <rect x="9" y="4" width="2" height="2" fill="currentColor" />
      <rect x="8" y="6" width="2" height="2" fill="currentColor" />
      <rect x="6" y="7" width="2" height="2" fill="currentColor" />
    </svg>
  );
}

function resolveJobState(job: DownloadJob): {
  kind: "running" | "done" | "failed" | "canceled";
  tone: "running" | "done" | "failed" | "canceled";
  label: string;
  litBars: number;
  canRetry: boolean;
} {
  if (job.status === "running") {
    const pct = extractProgressPercent(job.output);
    return {
      kind: "running",
      tone: "running",
      label: pct !== null ? `${pct}%` : "下载中",
      litBars: pct !== null ? Math.max(1, Math.round((pct / 100) * 10)) : 4,
      canRetry: false
    };
  }

  if (job.status === "canceled") {
    return { kind: "canceled", tone: "canceled", label: "已取消", litBars: 0, canRetry: true };
  }

  if (job.status === "failed" || job.librarySync?.status === "failed") {
    return { kind: "failed", tone: "failed", label: "失败", litBars: 3, canRetry: true };
  }

  if (job.librarySync?.status === "pending" || job.librarySync?.status === "scanning") {
    return { kind: "running", tone: "running", label: "入柜中", litBars: 9, canRetry: false };
  }

  return {
    kind: "done",
    tone: "done",
    label: formatDuration(job.ingestion?.duration) || "完成",
    litBars: 10,
    canRetry: false
  };
}

function formatDuration(seconds?: number) {
  if (typeof seconds !== "number" || !Number.isFinite(seconds) || seconds <= 0) return "";
  const total = Math.round(seconds);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

function extractProgressPercent(output: string) {
  const matches = output.match(/\[download\]\s+(\d+(?:\.\d+)?)%/g);
  if (!matches?.length) return null;
  const pct = matches[matches.length - 1].match(/(\d+(?:\.\d+)?)%/)?.[1];
  return pct ? Math.min(100, Math.max(0, Math.round(Number(pct)))) : null;
}

function extractTitle(output: string) {
  const match = output.match(/Destination:\s+.*[/\\]([^/\\\r\n]+)\.[^./\\\r\n]+/);
  return match?.[1]?.trim() || "";
}

function humanFailureHint(job: DownloadJob) {
  const raw = `${job.error || ""}\n${job.output || ""}\n${job.librarySync?.message || ""}`;
  if (/bilibili|b23\.tv/i.test(job.url) && /412|cookie|login|sign in|风控|需要登录/i.test(raw)) {
    return "BiliBili 凭证可能已失效，请点右上角到“设置”里更新后再试。";
  }
  if (/youtube\.com|youtu\.be/i.test(job.url) && /sign in|bot|cookie|login|confirm you.?re not/i.test(raw)) {
    return "YouTube 触发登录校验，请点右上角到“设置”里配置 YouTube 凭证后再试。";
  }
  if (job.librarySync?.status === "failed") {
    return job.librarySync.message || "音频已下载，但暂未同步到唱片柜，请重试。";
  }
  if (/timed out|timeout|network|ECONN|ENOTFOUND/i.test(raw)) {
    return "网络连接异常，请稍后重试。";
  }
  return "";
}

import type { DownloadJob, IngestionRecord, Playlist } from "@myusic/shared";
import type { AppStateRepository } from "./repository";

const BROADCAST_INTERVAL_MS = 250;
const OUTPUT_SAVE_INTERVAL_MS = 2000;

export interface PersistScope {
  jobs?: boolean;
  ingestions?: boolean;
  playlists?: boolean;
}

export interface StatePersister {
  save(scope: PersistScope): Promise<void>;
  notifyJobOutput(): void;
  dispose(): void;
}

export function createStatePersister(options: {
  repository: AppStateRepository;
  jobs: DownloadJob[];
  ingestions: IngestionRecord[];
  playlists: Playlist[];
  jobClients: Set<(jobs: DownloadJob[]) => void>;
  maxJobs: number;
}): StatePersister {
  const { repository, jobs, ingestions, playlists, jobClients, maxJobs } = options;
  const saveJobs = serialize(() => repository.saveJobs(jobs, maxJobs));
  const saveIngestions = serialize(() => repository.saveIngestions(ingestions));
  const savePlaylists = serialize(() => repository.savePlaylists(playlists));

  let broadcastTimer: ReturnType<typeof setTimeout> | undefined;
  let outputTimer: ReturnType<typeof setTimeout> | undefined;
  let lastBroadcastAt = 0;

  function broadcastJobs() {
    clearTimeout(broadcastTimer);
    broadcastTimer = undefined;
    lastBroadcastAt = Date.now();
    const payload = jobs.slice().reverse();
    for (const client of jobClients) client(payload);
  }

  async function save(scope: PersistScope) {
    const tasks: Array<Promise<void>> = [];
    if (scope.jobs) {
      clearTimeout(outputTimer);
      outputTimer = undefined;
      tasks.push(saveJobs());
    }
    if (scope.ingestions) tasks.push(saveIngestions());
    if (scope.playlists) tasks.push(savePlaylists());
    if (!tasks.length) return;

    await Promise.all(tasks);
    if (scope.jobs) broadcastJobs();
  }

  function notifyJobOutput() {
    if (jobClients.size) {
      const wait = BROADCAST_INTERVAL_MS - (Date.now() - lastBroadcastAt);
      if (wait <= 0) broadcastJobs();
      else if (!broadcastTimer) broadcastTimer = setTimeout(broadcastJobs, wait);
    }

    if (!outputTimer) {
      outputTimer = setTimeout(() => {
        outputTimer = undefined;
        void saveJobs().catch(() => undefined);
      }, OUTPUT_SAVE_INTERVAL_MS);
    }
  }

  function dispose() {
    clearTimeout(broadcastTimer);
    clearTimeout(outputTimer);
    broadcastTimer = undefined;
    outputTimer = undefined;
  }

  return { save, notifyJobOutput, dispose };
}

function serialize(write: () => Promise<void>) {
  let active: Promise<void> | null = null;
  let queued: Promise<void> | null = null;

  const run = () => (active = write().finally(() => { active = null; }));

  return () => {
    if (!active) return run();
    queued ||= active.catch(() => undefined).then(() => {
      queued = null;
      return run();
    });
    return queued;
  };
}

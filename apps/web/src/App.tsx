import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import type {
  AppSettings,
  AuthStatus,
  CookieSite,
  CookieStatuses,
  DiagnosticsReport,
  DownloadJob,
  IngestionRecord,
  NavidromeSong,
  Playlist,
  RuntimeStatus,
  UserAccount
} from "@myusic/shared";
import {
  ApiError,
  ApiConnectionError,
  cancelDownloadJob,
  changePassword as changePasswordApi,
  clearSiteCookie as clearSiteCookieApi,
  createPlaylist as createPlaylistApi,
  createDownload,
  createUser as createUserApi,
  addPlaylistSong as addPlaylistSongApi,
  deleteDownloadJob,
  deleteNavidromeSong as deleteNavidromeSongApi,
  deletePlaylist as deletePlaylistApi,
  getAuthStatus,
  getCookieStatuses,
  getDiagnostics,
  getHealth,
  getJobs,
  getNavidromeSongs,
  getPlaylists,
  getSettings,
  getUsers,
  login as loginApi,
  logout as logoutApi,
  removePlaylistSong as removePlaylistSongApi,
  retryDownloadJob,
  saveSiteCookie as saveSiteCookieApi,
  saveSettings as saveSettingsApi,
  updatePlaylist as updatePlaylistApi,
  initializeAdmin as initializeAdminApi,
  syncUserNavidrome as syncUserNavidromeApi,
  verifyCurrentPassword as verifyCurrentPasswordApi
} from "./api/client";
import { AuthPanel } from "./components/AuthPanel";
import { CabinetPage } from "./components/CabinetPage";
import { ComputerPage } from "./components/ComputerPage";
import type { ComputerSection } from "./components/ComputerPage";
import { DownloadPanel } from "./components/DownloadPanel";
import { coverUrl, type PlayerTrack } from "./components/playerTypes";
import { PlaylistPage } from "./components/PlaylistPage";
import { RoomPage } from "./components/RoomPage";
import { SettingsPanel } from "./components/SettingsPanel";
import { TurntablePage } from "./components/TurntablePage";
import type { AppView, PlayMode } from "./components/TurntablePage";

type ManagedView = Exclude<AppView, "player">;
type RoomView = "room" | "table" | "cabinet" | "computer" | "playlists";

async function verifySession() {
  const auth = await getAuthStatus();
  if (!auth.authenticated) {
    throw new ApiConnectionError("登录请求已返回，但浏览器没有保存会话 Cookie。请确认当前页面和 API 同源，并检查 MYUSIC_AUTH_SECURE_COOKIE。");
  }
  return auth;
}

export function App() {
  const [roomView, setRoomView] = useState<RoomView>("room");
  const [mountedViews, setMountedViews] = useState<RoomView[]>(["room"]);
  const [activeView, setActiveView] = useState<AppView>("player");
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [authStatus, setAuthStatus] = useState<AuthStatus | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [doorOpening, setDoorOpening] = useState(false);
  const [doorPreview, setDoorPreview] = useState<"door" | "door-setup" | "">(() => readDevDoorPreview());
  const [frontendPreview, setFrontendPreview] = useState(false);
  const [status, setStatus] = useState<RuntimeStatus | null>(null);
  const [jobs, setJobs] = useState<DownloadJob[]>([]);
  const [navidromeSongs, setNavidromeSongs] = useState<NavidromeSong[]>([]);
  const [playlists, setPlaylists] = useState<Playlist[]>([]);
  const [selectedPlaylistId, setSelectedPlaylistId] = useState("");
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [users, setUsers] = useState<UserAccount[]>([]);
  const [diagnostics, setDiagnostics] = useState<DiagnosticsReport | null>(null);
  const [cookieStatuses, setCookieStatuses] = useState<CookieStatuses | null>(null);
  const [turntableSongs, setTurntableSongs] = useState<NavidromeSong[]>([]);
  const [queue, setQueue] = useState<PlayerTrack[]>([]);
  const [queueIndex, setQueueIndex] = useState(-1);
  const [playMode, setPlayMode] = useState<PlayMode>(() => readSavedPlaybackSession()?.playMode || "loop");
  const [nextShuffleIndex, setNextShuffleIndex] = useState(-1);
  const [autoPlayTrack, setAutoPlayTrack] = useState(true);
  const [initialSeekTime, setInitialSeekTime] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [url, setUrl] = useState("");
  const [error, setError] = useState("");
  const [duplicateIngestion, setDuplicateIngestion] = useState<IngestionRecord | null>(null);
  const [settingsMessage, setSettingsMessage] = useState("");
  const [cookieMessage, setCookieMessage] = useState("");
  const [cookieSavingSite, setCookieSavingSite] = useState<CookieSite | "">("");
  const [newUserUsername, setNewUserUsername] = useState("");
  const [newUserPassword, setNewUserPassword] = useState("");
  const [newUserRole, setNewUserRole] = useState<UserAccount["role"]>("member");
  const [userMessage, setUserMessage] = useState("");
  const [userSaving, setUserSaving] = useState(false);
  const [navidromeUsernames, setNavidromeUsernames] = useState<Record<string, string>>({});
  const [navidromePasswords, setNavidromePasswords] = useState<Record<string, string>>({});
  const [syncingNavidromeUserId, setSyncingNavidromeUserId] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const syncedJobIdsRef = useRef<Set<string>>(new Set());
  const shuffleHistoryRef = useRef<number[]>([]);
  const savedSessionRef = useRef<SavedPlaybackSession | null>(readSavedPlaybackSession());
  const restoredSessionRef = useRef(false);
  const playbackTimeRef = useRef(0);
  const playbackControlRef = useRef<{ toggle: () => void } | null>(null);
  const activeViewRef = useRef<AppView>("player");
  const roomViewRef = useRef<RoomView>("room");
  const authStatusRef = useRef<AuthStatus | null>(null);
  const frontendPreviewRef = useRef(false);
  const nowPlaying = queueIndex >= 0 ? queue[queueIndex] : null;
  const canNavigateQueue = queue.length > 1 && queueIndex >= 0;
  const previousIndex = !canNavigateQueue
    ? -1
    : playMode === "shuffle" && shuffleHistoryRef.current.length > 0
      ? shuffleHistoryRef.current[shuffleHistoryRef.current.length - 1]
      : (queueIndex - 1 + queue.length) % queue.length;
  const nextIndex = !canNavigateQueue
    ? -1
    : playMode === "shuffle"
      ? (nextShuffleIndex >= 0 && nextShuffleIndex < queue.length && nextShuffleIndex !== queueIndex
        ? nextShuffleIndex
        : (queueIndex + 1) % queue.length)
      : (queueIndex + 1) % queue.length;
  const previousTrack = previousIndex >= 0 ? queue[previousIndex] : null;
  const nextTrack = nextIndex >= 0 ? queue[nextIndex] : null;

  useEffect(() => {
    roomViewRef.current = roomView;
    setMountedViews((current) => current.includes(roomView) ? current : [...current, roomView]);
  }, [roomView]);

  useEffect(() => {
    activeViewRef.current = activeView;
  }, [activeView]);

  useEffect(() => {
    authStatusRef.current = authStatus;
  }, [authStatus]);

  useEffect(() => {
    frontendPreviewRef.current = frontendPreview;
  }, [frontendPreview]);

  useEffect(() => {
    void boot();

    const onFocus = () => {
      const auth = authStatusRef.current;
      if (auth?.enabled && !auth.authenticated) return;
      const admin = isAdmin(auth);
      if (activeViewRef.current === "settings" || (admin && activeViewRef.current === "collect")) void loadStatus();
      if (admin && (activeViewRef.current === "settings" || activeViewRef.current === "collect")) void loadDiagnostics();
      if (activeViewRef.current === "settings") void loadCookieStatuses();
      if (roomViewRef.current === "cabinet" || roomViewRef.current === "playlists" || roomViewRef.current === "table") {
        void loadNavidromeSongs();
      }
    };

    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, []);

  useEffect(() => {
    if (!authStatus || (authStatus.enabled && !authStatus.authenticated)) return;
    if (activeView === "settings") {
      void loadStatus();
      void loadCookieStatuses();
      if (isAdmin(authStatus)) {
        void loadSettings();
        void loadUsers();
        void loadDiagnostics();
      }
    }
    if (activeView === "collect") {
      void loadJobs();
      if (isAdmin(authStatus)) {
        void loadStatus();
        void loadDiagnostics();
      }
    }
  }, [activeView, authStatus]);

  useEffect(() => {
    if (!authStatus || (authStatus.enabled && !authStatus.authenticated)) return;
    if (roomView === "cabinet" || roomView === "playlists" || roomView === "table") void loadNavidromeSongs();
  }, [roomView, authStatus]);

  useEffect(() => {
    if (playMode !== "shuffle" || queue.length <= 1 || queueIndex < 0) {
      setNextShuffleIndex(-1);
      return;
    }
    setNextShuffleIndex((current) => (
      current >= 0 && current < queue.length && current !== queueIndex
        ? current
        : pickRandomIndex(queue.length, queueIndex)
    ));
  }, [playMode, queue.length, queueIndex]);

  useEffect(() => {
    if (restoredSessionRef.current || queue.length > 0 || !navidromeSongs.length) return;
    restoredSessionRef.current = true;
    const saved = savedSessionRef.current;
    if (!saved?.currentSongId) return;

    const songById = new Map(navidromeSongs.map((song) => [song.id, song]));
    const restoredSongs = saved.queueSongIds.map((id) => songById.get(id)).filter(Boolean) as NavidromeSong[];
    const fallbackSong = songById.get(saved.currentSongId);
    const finalSongs = restoredSongs.length ? restoredSongs : (fallbackSong ? [fallbackSong] : []);
    if (!finalSongs.length) return;

    const restoredIndex = Math.max(0, finalSongs.findIndex((song) => song.id === saved.currentSongId));
    playbackTimeRef.current = saved.currentTime > 0 ? saved.currentTime : 0;
    setAutoPlayTrack(false);
    setInitialSeekTime(playbackTimeRef.current);
    setTurntableSongs(finalSongs);
    setQueue(finalSongs.map(navidromePlayerTrack));
    setQueueIndex(restoredIndex);
  }, [navidromeSongs, queue.length]);

  useEffect(() => {
    const currentSong = queueIndex >= 0 ? turntableSongs[queueIndex] : undefined;
    persistPlaybackSession({
      playMode,
      queueSongIds: turntableSongs.map((song) => song.id),
      currentSongId: currentSong?.id || "",
      currentTime: playbackTimeRef.current
    });
  }, [playMode, turntableSongs, queueIndex]);

  useEffect(() => {
    if (!nowPlaying) return;

    const handleGlobalSpace = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.repeat || event.code !== "Space") return;
      if (isTextInputTarget(event.target)) return;
      if (document.querySelector("dialog[open]")) return;
      event.preventDefault();
      event.stopPropagation();
      playbackControlRef.current?.toggle();
    };

    window.addEventListener("keydown", handleGlobalSpace);
    return () => window.removeEventListener("keydown", handleGlobalSpace);
  }, [nowPlaying]);

  useEffect(() => {
    if (activeView !== "collect") return;
    if (!authStatus || (authStatus.enabled && !authStatus.authenticated)) return;
    if (frontendPreview) return;

    const events = new EventSource("/api/jobs/events");
    events.addEventListener("jobs", (event) => {
      const nextJobs = JSON.parse(event.data) as DownloadJob[];
      setJobs(nextJobs);
      const newlySynced = nextJobs.some((job) => (
        job.status === "done"
        && job.librarySync?.status === "synced"
        && !syncedJobIdsRef.current.has(job.id)
      ));
      for (const job of nextJobs) {
        if (job.status === "done" && job.librarySync?.status === "synced") {
          syncedJobIdsRef.current.add(job.id);
        }
      }
      if (newlySynced) void loadNavidromeSongs();
    });
    events.onerror = () => {
      void loadJobs();
    };

    return () => events.close();
  }, [activeView, authStatus, frontendPreview]);

  async function boot() {
    setAuthLoading(true);
    setError("");
    await getAuthStatus()
      .then(async (auth) => {
        setAuthStatus(auth);
        if (!auth.enabled || auth.authenticated) {
          await loadInitialData(auth);
        }
      })
      .catch((caught) => {
        if (canUseFrontendPreview(caught)) {
          enterFrontendPreview();
          return;
        }
        setError(errorMessage(caught));
      })
      .finally(() => setAuthLoading(false));
  }

  async function loadInitialData(auth: AuthStatus) {
    if (frontendPreviewRef.current) {
      hydrateFrontendPreviewData();
      return;
    }

    const tasks: Array<Promise<void>> = [
      loadStatus(),
      loadJobs(),
      loadPlaylists()
    ];
    if (isAdmin(auth)) {
      tasks.push(loadDiagnostics(), loadCookieStatuses());
    }
    await Promise.all(tasks);
  }

  async function initializeAdmin(username: string, password: string) {
    if (doorPreview) {
      await simulateDevDoorUnlock(password);
      return;
    }
    await initializeAdminApi(username, password);
    const nextAuth = await verifySession();
    setAuthStatus(nextAuth);
    setDoorOpening(true);
    void boot();
  }

  async function login(username: string, password: string) {
    if (doorPreview) {
      await simulateDevDoorUnlock(password);
      return;
    }
    await loginApi(username, password);
    const nextAuth = await verifySession();
    setAuthStatus(nextAuth);
    setDoorOpening(true);
    void boot();
  }

  async function simulateDevDoorUnlock(password: string) {
    await new Promise((resolve) => window.setTimeout(resolve, 180));
    if (password === "wrong") {
      throw new Error("用户名或密码不正确。");
    }
    setDoorOpening(true);
    setDoorPreview("");
  }

  async function logout() {
    await logoutApi();
    await resetAfterLogout();
  }

  async function resetAfterLogout() {
    if (frontendPreviewRef.current) {
      enterFrontendPreview();
      return;
    }

    setStatus(null);
    setJobs([]);
    syncedJobIdsRef.current.clear();
    setNavidromeSongs([]);
    setPlaylists([]);
    setSelectedPlaylistId("");
    setSettings(null);
    setUsers([]);
    setDiagnostics(null);
    setCookieStatuses(null);
    setTurntableSongs([]);
    setQueue([]);
    setQueueIndex(-1);
    setRoomView("room");
    setMountedViews(["room"]);
    setDoorOpening(false);
    setNewUserUsername("");
    setNewUserPassword("");
    setNewUserRole("member");
    setUserMessage("");
    setNavidromePasswords({});
    setSyncingNavidromeUserId("");
    setAuthStatus(await getAuthStatus());
  }

  async function handleAuthApiError(caught: unknown, setMessage?: (message: string) => void) {
    if (!(caught instanceof ApiError)) return false;

    if (caught.status === 401) {
      await resetAfterLogout();
      setMessage?.("登录已失效，请重新登录。");
      return true;
    }

    if (caught.status === 403) {
      setMessage?.("当前账号没有管理员权限。");
      return true;
    }

    return false;
  }

  async function loadStatus() {
    if (frontendPreviewRef.current) {
      setStatus(createPreviewStatus());
      return;
    }

    await getHealth()
      .then(setStatus)
      .catch(async (caught) => {
        if (await handleAuthApiError(caught, setError)) return;
        setError(errorMessage(caught));
      });
  }

  async function loadJobs() {
    if (frontendPreviewRef.current) {
      setJobs([]);
      return;
    }

    await getJobs()
      .then((nextJobs) => {
        for (const job of nextJobs) {
          if (job.status === "done" && job.librarySync?.status === "synced") {
            syncedJobIdsRef.current.add(job.id);
          }
        }
        setJobs(nextJobs);
      })
      .catch(async (caught) => {
        if (await handleAuthApiError(caught, setError)) return;
        setError(errorMessage(caught));
      });
  }

  async function loadSettings() {
    if (frontendPreviewRef.current) {
      setSettings(createPreviewSettings());
      return;
    }

    await getSettings()
      .then(setSettings)
      .catch(async (caught) => {
        if (await handleAuthApiError(caught, setSettingsMessage)) return;
        setSettingsMessage(errorMessage(caught));
      });
  }

  async function loadUsers() {
    if (frontendPreviewRef.current) {
      setUsers([]);
      return;
    }

    const auth = authStatusRef.current;
    if (auth?.enabled && auth.user?.role !== "admin") {
      setUsers([]);
      return;
    }

    await getUsers()
      .then(setUsers)
      .catch(async (caught) => {
        if (await handleAuthApiError(caught, setUserMessage)) return;
        setUserMessage(errorMessage(caught));
      });
  }

  async function loadDiagnostics() {
    if (frontendPreviewRef.current) {
      setDiagnostics(createPreviewDiagnostics());
      return;
    }

    await getDiagnostics()
      .then(setDiagnostics)
      .catch(async (caught) => {
        if (await handleAuthApiError(caught, setSettingsMessage)) return;
        setSettingsMessage(errorMessage(caught));
      });
  }

  async function loadCookieStatuses() {
    if (frontendPreviewRef.current) {
      setCookieStatuses(createPreviewCookieStatuses());
      return;
    }

    await getCookieStatuses()
      .then(setCookieStatuses)
      .catch(async (caught) => {
        if (await handleAuthApiError(caught, setCookieMessage)) return;
        setCookieMessage(errorMessage(caught));
      });
  }

  async function loadNavidromeSongs() {
    if (frontendPreviewRef.current) {
      setNavidromeSongs([]);
      return;
    }

    await getNavidromeSongs("")
      .then((body) => setNavidromeSongs(body.songs))
      .catch((caught) => {
        setNavidromeSongs([]);
      });
  }

  async function loadPlaylists() {
    if (frontendPreviewRef.current) {
      setPlaylists([]);
      return;
    }

    const nextPlaylists = await getPlaylists();
    setPlaylists(nextPlaylists);
    setSelectedPlaylistId((current) => {
      if (current && nextPlaylists.some((playlist) => playlist.id === current)) return current;
      return nextPlaylists[0]?.id || "";
    });
  }

  async function submitDownload(event: FormEvent) {
    event.preventDefault();
    const mediaUrl = url.trim();
    if (!mediaUrl) return;

    if (frontendPreviewRef.current) {
      setError("前端预览模式不会创建真实下载任务。启动完整服务后可测试下载链路。");
      return;
    }

    setSubmitting(true);
    setError("");
    setDuplicateIngestion(null);

    await createDownload(mediaUrl)
      .then(async (result) => {
        if (!result.ok) {
          if (isAdmin(authStatusRef.current)) await loadDiagnostics().catch(() => undefined);
          if (result.body.code === "DUPLICATE_INGESTION" && result.body.ingestion) {
            setDuplicateIngestion(result.body.ingestion);
          }
          throw new Error(result.body.error || "Download failed.");
        }
        setUrl("");
        await loadJobs();
        await loadNavidromeSongs();
      })
      .catch((caught) => setError(errorMessage(caught)))
      .finally(() => setSubmitting(false));
  }

  async function cancelJob(id: string) {
    if (frontendPreviewRef.current) return;

    await cancelDownloadJob(id);
    await loadJobs();
  }

  async function retryJob(id: string) {
    if (frontendPreviewRef.current) return;

    await retryDownloadJob(id);
    await loadJobs();
  }

  async function deleteJob(id: string) {
    if (frontendPreviewRef.current) {
      setJobs((current) => current.filter((job) => job.id !== id));
      return;
    }

    setJobs(await deleteDownloadJob(id));
  }

  async function saveSettings(event: FormEvent) {
    event.preventDefault();
    if (!settings) return;

    setSettingsMessage("");
    if (frontendPreviewRef.current) {
      setSettingsMessage("前端预览模式不会保存设置。");
      return;
    }

    const body = await saveSettingsApi(settings);
    setSettings(body.settings);
    await Promise.all([
      loadStatus(),
      loadDiagnostics(),
      loadCookieStatuses()
    ]);
    setSettingsMessage(body.restartRequired ? `已保存，需要重启：${body.restartReasons.join("；")}` : "已保存");
  }

  async function selectAudioFormat(audioFormat: string) {
    const currentFormat = settings?.audioFormat || status?.audioFormat || "";
    if (currentFormat === audioFormat) return;
    if (settings) setSettings({ ...settings, audioFormat, audioQuality: "0" });
    if (status) setStatus({ ...status, audioFormat });

    if (frontendPreviewRef.current) return;

    await saveSettingsApi({ audioFormat, audioQuality: "0" })
      .then(async (body) => {
        if (isAdmin(authStatusRef.current)) setSettings(body.settings);
        await loadStatus();
      })
      .catch(() => undefined);
  }

  async function saveSiteCookie(site: CookieSite, rawContent: string) {
    const content = rawContent.trim();
    if (!content) {
      setCookieMessage("请先上传或粘贴 cookies.txt 内容。");
      return false;
    }

    setCookieSavingSite(site);
    setCookieMessage("");
    if (frontendPreviewRef.current) {
      setCookieMessage("前端预览模式不会保存凭证。");
      setCookieSavingSite("");
      return false;
    }

    return saveSiteCookieApi(site, content)
      .then(async (body) => {
        if (isAdmin(authStatusRef.current)) setSettings(body.settings);
        await Promise.all([
          loadStatus(),
          isAdmin(authStatusRef.current) ? loadDiagnostics() : Promise.resolve(),
          loadCookieStatuses()
        ]);
        return true;
      })
      .catch((caught) => {
        setCookieMessage(errorMessage(caught));
        return false;
      })
      .finally(() => setCookieSavingSite(""));
  }

  async function clearSiteCookie(site: CookieSite) {
    setCookieSavingSite(site);
    setCookieMessage("");
    if (frontendPreviewRef.current) {
      setCookieMessage("前端预览模式不会清空凭证。");
      setCookieSavingSite("");
      return;
    }

    await clearSiteCookieApi(site)
      .then(async (nextStatus) => {
        setCookieStatuses((current) => current ? { ...current, [site]: nextStatus } : current);
        await Promise.all([
          loadStatus(),
          isAdmin(authStatusRef.current) ? loadDiagnostics() : Promise.resolve(),
          loadCookieStatuses()
        ]);
      })
      .catch((caught) => setCookieMessage(errorMessage(caught)))
      .finally(() => setCookieSavingSite(""));
  }

  async function verifyPassword(currentPasswordValue: string) {
    if (frontendPreviewRef.current) {
      throw new Error("前端预览模式未连接账号服务。");
    }
    await verifyCurrentPasswordApi(currentPasswordValue);
  }

  async function changePassword(currentPasswordValue: string, newPasswordValue: string) {
    if (frontendPreviewRef.current) {
      throw new Error("前端预览模式未连接账号服务。");
    }
    await changePasswordApi(currentPasswordValue, newPasswordValue);
  }

  async function createUser(event: FormEvent) {
    event.preventDefault();
    setUserMessage("");
    const username = newUserUsername.trim();
    if (!username || !newUserPassword) {
      setUserMessage("请填写用户名和初始密码。");
      return;
    }

    if (frontendPreviewRef.current) {
      setUserMessage("前端预览模式未连接账号服务。");
      return;
    }

    setUserSaving(true);
    await createUserApi(username, newUserPassword, newUserRole)
      .then(async (user) => {
        setNewUserUsername("");
        setNewUserPassword("");
        setNewUserRole("member");
        setUserMessage(`已创建账号：${user.username}`);
        await loadUsers();
      })
      .catch(async (caught) => {
        if (await handleAuthApiError(caught, setUserMessage)) return;
        setUserMessage(errorMessage(caught));
      })
      .finally(() => setUserSaving(false));
  }

  async function syncUserNavidrome(userId: string) {
    setUserMessage("");
    const targetUser = users.find((user) => user.id === userId);
    const navidromeUsername = (navidromeUsernames[userId] ?? targetUser?.navidromeUsername ?? targetUser?.username ?? "").trim();
    const password = navidromePasswords[userId] || "";
    if (!navidromeUsername) {
      setUserMessage("请填写 Navidrome 用户名。");
      return;
    }

    if (frontendPreviewRef.current) {
      setUserMessage("前端预览模式未连接账号服务。");
      return;
    }

    setSyncingNavidromeUserId(userId);
    await syncUserNavidromeApi(userId, navidromeUsername, password)
      .then(async (user) => {
        setNavidromePasswords((current) => ({ ...current, [userId]: "" }));
        setNavidromeUsernames((current) => ({ ...current, [userId]: user.navidromeUsername || navidromeUsername }));
        setUserMessage(user.navidromeSyncError ? `移动端配置失败：${user.navidromeSyncError}` : `已绑定 Navidrome 账号：${user.navidromeUsername || navidromeUsername}`);
        await loadUsers();
      })
      .catch(async (caught) => {
        if (await handleAuthApiError(caught, setUserMessage)) return;
        setUserMessage(errorMessage(caught));
      })
      .finally(() => setSyncingNavidromeUserId(""));
  }

  function updateSetting<K extends keyof AppSettings>(key: K, value: AppSettings[K]) {
    setSettings((current) => current ? { ...current, [key]: value } : current);
  }

  function playFromCabinet(song: NavidromeSong) {
    const index = navidromeSongs.findIndex((item) => item.id === song.id);
    const nextTurntableSongs = index >= 0
      ? navidromeSongs.slice(index).concat(navidromeSongs.slice(0, index))
      : [song];
    restoredSessionRef.current = true;
    shuffleHistoryRef.current = [];
    playbackTimeRef.current = 0;
    setAutoPlayTrack(true);
    setInitialSeekTime(0);
    setTurntableSongs(nextTurntableSongs);
    setQueue(nextTurntableSongs.map(navidromePlayerTrack));
    setQueueIndex(0);
  }

  function playFromPlaylist(song: NavidromeSong) {
    const index = turntableSongs.findIndex((item) => item.id === song.id);
    if (index < 0) return;
    restoredSessionRef.current = true;
    playbackTimeRef.current = 0;
    setAutoPlayTrack(true);
    setInitialSeekTime(0);
    setQueueIndex((current) => {
      if (playMode === "shuffle" && current >= 0 && current !== index) {
        shuffleHistoryRef.current = [...shuffleHistoryRef.current.slice(-49), current];
      }
      return index;
    });
  }

  function playPlaylist(playlist: Playlist, songId: string) {
    const songById = new Map(navidromeSongs.map((song) => [song.id, song]));
    const nextTurntableSongs = playlist.songIds.map((songId) => songById.get(songId)).filter(Boolean) as NavidromeSong[];
    const index = nextTurntableSongs.findIndex((song) => song.id === songId);
    if (index < 0) return;
    restoredSessionRef.current = true;
    shuffleHistoryRef.current = [];
    playbackTimeRef.current = 0;
    setAutoPlayTrack(true);
    setInitialSeekTime(0);
    setTurntableSongs(nextTurntableSongs);
    setQueue(nextTurntableSongs.map(navidromePlayerTrack));
    setQueueIndex(index);
    setActiveView("player");
    setRoomView("table");
  }

  function cyclePlayMode() {
    setPlayMode((current) => {
      if (current === "loop") return "single";
      if (current === "single") return "shuffle";
      return "loop";
    });
  }

  function savePlaybackTime(trackKey: string, time: number) {
    const currentSong = queueIndex >= 0 ? turntableSongs[queueIndex] : undefined;
    if (!currentSong || `navidrome:${currentSong.id}` !== trackKey) return;
    playbackTimeRef.current = time;
    persistPlaybackSession({
      playMode,
      queueSongIds: turntableSongs.map((song) => song.id),
      currentSongId: currentSong.id,
      currentTime: time
    });
  }

  function playPrevious() {
    if (queue.length <= 1) return;
    playbackTimeRef.current = 0;
    setAutoPlayTrack(true);
    setInitialSeekTime(0);
    setQueueIndex((current) => {
      if (current < 0) return current;
      if (playMode === "shuffle") {
        const previous = shuffleHistoryRef.current.pop();
        if (typeof previous === "number" && previous >= 0 && previous < queue.length && previous !== current) {
          return previous;
        }
      }
      return (current - 1 + queue.length) % queue.length;
    });
  }

  function playNext() {
    if (queue.length <= 1) return;
    playbackTimeRef.current = 0;
    setAutoPlayTrack(true);
    setInitialSeekTime(0);
    setQueueIndex((current) => {
      if (current < 0) return current;
      if (playMode === "shuffle") {
        shuffleHistoryRef.current = [...shuffleHistoryRef.current.slice(-49), current];
        const target = nextShuffleIndex >= 0 && nextShuffleIndex < queue.length && nextShuffleIndex !== current
          ? nextShuffleIndex
          : pickRandomIndex(queue.length, current);
        setNextShuffleIndex(pickRandomIndex(queue.length, target));
        return target;
      }
      return (current + 1) % queue.length;
    });
  }

  async function createPlaylist(name: string) {
    if (frontendPreviewRef.current) return;

    const playlist = await createPlaylistApi(name);
    setPlaylists((current) => [...current, playlist]);
    setSelectedPlaylistId(playlist.id);
  }

  async function renamePlaylist(playlistId: string, name: string) {
    if (frontendPreviewRef.current) return;

    updatePlaylistInState(await updatePlaylistApi(playlistId, { name }));
  }

  async function deletePlaylist(playlistId: string) {
    if (frontendPreviewRef.current) return;

    const nextPlaylists = await deletePlaylistApi(playlistId);
    setPlaylists(nextPlaylists);
    setSelectedPlaylistId((current) => current === playlistId ? nextPlaylists[0]?.id || "" : current);
  }

  async function addSongToPlaylist(song: NavidromeSong, playlistId: string) {
    if (frontendPreviewRef.current) return;

    const playlist = await addPlaylistSongApi(playlistId, song.id);
    updatePlaylistInState(playlist);
    setSelectedPlaylistId(playlist.id);
  }

  async function removePlaylistSong(playlistId: string, songId: string) {
    if (frontendPreviewRef.current) return;

    updatePlaylistInState(await removePlaylistSongApi(playlistId, songId));
  }

  async function deleteNavidromeSong(song: NavidromeSong) {
    if (frontendPreviewRef.current) return;

    await deleteNavidromeSongApi(song.id)
      .then(async () => {
        removeSongFromPlayback(song.id);
        setNavidromeSongs((current) => current.filter((item) => item.id !== song.id));
        await loadPlaylists();
      })
      .catch(async (caught) => {
        await handleAuthApiError(caught);
      });
  }

  function updatePlaylistInState(playlist: Playlist) {
    setPlaylists((current) => current.map((item) => item.id === playlist.id ? playlist : item));
  }

  function removeSongFromPlayback(songId: string) {
    const trackKey = `navidrome:${songId}`;
    const removedIndex = queue.findIndex((track) => track.key === trackKey);
    const nextQueue = queue.filter((track) => track.key !== trackKey);
    setTurntableSongs((current) => current.filter((song) => song.id !== songId));
    if (removedIndex === -1) return;

    setQueue(nextQueue);
    setQueueIndex((index) => {
      if (!nextQueue.length) return -1;
      if (index === removedIndex) return Math.min(index, nextQueue.length - 1);
      if (removedIndex < index) return Math.max(0, index - 1);
      return Math.min(index, nextQueue.length - 1);
    });
  }

  function enterFrontendPreview() {
    setFrontendPreview(true);
    setAuthStatus({
      enabled: false,
      setupRequired: false,
      authenticated: true
    });
    hydrateFrontendPreviewData();
  }

  function hydrateFrontendPreviewData() {
    setStatus(createPreviewStatus());
    setJobs([]);
    setSettings(createPreviewSettings());
    setDiagnostics(createPreviewDiagnostics());
    setCookieStatuses(createPreviewCookieStatuses());
    setNavidromeSongs([]);
    setPlaylists([]);
    setSelectedPlaylistId("");
    setTurntableSongs([]);
    setQueue([]);
    setQueueIndex(-1);
    setRoomView("room");
    setMountedViews(["room"]);
    setError("");
  }

  const isCheckingAuth = authLoading || !authStatus;
  const needsAuth = isCheckingAuth || Boolean(authStatus.enabled && !authStatus.authenticated);
  const showAuthDoor = needsAuth || Boolean(doorPreview) || doorOpening;
  const doorAuthStatus = doorPreview
    ? { enabled: true, setupRequired: doorPreview === "door-setup", authenticated: false }
    : (authStatus ?? undefined);

  function openManagedView(view: ManagedView) {
    setDrawerOpen(false);
    setActiveView(view);
  }

  function openComputerSection(section: ComputerSection) {
    setRoomView("computer");
    openManagedView(section === "collect" ? "collect" : "settings");
  }

  function closeManagedView() {
    setActiveView("player");
    if (roomView === "computer") setRoomView("room");
  }

  function enterComputer() {
    setRoomView("computer");
    openManagedView("collect");
  }

  function enterPlaylist() {
    setDrawerOpen(false);
    setRoomView("playlists");
  }

  function exitToRoom() {
    setDrawerOpen(false);
    setRoomView("room");
  }

  return (
    <>
      {!needsAuth && (
        <>
          <RoomPage
            active={roomView === "room"}
            isPlaying={isPlaying}
            onEnterTable={() => setRoomView("table")}
            onEnterCabinet={() => setRoomView("cabinet")}
            onEnterComputer={enterComputer}
            onEnterPlaylist={enterPlaylist}
          />

      {mountedViews.includes("cabinet") && (
        <CabinetPage
          active={roomView === "cabinet"}
          songs={navidromeSongs}
          playlists={playlists}
          currentTrackKey={nowPlaying?.key || ""}
          onPlay={playFromCabinet}
          onAddToPlaylist={addSongToPlaylist}
          onCreatePlaylist={createPlaylist}
          onRemoveSong={removePlaylistSong}
          onDeleteSong={deleteNavidromeSong}
          onExitToRoom={exitToRoom}
        />
      )}

      {mountedViews.includes("playlists") && (
        <PlaylistPage
          active={roomView === "playlists"}
          playlists={playlists}
          songs={navidromeSongs}
          selectedPlaylistId={selectedPlaylistId}
          onSelectPlaylist={setSelectedPlaylistId}
          onCreatePlaylist={createPlaylist}
          onRenamePlaylist={renamePlaylist}
          onDeletePlaylist={deletePlaylist}
          onPlaySong={playPlaylist}
          onRemoveSong={removePlaylistSong}
          onExitToRoom={exitToRoom}
        />
      )}

      {mountedViews.includes("computer") && (
        <ComputerPage
          active={roomView === "computer" && activeView !== "player"}
          activeSection={activeView === "settings" ? "settings" : "collect"}
          systemIssueCount={diagnostics?.checks.filter((check) => check.level !== "ok").length ?? 0}
          userLabel={authStatus?.user ? (authStatus.user.role === "admin" ? "Admin" : authStatus.user.username) : "User"}
          onNavigate={openComputerSection}
          onExitToRoom={closeManagedView}
        >
        {activeView === "collect" && (
          <DownloadPanel
            jobs={jobs}
            url={url}
            error={error}
            submitting={submitting}
            duplicateIngestion={duplicateIngestion}
            onUrlChange={(value) => {
              setUrl(value);
              if (duplicateIngestion) setDuplicateIngestion(null);
              if (error) setError("");
            }}
            onSubmit={submitDownload}
            onDeleteJob={deleteJob}
            onCancelJob={cancelJob}
            onRetryJob={retryJob}
          />
        )}

        {activeView === "settings" && (
          <SettingsPanel
            settings={settings}
            status={status}
            authStatus={authStatus}
            users={users}
            cookieStatuses={cookieStatuses}
            diagnostics={diagnostics}
            settingsMessage={settingsMessage}
            cookieMessage={cookieMessage}
            cookieSavingSite={cookieSavingSite}
            newUserUsername={newUserUsername}
            newUserPassword={newUserPassword}
            newUserRole={newUserRole}
            userMessage={userMessage}
            userSaving={userSaving}
            navidromeUsernames={navidromeUsernames}
            navidromePasswords={navidromePasswords}
            syncingNavidromeUserId={syncingNavidromeUserId}
            onAudioFormatSelect={(format) => void selectAudioFormat(format)}
            onSettingsChange={updateSetting}
            onSettingsSubmit={saveSettings}
            onSaveSiteCookie={saveSiteCookie}
            onClearSiteCookie={(site) => void clearSiteCookie(site)}
            onVerifyPassword={verifyPassword}
            onChangePassword={changePassword}
            onLogout={() => void logout()}
            onNewUserUsernameChange={setNewUserUsername}
            onNewUserPasswordChange={setNewUserPassword}
            onNewUserRoleChange={setNewUserRole}
            onCreateUser={createUser}
            onNavidromeUsernameChange={(userId, username) => setNavidromeUsernames((current) => ({ ...current, [userId]: username }))}
            onNavidromePasswordChange={(userId, password) => setNavidromePasswords((current) => ({ ...current, [userId]: password }))}
            onSyncUserNavidrome={(userId) => void syncUserNavidrome(userId)}
          />
        )}
        </ComputerPage>
      )}

      {(mountedViews.includes("table") || queue.length > 0) && (
        <TurntablePage
          active={roomView === "table" && activeView === "player"}
          songs={turntableSongs}
          currentTrack={nowPlaying}
          currentTrackKey={nowPlaying?.key || ""}
          previousTrack={previousTrack}
          nextTrack={nextTrack}
          playMode={playMode}
          autoPlay={autoPlayTrack}
          initialSeekTime={initialSeekTime}
          drawerOpen={drawerOpen}
          playbackControlRef={playbackControlRef}
          onPlayingChange={setIsPlaying}
          onDrawerOpenChange={setDrawerOpen}
          onPlay={playFromPlaylist}
          onCyclePlayMode={cyclePlayMode}
          onSavePlaybackTime={savePlaybackTime}
          onExitToRoom={exitToRoom}
          canPrevious={canNavigateQueue}
          canNext={canNavigateQueue}
          onPrevious={playPrevious}
          onNext={playNext}
          onEnded={playNext}
        />
      )}
        </>
      )}

      {showAuthDoor && (
        <AuthPanel
          key="auth-door"
          status={doorAuthStatus}
          loading={!doorPreview && isCheckingAuth}
          loadingError={error}
          opening={doorOpening}
          onInitializeAdmin={initializeAdmin}
          onLogin={login}
          onDoorOpened={() => setDoorOpening(false)}
        />
      )}
    </>
  );
}

function errorMessage(caught: unknown) {
  return caught instanceof Error ? caught.message : "\u64cd\u4f5c\u5931\u8d25";
}

function canUseFrontendPreview(caught: unknown) {
  return isFrontendDevServer() && (
    caught instanceof ApiConnectionError ||
    (caught instanceof ApiError && caught.status === 504)
  );
}

function isFrontendDevServer() {
  const host = window.location.hostname;
  return window.location.port === "3000" && (host === "127.0.0.1" || host === "localhost");
}

function readDevDoorPreview(): "door" | "door-setup" | "" {
  if (typeof window === "undefined" || !isFrontendDevServer()) return "";
  const mode = new URLSearchParams(window.location.search).get("preview");
  return mode === "door" || mode === "door-setup" ? mode : "";
}

function createPreviewStatus(): RuntimeStatus {
  return {
    ok: true,
    collectorUrl: "",
    navidromeUrl: "",
    musicDir: "前端预览模式",
    audioFormat: "mp3",
    cookies: {
      bilibili: {
        path: "",
        exists: false
      },
      youtube: {
        path: "",
        exists: false
      }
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

function createPreviewSettings(): AppSettings {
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

function isAdmin(auth: AuthStatus | null | undefined) {
  if (!auth?.enabled) return true;
  return auth.authenticated && auth.user?.role === "admin";
}

function createPreviewDiagnostics(): DiagnosticsReport {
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

function createPreviewCookieStatuses(): CookieStatuses {
  return {
    bilibili: { path: "", exists: false, size: 0 },
    youtube: { path: "", exists: false, size: 0 }
  };
}

interface SavedPlaybackSession {
  playMode: PlayMode;
  queueSongIds: string[];
  currentSongId: string;
  currentTime: number;
}

const PLAYER_SESSION_STORAGE_KEY = "myusic.player.session";

function readSavedPlaybackSession(): SavedPlaybackSession | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(PLAYER_SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SavedPlaybackSession>;
    const playMode: PlayMode = parsed.playMode === "single" || parsed.playMode === "shuffle" ? parsed.playMode : "loop";
    const queueSongIds = Array.isArray(parsed.queueSongIds)
      ? parsed.queueSongIds.filter((item): item is string => typeof item === "string" && item.length > 0)
      : [];
    const currentSongId = typeof parsed.currentSongId === "string" ? parsed.currentSongId : "";
    const currentTime = typeof parsed.currentTime === "number" && Number.isFinite(parsed.currentTime) && parsed.currentTime > 0
      ? parsed.currentTime
      : 0;
    return { playMode, queueSongIds, currentSongId, currentTime };
  } catch {
    return null;
  }
}

function persistPlaybackSession(session: SavedPlaybackSession) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(PLAYER_SESSION_STORAGE_KEY, JSON.stringify(session));
  } catch {
    // Storage can be unavailable in hardened browser contexts.
  }
}

function isTextInputTarget(target: EventTarget | null) {
  return target instanceof HTMLElement && (
    target.isContentEditable
    || target.tagName === "INPUT"
    || target.tagName === "TEXTAREA"
    || target.tagName === "SELECT"
  );
}

function pickRandomIndex(length: number, exclude: number) {
  if (length <= 1) return 0;
  let candidate = Math.floor(Math.random() * (length - 1));
  if (candidate >= exclude) candidate += 1;
  return candidate;
}

function navidromePlayerTrack(song: NavidromeSong): PlayerTrack {
  return {
    key: `navidrome:${song.id}`,
    source: "navidrome",
    title: song.title,
    artist: song.artist || "Unknown",
    album: song.album,
    streamUrl: `/api/navidrome/stream/${encodeURIComponent(song.id)}`,
    coverUrl: coverUrl(song)
  };
}

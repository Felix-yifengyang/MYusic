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
  ApiConnectionError,
  ApiError,
  addPlaylistSong as addPlaylistSongApi,
  cancelDownloadJob,
  changePassword as changePasswordApi,
  clearSiteCookie as clearSiteCookieApi,
  createDownload,
  createPlaylist as createPlaylistApi,
  createUser as createUserApi,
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
  initializeAdmin as initializeAdminApi,
  login as loginApi,
  logout as logoutApi,
  removePlaylistSong as removePlaylistSongApi,
  retryDownloadJob,
  saveSettings as saveSettingsApi,
  saveSiteCookie as saveSiteCookieApi,
  syncUserNavidrome as syncUserNavidromeApi,
  updatePlaylist as updatePlaylistApi,
  verifyCurrentPassword as verifyCurrentPasswordApi
} from "./api/client";
import { AuthPanel } from "./components/AuthPanel";
import { CabinetPage } from "./components/CabinetPage";
import { ComputerPage } from "./components/ComputerPage";
import type { ComputerSection } from "./components/ComputerPage";
import { DownloadPanel } from "./components/DownloadPanel";
import { PlaylistPage } from "./components/PlaylistPage";
import { RoomPage } from "./components/RoomPage";
import { SettingsPanel } from "./components/SettingsPanel";
import { TurntablePage } from "./components/TurntablePage";
import type { AppView } from "./components/TurntablePage";
import { usePlaybackQueue } from "./hooks/usePlaybackQueue";
import {
  canUseFrontendPreview,
  createPreviewCookieStatuses,
  createPreviewDiagnostics,
  createPreviewSettings,
  createPreviewStatus
} from "./previewFixtures";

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

  const [url, setUrl] = useState("");
  const [error, setError] = useState("");
  const [duplicateIngestion, setDuplicateIngestion] = useState<IngestionRecord | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [settingsMessage, setSettingsMessage] = useState("");
  const [cookieMessage, setCookieMessage] = useState("");
  const [cookieSavingSite, setCookieSavingSite] = useState<CookieSite | "">("");

  const syncedJobIdsRef = useRef<Set<string>>(new Set());
  const activeViewRef = useRef<AppView>("player");
  const roomViewRef = useRef<RoomView>("room");
  const authStatusRef = useRef<AuthStatus | null>(null);
  const frontendPreviewRef = useRef(false);

  const playback = usePlaybackQueue(navidromeSongs);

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
    try {
      const auth = await getAuthStatus();
      setAuthStatus(auth);
      if (!auth.enabled || auth.authenticated) {
        await loadInitialData(auth);
      }
    } catch (caught) {
      if (canUseFrontendPreview(caught)) {
        enterFrontendPreview();
      } else {
        setError(errorMessage(caught));
      }
    } finally {
      setAuthLoading(false);
    }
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
    await initializeAdminApi(username, password);
    const nextAuth = await verifySession();
    setAuthStatus(nextAuth);
    setDoorOpening(true);
    void boot();
  }

  async function login(username: string, password: string) {
    await loginApi(username, password);
    const nextAuth = await verifySession();
    setAuthStatus(nextAuth);
    setDoorOpening(true);
    void boot();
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
    playback.reset();
    setRoomView("room");
    setMountedViews(["room"]);
    setDoorOpening(false);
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

  async function runGuarded(task: () => Promise<void>, setMessage?: (message: string) => void) {
    try {
      await task();
    } catch (caught) {
      if (await handleAuthApiError(caught, setMessage)) return;
      setMessage?.(errorMessage(caught));
    }
  }

  async function loadStatus() {
    if (frontendPreviewRef.current) {
      setStatus(createPreviewStatus());
      return;
    }
    await runGuarded(async () => setStatus(await getHealth()), setError);
  }

  async function loadJobs() {
    if (frontendPreviewRef.current) {
      setJobs([]);
      return;
    }
    await runGuarded(async () => {
      const nextJobs = await getJobs();
      for (const job of nextJobs) {
        if (job.status === "done" && job.librarySync?.status === "synced") {
          syncedJobIdsRef.current.add(job.id);
        }
      }
      setJobs(nextJobs);
    }, setError);
  }

  async function loadSettings() {
    if (frontendPreviewRef.current) {
      setSettings(createPreviewSettings());
      return;
    }
    await runGuarded(async () => setSettings(await getSettings()), setSettingsMessage);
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
    await runGuarded(async () => setUsers(await getUsers()));
  }

  async function loadDiagnostics() {
    if (frontendPreviewRef.current) {
      setDiagnostics(createPreviewDiagnostics());
      return;
    }
    await runGuarded(async () => setDiagnostics(await getDiagnostics()), setSettingsMessage);
  }

  async function loadCookieStatuses() {
    if (frontendPreviewRef.current) {
      setCookieStatuses(createPreviewCookieStatuses());
      return;
    }
    await runGuarded(async () => setCookieStatuses(await getCookieStatuses()), setCookieMessage);
  }

  async function loadNavidromeSongs() {
    if (frontendPreviewRef.current) {
      setNavidromeSongs([]);
      return;
    }
    await getNavidromeSongs("")
      .then((body) => setNavidromeSongs(body.songs))
      .catch(() => setNavidromeSongs([]));
  }

  async function loadPlaylists() {
    if (frontendPreviewRef.current) {
      setPlaylists([]);
      return;
    }
    const nextPlaylists = await getPlaylists();
    setPlaylists(nextPlaylists);
    setSelectedPlaylistId((current) => (
      current && nextPlaylists.some((playlist) => playlist.id === current)
        ? current
        : nextPlaylists[0]?.id || ""
    ));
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
    try {
      const result = await createDownload(mediaUrl);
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
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setSubmitting(false);
    }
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
    await Promise.all([loadStatus(), loadDiagnostics(), loadCookieStatuses()]);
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

  async function refreshAfterCookieChange() {
    await Promise.all([
      loadStatus(),
      isAdmin(authStatusRef.current) ? loadDiagnostics() : Promise.resolve(),
      loadCookieStatuses()
    ]);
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

    try {
      const body = await saveSiteCookieApi(site, content);
      if (isAdmin(authStatusRef.current)) setSettings(body.settings);
      await refreshAfterCookieChange();
      return true;
    } catch (caught) {
      setCookieMessage(errorMessage(caught));
      return false;
    } finally {
      setCookieSavingSite("");
    }
  }

  async function clearSiteCookie(site: CookieSite) {
    setCookieSavingSite(site);
    setCookieMessage("");
    if (frontendPreviewRef.current) {
      setCookieMessage("前端预览模式不会清空凭证。");
      setCookieSavingSite("");
      return;
    }

    try {
      const nextStatus = await clearSiteCookieApi(site);
      setCookieStatuses((current) => current ? { ...current, [site]: nextStatus } : current);
      await refreshAfterCookieChange();
    } catch (caught) {
      setCookieMessage(errorMessage(caught));
    } finally {
      setCookieSavingSite("");
    }
  }

  async function verifyPassword(currentPassword: string) {
    if (frontendPreviewRef.current) throw new Error("前端预览模式未连接账号服务。");
    await verifyCurrentPasswordApi(currentPassword);
  }

  async function changePassword(currentPassword: string, newPassword: string) {
    if (frontendPreviewRef.current) throw new Error("前端预览模式未连接账号服务。");
    await changePasswordApi(currentPassword, newPassword);
  }

  async function createUser(username: string, password: string, role: UserAccount["role"]) {
    if (frontendPreviewRef.current) throw new Error("前端预览模式未连接账号服务。");
    try {
      const created = await createUserApi(username, password, role);
      await loadUsers();
      return created;
    } catch (caught) {
      if (await handleAuthApiError(caught)) throw new Error("登录已失效，请重新登录。");
      throw caught;
    }
  }

  async function syncUserNavidrome(userId: string, navidromeUsername: string, password: string) {
    if (frontendPreviewRef.current) throw new Error("前端预览模式未连接账号服务。");
    try {
      const updated = await syncUserNavidromeApi(userId, navidromeUsername, password);
      await loadUsers();
      return updated;
    } catch (caught) {
      if (await handleAuthApiError(caught)) throw new Error("登录已失效，请重新登录。");
      throw caught;
    }
  }

  function updateSetting<K extends keyof AppSettings>(key: K, value: AppSettings[K]) {
    setSettings((current) => current ? { ...current, [key]: value } : current);
  }

  function handlePlayPlaylist(playlist: Playlist, songId: string) {
    if (!playback.playFromPlaylist(playlist, songId)) return;
    setActiveView("player");
    setRoomView("table");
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
    await runGuarded(async () => {
      await deleteNavidromeSongApi(song.id);
      playback.removeSong(song.id);
      setNavidromeSongs((current) => current.filter((item) => item.id !== song.id));
      await loadPlaylists();
    });
  }

  function updatePlaylistInState(playlist: Playlist) {
    setPlaylists((current) => current.map((item) => item.id === playlist.id ? playlist : item));
  }

  function enterFrontendPreview() {
    setFrontendPreview(true);
    setAuthStatus({ enabled: false, setupRequired: false, authenticated: true });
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
    playback.reset();
    setRoomView("room");
    setMountedViews(["room"]);
    setError("");
  }

  const isCheckingAuth = authLoading || !authStatus;
  const needsAuth = isCheckingAuth || Boolean(authStatus.enabled && !authStatus.authenticated);
  const showAuthDoor = needsAuth || doorOpening;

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
            isPlaying={playback.isPlaying}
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
              currentTrackKey={playback.nowPlaying?.key || ""}
              onPlay={playback.playFromCabinet}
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
              onPlaySong={handlePlayPlaylist}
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
                  onAudioFormatSelect={(format) => void selectAudioFormat(format)}
                  onSettingsChange={updateSetting}
                  onSettingsSubmit={saveSettings}
                  onSaveSiteCookie={saveSiteCookie}
                  onClearSiteCookie={(site) => void clearSiteCookie(site)}
                  onVerifyPassword={verifyPassword}
                  onChangePassword={changePassword}
                  onLogout={() => void logout()}
                  onCreateUser={createUser}
                  onSyncUserNavidrome={syncUserNavidrome}
                />
              )}
            </ComputerPage>
          )}

          {(mountedViews.includes("table") || playback.queue.length > 0) && (
            <TurntablePage
              active={roomView === "table" && activeView === "player"}
              songs={playback.turntableSongs}
              currentTrack={playback.nowPlaying}
              currentTrackKey={playback.nowPlaying?.key || ""}
              previousTrack={playback.previousTrack}
              nextTrack={playback.nextTrack}
              playMode={playback.playMode}
              autoPlay={playback.autoPlayTrack}
              initialSeekTime={playback.initialSeekTime}
              drawerOpen={drawerOpen}
              playbackControlRef={playback.controlRef}
              onPlayingChange={playback.setIsPlaying}
              onDrawerOpenChange={setDrawerOpen}
              onPlay={playback.playFromDrawer}
              onCyclePlayMode={playback.cyclePlayMode}
              onSavePlaybackTime={playback.savePlaybackTime}
              onExitToRoom={exitToRoom}
              canPrevious={playback.canNavigate}
              canNext={playback.canNavigate}
              onPrevious={playback.playPrevious}
              onNext={playback.playNext}
              onEnded={playback.playNext}
            />
          )}
        </>
      )}

      {showAuthDoor && (
        <AuthPanel
          key="auth-door"
          status={authStatus ?? undefined}
          loading={isCheckingAuth}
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
  return caught instanceof Error ? caught.message : "操作失败";
}

function isAdmin(auth: AuthStatus | null | undefined) {
  if (!auth?.enabled) return true;
  return auth.authenticated && auth.user?.role === "admin";
}

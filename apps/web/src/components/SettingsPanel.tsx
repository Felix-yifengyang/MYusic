import { useState } from "react";
import type { FormEvent, ReactNode } from "react";
import type {
  AppSettings,
  AuthStatus,
  CookieSite,
  CookieStatuses,
  DiagnosticsReport,
  RuntimeStatus,
  UserAccount
} from "@myusic/shared";
import { DiagnosticsList } from "./StatusPanel";
import { Button } from "./ui";

const iconCookie = new URL("../assets/images/computer/icon-cookie.webp", import.meta.url).href;
const iconMobile = new URL("../assets/images/computer/icon-mobile.webp", import.meta.url).href;
const iconQuality = new URL("../assets/images/computer/icon-quality.webp", import.meta.url).href;
const iconAccount = new URL("../assets/images/computer/icon-account.webp", import.meta.url).href;
const iconSystem = new URL("../assets/images/computer/icon-system.webp", import.meta.url).href;

const AUDIO_PRESETS = [
  { format: "mp3", label: "标准 MP3" },
  { format: "m4a", label: "高音质 M4A" },
  { format: "flac", label: "无损 FLAC" }
] as const;

const COOKIE_SITES: Array<{ id: CookieSite; label: string; hint: string }> = [
  { id: "bilibili", label: "BiliBili", hint: "遇到风控或高音质限制时配置" },
  { id: "youtube", label: "YouTube", hint: "遇到登录验证或机器人拦截时配置" }
];

export interface SettingsPanelProps {
  settings: AppSettings | null;
  status: RuntimeStatus | null;
  authStatus: AuthStatus | null;
  users: UserAccount[];
  cookieStatuses: CookieStatuses | null;
  diagnostics: DiagnosticsReport | null;
  settingsMessage: string;
  cookieMessage: string;
  cookieSavingSite: CookieSite | "";
  onAudioFormatSelect: (format: string) => void;
  onSettingsChange: <K extends keyof AppSettings>(key: K, value: AppSettings[K]) => void;
  onSettingsSubmit: (event: FormEvent) => void;
  onSaveSiteCookie: (site: CookieSite, content: string) => Promise<boolean>;
  onClearSiteCookie: (site: CookieSite) => void;
  onVerifyPassword: (currentPassword: string) => Promise<void>;
  onChangePassword: (currentPassword: string, newPassword: string) => Promise<void>;
  onLogout: () => void;
  onCreateUser: (username: string, password: string, role: UserAccount["role"]) => Promise<UserAccount>;
  onSyncUserNavidrome: (userId: string, navidromeUsername: string, password: string) => Promise<UserAccount>;
}

export function SettingsPanel(props: SettingsPanelProps) {
  const {
    settings,
    status,
    authStatus,
    users,
    cookieStatuses,
    diagnostics,
    settingsMessage,
    cookieMessage,
    cookieSavingSite,
    onAudioFormatSelect,
    onSettingsChange,
    onSettingsSubmit,
    onSaveSiteCookie,
    onClearSiteCookie,
    onVerifyPassword,
    onChangePassword,
    onLogout,
    onCreateUser,
    onSyncUserNavidrome
  } = props;
  const issueCount = diagnostics?.checks.filter((check) => check.level !== "ok").length ?? 0;
  const isMultiUserAdmin = Boolean(authStatus?.enabled && authStatus.user?.role === "admin");
  const audioFormat = settings?.audioFormat || status?.audioFormat || "";
  const accountSummary = authStatus?.user
    ? `${authStatus.user.username} · ${formatRole(authStatus.user.role)}`
    : "";
  const libraryUrl = status ? resolveMusicLibraryUrl(status) : "";

  if (isMultiUserAdmin) {
    return (
      <section className="console-view">
        <UserManagementSection
          key={authStatus?.user?.id || "admin"}
          users={users}
          onCreateUser={onCreateUser}
          onSyncUserNavidrome={onSyncUserNavidrome}
        />

        <section className="console-section">
          <SectionTitle icon={iconSystem} title="服务与目录" />
          {settings ? (
            <SystemSettingsForm
              settings={settings}
              message={settingsMessage}
              onChange={onSettingsChange}
              onSubmit={onSettingsSubmit}
            />
          ) : <div className="console-empty">正在读取…</div>}
        </section>

        <section className="console-section">
          <SectionTitle
            icon={iconSystem}
            title="环境诊断"
            meta={issueCount > 0 ? `${issueCount} 项异常` : "运行正常"}
            tone={issueCount > 0 ? "warn" : "ok"}
          />
          {diagnostics ? (
            <details className="console-fold" open={issueCount > 0}>
              <summary>{issueCount > 0 ? "展开异常项" : "查看检查明细"}</summary>
              <div className="console-fold-body">
                <DiagnosticsList diagnostics={diagnostics} compact />
              </div>
            </details>
          ) : <div className="console-empty">正在检查…</div>}
        </section>

        {authStatus && (
          <section className="console-section">
            <SectionTitle icon={iconAccount} title="账号" subtitle={accountSummary} />
            <AccountSecurity
              key={authStatus.user?.id || "guest"}
              onVerifyPassword={onVerifyPassword}
              onChangePassword={onChangePassword}
              onLogout={onLogout}
            />
          </section>
        )}
      </section>
    );
  }

  return (
    <section className="console-view">
      <section className="console-section">
        <SectionTitle icon={iconQuality} title="下载音质" />
        {audioFormat ? (
          <AudioQualitySelector format={audioFormat} onSelect={onAudioFormatSelect} />
        ) : <div className="console-empty">正在读取…</div>}
      </section>

      <section className="console-section">
        <SectionTitle icon={iconCookie} title="下载凭证" />
        <SiteCookiesManager
          statuses={cookieStatuses}
          fallbackCookies={status?.cookies}
          message={cookieMessage}
          savingSite={cookieSavingSite}
          onSave={onSaveSiteCookie}
          onClear={onClearSiteCookie}
        />
      </section>

      <section className="console-section">
        <SectionTitle
          icon={iconMobile}
          title="音乐仓库地址"
          action={
            libraryUrl ? (
              <a
                className="button secondary compact console-link-btn"
                href={libraryUrl}
                target="_blank"
                rel="noopener noreferrer"
              >
                前往仓库 →
              </a>
            ) : (
              <span className="console-time">正在读取…</span>
            )
          }
        />
      </section>

      {authStatus?.enabled && (
        <section className="console-section">
          <SectionTitle icon={iconAccount} title="账号" subtitle={accountSummary} />
          <AccountSecurity
            key={authStatus.user?.id || "guest"}
            onVerifyPassword={onVerifyPassword}
            onChangePassword={onChangePassword}
            onLogout={onLogout}
          />
        </section>
      )}

      {!authStatus?.enabled && (
        <details className="console-system-fold" open={issueCount > 0}>
          <summary>
            <span>系统与诊断</span>
            <span className={`console-pill ${issueCount > 0 ? "warn" : "ok"}`}>
              {issueCount > 0 ? `${issueCount} 项异常` : "运行正常"}
            </span>
          </summary>
          <div className="console-system-fold-body">
            <section className="console-section">
              <SectionTitle icon={iconSystem} title="服务与目录" />
              {settings ? (
                <SystemSettingsForm
                  settings={settings}
                  message={settingsMessage}
                  onChange={onSettingsChange}
                  onSubmit={onSettingsSubmit}
                />
              ) : <div className="console-empty">正在读取…</div>}
            </section>

            <section className="console-section">
              <SectionTitle icon={iconSystem} title="环境诊断" />
              {diagnostics ? (
                <DiagnosticsList diagnostics={diagnostics} compact />
              ) : <div className="console-empty">正在检查…</div>}
            </section>
          </div>
        </details>
      )}
    </section>
  );
}

function SectionTitle({
  icon,
  title,
  subtitle,
  meta,
  tone,
  action
}: {
  icon: string;
  title: string;
  subtitle?: string;
  meta?: string;
  tone?: "ok" | "warn";
  action?: ReactNode;
}) {
  return (
    <div className="console-section-head">
      <img className="console-section-icon" src={icon} alt="" aria-hidden="true" draggable={false} />
      <h3>{title}</h3>
      {subtitle ? <span className="console-section-subtitle">{subtitle}</span> : null}
      {meta ? <span className={`console-pill ${tone || ""}`}>{meta}</span> : null}
      {action ? <div className="console-head-action">{action}</div> : null}
    </div>
  );
}

function AudioQualitySelector({
  format,
  onSelect
}: {
  format: string;
  onSelect: (format: string) => void;
}) {
  const hasPreset = AUDIO_PRESETS.some((preset) => preset.format === format);

  return (
    <div className="console-segment-group" role="radiogroup" aria-label="下载音质">
      {AUDIO_PRESETS.map((preset) => (
        <button
          key={preset.format}
          type="button"
          role="radio"
          aria-checked={format === preset.format}
          className={`console-segment-btn ${format === preset.format ? "active" : ""}`}
          onClick={() => onSelect(preset.format)}
        >
          {preset.label}
        </button>
      ))}
      {!hasPreset ? (
        <button type="button" role="radio" aria-checked className="console-segment-btn active">
          {format.toUpperCase()}
        </button>
      ) : null}
    </div>
  );
}

function SiteCookiesManager({
  statuses,
  fallbackCookies,
  message,
  savingSite,
  onSave,
  onClear
}: {
  statuses: CookieStatuses | null;
  fallbackCookies?: RuntimeStatus["cookies"];
  message: string;
  savingSite: CookieSite | "";
  onSave: (site: CookieSite, content: string) => Promise<boolean>;
  onClear: (site: CookieSite) => void;
}) {
  const [openSite, setOpenSite] = useState<CookieSite | "">("");
  const [drafts, setDrafts] = useState<Record<CookieSite, string>>({ bilibili: "", youtube: "" });
  const [fileHint, setFileHint] = useState("");
  const hasLoaded = Boolean(statuses || fallbackCookies);

  async function loadFile(site: CookieSite, file: File | undefined) {
    if (!file) return;
    const text = await file.text();
    setDrafts((current) => ({ ...current, [site]: text }));
    setFileHint(`已读取：${file.name}`);
  }

  async function handleSubmit(event: FormEvent, site: CookieSite) {
    event.preventDefault();
    const ok = await onSave(site, drafts[site]);
    if (ok) {
      setDrafts((current) => ({ ...current, [site]: "" }));
      setFileHint("");
      setOpenSite("");
    }
  }

  return (
    <div className="console-form">
      <div className="console-list">
        {COOKIE_SITES.map((site) => {
          const item = statuses?.[site.id] ?? fallbackCookies?.[site.id];
          const isOpen = openSite === site.id;
          const isSaving = savingSite === site.id;

          return (
            <div className="console-site-item" key={site.id}>
              <div className="console-kv-row">
                <div className="console-kv-inline">
                  <span className={`console-led ${item?.exists ? "done" : ""}`} aria-hidden="true" />
                  <span className="console-site-name">{site.label}</span>
                  <span className="console-site-state">
                    {!hasLoaded ? "读取中…" : item?.exists ? "已生效" : "未配置"}
                  </span>
                  {item?.updatedAt ? (
                    <span className="console-time">更新于 {new Date(item.updatedAt).toLocaleDateString()}</span>
                  ) : (
                    <span className="console-time">{site.hint}</span>
                  )}
                </div>
                <div className="console-actions">
                  <Button
                    variant="secondary"
                    size="compact"
                    type="button"
                    onClick={() => {
                      setFileHint("");
                      setOpenSite(isOpen ? "" : site.id);
                    }}
                  >
                    {isOpen ? "收起" : item?.exists ? "更新" : "配置"}
                  </Button>
                  {item?.exists ? (
                    <Button
                      variant="danger"
                      size="compact"
                      type="button"
                      disabled={isSaving}
                      onClick={() => onClear(site.id)}
                    >
                      清空
                    </Button>
                  ) : null}
                </div>
              </div>

              {isOpen && (
                <form className="console-fold-body" onSubmit={(event) => void handleSubmit(event, site.id)}>
                  <div className="console-file-row">
                    <label className="button secondary compact console-file-btn">
                      <span>选择 cookies.txt</span>
                      <input
                        className="console-file-input"
                        aria-label={`选择 ${site.label} cookies.txt`}
                        type="file"
                        accept=".txt,text/plain"
                        onChange={(event) => void loadFile(site.id, event.target.files?.[0])}
                      />
                    </label>
                    {fileHint ? <span className="console-time">{fileHint}</span> : null}
                  </div>
                  <textarea
                    className="mono"
                    aria-label={`粘贴 ${site.label} Cookie`}
                    value={drafts[site.id]}
                    onChange={(event) => setDrafts((current) => ({ ...current, [site.id]: event.target.value }))}
                    placeholder="或粘贴 cookies.txt 内容…"
                    spellCheck={false}
                  />
                  <div className="console-actions">
                    <Button type="submit" disabled={isSaving}>{isSaving ? "保存中…" : "保存凭证"}</Button>
                  </div>
                </form>
              )}
            </div>
          );
        })}
      </div>
      {message && <div className="console-msg">{message}</div>}
    </div>
  );
}

function resolveMusicLibraryUrl(status: RuntimeStatus) {
  let port = "4533";
  if (status.navidromeUrl) {
    try {
      const parsed = new URL(status.navidromeUrl);
      port = parsed.port || (parsed.protocol === "https:" ? "443" : "80");
      const host = parsed.hostname;
      const isInternalHost =
        host === "localhost" ||
        host === "127.0.0.1" ||
        host === "0.0.0.0" ||
        !host.includes(".") ||
        /^172\.(1[6-9]|2\d|3[01])\./.test(host);
      if (!isInternalHost) return status.navidromeUrl;
    } catch {
      // Fallback to current page host below.
    }
  }
  if (typeof window === "undefined") return status.navidromeUrl || "";
  return `${window.location.protocol}//${window.location.hostname}:${port}`;
}

function SystemSettingsForm({
  settings,
  message,
  onChange,
  onSubmit
}: {
  settings: AppSettings;
  message: string;
  onChange: <K extends keyof AppSettings>(key: K, value: AppSettings[K]) => void;
  onSubmit: (event: FormEvent) => void;
}) {
  return (
    <form className="console-form" onSubmit={onSubmit}>
      <div className="console-grid-2">
        <label className="console-field">
          <span>音乐目录</span>
          <input className="mono" aria-label="音乐目录" value={settings.musicDir} onChange={(e) => onChange("musicDir", e.target.value)} />
        </label>
        <label className="console-field">
          <span>Navidrome 地址</span>
          <input className="mono" aria-label="Navidrome 地址" value={settings.navidromeBaseUrl} onChange={(e) => onChange("navidromeBaseUrl", e.target.value)} />
        </label>
        <label className="console-field">
          <span>Navidrome 用户名</span>
          <input aria-label="Navidrome 用户名" value={settings.navidromeUsername} onChange={(e) => onChange("navidromeUsername", e.target.value)} />
        </label>
        <label className="console-field">
          <span>Navidrome 密码</span>
          <input aria-label="Navidrome 密码" type="password" value={settings.navidromePassword} onChange={(e) => onChange("navidromePassword", e.target.value)} />
        </label>
      </div>
      <details className="console-fold">
        <summary>下载工具路径（yt-dlp / ffmpeg）</summary>
        <div className="console-fold-body console-grid-2">
          <label className="console-field">
            <span>yt-dlp</span>
            <input className="mono" aria-label="yt-dlp" value={settings.ytdlpPath} onChange={(e) => onChange("ytdlpPath", e.target.value)} />
          </label>
          <label className="console-field">
            <span>ffmpeg</span>
            <input className="mono" aria-label="ffmpeg" value={settings.ffmpegPath} onChange={(e) => onChange("ffmpegPath", e.target.value)} />
          </label>
        </div>
      </details>
      <div className="console-actions">
        <Button type="submit">保存设置</Button>
        {message && <span className="console-msg">{message}</span>}
      </div>
    </form>
  );
}

function AccountSecurity({
  onVerifyPassword,
  onChangePassword,
  onLogout
}: {
  onVerifyPassword: (currentPassword: string) => Promise<void>;
  onChangePassword: (currentPassword: string, newPassword: string) => Promise<void>;
  onLogout: () => void;
}) {
  const [step, setStep] = useState<"idle" | "verify" | "reset">("idle");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  function openFlow() {
    setStep("verify");
    setCurrentPassword("");
    setNewPassword("");
    setConfirmPassword("");
    setMessage("");
  }

  function closeFlow() {
    setStep("idle");
    setCurrentPassword("");
    setNewPassword("");
    setConfirmPassword("");
    setMessage("");
  }

  async function handleVerify(event: FormEvent) {
    event.preventDefault();
    if (!currentPassword) {
      setMessage("请输入当前密码。");
      return;
    }

    setBusy(true);
    setMessage("");
    try {
      await onVerifyPassword(currentPassword);
      setStep("reset");
    } catch (caught) {
      setMessage(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setBusy(false);
    }
  }

  async function handleSave(event: FormEvent) {
    event.preventDefault();
    if (newPassword.length < 8) {
      setMessage("密码至少需要 8 位。");
      return;
    }
    if (newPassword !== confirmPassword) {
      setMessage("两次输入的密码不一致。");
      return;
    }

    setBusy(true);
    setMessage("");
    try {
      await onChangePassword(currentPassword, newPassword);
      setStep("idle");
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setMessage("密码已更新。");
    } catch (caught) {
      setMessage(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="console-form">
      <div className="console-actions">
        <Button variant="secondary" type="button" onClick={() => (step === "idle" ? openFlow() : closeFlow())}>
          {step === "idle" ? "修改密码" : "取消修改"}
        </Button>
        <Button variant="danger" type="button" onClick={onLogout}>退出登录</Button>
      </div>

      {step === "verify" && (
        <form className="console-fold-body" onSubmit={(event) => void handleVerify(event)}>
          <div className="console-password-verify">
            <label className="console-field">
              <span>当前密码</span>
              <input
                aria-label="当前密码"
                type="password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                autoComplete="current-password"
                placeholder="输入当前密码以验证身份"
                autoFocus
              />
            </label>
            <Button type="submit" disabled={busy}>{busy ? "验证中…" : "下一步"}</Button>
          </div>
        </form>
      )}

      {step === "reset" && (
        <form className="console-fold-body" onSubmit={(event) => void handleSave(event)}>
          <div className="console-grid-2">
            <label className="console-field">
              <span>新密码</span>
              <input
                aria-label="新密码"
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                autoComplete="new-password"
                placeholder="至少 8 位"
                autoFocus
              />
            </label>
            <label className="console-field">
              <span>验证密码</span>
              <input
                aria-label="验证密码"
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                autoComplete="new-password"
                placeholder="再次输入新密码"
              />
            </label>
          </div>
          <div className="console-actions">
            <Button type="submit" disabled={busy}>{busy ? "保存中…" : "保存密码"}</Button>
          </div>
        </form>
      )}

      {message && <div className="console-msg">{message}</div>}
    </div>
  );
}

function UserManagementSection({
  users,
  onCreateUser,
  onSyncUserNavidrome
}: {
  users: UserAccount[];
  onCreateUser: (username: string, password: string, role: UserAccount["role"]) => Promise<UserAccount>;
  onSyncUserNavidrome: (userId: string, navidromeUsername: string, password: string) => Promise<UserAccount>;
}) {
  const [creating, setCreating] = useState(false);
  const [editingUserId, setEditingUserId] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<UserAccount["role"]>("member");
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);
  const [navidromeNames, setNavidromeNames] = useState<Record<string, string>>({});
  const [navidromePasswords, setNavidromePasswords] = useState<Record<string, string>>({});
  const [syncingUserId, setSyncingUserId] = useState("");

  async function handleCreate(event: FormEvent) {
    event.preventDefault();
    setMessage("");
    const cleanName = username.trim();
    if (!cleanName || !password) {
      setMessage("请填写用户名和初始密码。");
      return;
    }

    setSaving(true);
    try {
      const created = await onCreateUser(cleanName, password, role);
      setUsername("");
      setPassword("");
      setRole("member");
      setMessage(`已创建账号：${created.username}`);
    } catch (caught) {
      setMessage(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setSaving(false);
    }
  }

  async function handleSync(user: UserAccount) {
    setMessage("");
    const navidromeName = (navidromeNames[user.id] ?? user.navidromeUsername ?? user.username).trim();
    if (!navidromeName) {
      setMessage("请填写 Navidrome 用户名。");
      return;
    }

    setSyncingUserId(user.id);
    try {
      const updated = await onSyncUserNavidrome(user.id, navidromeName, navidromePasswords[user.id] || "");
      setNavidromePasswords((current) => ({ ...current, [user.id]: "" }));
      setNavidromeNames((current) => ({ ...current, [user.id]: updated.navidromeUsername || navidromeName }));
      setMessage(
        updated.navidromeSyncError
          ? `移动端配置失败：${updated.navidromeSyncError}`
          : `已绑定 Navidrome 账号：${updated.navidromeUsername || navidromeName}`
      );
    } catch (caught) {
      setMessage(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setSyncingUserId("");
    }
  }

  return (
    <section className="console-section">
      <SectionTitle
        icon={iconAccount}
        title="成员管理"
        action={
          <Button variant="secondary" size="compact" type="button" onClick={() => setCreating((v) => !v)}>
            {creating ? "收起" : "+ 新建成员"}
          </Button>
        }
      />

      <div className="console-form">
        {creating && (
          <form className="console-create-bar" onSubmit={(event) => void handleCreate(event)}>
            <input aria-label="用户名" value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="off" placeholder="用户名" />
            <input aria-label="初始密码" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" placeholder="初始密码" />
            <select aria-label="角色" value={role} onChange={(e) => setRole(e.target.value === "admin" ? "admin" : "member")}>
              <option value="member">普通成员</option>
              <option value="admin">管理员</option>
            </select>
            <Button type="submit" disabled={saving}>{saving ? "创建中…" : "新建"}</Button>
          </form>
        )}
        {message && <div className="console-msg">{message}</div>}

        <div className="console-list">
          {users.length ? users.map((user) => {
            const isEditing = editingUserId === user.id;
            const navidromeName = navidromeNames[user.id] ?? user.navidromeUsername ?? user.username;
            return (
              <div className="console-user-item" key={user.id}>
                <div className="console-kv-row">
                  <div className="console-user-info">
                    <strong>{user.username}</strong>
                    <span>{formatRole(user.role)} · {formatNavidromeStatus(user)}</span>
                  </div>
                  <Button type="button" size="compact" variant="secondary" onClick={() => setEditingUserId(isEditing ? "" : user.id)}>
                    {isEditing ? "收起" : "手机端"}
                  </Button>
                </div>
                {isEditing && (
                  <div className="console-user-edit">
                    <input
                      aria-label={`${user.username} Navidrome 用户名`}
                      value={navidromeName}
                      onChange={(e) => setNavidromeNames((current) => ({ ...current, [user.id]: e.target.value }))}
                      placeholder="手机端用户名"
                      autoComplete="off"
                    />
                    <input
                      aria-label={`${user.username} 移动端初始密码`}
                      type="password"
                      value={navidromePasswords[user.id] || ""}
                      onChange={(e) => setNavidromePasswords((current) => ({ ...current, [user.id]: e.target.value }))}
                      placeholder="新建时填写密码"
                      autoComplete="new-password"
                    />
                    <Button type="button" size="compact" variant="primary" disabled={syncingUserId === user.id} onClick={() => void handleSync(user)}>
                      {syncingUserId === user.id ? "配置中…" : "保存"}
                    </Button>
                  </div>
                )}
              </div>
            );
          }) : <div className="console-empty">暂无成员</div>}
        </div>
      </div>
    </section>
  );
}

function formatRole(role: UserAccount["role"]) {
  return role === "admin" ? "管理员" : "普通成员";
}

function formatNavidromeStatus(user: UserAccount) {
  if (user.navidromeSyncedAt) return `手机端已开通（${user.navidromeUsername || user.username}）`;
  if (user.navidromeSyncError) return "手机端异常";
  return "手机端未开通";
}

import { useState } from "react";
import type { FormEvent } from "react";
import type { AppSettings, AuthStatus, CookieFileStatus, DiagnosticsReport, RuntimeStatus, UserAccount } from "@myusic/shared";
import { DiagnosticsList, Fact } from "./StatusPanel";
import { Button, Disclosure, EmptyState, Field, Panel } from "./ui";

const iconCookie = new URL("../assets/images/computer/icon-cookie.webp", import.meta.url).href;
const iconMobile = new URL("../assets/images/computer/icon-mobile.webp", import.meta.url).href;
const iconQuality = new URL("../assets/images/computer/icon-quality.webp", import.meta.url).href;
const iconAccount = new URL("../assets/images/computer/icon-account.webp", import.meta.url).href;
const iconSystem = new URL("../assets/images/computer/icon-system.webp", import.meta.url).href;
const iconCopy = new URL("../assets/images/computer/icon-copy.webp", import.meta.url).href;

type SettingsTab = "common" | "account" | "system";

const AUDIO_PRESETS = [
  { format: "mp3", label: "标准（MP3）" },
  { format: "m4a", label: "高音质（M4A）" },
  { format: "flac", label: "无损（FLAC）" }
] as const;

export interface SettingsPanelProps {
  settings: AppSettings | null;
  status: RuntimeStatus | null;
  authStatus: AuthStatus | null;
  isAdmin: boolean;
  users: UserAccount[];
  cookieStatus: CookieFileStatus | null;
  diagnostics: DiagnosticsReport | null;
  settingsMessage: string;
  bilibiliCookieText: string;
  bilibiliCookieMessage: string;
  bilibiliCookieSaving: boolean;
  currentPassword: string;
  newPassword: string;
  passwordMessage: string;
  passwordSaving: boolean;
  newUserUsername: string;
  newUserPassword: string;
  newUserRole: UserAccount["role"];
  userMessage: string;
  userSaving: boolean;
  navidromeUsernames: Record<string, string>;
  navidromePasswords: Record<string, string>;
  syncingNavidromeUserId: string;
  onSettingsChange: <K extends keyof AppSettings>(key: K, value: AppSettings[K]) => void;
  onSettingsSubmit: (event: FormEvent) => void;
  onCookieContentChange: (value: string) => void;
  onCookieFileLoad: (file: File | undefined) => void;
  onCookieSubmit: (event: FormEvent) => void;
  onCookieClear: () => void;
  onCurrentPasswordChange: (value: string) => void;
  onNewPasswordChange: (value: string) => void;
  onPasswordSubmit: (event: FormEvent) => void;
  onLogout: () => void;
  onLogoutAllDevices: () => void;
  onNewUserUsernameChange: (value: string) => void;
  onNewUserPasswordChange: (value: string) => void;
  onNewUserRoleChange: (value: UserAccount["role"]) => void;
  onCreateUser: (event: FormEvent) => void;
  onNavidromeUsernameChange: (userId: string, value: string) => void;
  onNavidromePasswordChange: (userId: string, value: string) => void;
  onSyncUserNavidrome: (userId: string) => void;
}

export function SettingsPanel(props: SettingsPanelProps) {
  const {
    settings,
    status,
    authStatus,
    isAdmin,
    users,
    cookieStatus,
    diagnostics,
    settingsMessage,
    bilibiliCookieText,
    bilibiliCookieMessage,
    bilibiliCookieSaving,
    currentPassword,
    newPassword,
    passwordMessage,
    passwordSaving,
    newUserUsername,
    newUserPassword,
    newUserRole,
    userMessage,
    userSaving,
    navidromeUsernames,
    navidromePasswords,
    syncingNavidromeUserId,
    onSettingsChange,
    onSettingsSubmit,
    onCookieContentChange,
    onCookieFileLoad,
    onCookieSubmit,
    onCookieClear,
    onCurrentPasswordChange,
    onNewPasswordChange,
    onPasswordSubmit,
    onLogout,
    onLogoutAllDevices,
    onNewUserUsernameChange,
    onNewUserPasswordChange,
    onNewUserRoleChange,
    onCreateUser,
    onNavidromeUsernameChange,
    onNavidromePasswordChange,
    onSyncUserNavidrome
  } = props;
  const [tab, setTab] = useState<SettingsTab>(isAdmin ? "common" : "account");
  const activeTab: SettingsTab = isAdmin ? tab : "account";
  const issueCount = diagnostics?.checks.filter((check) => check.level !== "ok").length ?? 0;

  return (
    <section className="settings-page">
      {isAdmin && (
        <nav className="settings-tabs" aria-label="设置分组">
          <button
            className={activeTab === "common" ? "active" : ""}
            type="button"
            onClick={() => setTab("common")}
          >
            常用
          </button>
          <button
            className={activeTab === "account" ? "active" : ""}
            type="button"
            onClick={() => setTab("account")}
          >
            账号
          </button>
          <button
            className={activeTab === "system" ? "active" : ""}
            type="button"
            onClick={() => setTab("system")}
          >
            系统
            {issueCount > 0 ? <span className="settings-tab-badge">{issueCount}</span> : null}
          </button>
        </nav>
      )}

      {activeTab === "common" && isAdmin && (
        <>
          <Panel title="B 站下载凭证" description="下载需要登录的 B 站视频时使用。" icon={iconCookie}>
            <BilibiliCookieManager
              status={cookieStatus}
              content={bilibiliCookieText}
              message={bilibiliCookieMessage}
              saving={bilibiliCookieSaving}
              onContentChange={onCookieContentChange}
              onFileLoad={onCookieFileLoad}
              onSubmit={onCookieSubmit}
              onClear={onCookieClear}
            />
          </Panel>

          <Panel title="手机听歌" description="在手机音乐 App（如 Amperfy / Subsonic 客户端）里填入下面地址。" icon={iconMobile}>
            {status ? <MobileConnect status={status} /> : <EmptyState>正在读取连接地址</EmptyState>}
          </Panel>

          <Panel title="下载音质" description="新下载歌曲默认保存的音频格式。" icon={iconQuality}>
            {settings ? (
              <AudioQualityForm
                settings={settings}
                message={settingsMessage}
                onChange={onSettingsChange}
                onSubmit={onSettingsSubmit}
              />
            ) : <EmptyState>正在读取设置</EmptyState>}
          </Panel>
        </>
      )}

      {activeTab === "account" && (
        <>
          <Panel title="我的账号" description="修改密码或退出当前登录。" icon={iconAccount}>
            <AccountSecurity
              authStatus={authStatus}
              currentPassword={currentPassword}
              newPassword={newPassword}
              message={passwordMessage}
              saving={passwordSaving}
              onCurrentPasswordChange={onCurrentPasswordChange}
              onNewPasswordChange={onNewPasswordChange}
              onSubmit={onPasswordSubmit}
              onLogout={onLogout}
              onLogoutAllDevices={onLogoutAllDevices}
            />
          </Panel>

          {isAdmin && authStatus?.enabled && authStatus.user?.role === "admin" && (
            <Panel title="成员账号" description="为朋友创建独立账号，并按需开通手机听歌。" icon={iconAccount}>
              <UserManagement
                users={users}
                username={newUserUsername}
                password={newUserPassword}
                role={newUserRole}
                message={userMessage}
                saving={userSaving}
                navidromeUsernames={navidromeUsernames}
                navidromePasswords={navidromePasswords}
                syncingNavidromeUserId={syncingNavidromeUserId}
                onUsernameChange={onNewUserUsernameChange}
                onPasswordChange={onNewUserPasswordChange}
                onRoleChange={onNewUserRoleChange}
                onSubmit={onCreateUser}
                onNavidromeUsernameChange={onNavidromeUsernameChange}
                onNavidromePasswordChange={onNavidromePasswordChange}
                onSyncUserNavidrome={onSyncUserNavidrome}
              />
            </Panel>
          )}
        </>
      )}

      {activeTab === "system" && isAdmin && (
        <>
          <Panel title="服务与目录" description="音乐存放目录、Navidrome 连接与下载工具路径。" icon={iconSystem} wide>
            {settings ? (
              <SystemSettingsForm
                settings={settings}
                message={settingsMessage}
                onChange={onSettingsChange}
                onSubmit={onSettingsSubmit}
              />
            ) : <EmptyState>正在读取设置</EmptyState>}
          </Panel>

          <Panel title="环境诊断" description={issueCount > 0 ? `发现 ${issueCount} 项需要注意` : "当前各项服务运行正常"} icon={iconSystem} wide>
            {diagnostics ? (
              <Disclosure
                title={issueCount > 0 ? `查看 ${issueCount} 项异常详情` : "查看完整检查项"}
                description="检查下载工具、凭证与音乐库连接状态。"
                defaultOpen={issueCount > 0}
              >
                <DiagnosticsList diagnostics={diagnostics} compact />
              </Disclosure>
            ) : <EmptyState>正在检查环境</EmptyState>}
          </Panel>
        </>
      )}
    </section>
  );
}

function AudioQualityForm({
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
  const hasPreset = AUDIO_PRESETS.some((preset) => preset.format === settings.audioFormat);

  return (
    <form className="settings-form" onSubmit={onSubmit}>
      <div className="settings-inline-row">
        <Field label="音频格式">
          <select
            aria-label="下载音质"
            value={settings.audioFormat}
            onChange={(event) => {
              onChange("audioFormat", event.target.value);
              onChange("audioQuality", "0");
            }}
          >
            {AUDIO_PRESETS.map((preset) => (
              <option key={preset.format} value={preset.format}>{preset.label}</option>
            ))}
            {!hasPreset ? <option value={settings.audioFormat}>{settings.audioFormat.toUpperCase()}</option> : null}
          </select>
        </Field>
        <Button className="settings-primary" type="submit">保存</Button>
      </div>
      {message && <div className="settings-message">{message}</div>}
    </form>
  );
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
    <form className="settings-form" onSubmit={onSubmit}>
      <div className="settings-field-grid">
        <Field label="音乐目录">
          <input
            aria-label="音乐目录"
            value={settings.musicDir}
            onChange={(event) => onChange("musicDir", event.target.value)}
          />
        </Field>
        <Field label="Navidrome 地址">
          <input
            aria-label="Navidrome 地址"
            value={settings.navidromeBaseUrl}
            onChange={(event) => onChange("navidromeBaseUrl", event.target.value)}
          />
        </Field>
        <Field label="Navidrome 用户名">
          <input
            aria-label="Navidrome 用户名"
            value={settings.navidromeUsername}
            onChange={(event) => onChange("navidromeUsername", event.target.value)}
          />
        </Field>
        <Field label="Navidrome 密码">
          <input
            aria-label="Navidrome 密码"
            type="password"
            value={settings.navidromePassword}
            onChange={(event) => onChange("navidromePassword", event.target.value)}
          />
        </Field>
      </div>
      <Disclosure title="下载工具路径" description="一般无需改动，仅在自定义安装位置时调整。">
        <div className="settings-field-grid">
          <Field label="yt-dlp">
            <input
              aria-label="yt-dlp"
              value={settings.ytdlpPath}
              onChange={(event) => onChange("ytdlpPath", event.target.value)}
            />
          </Field>
          <Field label="ffmpeg">
            <input
              aria-label="ffmpeg"
              value={settings.ffmpegPath}
              onChange={(event) => onChange("ffmpegPath", event.target.value)}
            />
          </Field>
        </div>
      </Disclosure>
      <Button className="settings-primary" type="submit">保存设置</Button>
      {message && <div className="settings-message">{message}</div>}
    </form>
  );
}

function AccountSecurity({
  authStatus,
  currentPassword,
  newPassword,
  message,
  saving,
  onCurrentPasswordChange,
  onNewPasswordChange,
  onSubmit,
  onLogout,
  onLogoutAllDevices
}: {
  authStatus: AuthStatus | null;
  currentPassword: string;
  newPassword: string;
  message: string;
  saving: boolean;
  onCurrentPasswordChange: (value: string) => void;
  onNewPasswordChange: (value: string) => void;
  onSubmit: (event: FormEvent) => void;
  onLogout: () => void;
  onLogoutAllDevices: () => void;
}) {
  if (!authStatus?.enabled) {
    return <EmptyState>当前未启用登录鉴权</EmptyState>;
  }

  return (
    <form className="account-security" onSubmit={onSubmit}>
      <div className="facts">
        <Fact label="当前用户" value={authStatus.user?.username || "未知"} />
        <Fact label="身份" value={formatRole(authStatus.user?.role || "admin")} />
      </div>
      <div className="settings-field-grid">
        <Field label="当前密码">
          <input
            aria-label="当前密码"
            type="password"
            value={currentPassword}
            onChange={(event) => onCurrentPasswordChange(event.target.value)}
            autoComplete="current-password"
          />
        </Field>
        <Field label="新密码">
          <input
            aria-label="新密码"
            type="password"
            value={newPassword}
            onChange={(event) => onNewPasswordChange(event.target.value)}
            autoComplete="new-password"
          />
        </Field>
      </div>
      <div className="inline-actions">
        <Button type="submit" disabled={saving}>
          {saving ? "保存中..." : "修改密码"}
        </Button>
        <Button variant="secondary" type="button" onClick={onLogout}>
          退出登录
        </Button>
        <Button variant="danger" type="button" onClick={onLogoutAllDevices}>
          退出所有设备
        </Button>
      </div>
      {message && <div className="settings-message">{message}</div>}
    </form>
  );
}

function UserManagement({
  users,
  username,
  password,
  role,
  message,
  saving,
  navidromeUsernames,
  navidromePasswords,
  syncingNavidromeUserId,
  onUsernameChange,
  onPasswordChange,
  onRoleChange,
  onSubmit,
  onNavidromeUsernameChange,
  onNavidromePasswordChange,
  onSyncUserNavidrome
}: {
  users: UserAccount[];
  username: string;
  password: string;
  role: UserAccount["role"];
  message: string;
  saving: boolean;
  navidromeUsernames: Record<string, string>;
  navidromePasswords: Record<string, string>;
  syncingNavidromeUserId: string;
  onUsernameChange: (value: string) => void;
  onPasswordChange: (value: string) => void;
  onRoleChange: (value: UserAccount["role"]) => void;
  onSubmit: (event: FormEvent) => void;
  onNavidromeUsernameChange: (userId: string, value: string) => void;
  onNavidromePasswordChange: (userId: string, value: string) => void;
  onSyncUserNavidrome: (userId: string) => void;
}) {
  const [editingUserId, setEditingUserId] = useState("");

  return (
    <div className="user-management">
      <form className="user-create-form" onSubmit={onSubmit}>
        <div className="settings-field-grid">
          <Field label="用户名">
            <input
              aria-label="用户名"
              value={username}
              onChange={(event) => onUsernameChange(event.target.value)}
              autoComplete="off"
              placeholder="friend_name"
            />
          </Field>
          <Field label="初始密码">
            <input
              aria-label="初始密码"
              type="password"
              value={password}
              onChange={(event) => onPasswordChange(event.target.value)}
              autoComplete="new-password"
            />
          </Field>
          <Field label="角色">
            <select
              aria-label="角色"
              value={role}
              onChange={(event) => onRoleChange(event.target.value === "admin" ? "admin" : "member")}
            >
              <option value="member">普通成员</option>
              <option value="admin">管理员</option>
            </select>
          </Field>
        </div>
        <div className="inline-actions">
          <Button type="submit" disabled={saving}>
            {saving ? "创建中..." : "创建账号"}
          </Button>
        </div>
        {message && <div className="settings-message user-management-message">{message}</div>}
      </form>

      <div className="user-list">
        {users.length ? users.map((user) => {
          const isEditing = editingUserId === user.id;
          const navidromeUsername = navidromeUsernames[user.id] ?? user.navidromeUsername ?? user.username;
          return (
            <div className="user-row" key={user.id}>
              <div className="user-row-head">
                <div className="user-summary">
                  <strong>{user.username}</strong>
                  <span>{formatRole(user.role)} · {formatNavidromeStatus(user)}</span>
                </div>
                <Button
                  type="button"
                  size="compact"
                  variant="secondary"
                  onClick={() => setEditingUserId(isEditing ? "" : user.id)}
                >
                  {isEditing ? "收起" : "配置手机"}
                </Button>
              </div>
              {isEditing && (
                <div className="user-navidrome-actions">
                  <input
                    aria-label={`${user.username} Navidrome 用户名`}
                    value={navidromeUsername}
                    onChange={(event) => onNavidromeUsernameChange(user.id, event.target.value)}
                    placeholder="手机端用户名"
                    autoComplete="off"
                  />
                  <input
                    aria-label={`${user.username} 移动端初始密码`}
                    type="password"
                    value={navidromePasswords[user.id] || ""}
                    onChange={(event) => onNavidromePasswordChange(user.id, event.target.value)}
                    placeholder="新建时填写密码"
                    autoComplete="new-password"
                  />
                  <Button
                    type="button"
                    size="compact"
                    variant="secondary"
                    disabled={syncingNavidromeUserId === user.id}
                    onClick={() => onSyncUserNavidrome(user.id)}
                  >
                    {syncingNavidromeUserId === user.id ? "配置中..." : "保存绑定"}
                  </Button>
                </div>
              )}
            </div>
          );
        }) : <EmptyState>暂无成员账号</EmptyState>}
      </div>
    </div>
  );
}

function BilibiliCookieManager({
  status,
  content,
  message,
  saving,
  onContentChange,
  onFileLoad,
  onSubmit,
  onClear
}: {
  status: CookieFileStatus | null;
  content: string;
  message: string;
  saving: boolean;
  onContentChange: (value: string) => void;
  onFileLoad: (file: File | undefined) => void;
  onSubmit: (event: FormEvent) => void;
  onClear: () => void;
}) {
  return (
    <form className="cookie-manager" onSubmit={onSubmit}>
      <div className="facts">
        <Fact label="当前状态" value={!status ? "读取中…" : status.exists ? "已生效" : "未配置"} />
        <Fact label="上次更新" value={status?.updatedAt ? new Date(status.updatedAt).toLocaleString() : "暂无"} />
      </div>
      <Disclosure title={status?.exists ? "更新凭证" : "配置凭证"} description="上传或粘贴 cookies.txt 内容。">
        <Field label="选择 cookies.txt">
          <input
            aria-label="选择 cookies.txt"
            type="file"
            accept=".txt,text/plain"
            onChange={(event) => onFileLoad(event.target.files?.[0])}
          />
        </Field>
        <Field label="或粘贴内容">
          <textarea
            aria-label="或粘贴内容"
            value={content}
            onChange={(event) => onContentChange(event.target.value)}
            placeholder="# Netscape HTTP Cookie File&#10;.bilibili.com&#9;TRUE&#9;/&#9;FALSE..."
            spellCheck={false}
          />
        </Field>
        <div className="inline-actions">
          <Button variant="primary" type="submit" disabled={saving}>
            {saving ? "保存中..." : "保存凭证"}
          </Button>
          <Button variant="danger" type="button" onClick={onClear} disabled={saving || !status?.exists}>
            清空凭证
          </Button>
        </div>
      </Disclosure>
      {message && <div className="settings-message">{message}</div>}
    </form>
  );
}

function MobileConnect({ status }: { status: RuntimeStatus }) {
  const [copiedUrl, setCopiedUrl] = useState("");

  async function copy(url: string) {
    let copied = false;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(url);
        copied = true;
      }
    } catch {
      copied = false;
    }
    if (!copied) {
      const textarea = document.createElement("textarea");
      textarea.value = url;
      textarea.style.position = "fixed";
      textarea.style.opacity = "0";
      document.body.appendChild(textarea);
      textarea.select();
      copied = document.execCommand("copy");
      textarea.remove();
    }
    if (copied) {
      setCopiedUrl(url);
      window.setTimeout(() => setCopiedUrl((current) => current === url ? "" : current), 1800);
    }
  }

  if (!status.lan.length) return <EmptyState>没有检测到局域网地址</EmptyState>;

  return (
    <div className="lan-copy-list">
      {status.lan.map((item) => (
        <div className="lan-copy-group" key={item.address}>
          <CopyRow label="手机听歌地址" url={item.navidromeUrl} copied={copiedUrl === item.navidromeUrl} onCopy={copy} />
          <CopyRow label="网页访问地址" url={item.collectorUrl} copied={copiedUrl === item.collectorUrl} onCopy={copy} />
        </div>
      ))}
    </div>
  );
}

function CopyRow({
  label,
  url,
  copied,
  onCopy
}: {
  label: string;
  url: string;
  copied: boolean;
  onCopy: (url: string) => void;
}) {
  return (
    <div className="lan-copy-row">
      <div className="lan-copy-info">
        <span>{label}</span>
        <strong>{url}</strong>
      </div>
      <Button className="lan-copy-button" variant="secondary" size="compact" type="button" onClick={() => void onCopy(url)}>
        <img className="button-pixel-icon" src={iconCopy} alt="" aria-hidden="true" draggable={false} />
        <span>{copied ? "已复制" : "复制"}</span>
      </Button>
    </div>
  );
}

function formatRole(role: UserAccount["role"]) {
  return role === "admin" ? "管理员" : "普通成员";
}

function formatNavidromeStatus(user: UserAccount) {
  if (user.navidromeSyncedAt) return `手机听歌已开通（${user.navidromeUsername || user.username}）`;
  if (user.navidromeSyncError) return `手机听歌配置失败`;
  return "手机听歌未开通";
}

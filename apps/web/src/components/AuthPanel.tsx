import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import type { AuthStatus } from "@myusic/shared";

const doorSurfaceUrl = new URL("../assets/images/auth/door-surface.webp", import.meta.url).href;
const doorPlaqueUrl = new URL("../assets/images/auth/door-plaque.webp", import.meta.url).href;
const doorBackplateUrl = new URL("../assets/images/auth/door-backplate.webp", import.meta.url).href;
const doorLeverUrl = new URL("../assets/images/auth/door-lever.webp", import.meta.url).href;

export interface AuthPanelProps {
  status?: AuthStatus;
  loading?: boolean;
  loadingError?: string;
  opening?: boolean;
  onInitializeAdmin?: (username: string, password: string) => Promise<void>;
  onLogin?: (username: string, password: string) => Promise<void>;
  onDoorOpened?: () => void;
}

const DOOR_OPEN_DURATION_MS = 1080;

export function AuthPanel({
  status,
  loading = false,
  loadingError = "",
  opening = false,
  onInitializeAdmin,
  onLogin,
  onDoorOpened
}: AuthPanelProps) {
  const initializing = Boolean(status?.setupRequired);
  const [username, setUsername] = useState(initializing ? "admin" : "");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [lockedTick, setLockedTick] = useState(0);
  const finishedRef = useRef(false);

  useEffect(() => {
    if (initializing && !username) {
      setUsername("admin");
    }
  }, [initializing]);

  useEffect(() => {
    if (!opening) {
      finishedRef.current = false;
      return;
    }

    const reducedMotion = typeof window !== "undefined"
      && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const delay = reducedMotion ? 260 : DOOR_OPEN_DURATION_MS;
    const timer = window.setTimeout(() => {
      if (finishedRef.current) return;
      finishedRef.current = true;
      onDoorOpened?.();
    }, delay);

    return () => window.clearTimeout(timer);
  }, [opening, onDoorOpened]);

  function triggerLocked(message: string) {
    setError(message);
    setLockedTick((value) => value + 1);
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (submitting || opening || loading) return;

    const cleanUsername = username.trim();
    if (!cleanUsername) {
      triggerLocked("请输入用户名。");
      return;
    }
    if (!password) {
      triggerLocked("请输入密码。");
      return;
    }
    if (initializing) {
      if (password.length < 8) {
        triggerLocked("密码至少需要 8 位。");
        return;
      }
      if (password !== confirmPassword) {
        triggerLocked("两次输入的密码不一致。");
        return;
      }
    }

    setError("");
    setSubmitting(true);
    try {
      if (initializing) {
        await onInitializeAdmin?.(cleanUsername, password);
      } else {
        await onLogin?.(cleanUsername, password);
      }
    } catch (caught) {
      triggerLocked(caught instanceof Error ? caught.message : "认证失败，请重试。");
    } finally {
      setSubmitting(false);
    }
  }

  const handleLabel = opening
    ? "正在推门…"
    : submitting
      ? "开锁中…"
      : initializing
        ? "开启房间"
        : "推门进入";

  return (
    <main className={`auth-door-scene ${opening ? "is-opening" : ""}`}>
      {!opening && <div className="auth-door-veil" aria-hidden="true" />}

      <div className="auth-door-stage">
        <div
          className="auth-door-leaf"
          style={{ backgroundImage: `url(${doorSurfaceUrl})` }}
        >
          <header className="auth-plaque-wrap">
            <img className="auth-plaque-img" src={doorPlaqueUrl} alt="MYusic" draggable={false} />
          </header>

          {loading ? (
            <div className="auth-door-center">
              {loadingError ? (
                <div className="auth-door-error" role="alert">{loadingError}</div>
              ) : (
                <p className="auth-door-loading-text">正在唤醒房间…</p>
              )}
            </div>
          ) : (
            <form
              className="auth-door-form"
              onSubmit={(event) => void submit(event)}
              noValidate
            >
              <div
                key={lockedTick}
                className={`auth-door-inputs ${lockedTick > 0 ? "is-shaking" : ""}`}
              >
                {error && <div className="auth-door-error" role="alert">{error}</div>}

                <label className="auth-door-field">
                  <span>用户名</span>
                  <div className="auth-wood-input">
                    <input
                      aria-label="用户名"
                      value={username}
                      onChange={(event) => setUsername(event.target.value)}
                      autoComplete="username"
                      placeholder="输入用户名"
                      autoFocus={!initializing}
                      disabled={submitting || opening}
                    />
                  </div>
                </label>

                <label className="auth-door-field">
                  <span>密码</span>
                  <div className="auth-wood-input auth-wood-password">
                    <input
                      aria-label="密码"
                      value={password}
                      onChange={(event) => setPassword(event.target.value)}
                      type={showPassword ? "text" : "password"}
                      autoComplete={initializing ? "new-password" : "current-password"}
                      placeholder={initializing ? "至少 8 位" : "输入密码"}
                      autoFocus={initializing}
                      disabled={submitting || opening}
                    />
                    <button
                      className="auth-door-eye"
                      type="button"
                      aria-label={showPassword ? "隐藏密码" : "显示密码"}
                      onClick={() => setShowPassword((value) => !value)}
                      disabled={submitting || opening}
                    >
                      <EyeIcon visible={showPassword} />
                    </button>
                  </div>
                </label>

                {initializing && (
                  <label className="auth-door-field">
                    <span>确认密码</span>
                    <div className="auth-wood-input">
                      <input
                        aria-label="确认密码"
                        value={confirmPassword}
                        onChange={(event) => setConfirmPassword(event.target.value)}
                        type={showPassword ? "text" : "password"}
                        autoComplete="new-password"
                        placeholder="再次输入密码"
                        disabled={submitting || opening}
                      />
                    </div>
                  </label>
                )}
              </div>

              <button
                key={`handle-${lockedTick}`}
                className={`auth-door-handle-btn ${lockedTick > 0 ? "is-jiggling" : ""}`}
                type="submit"
                aria-label={handleLabel}
                title={handleLabel}
                disabled={submitting || opening}
              >
                <span className="auth-door-handle-stack">
                  <img
                    className="auth-door-backplate"
                    src={doorBackplateUrl}
                    alt=""
                    aria-hidden="true"
                    draggable={false}
                  />
                  <img
                    className="auth-door-lever"
                    src={doorLeverUrl}
                    alt=""
                    aria-hidden="true"
                    draggable={false}
                  />
                </span>
              </button>
            </form>
          )}
        </div>
      </div>
    </main>
  );
}

function EyeIcon({ visible }: { visible: boolean }) {
  if (visible) {
    return (
      <svg viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
        <path d="M2.5 10s3-5 7.5-5 7.5 5 7.5 5-3 5-7.5 5-7.5-5-7.5-5Z" />
        <circle cx="10" cy="10" r="2.3" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
      <path d="M3 3l14 14" />
      <path d="M6.4 6.5C4.2 7.7 2.8 9.6 2.5 10c.5.8 3.2 5 7.5 5 1.4 0 2.7-.4 3.8-1" />
      <path d="M9.2 5.1A8 8 0 0 1 10 5c4.5 0 7.5 5 7.5 5-.3.5-1.1 1.7-2.4 2.8" />
    </svg>
  );
}

import { useEffect } from "react";
import type { ReactNode } from "react";

export type ComputerSection = "collect" | "settings";

interface ComputerPageProps {
  active: boolean;
  activeSection: ComputerSection;
  systemIssueCount: number;
  userLabel: string;
  children: ReactNode;
  onNavigate: (section: ComputerSection) => void;
  onExitToRoom: () => void;
}

export function ComputerPage({
  active,
  activeSection,
  systemIssueCount,
  userLabel,
  children,
  onNavigate,
  onExitToRoom
}: ComputerPageProps) {
  useEffect(() => {
    if (!active) return;

    const handleKeyboard = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (activeSection !== "collect") {
        onNavigate("collect");
        return;
      }
      onExitToRoom();
    };

    window.addEventListener("keydown", handleKeyboard);
    return () => window.removeEventListener("keydown", handleKeyboard);
  }, [active, activeSection, onNavigate, onExitToRoom]);

  const inSettings = activeSection !== "collect";

  function toggleSettings() {
    onNavigate(inSettings ? "collect" : "settings");
  }

  return (
    <main className={`computer-page ${!active ? "is-inactive" : ""}`} aria-hidden={!active}>
      <button
        className="computer-exit-zone"
        type="button"
        aria-label="返回房间"
        onClick={onExitToRoom}
      />
      <div
        className="computer-workbench"
        onClick={(event) => {
          if (event.target === event.currentTarget) onExitToRoom();
        }}
      >
        <section className="computer-terminal-shell" aria-label="Monitor">
          <div className="computer-monitor">
            <div className="computer-bezel">
              <div className="computer-screen">
                <div className="computer-screen-inner">
                  <div className="computer-screen-canvas">
                    <header className="computer-header">
                      {inSettings ? (
                        <button
                          className="computer-brand-btn"
                          type="button"
                          aria-label="返回下载"
                          onClick={() => onNavigate("collect")}
                        >
                          <span>←</span>
                        </button>
                      ) : (
                        <div className="computer-brand">
                          <PixelNoteIcon />
                          <span>MYusic</span>
                        </div>
                      )}

                      <button
                        className={`computer-user-chip ${inSettings ? "active" : ""}`}
                        type="button"
                        aria-label={inSettings ? "返回下载" : "打开设置"}
                        onClick={toggleSettings}
                      >
                        <span>{userLabel}</span>
                        {!inSettings && systemIssueCount > 0 ? <span className="computer-user-dot" aria-hidden="true" /> : null}
                      </button>
                    </header>

                    <div className="computer-crt-content">
                      {children}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}

function PixelNoteIcon() {
  return (
    <svg className="pixel-note-icon" viewBox="0 0 12 12" shapeRendering="crispEdges" aria-hidden="true">
      <rect x="4" y="1" width="7" height="2" fill="currentColor" />
      <rect x="4" y="3" width="1" height="6" fill="currentColor" />
      <rect x="10" y="3" width="1" height="5" fill="currentColor" />
      <rect x="2" y="8" width="3" height="3" fill="currentColor" />
      <rect x="8" y="7" width="3" height="3" fill="currentColor" />
    </svg>
  );
}

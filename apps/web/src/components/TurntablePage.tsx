import { useCallback, useEffect, useRef, useState } from "react";
import type { CSSProperties, PointerEvent } from "react";
import type { NavidromeSong } from "@myusic/shared";
import { useGSAP } from "@gsap/react";
import gsap from "gsap";
import type { PlayerTrack } from "./playerTypes";
import { RecordDrawer, SideRecord, VinylRecord } from "./turntable/TurntableSubcomponents";
import {
  clamp,
  createAudioPlaybackState,
  createFlyingRecord,
  DEFAULT_DRAWER_MOTION_MS,
  formatTime,
  getInitialVolume,
  getRecordFlight,
  isDocumentHidden,
  isShortcutBlockedTarget,
  persistVolume,
  playDrawerSound,
  prefersReducedMotion,
  restoreHiddenSourceRecord,
  restoreTurntableRecord,
  type AudioPlaybackState,
  type DrawerSoundDirection,
  type DrawerSoundState
} from "./turntable/turntableUtils";

const modeLoopIcon = new URL("../assets/images/table/mode-loop.webp", import.meta.url).href;
const modeSingleIcon = new URL("../assets/images/table/mode-single.webp", import.meta.url).href;
const modeShuffleIcon = new URL("../assets/images/table/mode-shuffle.webp", import.meta.url).href;

gsap.registerPlugin(useGSAP);

export type AppView = "player" | "collect" | "settings";
export type PlayMode = "loop" | "single" | "shuffle";

const PLAY_MODE_META: Record<PlayMode, { label: string; icon: string }> = {
  loop: { label: "列表循环", icon: modeLoopIcon },
  single: { label: "单曲循环", icon: modeSingleIcon },
  shuffle: { label: "随机播放", icon: modeShuffleIcon }
};

export interface TurntablePageProps {
  active: boolean;
  songs: NavidromeSong[];
  currentTrack: PlayerTrack | null;
  currentTrackKey: string;
  previousTrack: PlayerTrack | null;
  nextTrack: PlayerTrack | null;
  playMode: PlayMode;
  autoPlay: boolean;
  initialSeekTime: number;
  drawerOpen: boolean;
  playbackControlRef?: { current: { toggle: () => void } | null };
  onPlayingChange?: (playing: boolean) => void;
  onDrawerOpenChange: (open: boolean) => void;
  onPlay: (song: NavidromeSong) => void;
  onCyclePlayMode: () => void;
  onSavePlaybackTime: (trackKey: string, currentTime: number) => void;
  onExitToRoom: () => void;
  canPrevious: boolean;
  canNext: boolean;
  onPrevious: () => void;
  onNext: () => void;
  onEnded: () => void;
}

export function TurntablePage({
  active,
  songs,
  currentTrack,
  currentTrackKey,
  previousTrack,
  nextTrack,
  playMode,
  autoPlay,
  initialSeekTime,
  drawerOpen,
  playbackControlRef,
  onPlayingChange,
  onDrawerOpenChange,
  onPlay,
  onCyclePlayMode,
  onSavePlaybackTime,
  onExitToRoom,
  canPrevious,
  canNext,
  onPrevious,
  onNext,
  onEnded
}: TurntablePageProps) {
  const pageRef = useRef<HTMLElement | null>(null);
  const recordRef = useRef<HTMLSpanElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const recordChangeTimelineRef = useRef<gsap.core.Timeline | null>(null);
  const flyingRecordRef = useRef<HTMLElement | null>(null);
  const hiddenSourceRecordRef = useRef<HTMLElement | null>(null);
  const pendingRecordSelectionRef = useRef<(() => void) | null>(null);
  const recordChangeIdRef = useRef(0);
  const recordChangeLockedRef = useRef(false);
  const currentTrackKeyRef = useRef(currentTrackKey);
  const lastSavedTimeAtRef = useRef(0);
  const appliedSeekTrackRef = useRef("");
  const onSavePlaybackTimeRef = useRef(onSavePlaybackTime);
  const audioRetryRef = useRef({ trackKey: "", attempts: 0 });
  const drawerSoundRef = useRef<DrawerSoundState>({
    context: null,
    loaded: {},
    loading: {},
    playId: 0,
    source: null
  });
  const [audioState, setAudioState] = useState<AudioPlaybackState>(() => createAudioPlaybackState(currentTrack?.key));
  const [volume, setVolume] = useState(getInitialVolume);
  const [recordChangeLocked, setRecordChangeLocked] = useState(false);
  const [drawerDragProgress, setDrawerDragProgress] = useState<number | null>(null);
  const [drawerMotionMs, setDrawerMotionMs] = useState(DEFAULT_DRAWER_MOTION_MS);
  const drawerGestureRef = useRef({ active: false, startY: 0, startProgress: 0, moved: false, progress: 0 });
  const activeAudioState = audioState.trackKey === (currentTrack?.key || "")
    ? audioState
    : createAudioPlaybackState(currentTrack?.key);
  const { playing, currentTime, duration } = activeAudioState;
  const progress = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;
  const drawerProgress = drawerDragProgress ?? (drawerOpen ? 1 : 0);
  const pageStyle = {
    "--drawer-duration": `${drawerMotionMs}ms`,
    "--drawer-progress": drawerProgress,
    "--play-progress": progress / 100,
    "--play-progress-percent": `${progress}%`,
    "--volume-inverse": 1 - volume
  } as CSSProperties;

  const commitDrawerOpen = useCallback(async (nextOpen: boolean) => {
    if (nextOpen !== drawerOpen) {
      const soundDurationMs = await playDrawerSound(drawerSoundRef, nextOpen ? "open" : "close")
        .catch(() => DEFAULT_DRAWER_MOTION_MS);
      setDrawerMotionMs(soundDurationMs);
    }
    onDrawerOpenChange(nextOpen);
  }, [drawerOpen, onDrawerOpenChange]);
  const commitDrawerOpenRef = useRef(commitDrawerOpen);

  useEffect(() => {
    currentTrackKeyRef.current = currentTrackKey;
  }, [currentTrackKey]);

  useEffect(() => {
    commitDrawerOpenRef.current = commitDrawerOpen;
  }, [commitDrawerOpen]);

  useEffect(() => {
    onSavePlaybackTimeRef.current = onSavePlaybackTime;
  }, [onSavePlaybackTime]);

  useGSAP(() => {
    return () => {
      pendingRecordSelectionRef.current = null;
      recordChangeTimelineRef.current?.kill();
      flyingRecordRef.current?.remove();
      restoreHiddenSourceRecord(hiddenSourceRecordRef);
      restoreTurntableRecord(recordRef);
      recordChangeLockedRef.current = false;
    };
  }, { scope: pageRef });

  useEffect(() => {
    if (audioRef.current) audioRef.current.volume = volume;
  }, [volume, currentTrack?.key]);

  useEffect(() => {
    document.title = currentTrack && playing ? `${currentTrack.title} - MYusic` : "MYusic";
    onPlayingChange?.(Boolean(currentTrack && playing));
    return () => {
      document.title = "MYusic";
      onPlayingChange?.(false);
    };
  }, [currentTrack, playing, onPlayingChange]);

  useEffect(() => {
    if (!playbackControlRef) return;
    playbackControlRef.current = {
      toggle: () => {
        void togglePlayback();
      }
    };
    return () => {
      playbackControlRef.current = null;
    };
  });

  const mediaActionsRef = useRef({
    play: () => { void audioRef.current?.play().catch(() => undefined); },
    pause: () => { audioRef.current?.pause(); },
    previous: () => undefined as void,
    next: () => undefined as void,
    seekTo: (_time: number) => undefined as void
  });

  mediaActionsRef.current = {
    play: () => {
      void audioRef.current?.play().catch(() => undefined);
    },
    pause: () => {
      audioRef.current?.pause();
    },
    previous: () => {
      if (!canPrevious) return;
      const sourceRecord = active
        ? pageRef.current?.querySelector<HTMLElement>(".side-record-previous .side-record-disc")
        : undefined;
      changeRecord(onPrevious, sourceRecord ?? undefined, false, true);
    },
    next: () => {
      if (!canNext) return;
      const sourceRecord = active
        ? pageRef.current?.querySelector<HTMLElement>(".side-record-next .side-record-disc")
        : undefined;
      changeRecord(onNext, sourceRecord ?? undefined, false, true);
    },
    seekTo: (nextTime: number) => {
      const audio = audioRef.current;
      if (!audio || !Number.isFinite(audio.duration) || audio.duration <= 0) return;
      const clamped = clamp(nextTime, 0, audio.duration);
      audio.currentTime = clamped;
      updateAudioState((state) => ({ ...state, currentTime: clamped }));
      if (currentTrack) onSavePlaybackTime(currentTrack.key, clamped);
    }
  };

  useEffect(() => {
    const mediaSession = navigator.mediaSession;
    if (!mediaSession) return;

    if (!currentTrack) {
      mediaSession.metadata = null;
      mediaSession.playbackState = "none";
      return;
    }

    if (typeof MediaMetadata !== "undefined") {
      const artworkUrl = currentTrack.coverUrl
        ? new URL(currentTrack.coverUrl, window.location.origin).href
        : "";
      mediaSession.metadata = new MediaMetadata({
        title: currentTrack.title,
        artist: currentTrack.artist || "",
        album: currentTrack.album || "MYusic",
        artwork: artworkUrl ? [{ src: artworkUrl }] : []
      });
    }
    mediaSession.playbackState = playing ? "playing" : "paused";
  }, [currentTrack, playing]);

  useEffect(() => {
    const mediaSession = navigator.mediaSession;
    if (!mediaSession || !("setPositionState" in mediaSession)) return;
    if (!currentTrack || !Number.isFinite(duration) || duration <= 0) return;

    try {
      mediaSession.setPositionState({
        duration,
        playbackRate: 1,
        position: clamp(audioRef.current?.currentTime ?? currentTime, 0, duration)
      });
    } catch {
      // Ignore transient position state errors while stream metadata is switching.
    }
  }, [currentTrack?.key, duration, playing]);

  useEffect(() => {
    const mediaSession = navigator.mediaSession;
    if (!mediaSession) return;

    const bind = (action: MediaSessionAction, handler: MediaSessionActionHandler | null) => {
      try {
        mediaSession.setActionHandler(action, handler);
      } catch {
        // Unsupported action in this browser.
      }
    };

    bind("play", () => mediaActionsRef.current.play());
    bind("pause", () => mediaActionsRef.current.pause());
    bind("previoustrack", canPrevious ? () => mediaActionsRef.current.previous() : null);
    bind("nexttrack", canNext ? () => mediaActionsRef.current.next() : null);
    bind("seekto", (details) => {
      if (typeof details.seekTime === "number") mediaActionsRef.current.seekTo(details.seekTime);
    });
    bind("seekbackward", (details) => {
      const audio = audioRef.current;
      if (audio) mediaActionsRef.current.seekTo(audio.currentTime - (details.seekOffset || 10));
    });
    bind("seekforward", (details) => {
      const audio = audioRef.current;
      if (audio) mediaActionsRef.current.seekTo(audio.currentTime + (details.seekOffset || 10));
    });

    return () => {
      bind("play", null);
      bind("pause", null);
      bind("previoustrack", null);
      bind("nexttrack", null);
      bind("seekto", null);
      bind("seekbackward", null);
      bind("seekforward", null);
    };
  }, [canPrevious, canNext]);

  useEffect(() => {
    const flushWhenHidden = () => {
      const audio = audioRef.current;
      if (audio && currentTrackKeyRef.current) {
        onSavePlaybackTimeRef.current(currentTrackKeyRef.current, audio.currentTime || 0);
      }
      if (document.visibilityState === "hidden") flushPendingRecordSelection();
    };

    document.addEventListener("visibilitychange", flushWhenHidden);
    window.addEventListener("pagehide", flushWhenHidden);
    return () => {
      document.removeEventListener("visibilitychange", flushWhenHidden);
      window.removeEventListener("pagehide", flushWhenHidden);
    };
  }, []);

  useEffect(() => {
    if (!active || !drawerOpen) return;

    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") void commitDrawerOpenRef.current(false);
    };

    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [active, drawerOpen]);

  useEffect(() => {
    if (!active) return;

    const handlePlayerShortcut = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.repeat) return;

      if (event.key === "Escape" && !drawerOpen) {
        event.preventDefault();
        onExitToRoom();
        return;
      }

      if (isShortcutBlockedTarget(event.target)) return;

      if (event.key === "ArrowLeft" && canPrevious) {
        event.preventDefault();
        const sourceRecord = pageRef.current?.querySelector<HTMLElement>(".side-record-previous .side-record-disc");
        changeRecord(onPrevious, sourceRecord ?? undefined, false, true);
      }

      if (event.key === "ArrowRight" && canNext) {
        event.preventDefault();
        const sourceRecord = pageRef.current?.querySelector<HTMLElement>(".side-record-next .side-record-disc");
        changeRecord(onNext, sourceRecord ?? undefined, false, true);
      }
    };

    window.addEventListener("keydown", handlePlayerShortcut);
    return () => window.removeEventListener("keydown", handlePlayerShortcut);
  });

  function updateAudioState(update: (state: AudioPlaybackState) => AudioPlaybackState) {
    const trackKey = currentTrack?.key || "";
    setAudioState((state) => update(state.trackKey === trackKey ? state : createAudioPlaybackState(trackKey)));
  }

  async function togglePlayback() {
    const audio = audioRef.current;
    if (!audio || !currentTrack) return;

    if (audio.paused) {
      await audio.play();
    } else {
      audio.pause();
    }
  }

  function changeRecord(selectTrack: () => void, sourceRecord?: HTMLElement, closeDrawer = false, isRelative = false) {
    const record = recordRef.current;
    const interruptInFlight = recordChangeLockedRef.current;
    if (!active || !record || isDocumentHidden() || interruptInFlight) {
      if (interruptInFlight && isRelative) {
        commitPendingRecordSelection();
      } else {
        pendingRecordSelectionRef.current = null;
      }
      recordChangeIdRef.current += 1;
      recordChangeTimelineRef.current?.kill();
      recordChangeTimelineRef.current = null;
      flyingRecordRef.current?.remove();
      flyingRecordRef.current = null;
      restoreHiddenSourceRecord(hiddenSourceRecordRef);
      restoreTurntableRecord(recordRef);
      recordChangeLockedRef.current = false;
      drawerGestureRef.current.active = false;
      setDrawerDragProgress(null);
      setRecordChangeLocked(false);
      audioRef.current?.pause();
      selectTrack();
      if (closeDrawer) onDrawerOpenChange(false);
      return;
    }

    const changeId = recordChangeIdRef.current + 1;
    recordChangeIdRef.current = changeId;
    pendingRecordSelectionRef.current = selectTrack;
    recordChangeTimelineRef.current?.kill();
    flyingRecordRef.current?.remove();
    flyingRecordRef.current = null;
    restoreHiddenSourceRecord(hiddenSourceRecordRef);
    recordChangeLockedRef.current = true;
    drawerGestureRef.current.active = false;
    setDrawerDragProgress(null);
    setRecordChangeLocked(true);
    audioRef.current?.pause();

    const reducedMotion = prefersReducedMotion();
    const timeline = gsap.timeline({
      defaults: { overwrite: "auto" },
      onComplete: () => {
        if (recordChangeIdRef.current !== changeId) return;
        recordChangeTimelineRef.current = null;
        flyingRecordRef.current?.remove();
        flyingRecordRef.current = null;
        restoreHiddenSourceRecord(hiddenSourceRecordRef);
        gsap.set(record, { clearProps: "opacity,visibility,scale" });
        recordChangeLockedRef.current = false;
        setRecordChangeLocked(false);
      }
    });
    recordChangeTimelineRef.current = timeline;

    if (reducedMotion) {
      timeline.call(commitPendingRecordSelection);
      if (closeDrawer) timeline.call(() => void commitDrawerOpen(false));
      return;
    }

    timeline
      .to({}, { duration: 0.22 })
      .to(record, { autoAlpha: 0, scale: 0.94, duration: 0.22, ease: "power2.inOut" });

    if (sourceRecord) {
      const flyingRecord = createFlyingRecord(sourceRecord);
      flyingRecordRef.current = flyingRecord;
      hiddenSourceRecordRef.current = sourceRecord;
      gsap.set(sourceRecord, { autoAlpha: 0 });
      pageRef.current?.appendChild(flyingRecord);
      const flight = getRecordFlight(flyingRecord, record);
      timeline
        .to(flyingRecord, {
          x: flight.liftX,
          y: flight.liftY,
          scale: 0.96,
          rotation: -4,
          duration: 0.16,
          ease: "power2.out"
        })
        .to(flyingRecord, {
          x: flight.approachX,
          y: flight.approachY,
          scale: flight.targetScale * 0.94,
          rotation: 3,
          duration: 0.46,
          ease: "power2.inOut"
        })
        .to(flyingRecord, {
          x: flight.targetX,
          y: flight.targetY,
          scale: flight.targetScale,
          rotation: 0,
          duration: 0.2,
          ease: "power2.out"
        })
        .call(() => {
          if (recordChangeIdRef.current !== changeId) return;
          commitPendingRecordSelection();
        })
        .to(flyingRecord, { autoAlpha: 0, scale: flight.targetScale * 0.985, duration: 0.08, ease: "power1.out" })
        .call(() => {
          flyingRecord.remove();
          if (flyingRecordRef.current === flyingRecord) flyingRecordRef.current = null;
          restoreHiddenSourceRecord(hiddenSourceRecordRef);
        })
        .call(() => {
          if (closeDrawer) void commitDrawerOpen(false);
        }, undefined, "-=0.04");
    } else {
      timeline.call(commitPendingRecordSelection);
    }

    timeline.fromTo(
      record,
      { autoAlpha: 0, scale: 0.9 },
      { autoAlpha: 1, scale: 1, duration: 0.24, ease: "power2.out" }
    );
  }

  function commitPendingRecordSelection() {
    const pendingSelection = pendingRecordSelectionRef.current;
    pendingRecordSelectionRef.current = null;
    pendingSelection?.();
  }

  function flushPendingRecordSelection() {
    commitPendingRecordSelection();
    recordChangeIdRef.current += 1;
    recordChangeTimelineRef.current?.kill();
    recordChangeTimelineRef.current = null;
    flyingRecordRef.current?.remove();
    flyingRecordRef.current = null;
    restoreHiddenSourceRecord(hiddenSourceRecordRef);
    restoreTurntableRecord(recordRef);
    recordChangeLockedRef.current = false;
    drawerGestureRef.current.active = false;
    setDrawerDragProgress(null);
    setRecordChangeLocked(false);
  }

  function seek(value: string) {
    const audio = audioRef.current;
    if (!audio || !duration) return;
    const nextTime = (Number(value) / 100) * duration;
    audio.currentTime = nextTime;
    updateAudioState((state) => ({ ...state, currentTime: nextTime }));
    if (currentTrack) onSavePlaybackTime(currentTrack.key, nextTime);
    try {
      navigator.mediaSession?.setPositionState?.({
        duration,
        playbackRate: 1,
        position: clamp(nextTime, 0, duration)
      });
    } catch {
      // Ignore if Media Session position state is unsupported.
    }
  }

  function changeVolume(value: string) {
    const nextVolume = clamp(Number(value) / 100, 0, 1);
    setVolume(nextVolume);
    persistVolume(nextVolume);
    if (audioRef.current) audioRef.current.volume = nextVolume;
  }

  function advanceToNextTrack() {
    if (playMode === "single" && audioRef.current && currentTrack) {
      audioRef.current.currentTime = 0;
      updateAudioState((state) => ({ ...state, currentTime: 0 }));
      void audioRef.current.play().catch(() => undefined);
      return;
    }

    updateAudioState((state) => ({ ...state, playing: false }));
    if (!canNext) return;

    const sourceRecord = active
      ? pageRef.current?.querySelector<HTMLElement>(".side-record-next .side-record-disc")
      : undefined;
    changeRecord(onEnded, sourceRecord ?? undefined, false, true);
  }

  function handleAudioError() {
    if (!currentTrack) return;

    const retryState = audioRetryRef.current;
    if (retryState.trackKey !== currentTrack.key) {
      retryState.trackKey = currentTrack.key;
      retryState.attempts = 0;
    }

    if (retryState.attempts < 1) {
      retryState.attempts += 1;
      updateAudioState((state) => ({ ...state, playing: false }));
      window.setTimeout(() => {
        const audio = audioRef.current;
        if (!audio || currentTrackKeyRef.current !== currentTrack.key) return;
        audio.load();
        void audio.play().catch(() => advanceToNextTrack());
      }, 700);
      return;
    }

    advanceToNextTrack();
  }

  function drawerPointerDown(event: PointerEvent<HTMLButtonElement>) {
    if (recordChangeLockedRef.current) return;
    drawerGestureRef.current = {
      active: true,
      startY: event.clientY,
      startProgress: drawerProgress,
      moved: false,
      progress: drawerProgress
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function drawerPointerMove(event: PointerEvent<HTMLButtonElement>) {
    const gesture = drawerGestureRef.current;
    if (!gesture.active) return;
    const delta = gesture.startY - event.clientY;
    const nextProgress = clamp(gesture.startProgress + delta / 260, 0, 1);
    gesture.progress = nextProgress;
    if (Math.abs(delta) > 8) gesture.moved = true;
    setDrawerDragProgress(nextProgress);
  }

  function drawerPointerUp() {
    const gesture = drawerGestureRef.current;
    if (!gesture.active) return;
    if (gesture.moved) {
      void commitDrawerOpen(gesture.progress > 0.45);
    } else {
      void commitDrawerOpen(!drawerOpen);
    }
    gesture.active = false;
    setDrawerDragProgress(null);
  }

  return (
    <main ref={pageRef} className={`turntable-page ${!active ? "is-inactive" : ""} ${drawerOpen ? "drawer-open" : ""} ${drawerDragProgress !== null ? "drawer-dragging" : ""}`} aria-hidden={!active} style={pageStyle}>
      <section className="turntable-stage">
        <button
          className="turntable-exit-zone"
          type="button"
          aria-label="返回房间"
          onClick={onExitToRoom}
        />

        <div className="turntable-furniture">
          <RecordDrawer
            open={drawerOpen}
            songs={songs}
            currentTrackKey={currentTrackKey}
            drawerLocked={recordChangeLocked}
            onPlay={(song, sourceRecord) => changeRecord(() => onPlay(song), sourceRecord, true)}
            onPullPointerDown={drawerPointerDown}
            onPullPointerMove={drawerPointerMove}
            onPullPointerUp={drawerPointerUp}
            onPullPointerCancel={() => {
              drawerGestureRef.current.active = false;
              setDrawerDragProgress(null);
            }}
          />

          <section className="desktop-layer" aria-label="播放页">
            <div className="desktop-surface">
            <SideRecord
              side="previous"
              track={previousTrack}
              disabled={!canPrevious}
              onClick={(sourceRecord) => changeRecord(onPrevious, sourceRecord, false, true)}
            />

            <section className="machine" aria-label="唱片机">
              <div className="plinth">
                <span className="turntable-base-asset" aria-hidden="true" />
                <div className="platter" aria-hidden="true" />
                <VinylRecord
                  ref={recordRef}
                  className={`record ${currentTrack ? "is-interactive" : ""}`}
                  coverUrl={currentTrack?.coverUrl}
                  spinning={playing}
                  ariaLabel={currentTrack ? (playing ? "暂停播放" : "开始播放") : undefined}
                  onClick={currentTrack ? () => void togglePlayback() : undefined}
                />
                <button
                  className={`tonearm ${playing ? "is-playing" : ""}`}
                  type="button"
                  aria-label={playing ? "抬起唱臂" : "落下唱臂"}
                  disabled={!currentTrack}
                  onClick={() => void togglePlayback()}
                >
                  <span className="tonearm-asset" />
                </button>
                <div className="turntable-screws" aria-hidden="true">
                  <span />
                  <span />
                  <span />
                  <span />
                </div>
                {currentTrack && (
                  <audio
                    ref={audioRef}
                    autoPlay={autoPlay}
                    preload="auto"
                    src={currentTrack.streamUrl}
                    aria-label="当前播放音频"
                    onDurationChange={(event) => {
                      const nextDuration = event.currentTarget.duration || 0;
                      updateAudioState((state) => ({ ...state, duration: nextDuration }));
                    }}
                    onEnded={advanceToNextTrack}
                    onError={handleAudioError}
                    onLoadedMetadata={(event) => {
                      const audio = event.currentTarget;
                      const nextDuration = audio.duration || 0;
                      audio.volume = volume;
                      let restoredTime = audio.currentTime;
                      if (initialSeekTime > 0 && appliedSeekTrackRef.current !== currentTrack.key && nextDuration > 1) {
                        appliedSeekTrackRef.current = currentTrack.key;
                        restoredTime = Math.min(initialSeekTime, Math.max(0, nextDuration - 1));
                        audio.currentTime = restoredTime;
                      }
                      updateAudioState((state) => ({ ...state, duration: nextDuration, currentTime: restoredTime }));
                    }}
                    onPause={(event) => {
                      updateAudioState((state) => ({ ...state, playing: false }));
                      onSavePlaybackTime(currentTrack.key, event.currentTarget.currentTime || 0);
                    }}
                    onPlay={() => updateAudioState((state) => ({ ...state, playing: true }))}
                    onTimeUpdate={(event) => {
                      const nextTime = event.currentTarget.currentTime;
                      updateAudioState((state) => ({ ...state, currentTime: nextTime }));
                      const now = Date.now();
                      if (now - lastSavedTimeAtRef.current >= 3000) {
                        lastSavedTimeAtRef.current = now;
                        onSavePlaybackTime(currentTrack.key, nextTime);
                      }
                    }}
                  />
                )}
              </div>
              <div className="table-side-controls">
                <section className="volume-console" aria-label="音量控制">
                  <div className="volume-console-face" aria-hidden="true">
                    <span className="volume-track-asset" />
                    <span className="volume-thumb-asset" />
                  </div>
                  <input
                    aria-label="音量"
                    max="100"
                    min="0"
                    onChange={(event) => changeVolume(event.target.value)}
                    type="range"
                    value={Math.round(volume * 100)}
                  />
                </section>
                <button
                  className="play-mode-button"
                  type="button"
                  aria-label={PLAY_MODE_META[playMode].label}
                  title={PLAY_MODE_META[playMode].label}
                  onClick={onCyclePlayMode}
                >
                  <img src={PLAY_MODE_META[playMode].icon} alt="" aria-hidden="true" draggable={false} />
                </button>
              </div>
            </section>

            <SideRecord
              side="next"
              track={nextTrack}
              disabled={!canNext}
              onClick={(sourceRecord) => changeRecord(onNext, sourceRecord, false, true)}
            />

            {currentTrack && (
              <p className="track-inscription">
                {[currentTrack.title, currentTrack.artist, currentTrack.album].filter(Boolean).join(" · ")}
              </p>
            )}

            <section className="table-progress" aria-label="播放进度">
              <time>{formatTime(currentTime)}</time>
              <div className="carved-progress">
                <span aria-hidden="true" />
                <input
                  aria-label="播放进度"
                  disabled={!currentTrack || !duration}
                  max="100"
                  min="0"
                  onChange={(event) => seek(event.target.value)}
                  type="range"
                  value={progress}
                />
              </div>
              <time>{formatTime(duration)}</time>
            </section>

            </div>
          </section>
        </div>
      </section>
    </main>
  );
}

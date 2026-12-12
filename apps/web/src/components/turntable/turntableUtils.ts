import gsap from "gsap";
import drawerCloseSoundUrl from "../../assets/sound/close.mp3";
import drawerOpenSoundUrl from "../../assets/sound/open.mp3";

export type DrawerSoundDirection = "open" | "close";

export interface AudioPlaybackState {
  trackKey: string;
  playing: boolean;
  currentTime: number;
  duration: number;
}

export interface DrawerSoundState {
  context: AudioContext | null;
  loaded: Partial<Record<DrawerSoundDirection, AudioBuffer>>;
  loading: Partial<Record<DrawerSoundDirection, Promise<AudioBuffer>>>;
  playId: number;
  source: AudioBufferSourceNode | null;
}

const DEFAULT_VOLUME = 0.8;
const PLAYER_VOLUME_STORAGE_KEY = "myusic.player.volume";
export const DEFAULT_DRAWER_MOTION_MS = 550;

export function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

export function isShortcutBlockedTarget(target: EventTarget | null) {
  return isTextEntryTarget(target) || target instanceof HTMLElement && (
    target.tagName === "BUTTON"
    || target.tagName === "A"
  );
}

function isTextEntryTarget(target: EventTarget | null) {
  return target instanceof HTMLElement && (
    target.isContentEditable
    || target.tagName === "INPUT"
    || target.tagName === "TEXTAREA"
    || target.tagName === "SELECT"
  );
}

export function formatTime(value: number) {
  if (!Number.isFinite(value) || value <= 0) return "0:00";
  const minutes = Math.floor(value / 60);
  const seconds = Math.floor(value % 60).toString().padStart(2, "0");
  return `${minutes}:${seconds}`;
}

export function formatDuration(seconds?: number) {
  if (!seconds) return "--:--";
  const minutes = Math.floor(seconds / 60);
  const rest = Math.floor(seconds % 60).toString().padStart(2, "0");
  return `${minutes}:${rest}`;
}

export function createAudioPlaybackState(trackKey = ""): AudioPlaybackState {
  return {
    trackKey,
    playing: false,
    currentTime: 0,
    duration: 0
  };
}

export function getInitialVolume() {
  if (typeof window === "undefined") return DEFAULT_VOLUME;

  let stored: string | null = null;
  try {
    stored = window.localStorage.getItem(PLAYER_VOLUME_STORAGE_KEY);
  } catch {
    return DEFAULT_VOLUME;
  }

  const parsed = Number(stored);
  return Number.isFinite(parsed) ? clamp(parsed, 0, 1) : DEFAULT_VOLUME;
}

export function persistVolume(value: number) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(PLAYER_VOLUME_STORAGE_KEY, String(clamp(value, 0, 1)));
  } catch {
    // Storage can be unavailable in hardened browser contexts; playback should still work.
  }
}

export async function playDrawerSound(soundRef: { current: DrawerSoundState }, direction: DrawerSoundDirection) {
  if (typeof window === "undefined") return DEFAULT_DRAWER_MOTION_MS;
  const AudioContextCtor = window.AudioContext ?? (window as Window & typeof globalThis & {
    webkitAudioContext?: typeof AudioContext;
  }).webkitAudioContext;
  if (!AudioContextCtor) return DEFAULT_DRAWER_MOTION_MS;

  const state = soundRef.current;
  const playId = state.playId + 1;
  state.playId = playId;
  const context = state.context ?? new AudioContextCtor();
  state.context = context;
  if (context.state === "suspended") await context.resume();

  if (!state.loading[direction]) {
    const soundUrl = direction === "open" ? drawerOpenSoundUrl : drawerCloseSoundUrl;
    state.loading[direction] = fetch(soundUrl)
      .then((response) => response.arrayBuffer())
      .then((buffer) => context.decodeAudioData(buffer));
  }

  state.loaded[direction] = state.loaded[direction] ?? await state.loading[direction];
  const buffer = state.loaded[direction];
  if (!buffer) return DEFAULT_DRAWER_MOTION_MS;
  const soundDurationMs = Math.max(120, Math.round(buffer.duration * 1000));
  if (playId !== state.playId) return soundDurationMs;

  try {
    state.source?.stop();
  } catch {
    // The previous one-shot source may already have ended.
  }
  const source = context.createBufferSource();
  const gain = context.createGain();
  source.buffer = buffer;
  gain.gain.value = 0.72;
  source.connect(gain);
  gain.connect(context.destination);
  source.start();
  state.source = source;
  source.onended = () => {
    if (state.source === source) state.source = null;
  };
  return soundDurationMs;
}

export function prefersReducedMotion() {
  return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function isDocumentHidden() {
  return typeof document !== "undefined" && document.visibilityState === "hidden";
}

export function createFlyingRecord(sourceRecord: HTMLElement) {
  const flyingRecord = sourceRecord.cloneNode(true) as HTMLElement;
  const sourceRect = sourceRecord.getBoundingClientRect();
  flyingRecord.classList.add("flying-record");
  flyingRecord.classList.remove("spinning");
  flyingRecord.dataset.from = JSON.stringify({
    autoAlpha: 1,
    x: sourceRect.left,
    y: sourceRect.top,
    width: sourceRect.width,
    height: sourceRect.height,
    scale: 1
  });
  gsap.set(flyingRecord, JSON.parse(flyingRecord.dataset.from));
  return flyingRecord;
}

export function getRecordFlight(flyingRecord: HTMLElement, targetRecord: HTMLElement) {
  const sourceRect = flyingRecord.getBoundingClientRect();
  const targetRect = targetRecord.getBoundingClientRect();
  const targetScale = targetRect.width / sourceRect.width;
  const liftY = sourceRect.top - Math.max(42, window.innerHeight * 0.07);
  return {
    liftX: sourceRect.left,
    liftY,
    approachX: targetRect.left + targetRect.width * 0.04,
    approachY: targetRect.top - Math.max(30, targetRect.height * 0.1),
    targetX: targetRect.left,
    targetY: targetRect.top,
    targetScale
  };
}

export function restoreHiddenSourceRecord(sourceRecordRef: { current: HTMLElement | null }) {
  if (!sourceRecordRef.current) return;
  gsap.set(sourceRecordRef.current, { clearProps: "opacity,visibility" });
  sourceRecordRef.current = null;
}

export function restoreTurntableRecord(recordRef: { current: HTMLElement | null }) {
  if (!recordRef.current) return;
  gsap.set(recordRef.current, { clearProps: "opacity,visibility,scale" });
}

import { useEffect, useRef, useState } from "react";
import type { NavidromeSong, Playlist } from "@myusic/shared";
import { coverUrl, type PlayerTrack } from "../components/playerTypes";
import type { PlayMode } from "../components/TurntablePage";

interface SavedSession {
  playMode: PlayMode;
  queueSongIds: string[];
  currentSongId: string;
  currentTime: number;
}

const STORAGE_KEY = "myusic.player.session";

export function usePlaybackQueue(librarySongs: NavidromeSong[]) {
  const [turntableSongs, setTurntableSongs] = useState<NavidromeSong[]>([]);
  const [queue, setQueue] = useState<PlayerTrack[]>([]);
  const [queueIndex, setQueueIndex] = useState(-1);
  const [playMode, setPlayMode] = useState<PlayMode>(() => readSavedSession()?.playMode || "loop");
  const [nextShuffleIndex, setNextShuffleIndex] = useState(-1);
  const [autoPlayTrack, setAutoPlayTrack] = useState(true);
  const [initialSeekTime, setInitialSeekTime] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);

  const shuffleHistoryRef = useRef<number[]>([]);
  const savedSessionRef = useRef<SavedSession | null>(readSavedSession());
  const restoredRef = useRef(false);
  const playbackTimeRef = useRef(0);
  const controlRef = useRef<{ toggle: () => void } | null>(null);

  const nowPlaying = queueIndex >= 0 ? queue[queueIndex] : null;
  const canNavigate = queue.length > 1 && queueIndex >= 0;
  const previousIndex = !canNavigate
    ? -1
    : playMode === "shuffle" && shuffleHistoryRef.current.length > 0
      ? shuffleHistoryRef.current[shuffleHistoryRef.current.length - 1]
      : (queueIndex - 1 + queue.length) % queue.length;
  const nextIndex = !canNavigate
    ? -1
    : playMode === "shuffle"
      ? (nextShuffleIndex >= 0 && nextShuffleIndex < queue.length && nextShuffleIndex !== queueIndex
        ? nextShuffleIndex
        : (queueIndex + 1) % queue.length)
      : (queueIndex + 1) % queue.length;
  const previousTrack = previousIndex >= 0 ? queue[previousIndex] : null;
  const nextTrack = nextIndex >= 0 ? queue[nextIndex] : null;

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
    if (restoredRef.current || queue.length > 0 || !librarySongs.length) return;
    restoredRef.current = true;
    const saved = savedSessionRef.current;
    if (!saved?.currentSongId) return;

    const songById = new Map(librarySongs.map((song) => [song.id, song]));
    const restoredSongs = saved.queueSongIds.map((id) => songById.get(id)).filter(Boolean) as NavidromeSong[];
    const fallbackSong = songById.get(saved.currentSongId);
    const finalSongs = restoredSongs.length ? restoredSongs : (fallbackSong ? [fallbackSong] : []);
    if (!finalSongs.length) return;

    const restoredIndex = Math.max(0, finalSongs.findIndex((song) => song.id === saved.currentSongId));
    playbackTimeRef.current = saved.currentTime > 0 ? saved.currentTime : 0;
    setAutoPlayTrack(false);
    setInitialSeekTime(playbackTimeRef.current);
    setTurntableSongs(finalSongs);
    setQueue(finalSongs.map(toPlayerTrack));
    setQueueIndex(restoredIndex);
  }, [librarySongs, queue.length]);

  useEffect(() => {
    const currentSong = queueIndex >= 0 ? turntableSongs[queueIndex] : undefined;
    persistSession({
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
      controlRef.current?.toggle();
    };

    window.addEventListener("keydown", handleGlobalSpace);
    return () => window.removeEventListener("keydown", handleGlobalSpace);
  }, [nowPlaying]);

  function startQueue(songs: NavidromeSong[], startIndex: number) {
    restoredRef.current = true;
    shuffleHistoryRef.current = [];
    playbackTimeRef.current = 0;
    setAutoPlayTrack(true);
    setInitialSeekTime(0);
    setTurntableSongs(songs);
    setQueue(songs.map(toPlayerTrack));
    setQueueIndex(startIndex);
  }

  function playFromCabinet(song: NavidromeSong) {
    const index = librarySongs.findIndex((item) => item.id === song.id);
    const ordered = index >= 0
      ? librarySongs.slice(index).concat(librarySongs.slice(0, index))
      : [song];
    startQueue(ordered, 0);
  }

  function playFromDrawer(song: NavidromeSong) {
    const index = turntableSongs.findIndex((item) => item.id === song.id);
    if (index < 0) return;
    restoredRef.current = true;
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

  function playFromPlaylist(playlist: Playlist, songId: string) {
    const songById = new Map(librarySongs.map((song) => [song.id, song]));
    const songs = playlist.songIds.map((id) => songById.get(id)).filter(Boolean) as NavidromeSong[];
    const index = songs.findIndex((song) => song.id === songId);
    if (index < 0) return false;
    startQueue(songs, index);
    return true;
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
    persistSession({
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

  function removeSong(songId: string) {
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

  function reset() {
    setTurntableSongs([]);
    setQueue([]);
    setQueueIndex(-1);
    setIsPlaying(false);
  }

  return {
    turntableSongs,
    queue,
    nowPlaying,
    previousTrack,
    nextTrack,
    canNavigate,
    playMode,
    autoPlayTrack,
    initialSeekTime,
    isPlaying,
    controlRef,
    setIsPlaying,
    playFromCabinet,
    playFromDrawer,
    playFromPlaylist,
    cyclePlayMode,
    savePlaybackTime,
    playPrevious,
    playNext,
    removeSong,
    reset
  };
}

function readSavedSession(): SavedSession | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SavedSession>;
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

function persistSession(session: SavedSession) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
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

function toPlayerTrack(song: NavidromeSong): PlayerTrack {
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

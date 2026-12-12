import type { PointerEvent, Ref } from "react";
import type { NavidromeSong } from "@myusic/shared";
import { coverUrl, type PlayerTrack } from "../playerTypes";
import { formatDuration } from "./turntableUtils";

export function VinylRecord({
  coverUrl: recordCoverUrl,
  className = "",
  loading,
  spinning = false,
  ariaLabel,
  onClick,
  ref
}: {
  coverUrl?: string;
  className?: string;
  loading?: "eager" | "lazy";
  spinning?: boolean;
  ariaLabel?: string;
  onClick?: () => void;
  ref?: Ref<HTMLSpanElement>;
}) {
  return (
    <span
      ref={ref}
      className={`vinyl-record ${className} ${spinning ? "spinning" : ""}`}
      role={onClick ? "button" : undefined}
      tabIndex={onClick ? 0 : undefined}
      aria-label={ariaLabel}
      onClick={onClick}
      onKeyDown={onClick ? (event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          onClick();
        }
      } : undefined}
    >
      <span className="vinyl-record-disc" aria-hidden="true" />
      <span className="vinyl-record-label">
        {recordCoverUrl ? <img alt="" loading={loading} src={recordCoverUrl} /> : null}
      </span>
      <span className="vinyl-record-hole" aria-hidden="true" />
    </span>
  );
}

export function SideRecord({
  side,
  track,
  disabled,
  onClick
}: {
  side: "previous" | "next";
  track: PlayerTrack | null;
  disabled: boolean;
  onClick: (sourceRecord: HTMLElement | undefined) => void;
}) {
  const label = side === "previous" ? "上一首" : "下一首";

  return (
    <button
      className={`side-record side-record-${side}`}
      type="button"
      aria-label={label}
      disabled={disabled}
      onClick={(event) => onClick(event.currentTarget.querySelector<HTMLElement>(".side-record-disc") ?? undefined)}
    >
      <VinylRecord className="side-record-disc" coverUrl={track?.coverUrl} />
    </button>
  );
}

export function RecordDrawer({
  open,
  songs,
  currentTrackKey,
  drawerLocked,
  onPlay,
  onPullPointerDown,
  onPullPointerMove,
  onPullPointerUp,
  onPullPointerCancel
}: {
  open: boolean;
  songs: NavidromeSong[];
  currentTrackKey: string;
  drawerLocked: boolean;
  onPlay: (song: NavidromeSong, sourceRecord: HTMLElement | undefined) => void;
  onPullPointerDown: (event: PointerEvent<HTMLButtonElement>) => void;
  onPullPointerMove: (event: PointerEvent<HTMLButtonElement>) => void;
  onPullPointerUp: () => void;
  onPullPointerCancel: () => void;
}) {
  return (
    <aside className="record-drawer" aria-expanded={open} aria-label="音乐库抽屉">
      <button
        className="drawer-pull"
        type="button"
        aria-label={open ? "收起音乐抽屉" : "拉开音乐抽屉"}
        aria-expanded={open}
        disabled={drawerLocked}
        onPointerDown={onPullPointerDown}
        onPointerMove={onPullPointerMove}
        onPointerUp={onPullPointerUp}
        onPointerCancel={onPullPointerCancel}
      />

      <section className="record-shelf" aria-label="歌曲列表">
        {songs.map((song) => (
          <article className={`sleeve ${currentTrackKey === `navidrome:${song.id}` ? "current" : ""}`} key={song.id}>
            <button
              type="button"
              aria-label={`播放 ${song.title}`}
              onClick={(event) => onPlay(song, event.currentTarget.querySelector<HTMLElement>(".sleeve-record") ?? undefined)}
            >
              <VinylRecord
                className="sleeve-record"
                coverUrl={coverUrl(song)}
                loading="lazy"
              />
              <span className="record-note">
                <strong>{song.title}</strong>
                <span>{song.artist || "Unknown"}</span>
                {song.album ? <span>{song.album}</span> : null}
                <small>{formatDuration(song.duration)}</small>
              </span>
            </button>
          </article>
        ))}
      </section>
    </aside>
  );
}

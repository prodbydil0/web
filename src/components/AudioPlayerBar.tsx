import React, { useRef, useState } from 'react';
import {
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Shuffle,
  Repeat,
  Volume2,
  Volume1,
  VolumeX,
  ShoppingBag,
  Info,
} from 'lucide-react';
import { useAudioPlayer } from '../lib/audioContext';
import type { Beat } from '../types';

function formatTime(sec: number): string {
  if (!isFinite(sec) || sec < 0) return '0:00';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
}

export function AudioPlayerBar({
  onLicenseBeat,
  onInspectBeat,
  basicPriceUsd = 49.99,
}: {
  onLicenseBeat: (beat: Beat, licenseSlug?: 'basic_lease' | 'exclusive_lease') => void;
  onInspectBeat?: (beat: Beat) => void;
  basicPriceUsd?: number;
  exclusivePriceUsd?: number;
  basicPrefix?: string;
  exclusivePrefix?: string;
}) {
  const {
    currentBeat,
    isPlaying,
    isShuffle,
    isRepeat,
    currentTime,
    duration,
    volume,
    togglePlay,
    toggleShuffle,
    toggleRepeat,
    seek,
    setVolume,
    playNext,
    playPrev,
  } = useAudioPlayer();

  const [lastVolume, setLastVolume] = useState(0.85);
  const [scrubbingProgress, setScrubbingProgress] = useState(false);
  const [scrubbingVolume, setScrubbingVolume] = useState(false);
  const progressRef = useRef<HTMLDivElement | null>(null);
  const volumeRef = useRef<HTMLDivElement | null>(null);

  if (!currentBeat) return null;

  const progressPct = duration > 0 ? Math.max(0, Math.min(100, (currentTime / duration) * 100)) : 0;
  const volumePct = Math.max(0, Math.min(100, volume * 100));

  const seekAtClientX = (clientX: number) => {
    const el = progressRef.current;
    if (!el || !duration) return;
    const rect = el.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    seek(ratio * duration);
  };

  const setVolumeAtClientX = (clientX: number) => {
    const el = volumeRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    setVolume(ratio);
  };

  const handleToggleMute = () => {
    if (volume > 0) {
      setLastVolume(volume);
      setVolume(0);
    } else {
      setVolume(lastVolume > 0 ? lastVolume : 0.85);
    }
  };

  const VolumeIcon = volume === 0 ? VolumeX : volume < 0.5 ? Volume1 : Volume2;

  return (
    <div
      className="no-print fixed bottom-0 inset-x-0 z-40 border-t border-[var(--border)]/80 backdrop-blur-2xl"
      style={{ backgroundColor: 'color-mix(in srgb, var(--bg) 94%, #000000)' }}
      role="region"
      aria-label="Audio player"
    >
      {/* Mobile ultra-thin top progress line (Spotify mobile style) */}
      <div className="sm:hidden h-[2px] w-full bg-[var(--border)]/60">
        <div
          className="h-full transition-[width] duration-100"
          style={{ width: `${progressPct}%`, backgroundColor: 'var(--accent)' }}
        />
      </div>

      <div className="h-[72px] sm:h-[82px] px-3 sm:px-5 max-w-[1600px] mx-auto flex items-center justify-between gap-3 sm:gap-4">
        {/* LEFT: Track Cover & Metadata */}
        <div className="flex items-center gap-3 min-w-0 flex-1 md:flex-none md:w-[30%] md:max-w-[360px]">
          <button
            type="button"
            onClick={() => onInspectBeat?.(currentBeat)}
            className="w-12 h-12 sm:w-14 sm:h-14 rounded-md overflow-hidden border border-[var(--border)] bg-[var(--surface)] shrink-0 shadow-md cursor-pointer group"
            title="View track details & license terms"
          >
            <img
              src={currentBeat.cover_url}
              alt={currentBeat.title}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
            />
          </button>

          <div className="min-w-0">
            <button
              type="button"
              onClick={() => onInspectBeat?.(currentBeat)}
              className="block text-left text-[13px] sm:text-sm font-semibold text-[var(--text)] hover:underline truncate max-w-full cursor-pointer"
              title={currentBeat.title}
            >
              {currentBeat.title}
            </button>
            <div className="text-[11px] text-[var(--muted)] font-mono-tabular truncate mt-0.5">
              {currentBeat.bpm} BPM · {currentBeat.musical_key}
            </div>
          </div>

          {onInspectBeat && (
            <button
              type="button"
              onClick={() => onInspectBeat(currentBeat)}
              className="hidden lg:inline-flex p-1.5 text-[var(--muted)] hover:text-[var(--text)] transition-colors cursor-pointer shrink-0"
              title="Track details & license terms"
              aria-label="Track details"
            >
              <Info size={15} />
            </button>
          )}
        </div>

        {/* CENTER: Spotify Transport + Progress Bar */}
        <div className="hidden sm:flex flex-col items-center justify-center gap-1.5 flex-1 max-w-[640px] min-w-0">
          {/* Transport Buttons */}
          <div className="flex items-center justify-center gap-4">
            <button
              type="button"
              onClick={toggleShuffle}
              className="relative p-1 transition-colors cursor-pointer"
              style={{ color: isShuffle ? 'var(--accent)' : 'var(--muted)' }}
              title={isShuffle ? 'Shuffle: On' : 'Shuffle: Off'}
              aria-label="Toggle shuffle"
              aria-pressed={isShuffle}
            >
              <Shuffle size={15} />
              {isShuffle && (
                <span
                  className="w-1 h-1 rounded-full absolute -bottom-1 left-1/2 -translate-x-1/2"
                  style={{ backgroundColor: 'var(--accent)' }}
                />
              )}
            </button>

            <button
              type="button"
              onClick={playPrev}
              className="p-1 text-[var(--muted)] hover:text-[var(--text)] transition-colors cursor-pointer"
              title="Previous track (or restart)"
              aria-label="Previous track"
            >
              <SkipBack size={18} fill="currentColor" />
            </button>

            <button
              type="button"
              onClick={togglePlay}
              className="w-9 h-9 rounded-full bg-[#ffffff] text-[#050505] flex items-center justify-center hover:scale-105 active:scale-95 transition-transform shadow-md cursor-pointer"
              aria-label={isPlaying ? 'Pause' : 'Play'}
            >
              {isPlaying ? (
                <Pause size={17} fill="currentColor" />
              ) : (
                <Play size={17} fill="currentColor" className="ml-0.5" />
              )}
            </button>

            <button
              type="button"
              onClick={playNext}
              className="p-1 text-[var(--muted)] hover:text-[var(--text)] transition-colors cursor-pointer"
              title="Next track"
              aria-label="Next track"
            >
              <SkipForward size={18} fill="currentColor" />
            </button>

            <button
              type="button"
              onClick={toggleRepeat}
              className="relative p-1 transition-colors cursor-pointer"
              style={{ color: isRepeat ? 'var(--accent)' : 'var(--muted)' }}
              title={isRepeat ? 'Repeat: On' : 'Repeat: Off'}
              aria-label="Toggle repeat"
              aria-pressed={isRepeat}
            >
              <Repeat size={15} />
              {isRepeat && (
                <span
                  className="w-1 h-1 rounded-full absolute -bottom-1 left-1/2 -translate-x-1/2"
                  style={{ backgroundColor: 'var(--accent)' }}
                />
              )}
            </button>
          </div>

          {/* Progress Track Row */}
          <div className="w-full flex items-center gap-2.5">
            <span className="text-[11px] font-mono-tabular text-[var(--muted)] w-9 text-right select-none">
              {formatTime(currentTime)}
            </span>

            <div
              ref={progressRef}
              onPointerDown={(e) => {
                setScrubbingProgress(true);
                e.currentTarget.setPointerCapture(e.pointerId);
                seekAtClientX(e.clientX);
              }}
              onPointerMove={(e) => {
                if (!scrubbingProgress) return;
                seekAtClientX(e.clientX);
              }}
              onPointerUp={(e) => {
                setScrubbingProgress(false);
                try {
                  e.currentTarget.releasePointerCapture(e.pointerId);
                } catch {
                  // Ignore
                }
              }}
              className="group relative flex-1 h-4 flex items-center cursor-pointer touch-none select-none"
              role="slider"
              aria-label="Audio playback progress"
              aria-valuemin={0}
              aria-valuemax={Math.round(duration)}
              aria-valuenow={Math.round(currentTime)}
            >
              <div className="w-full h-1 rounded-full bg-white/20 overflow-hidden relative">
                <div
                  className="h-full rounded-full transition-[background-color] duration-150"
                  style={{
                    width: `${progressPct}%`,
                    backgroundColor: scrubbingProgress ? 'var(--accent)' : '#ffffff',
                  }}
                />
              </div>
              {/* Spotify hover/scrub green track highlight + white knob */}
              <div
                className="pointer-events-none absolute left-0 h-1 rounded-full opacity-0 group-hover:opacity-100 transition-opacity"
                style={{
                  width: `${progressPct}%`,
                  backgroundColor: 'var(--accent)',
                }}
              />
              <div
                className={`pointer-events-none absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-3 h-3 rounded-full bg-white shadow-md transition-opacity ${
                  scrubbingProgress ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
                }`}
                style={{ left: `${progressPct}%` }}
              />
            </div>

            <span className="text-[11px] font-mono-tabular text-[var(--muted)] w-9 select-none">
              {formatTime(duration)}
            </span>
          </div>
        </div>

        {/* RIGHT: Mobile Play/Next + Volume Slider + License CTA */}
        <div className="flex items-center justify-end gap-2.5 sm:gap-3.5 shrink-0 md:w-[30%] md:max-w-[360px]">
          {/* Mobile quick transport */}
          <div className="flex sm:hidden items-center gap-1.5">
            <button
              type="button"
              onClick={togglePlay}
              className="w-9 h-9 rounded-full bg-[#ffffff] text-[#050505] flex items-center justify-center active:scale-95 transition-transform cursor-pointer"
              aria-label={isPlaying ? 'Pause' : 'Play'}
            >
              {isPlaying ? (
                <Pause size={16} fill="currentColor" />
              ) : (
                <Play size={16} fill="currentColor" className="ml-0.5" />
              )}
            </button>
            <button
              type="button"
              onClick={playNext}
              className="p-1.5 text-[var(--muted)] hover:text-[var(--text)] cursor-pointer"
              aria-label="Next track"
            >
              <SkipForward size={17} fill="currentColor" />
            </button>
          </div>

          {/* License CTA */}
          {currentBeat.status === 'published' && (
            <button
              type="button"
              disabled={currentBeat.is_reserved}
              onClick={() => onLicenseBeat(currentBeat, 'basic_lease')}
              className="pro-btn-primary inline-flex items-center gap-1.5 px-3 sm:px-3.5 py-2 text-[11px] sm:text-xs font-bold rounded-full whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40"
            >
              <ShoppingBag size={13} />
              <span className="hidden md:inline">License ${basicPriceUsd.toFixed(2)}</span>
              <span className="md:hidden">${basicPriceUsd.toFixed(2)}</span>
            </button>
          )}

          {/* Spotify-style Volume Control */}
          <div className="hidden md:flex items-center gap-2 w-28 lg:w-32 shrink-0">
            <button
              type="button"
              onClick={handleToggleMute}
              className="text-[var(--muted)] hover:text-[var(--text)] transition-colors cursor-pointer shrink-0"
              title={volume === 0 ? 'Unmute' : 'Mute'}
              aria-label={volume === 0 ? 'Unmute' : 'Mute'}
            >
              <VolumeIcon size={17} />
            </button>
            <div
              ref={volumeRef}
              onPointerDown={(e) => {
                setScrubbingVolume(true);
                e.currentTarget.setPointerCapture(e.pointerId);
                setVolumeAtClientX(e.clientX);
              }}
              onPointerMove={(e) => {
                if (!scrubbingVolume) return;
                setVolumeAtClientX(e.clientX);
              }}
              onPointerUp={(e) => {
                setScrubbingVolume(false);
                try {
                  e.currentTarget.releasePointerCapture(e.pointerId);
                } catch {
                  // Ignore
                }
              }}
              className="group relative flex-1 h-4 flex items-center cursor-pointer touch-none select-none"
              role="slider"
              aria-label="Playback volume"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(volumePct)}
            >
              <div className="w-full h-1 rounded-full bg-white/20 overflow-hidden relative">
                <div
                  className="h-full rounded-full"
                  style={{
                    width: `${volumePct}%`,
                    backgroundColor: scrubbingVolume ? 'var(--accent)' : '#ffffff',
                  }}
                />
              </div>
              <div
                className="pointer-events-none absolute left-0 h-1 rounded-full opacity-0 group-hover:opacity-100 transition-opacity"
                style={{
                  width: `${volumePct}%`,
                  backgroundColor: 'var(--accent)',
                }}
              />
              <div
                className={`pointer-events-none absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-3 h-3 rounded-full bg-white shadow-md transition-opacity ${
                  scrubbingVolume ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
                }`}
                style={{ left: `${volumePct}%` }}
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

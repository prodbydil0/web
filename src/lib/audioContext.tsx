import React, { createContext, useContext, useEffect, useRef, useState, useCallback } from 'react';
import type { Beat } from '../types';

interface AudioContextValue {
  currentBeat: Beat | null;
  isPlaying: boolean;
  isExpanded: boolean;
  isShuffle: boolean;
  isRepeat: boolean;
  currentTime: number;
  duration: number;
  volume: number;
  playlist: Beat[];
  setPlaylist: (beats: Beat[]) => void;
  setExpanded: (expanded: boolean) => void;
  toggleExpanded: () => void;
  toggleShuffle: () => void;
  toggleRepeat: () => void;
  playBeat: (beat: Beat, list?: Beat[], options?: { expand?: boolean }) => void;
  togglePlay: () => void;
  seek: (time: number) => void;
  setVolume: (vol: number) => void;
  playNext: () => void;
  playPrev: () => void;
  closePlayer: () => void;
  audioError: string | null;
}

const AudioPlayerContext = createContext<AudioContextValue | null>(null);

export function AudioPlayerProvider({ children }: { children: React.ReactNode }) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playlist, setPlaylist] = useState<Beat[]>([]);
  const [currentBeat, setCurrentBeat] = useState<Beat | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isExpanded, setExpanded] = useState(false);
  const [isShuffle, setIsShuffle] = useState(false);
  const [isRepeat, setIsRepeat] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolumeState] = useState(0.85);
  const [audioError, setAudioError] = useState<string | null>(null);

  useEffect(() => {
    const audio = new Audio();
    audio.preload = 'metadata';
    audio.volume = 0.85;
    // Crucial for iOS Safari inline playback
    audio.setAttribute('playsinline', 'true');
    audioRef.current = audio;

    const onTimeUpdate = () => setCurrentTime(audio.currentTime || 0);
    const onLoadedMetadata = () => setDuration(audio.duration || 0);
    const onPlay = () => {
      setIsPlaying(true);
      setAudioError(null);
    };
    const onPause = () => setIsPlaying(false);
    const onError = () => {
      setIsPlaying(false);
      setAudioError('Preview audio could not be decoded.');
    };

    audio.addEventListener('timeupdate', onTimeUpdate);
    audio.addEventListener('loadedmetadata', onLoadedMetadata);
    audio.addEventListener('play', onPlay);
    audio.addEventListener('pause', onPause);
    audio.addEventListener('error', onError);

    return () => {
      audio.pause();
      audio.removeEventListener('timeupdate', onTimeUpdate);
      audio.removeEventListener('loadedmetadata', onLoadedMetadata);
      audio.removeEventListener('play', onPlay);
      audio.removeEventListener('pause', onPause);
      audio.removeEventListener('error', onError);
    };
  }, []);

  const toggleExpanded = useCallback(() => {
    setExpanded((prev) => !prev);
  }, []);

  const toggleShuffle = useCallback(() => {
    setIsShuffle((prev) => !prev);
  }, []);

  const toggleRepeat = useCallback(() => {
    setIsRepeat((prev) => !prev);
  }, []);

  const playBeat = useCallback(
    (beat: Beat, list?: Beat[], options?: { expand?: boolean }) => {
      if (list) setPlaylist(list);
      if (options?.expand) setExpanded(true);
      const audio = audioRef.current;
      if (!audio) return;

      if (currentBeat?.id === beat.id) {
        if (options?.expand) {
          setExpanded(true);
          if (audio.paused) {
            audio.play().catch(() => setAudioError('Tap play again to start audio on this device.'));
          }
          return;
        }
        if (audio.paused) {
          audio.play().catch(() => setAudioError('Tap play again to start audio on this device.'));
        } else {
          audio.pause();
        }
        return;
      }

      setAudioError(null);
      setCurrentBeat(beat);
      setCurrentTime(0);
      audio.src = beat.preview_audio_url;
      audio.load();
      audio.play().catch(() => {
        setIsPlaying(false);
      });
    },
    [currentBeat],
  );

  const togglePlay = useCallback(() => {
    const audio = audioRef.current;
    if (!audio || !currentBeat) return;
    if (audio.paused) {
      audio.play().catch(() => setAudioError('Audio playback blocked by browser autoplay policy.'));
    } else {
      audio.pause();
    }
  }, [currentBeat]);

  const seek = useCallback((time: number) => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.currentTime = Math.max(0, Math.min(time, audio.duration || time));
    setCurrentTime(audio.currentTime);
  }, []);

  const setVolume = useCallback((vol: number) => {
    const clamped = Math.max(0, Math.min(1, vol));
    setVolumeState(clamped);
    if (audioRef.current) audioRef.current.volume = clamped;
  }, []);

  const closePlayer = useCallback(() => {
    const audio = audioRef.current;
    if (audio) {
      audio.pause();
    }
    setIsPlaying(false);
    setExpanded(false);
    setCurrentBeat(null);
    setCurrentTime(0);
    setDuration(0);
  }, []);

  const playNext = useCallback(() => {
    if (!currentBeat || playlist.length === 0) return;
    if (isShuffle && playlist.length > 1) {
      const others = playlist.filter((b) => b.id !== currentBeat.id);
      const next = others[Math.floor(Math.random() * others.length)];
      if (next) playBeat(next);
      return;
    }
    const idx = playlist.findIndex((b) => b.id === currentBeat.id);
    const next = playlist[(idx + 1) % playlist.length];
    if (next) playBeat(next);
  }, [currentBeat, playlist, isShuffle, playBeat]);

  const playPrev = useCallback(() => {
    const audio = audioRef.current;
    if (!currentBeat) return;
    // Spotify behavior: if past 3 seconds, restart current track
    if (audio && audio.currentTime > 3) {
      audio.currentTime = 0;
      setCurrentTime(0);
      return;
    }
    if (playlist.length === 0) return;
    const idx = playlist.findIndex((b) => b.id === currentBeat.id);
    const prev = playlist[(idx - 1 + playlist.length) % playlist.length];
    if (prev) playBeat(prev);
  }, [currentBeat, playlist, playBeat]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    const onEnded = () => {
      if (isRepeat) {
        audio.currentTime = 0;
        setCurrentTime(0);
        audio.play().catch(() => setIsPlaying(false));
      } else {
        playNext();
      }
    };
    audio.addEventListener('ended', onEnded);
    return () => audio.removeEventListener('ended', onEnded);
  }, [isRepeat, playNext]);

  return (
    <AudioPlayerContext.Provider
      value={{
        currentBeat,
        isPlaying,
        isExpanded,
        isShuffle,
        isRepeat,
        currentTime,
        duration,
        volume,
        playlist,
        setPlaylist,
        setExpanded,
        toggleExpanded,
        toggleShuffle,
        toggleRepeat,
        playBeat,
        togglePlay,
        seek,
        setVolume,
        playNext,
        playPrev,
        closePlayer,
        audioError,
      }}
    >
      {children}
    </AudioPlayerContext.Provider>
  );
}

export function useAudioPlayer() {
  const ctx = useContext(AudioPlayerContext);
  if (!ctx) throw new Error('useAudioPlayer must be used inside AudioPlayerProvider');
  return ctx;
}

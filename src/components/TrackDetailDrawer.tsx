import React, { useState } from 'react';
import { X, Play, Pause, Check, Share2, ShieldCheck, Music2 } from 'lucide-react';
import type { Beat, LicenseConfig } from '../types';
import { useAudioPlayer } from '../lib/audioContext';

interface TrackDetailDrawerProps {
  beat: Beat | null;
  onClose: () => void;
  licenses: LicenseConfig[];
  onSelectLicense: (beat: Beat, licenseSlug: 'basic_lease' | 'exclusive_lease') => void;
  basicPrefix?: string;
  exclusivePrefix?: string;
}

export function TrackDetailDrawer({
  beat,
  onClose,
  licenses,
  onSelectLicense,
  basicPrefix = 'Basic',
  exclusivePrefix = 'Exclusive',
}: TrackDetailDrawerProps) {
  const { currentBeat, isPlaying, playBeat, currentTime, duration, seek } = useAudioPlayer();
  const [copied, setCopied] = useState(false);

  if (!beat) return null;

  const isThisBeat = currentBeat?.id === beat.id;
  const playingThis = isThisBeat && isPlaying;
  const progressPct = isThisBeat && duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;

  const basicLic = licenses.find((l) => l.slug === 'basic_lease');
  const exclLic = licenses.find((l) => l.slug === 'exclusive_lease');

  const handleShare = async () => {
    const shareUrl = `${window.location.origin}/?track=${encodeURIComponent(beat.slug)}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback noop
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex justify-end" onClick={onClose}>
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl h-full overflow-y-auto border-l border-[var(--border)] bg-[var(--surface)] p-6 md:p-8 space-y-6 animate-drawer-in"
      >
        <div className="flex items-start justify-between gap-4 border-b border-[var(--border)] pb-4">
          <div>
            <div className="text-xs font-mono-tabular uppercase tracking-widest text-[var(--accent)]">
              {beat.genre} · {beat.bpm} BPM · {beat.musical_key}
            </div>
            <h2 className="font-display text-2xl font-bold text-[var(--text)] mt-1">{beat.title}</h2>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleShare}
              className="p-2 border border-[var(--border)] text-[var(--muted)] hover:text-[var(--text)] rounded-[var(--radius-btn)] cursor-pointer"
              title="Copy direct track link"
            >
              {copied ? <Check size={16} className="text-[var(--accent)]" /> : <Share2 size={16} />}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-2 border border-[var(--border)] text-[var(--muted)] hover:text-[var(--text)] rounded-[var(--radius-btn)] cursor-pointer"
              aria-label="Close track inspector"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        {/* Cover & Waveform */}
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-5 items-center">
          <div className="sm:col-span-6 aspect-[4/3] overflow-hidden border border-[var(--border)] rounded-[var(--radius-card)] bg-[var(--bg)] relative">
            <img
              src={beat.cover_url}
              alt={beat.title}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
            <button
              type="button"
              onClick={() => playBeat(beat)}
              className="pro-btn-primary absolute bottom-3 left-3 w-11 h-11 flex items-center justify-center cursor-pointer"
              aria-label={playingThis ? 'Pause track' : 'Play track'}
            >
              {playingThis ? <Pause size={18} /> : <Play size={18} className="ml-0.5" />}
            </button>
          </div>

          <div className="sm:col-span-6 space-y-3">
            <p className="text-sm text-[var(--muted)] leading-relaxed">{beat.description}</p>
            <div className="text-xs font-mono-tabular text-[var(--muted)]">
              Mood: <span className="text-[var(--text)]">{beat.mood}</span>
            </div>
            {beat.tags.length > 0 && (
              <div className="text-xs font-mono-tabular text-[var(--muted)]">
                Tags: {beat.tags.join(' · ')}
              </div>
            )}
            <div
              onClick={(e) => {
                if (!isThisBeat) {
                  playBeat(beat);
                  return;
                }
                if (!duration) return;
                const rect = e.currentTarget.getBoundingClientRect();
                seek(Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)) * duration);
              }}
              className="h-10 flex items-center gap-[2px] cursor-pointer pt-2"
              title="Click to play or scrub"
            >
              {(beat.waveform.length ? beat.waveform : Array(40).fill(0.5)).slice(0, 40).map((amp, idx, arr) => {
                const active = (idx / arr.length) * 100 <= progressPct;
                return (
                  <div
                    key={idx}
                    style={{
                      height: `${Math.max(18, Math.round(amp * 100))}%`,
                      backgroundColor: active ? 'var(--accent)' : 'var(--border)',
                    }}
                    className="flex-1 rounded-xs transition-colors"
                  />
                );
              })}
            </div>
          </div>
        </div>

        {/* License Options Side-by-Side */}
        <div className="space-y-3 pt-2 border-t border-[var(--border)]">
          <div className="text-xs font-mono-tabular uppercase tracking-wider text-[var(--muted)] flex items-center gap-2">
            <Music2 size={13} className="text-[var(--accent)]" />
            Choose Your Commercial License
          </div>

          {basicLic && (
            <div className="border border-[var(--border)] bg-[var(--bg)] p-4 rounded-[var(--radius-card)] space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <div className="font-display font-bold text-[var(--text)]">{basicLic.name}</div>
                  <div className="text-xs text-[var(--muted)]">{basicLic.terms.audio_streams_limit}</div>
                </div>
                <div className="font-mono-tabular text-xl font-bold text-[var(--accent)]">
                  ${basicLic.price_usd.toFixed(2)}
                </div>
              </div>
              <ul className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-xs text-[var(--muted)]">
                {basicLic.included_files.slice(0, 4).map((f) => (
                  <li key={f} className="flex items-center gap-1.5">
                    <Check size={12} className="text-[var(--accent)] shrink-0" />
                    <span>{f}</span>
                  </li>
                ))}
              </ul>
              <button
                type="button"
                disabled={beat.is_reserved}
                onClick={() => onSelectLicense(beat, 'basic_lease')}
                className="pro-btn-secondary w-full py-2.5 text-xs font-semibold cursor-pointer disabled:opacity-40"
              >
                {basicPrefix} — ${basicLic.price_usd.toFixed(2)} USD
              </button>
            </div>
          )}

          {exclLic && (
            <div
              className="border p-4 rounded-[var(--radius-card)] space-y-3"
              style={{
                borderColor: 'color-mix(in srgb, var(--accent-2) 55%, var(--border))',
                backgroundColor: 'color-mix(in srgb, var(--accent-2) 5%, var(--bg))',
              }}
            >
              <div className="flex items-center justify-between">
                <div>
                  <div className="font-display font-bold text-[var(--text)] flex items-center gap-1.5">
                    <ShieldCheck size={15} className="text-[var(--accent-2)]" />
                    {exclLic.name}
                  </div>
                  <div className="text-xs text-[var(--muted)]">
                    Unlimited streams · Automatic store removal upon purchase
                  </div>
                </div>
                <div className="font-mono-tabular text-xl font-bold text-[var(--accent-2)]">
                  ${exclLic.price_usd.toFixed(2)}
                </div>
              </div>
              <button
                type="button"
                disabled={beat.is_reserved}
                onClick={() => onSelectLicense(beat, 'exclusive_lease')}
                className="pro-btn-rose w-full py-2.5 text-xs font-bold cursor-pointer disabled:opacity-40"
              >
                {exclusivePrefix} — ${exclLic.price_usd.toFixed(2)} USD
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

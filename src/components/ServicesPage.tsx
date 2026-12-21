import React, { useState } from 'react';
import { Sliders, Disc3, Check, ArrowRight, Upload, FileAudio, X } from 'lucide-react';
import type { PendingServiceFile, PublicSiteConfig, ServiceConfig } from '../types';

const ALLOWED_AUDIO_EXTS = new Set(['.wav', '.mp3', '.zip', '.flac', '.aiff', '.aif', '.m4a']);
const MAX_FILE_BYTES = 150 * 1024 * 1024;

interface ServicesPageProps {
  services: ServiceConfig[];
  siteConfig: PublicSiteConfig;
  onStartServiceCheckout: (
    service: ServiceConfig,
    details: Record<string, string>,
    files?: PendingServiceFile[],
  ) => void;
}

export function ServicesPage({ services, siteConfig, onStartServiceCheckout }: ServicesPageProps) {
  const mixService = services.find((s) => s.slug === 'mix_master');
  const customService = services.find((s) => s.slug === 'custom_beat');

  const [mixForm, setMixForm] = useState({
    artistName: '',
    songTitle: '',
    referenceTracks: '',
    creativeDirection: '',
    additionalNotes: '',
  });
  const [mixFiles, setMixFiles] = useState<PendingServiceFile[]>([]);
  const [mixFileError, setMixFileError] = useState<string | null>(null);
  const [mixDragActive, setMixDragActive] = useState(false);

  const addMixFiles = (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setMixFileError(null);
    const accepted: PendingServiceFile[] = [];
    for (const file of Array.from(fileList)) {
      const ext = file.name.includes('.') ? `.${file.name.split('.').pop()!.toLowerCase()}` : '';
      if (!ALLOWED_AUDIO_EXTS.has(ext)) {
        setMixFileError(`"${file.name}" skipped — allowed formats: WAV, MP3, ZIP, FLAC, AIFF, M4A.`);
        continue;
      }
      if (file.size > MAX_FILE_BYTES) {
        setMixFileError(`"${file.name}" exceeds the 150 MB per-file limit.`);
        continue;
      }
      accepted.push({
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
        file,
        fileRole: 'vocal_stems',
      });
    }
    if (accepted.length > 0) {
      setMixFiles((prev) => [...prev, ...accepted]);
    }
  };

  const [customForm, setCustomForm] = useState({
    artistName: '',
    preferredGenre: 'Melodic Trap / Atmospheric',
    artistInspiration: '',
    referenceTracks: '',
    preferredBpm: '140',
    preferredKey: 'F# Minor',
    mood: 'Late-Night · Analog Warmth',
    creativeDirection: '',
    additionalNotes: '',
  });

  return (
    <div className="max-w-[1280px] mx-auto px-5 md:px-8 py-14 space-y-16 pb-32 animate-reveal-up">
      {/* Header */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-end border-b border-[var(--border)] pb-10">
        <div className="lg:col-span-8">
          <div className="text-xs font-mono-tabular uppercase tracking-widest text-[var(--accent)]">
            {siteConfig.services_page_kicker || 'Audio Engineering & Bespoke Production'}
          </div>
          <h1 className="font-display text-3xl md:text-5xl font-extrabold text-[var(--text)] mt-2 leading-tight">
            {siteConfig.services_page_headline || 'Professional Studio Services'}
          </h1>
          <p className="text-[var(--muted)] text-base mt-4 max-w-2xl leading-relaxed">
            {siteConfig.services_page_intro ||
              'Dedicated project workflows engineered independently from beat leasing. Submit your sonic direction, upload stems after confirmation, and track every stage from intake to final master delivery.'}
          </p>
        </div>
        <div className="lg:col-span-4 text-xs font-mono-tabular text-[var(--muted)] lg:text-right">
          Separate Project Pipeline · Direct Producer Execution
        </div>
      </div>

      {/* Service 1: Mix & Master */}
      {mixService && (
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 border border-[var(--border)] bg-[var(--surface)] rounded-[var(--radius-card)] p-6 md:p-10">
          <div className="lg:col-span-5 space-y-6">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 bg-[var(--surface-alt)] border border-[var(--border)] rounded-[var(--radius-btn)] flex items-center justify-center">
                <Sliders size={18} className="text-[var(--accent)]" />
              </div>
              <div>
                <div className="text-xs font-mono-tabular text-[var(--muted)]">01. ENGINEERING</div>
                <h2 className="font-display text-2xl font-bold text-[var(--text)]">{mixService.name}</h2>
              </div>
            </div>

            <div className="font-mono-tabular text-3xl font-bold text-[var(--accent)]">
              ${mixService.price_usd.toFixed(2)} <span className="text-xs text-[var(--muted)] font-normal">USD</span>
            </div>

            <p className="text-sm text-[var(--muted)] leading-relaxed">{mixService.description}</p>

            <div className="space-y-3 pt-4 border-t border-[var(--border)] text-xs text-[var(--muted)]">
              <div>
                <span className="text-[var(--text)] font-semibold block">Turnaround Policy</span>
                <span>{mixService.turnaround_text}</span>
              </div>
              <div>
                <span className="text-[var(--text)] font-semibold block">Revisions</span>
                <span>{mixService.revisions_text}</span>
              </div>
              <div>
                <span className="text-[var(--text)] font-semibold block">Supported File Formats</span>
                <span>{mixService.supported_formats_text}</span>
              </div>
              <div>
                <span className="text-[var(--text)] font-semibold block">Delivery Conditions</span>
                <span>{mixService.delivery_conditions_text}</span>
              </div>
            </div>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              onStartServiceCheckout(mixService, mixForm, mixFiles);
            }}
            className="lg:col-span-7 space-y-4 border-t lg:border-t-0 lg:border-l border-[var(--border)] pt-6 lg:pt-0 lg:pl-8"
          >
            <div className="text-xs font-mono-tabular uppercase tracking-wider text-[var(--text)]">
              Project Intake Brief &amp; Audio Upload
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs text-[var(--muted)] mb-1.5">Artist Name</label>
                <input
                  type="text"
                  required
                  value={mixForm.artistName}
                  onChange={(e) => setMixForm({ ...mixForm, artistName: e.target.value })}
                  placeholder="Your Artist Name"
                  className="pro-input w-full px-3.5 py-2.5 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs text-[var(--muted)] mb-1.5">Song Title</label>
                <input
                  type="text"
                  required
                  value={mixForm.songTitle}
                  onChange={(e) => setMixForm({ ...mixForm, songTitle: e.target.value })}
                  placeholder="Track Title"
                  className="pro-input w-full px-3.5 py-2.5 text-sm"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs text-[var(--muted)] mb-1.5">
                Reference Tracks (Links or Song Titles)
              </label>
              <input
                type="text"
                value={mixForm.referenceTracks}
                onChange={(e) => setMixForm({ ...mixForm, referenceTracks: e.target.value })}
                placeholder="e.g. Clean analog vocal chain similar to..."
                className="pro-input w-full px-3.5 py-2.5 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs text-[var(--muted)] mb-1.5">Creative Direction &amp; Vocal Notes</label>
              <textarea
                rows={3}
                required
                value={mixForm.creativeDirection}
                onChange={(e) => setMixForm({ ...mixForm, creativeDirection: e.target.value })}
                placeholder="Describe vocal presence, autotune/FX preferences, ad-lib panning, and loudness goals."
                className="pro-input w-full px-3.5 py-2.5 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs text-[var(--muted)] mb-1.5">Additional Instructions</label>
              <input
                type="text"
                value={mixForm.additionalNotes}
                onChange={(e) => setMixForm({ ...mixForm, additionalNotes: e.target.value })}
                placeholder="Optional BPM, key, or stem arrangement details"
                className="pro-input w-full px-3.5 py-2.5 text-sm"
              />
            </div>

            {/* Audio Files Upload (Vocal Stems / Instrumental / Reference) */}
            <div className="space-y-2.5 pt-1">
              <div className="flex items-center justify-between gap-2">
                <label className="block text-xs text-[var(--muted)]">
                  Audio Files (Vocal Stems, Instrumental, or Reference)
                </label>
                <span className="text-[11px] font-mono-tabular text-[var(--muted)]">
                  WAV · MP3 · ZIP · FLAC (max 150 MB each)
                </span>
              </div>

              <label
                onDragOver={(e) => {
                  e.preventDefault();
                  setMixDragActive(true);
                }}
                onDragLeave={() => setMixDragActive(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setMixDragActive(false);
                  addMixFiles(e.dataTransfer.files);
                }}
                className={`flex flex-col sm:flex-row items-center justify-center gap-3 p-4 border border-dashed rounded-[var(--radius-btn)] cursor-pointer transition-colors ${
                  mixDragActive
                    ? 'border-[var(--accent)] bg-[var(--surface-alt)]'
                    : 'border-[var(--border)] bg-[var(--bg)] hover:border-[var(--accent)]'
                }`}
              >
                <Upload size={18} className="text-[var(--accent)] shrink-0" />
                <div className="text-center sm:text-left">
                  <div className="text-xs font-semibold text-[var(--text)]">
                    Click to attach audio files or drag &amp; drop here
                  </div>
                  <div className="text-[11px] text-[var(--muted)]">
                    Files upload securely to your order right when you proceed to checkout (you can also add more later in Orders).
                  </div>
                </div>
                <input
                  type="file"
                  multiple
                  accept=".wav,.mp3,.zip,.flac,.aiff,.aif,.m4a"
                  onChange={(e) => {
                    addMixFiles(e.target.files);
                    e.target.value = '';
                  }}
                  className="hidden"
                />
              </label>

              {mixFileError && (
                <div className="text-xs text-[var(--accent-2)]">{mixFileError}</div>
              )}

              {mixFiles.length > 0 && (
                <div className="space-y-2">
                  {mixFiles.map((item) => (
                    <div
                      key={item.id}
                      className="flex flex-wrap items-center justify-between gap-2.5 px-3 py-2 bg-[var(--bg)] border border-[var(--border)] rounded-[var(--radius-btn)] text-xs"
                    >
                      <div className="flex items-center gap-2 min-w-0 flex-1">
                        <FileAudio size={14} className="text-[var(--accent)] shrink-0" />
                        <span className="text-[var(--text)] truncate">{item.file.name}</span>
                        <span className="font-mono-tabular text-[11px] text-[var(--muted)] shrink-0">
                          {(item.file.size / (1024 * 1024)).toFixed(2)} MB
                        </span>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <select
                          value={item.fileRole}
                          onChange={(e) =>
                            setMixFiles((prev) =>
                              prev.map((f) =>
                                f.id === item.id
                                  ? { ...f, fileRole: e.target.value as PendingServiceFile['fileRole'] }
                                  : f,
                              ),
                            )
                          }
                          aria-label={`File type for ${item.file.name}`}
                          className="pro-input px-2 py-1 text-[11px]"
                        >
                          <option value="vocal_stems">Vocal Stems</option>
                          <option value="instrumental">Instrumental</option>
                          <option value="reference">Reference Track</option>
                        </select>
                        <button
                          type="button"
                          onClick={() => setMixFiles((prev) => prev.filter((f) => f.id !== item.id))}
                          className="p-1 text-[var(--muted)] hover:text-[var(--accent-2)] cursor-pointer"
                          aria-label={`Remove ${item.file.name}`}
                        >
                          <X size={14} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <button
              type="submit"
              className="pro-btn-primary w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3 text-xs font-bold uppercase tracking-wider cursor-pointer"
            >
              <span>Proceed to Mix &amp; Master Checkout — ${mixService.price_usd.toFixed(2)}</span>
              <ArrowRight size={14} />
            </button>
          </form>
        </section>
      )}

      {/* Service 2: Custom Beat Lease */}
      {customService && (
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 border border-[var(--border)] bg-[var(--surface)] rounded-[var(--radius-card)] p-6 md:p-10">
          <div className="lg:col-span-5 space-y-6">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 bg-[var(--surface-alt)] border border-[var(--border)] rounded-[var(--radius-btn)] flex items-center justify-center">
                <Disc3 size={18} className="text-[var(--accent-2)]" />
              </div>
              <div>
                <div className="text-xs font-mono-tabular text-[var(--muted)]">02. BESPOKE PRODUCTION</div>
                <h2 className="font-display text-2xl font-bold text-[var(--text)]">{customService.name}</h2>
              </div>
            </div>

            <div className="font-mono-tabular text-3xl font-bold text-[var(--accent-2)]">
              ${customService.price_usd.toFixed(2)} <span className="text-xs text-[var(--muted)] font-normal">USD</span>
            </div>

            <p className="text-sm text-[var(--muted)] leading-relaxed">{customService.description}</p>

            <ul className="space-y-2 text-xs text-[var(--muted)] pt-3 border-t border-[var(--border)]">
              <li className="flex items-start gap-2">
                <Check size={14} className="text-[var(--accent)] shrink-0 mt-0.5" />
                <span>{customService.exclusivity_text}</span>
              </li>
              <li className="flex items-start gap-2">
                <Check size={14} className="text-[var(--accent)] shrink-0 mt-0.5" />
                <span>{customService.publishing_terms_text}</span>
              </li>
              <li className="flex items-start gap-2">
                <Check size={14} className="text-[var(--accent)] shrink-0 mt-0.5" />
                <span>{customService.delivery_conditions_text}</span>
              </li>
            </ul>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              onStartServiceCheckout(customService, customForm);
            }}
            className="lg:col-span-7 space-y-4 border-t lg:border-t-0 lg:border-l border-[var(--border)] pt-6 lg:pt-0 lg:pl-8"
          >
            <div className="text-xs font-mono-tabular uppercase tracking-wider text-[var(--text)]">
              Custom Production Specification
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs text-[var(--muted)] mb-1.5">Artist Name</label>
                <input
                  type="text"
                  required
                  value={customForm.artistName}
                  onChange={(e) => setCustomForm({ ...customForm, artistName: e.target.value })}
                  placeholder="Your Artist Name"
                  className="pro-input w-full px-3.5 py-2.5 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs text-[var(--muted)] mb-1.5">Preferred Genre / Sub-Style</label>
                <input
                  type="text"
                  required
                  value={customForm.preferredGenre}
                  onChange={(e) => setCustomForm({ ...customForm, preferredGenre: e.target.value })}
                  className="pro-input w-full px-3.5 py-2.5 text-sm"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs text-[var(--muted)] mb-1.5">Preferred BPM</label>
                <input
                  type="text"
                  value={customForm.preferredBpm}
                  onChange={(e) => setCustomForm({ ...customForm, preferredBpm: e.target.value })}
                  className="pro-input w-full px-3.5 py-2.5 text-sm font-mono-tabular"
                />
              </div>
              <div>
                <label className="block text-xs text-[var(--muted)] mb-1.5">Preferred Key</label>
                <input
                  type="text"
                  value={customForm.preferredKey}
                  onChange={(e) => setCustomForm({ ...customForm, preferredKey: e.target.value })}
                  className="pro-input w-full px-3.5 py-2.5 text-sm font-mono-tabular"
                />
              </div>
              <div>
                <label className="block text-xs text-[var(--muted)] mb-1.5">Mood</label>
                <input
                  type="text"
                  value={customForm.mood}
                  onChange={(e) => setCustomForm({ ...customForm, mood: e.target.value })}
                  className="pro-input w-full px-3.5 py-2.5 text-sm"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs text-[var(--muted)] mb-1.5">Artist Inspiration</label>
                <input
                  type="text"
                  value={customForm.artistInspiration}
                  onChange={(e) => setCustomForm({ ...customForm, artistInspiration: e.target.value })}
                  placeholder="Sonic texture / aesthetic direction"
                  className="pro-input w-full px-3.5 py-2.5 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs text-[var(--muted)] mb-1.5">Reference Tracks</label>
                <input
                  type="text"
                  value={customForm.referenceTracks}
                  onChange={(e) => setCustomForm({ ...customForm, referenceTracks: e.target.value })}
                  placeholder="URLs or track names (optional files after payment)"
                  className="pro-input w-full px-3.5 py-2.5 text-sm"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs text-[var(--muted)] mb-1.5">
                Creative Direction &amp; Arrangement Notes
              </label>
              <textarea
                rows={3}
                required
                value={customForm.creativeDirection}
                onChange={(e) => setCustomForm({ ...customForm, creativeDirection: e.target.value })}
                placeholder="Outline intro build, drop intensity, instrumentation (synths, 808s, analog drums), and song structure."
                className="pro-input w-full px-3.5 py-2.5 text-sm"
              />
            </div>

            <button
              type="submit"
              className="pro-btn-rose w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3 text-xs font-bold uppercase tracking-wider cursor-pointer"
            >
              <span>Order Custom Beat Lease — ${customService.price_usd.toFixed(2)}</span>
              <ArrowRight size={14} />
            </button>
          </form>
        </section>
      )}
    </div>
  );
}

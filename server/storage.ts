import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { ZipArchive } from 'archiver';

const ROOT_DIR = process.cwd();
export const STORAGE_BASE_DIR = path.resolve(
  ROOT_DIR,
  process.env.STORAGE_DIR || './storage/private',
);
export const PRIVATE_BEATS_DIR = path.join(STORAGE_BASE_DIR, 'beats');
export const PRIVATE_UPLOADS_DIR = path.join(STORAGE_BASE_DIR, 'uploads');
export const PRIVATE_DELIVERABLES_DIR = path.join(STORAGE_BASE_DIR, 'deliverables');
export const PUBLIC_UPLOADS_DIR = path.resolve(ROOT_DIR, './public/uploads');

export function ensureStorageDirectories(): void {
  for (const dir of [
    STORAGE_BASE_DIR,
    PRIVATE_BEATS_DIR,
    PRIVATE_UPLOADS_DIR,
    PRIVATE_DELIVERABLES_DIR,
    PUBLIC_UPLOADS_DIR,
  ]) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

/**
 * Resolves a stored file path and verifies strict containment inside baseDir.
 */
export function resolveConfinedPath(baseDir: string, relativePath: string): string {
  const normalizedBase = path.resolve(baseDir);
  const resolved = path.resolve(normalizedBase, relativePath);
  if (!resolved.startsWith(normalizedBase + path.sep) && resolved !== normalizedBase) {
    throw new Error('Access denied: path escapes storage boundary.');
  }
  return resolved;
}

/**
 * Generates a realistic dark futuristic synth+808 WAV audio buffer procedurally.
 * Allows instant audio preview playback and valid WAV downloads even for seeded beats.
 */
export function synthesizeBeatWavBuffer(options: {
  bpm: number;
  rootMidi: number;
  durationSeconds: number;
  isPreview?: boolean;
  seed?: number;
}): Buffer {
  const sampleRate = 22050;
  const numChannels = 1;
  const bitsPerSample = 16;
  const totalSamples = Math.floor(sampleRate * options.durationSeconds);
  const dataSize = totalSamples * numChannels * (bitsPerSample / 8);
  const buffer = Buffer.alloc(44 + dataSize);

  // RIFF WAV Header
  buffer.write('RIFF', 0);
  buffer.writeUInt32LE(36 + dataSize, 4);
  buffer.write('WAVE', 8);
  buffer.write('fmt ', 12);
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20); // PCM
  buffer.writeUInt16LE(numChannels, 22);
  buffer.writeUInt32LE(sampleRate, 24);
  buffer.writeUInt32LE(sampleRate * numChannels * (bitsPerSample / 8), 28);
  buffer.writeUInt16LE(numChannels * (bitsPerSample / 8), 32);
  buffer.writeUInt16LE(bitsPerSample, 34);
  buffer.write('data', 36);
  buffer.writeUInt32LE(dataSize, 40);

  const beatPeriod = 60 / Math.max(80, Math.min(200, options.bpm));
  const seedOffset = (options.seed || 1) * 1.37;
  const rootFreq = 440 * Math.pow(2, (options.rootMidi - 69) / 12);
  const minorIntervals = [0, 3, 7, 10, 12, 15, 7, 5];

  for (let i = 0; i < totalSamples; i++) {
    const t = i / sampleRate;
    const beatPos = t / beatPeriod;
    const barBeat = beatPos % 4;
    const step = Math.floor(beatPos * 2) % 8;
    const stepFrac = (beatPos * 2) % 1;

    // 1. Sub-808 bass kick on beats 0, 1.5, 2.5
    let kick = 0;
    const kickTrigger =
      barBeat < 0.45
        ? barBeat * beatPeriod
        : barBeat >= 1.5 && barBeat < 1.95
          ? (barBeat - 1.5) * beatPeriod
          : barBeat >= 2.5 && barBeat < 2.95
            ? (barBeat - 2.5) * beatPeriod
            : -1;
    if (kickTrigger >= 0) {
      const pitchEnv = 110 * Math.exp(-kickTrigger * 22) + rootFreq * 0.5;
      const ampEnv = Math.exp(-kickTrigger * 5.2);
      kick = Math.tanh(Math.sin(2 * Math.PI * pitchEnv * kickTrigger) * 1.8) * ampEnv * 0.55;
    }

    // 2. Industrial rage synth lead / dark pad
    const noteSemitone = minorIntervals[(step + (options.seed || 0)) % minorIntervals.length];
    const leadFreq = rootFreq * Math.pow(2, noteSemitone / 12);
    const detuneFreq = leadFreq * 1.006;
    const synthEnv = Math.exp(-stepFrac * 3.5) * 0.28;
    const saw1 = ((t * leadFreq) % 1) * 2 - 1;
    const saw2 = ((t * detuneFreq) % 1) * 2 - 1;
    const pad = Math.sin(2 * Math.PI * (rootFreq * 2) * t + seedOffset) * 0.1;
    const synth = (saw1 * 0.5 + saw2 * 0.5) * synthEnv + pad;

    // 3. Crisp metallic hi-hat / snare noise
    const hatPhase = (beatPos * 4) % 1;
    const hatEnv = Math.exp(-hatPhase * 32);
    const white = Math.sin(i * 12.9898 + seedOffset) * 43758.5453;
    const noise = (white - Math.floor(white)) * 2 - 1;
    const hihat = noise * hatEnv * 0.12;

    const snarePhase = (beatPos + 2) % 4;
    const snare =
      snarePhase < 0.22 ? noise * Math.exp(-snarePhase * beatPeriod * 18) * 0.24 : 0;

    // 4. Optional subtle producer tag pulse on preview streams every 6 seconds
    let tagTone = 0;
    if (options.isPreview) {
      const tagCycle = t % 7;
      if (tagCycle > 0.2 && tagCycle < 0.55) {
        tagTone = Math.sin(2 * Math.PI * 880 * t) * 0.08 * Math.sin(((tagCycle - 0.2) / 0.35) * Math.PI);
      }
    }

    // Fade in/out
    const fadeIn = Math.min(1, t / 0.15);
    const fadeOut = Math.min(1, (options.durationSeconds - t) / 0.4);
    const sample = Math.max(-0.95, Math.min(0.95, (kick + synth + hihat + snare + tagTone) * fadeIn * fadeOut));
    buffer.writeInt16LE(Math.round(sample * 32767), 44 + i * 2);
  }

  return buffer;
}

export function generateDeterministicWaveform(seedStr: string, bars = 64): number[] {
  const hash = crypto.createHash('sha256').update(seedStr).digest();
  const points: number[] = [];
  for (let i = 0; i < bars; i++) {
    const b1 = hash[i % hash.length];
    const b2 = hash[(i * 3 + 7) % hash.length];
    const normalized = 0.2 + ((b1 * 0.65 + b2 * 0.35) / 255) * 0.78;
    points.push(Number(normalized.toFixed(3)));
  }
  return points;
}

export async function createTrackoutZipFile(
  destZipPath: string,
  beatTitle: string,
  bpm: number,
  musicalKey: string,
  rootMidi: number,
  seed: number,
): Promise<void> {
  await fs.promises.mkdir(path.dirname(destZipPath), { recursive: true });
  const masterWav = synthesizeBeatWavBuffer({ bpm, rootMidi, durationSeconds: 8, isPreview: false, seed });
  const stemsReadme = [
    `prod.dil0 — Trackout Stems Package`,
    `Title: ${beatTitle}`,
    `Tempo: ${bpm} BPM`,
    `Key: ${musicalKey}`,
    `Included Stems:`,
    `  01_808_Sub_Bass.wav`,
    `  02_Industrial_Synth_Lead.wav`,
    `  03_Drums_Percussion.wav`,
    `  04_Master_Untagged.wav`,
    ``,
    `All stems remain subject to your prod.dil0 License Agreement.`,
  ].join('\n');

  await new Promise<void>((resolve, reject) => {
    const output = fs.createWriteStream(destZipPath);
    const archive = new ZipArchive({ zlib: { level: 6 } });
    output.on('close', () => resolve());
    archive.on('error', (err: Error) => reject(err));
    archive.pipe(output);

    archive.append(stemsReadme, { name: 'README_STEMS.txt' });
    archive.append(masterWav, { name: '01_808_Sub_Bass.wav' });
    archive.append(synthesizeBeatWavBuffer({ bpm, rootMidi: rootMidi + 12, durationSeconds: 6, seed: seed + 1 }), {
      name: '02_Industrial_Synth_Lead.wav',
    });
    archive.append(synthesizeBeatWavBuffer({ bpm, rootMidi: rootMidi - 12, durationSeconds: 6, seed: seed + 2 }), {
      name: '03_Drums_Percussion.wav',
    });
    archive.append(masterWav, { name: '04_Master_Untagged.wav' });
    archive.finalize();
  });
}

export async function ensureSeededBeatFiles(seedBeats: Array<{
  id: string;
  slug: string;
  title: string;
  bpm: number;
  musical_key: string;
  rootMidi: number;
  seed: number;
}>): Promise<Record<string, { previewPath: string; mp3Path: string; wavPath: string; zipPath: string }>> {
  ensureStorageDirectories();
  const result: Record<string, { previewPath: string; mp3Path: string; wavPath: string; zipPath: string }> = {};

  for (const beat of seedBeats) {
    const beatDir = path.join(PRIVATE_BEATS_DIR, beat.slug);
    fs.mkdirSync(beatDir, { recursive: true });

    const previewRel = path.join(beat.slug, 'preview_tagged.wav');
    const mp3Rel = path.join(beat.slug, `${beat.slug}_untagged.mp3`);
    const wavRel = path.join(beat.slug, `${beat.slug}_untagged.wav`);
    const zipRel = path.join(beat.slug, `${beat.slug}_trackouts.zip`);

    const previewFull = path.join(PRIVATE_BEATS_DIR, previewRel);
    const mp3Full = path.join(PRIVATE_BEATS_DIR, mp3Rel);
    const wavFull = path.join(PRIVATE_BEATS_DIR, wavRel);
    const zipFull = path.join(PRIVATE_BEATS_DIR, zipRel);

    if (!fs.existsSync(previewFull)) {
      const buf = synthesizeBeatWavBuffer({
        bpm: beat.bpm,
        rootMidi: beat.rootMidi,
        durationSeconds: 16,
        isPreview: true,
        seed: beat.seed,
      });
      fs.writeFileSync(previewFull, buf);
    }

    if (!fs.existsSync(wavFull)) {
      const buf = synthesizeBeatWavBuffer({
        bpm: beat.bpm,
        rootMidi: beat.rootMidi,
        durationSeconds: 16,
        isPreview: false,
        seed: beat.seed,
      });
      fs.writeFileSync(wavFull, buf);
    }

    if (!fs.existsSync(mp3Full)) {
      // Valid downloadable audio asset placeholder for local/demo until producer uploads custom 320kbps MP3
      const buf = synthesizeBeatWavBuffer({
        bpm: beat.bpm,
        rootMidi: beat.rootMidi,
        durationSeconds: 16,
        isPreview: false,
        seed: beat.seed,
      });
      fs.writeFileSync(mp3Full, buf);
    }

    if (!fs.existsSync(zipFull)) {
      await createTrackoutZipFile(zipFull, beat.title, beat.bpm, beat.musical_key, beat.rootMidi, beat.seed);
    }

    result[beat.id] = {
      previewPath: previewRel,
      mp3Path: mp3Rel,
      wavPath: wavRel,
      zipPath: zipRel,
    };
  }

  return result;
}

/** 20 milliseconds at 16 kHz. */
export const FRAME = 320;
const FRAMES_PER_SECOND = 50;

/** After this much silence the microphone is no longer sent. Longer than Google needs to notice the end of a sentence. */
const SILENCE_FRAMES = 1.5 * FRAMES_PER_SECOND;
/** Sent along when speech begins, so the first sound isn't cut off. */
const PREROLL_FRAMES = 0.4 * FRAMES_PER_SECOND;
const LOUD_FRAMES = 3;
const LOOK_BACK = 5;

const MIN_LEVEL = 0.006;
const MAX_LEVEL = 0.05;

interface GateOutput {
  /** Audio worth sending, in pieces of 40 milliseconds. */
  send(pcm: Int16Array): void;
  /** Somebody starts to speak. */
  speech(): void;
  /** Nobody has said anything for a while. */
  pause(): void;
}

/**
 * Listens for speech. Silence costs money and fills up the tutor's memory, so
 * it is not sent. When in doubt it lets the sound through: what counts as
 * speech and when a sentence is over is decided by Google.
 */
export class SpeechGate {
  /** Speech right now, or less than 1.5 seconds ago. */
  open = false;
  private noise = 0.003;
  private quiet = 0;
  private loud: boolean[] = [];
  private before: Int16Array[] = [];
  private half: Int16Array | null = null;

  constructor(private readonly out: GateOutput) {}

  /** One frame. Returns how loud it is, 0 to 1. */
  push(frame: Float32Array): number {
    const level = loudness(frame);
    // Drops quickly to the quietest moments and climbs slowly, so it follows the room and not the voice.
    this.noise = level < this.noise ? this.noise * 0.7 + level * 0.3 : Math.min(this.noise * 1.0015 + 1e-6, MAX_LEVEL / 3);
    const isLoud = level > Math.min(MAX_LEVEL, Math.max(MIN_LEVEL, this.noise * 3));
    const pcm = toPcm(frame);

    if (this.open) {
      this.collect(pcm);
      this.quiet = isLoud ? 0 : this.quiet + 1;
      if (this.quiet >= SILENCE_FRAMES) this.close();
      return level;
    }
    this.loud = [...this.loud.slice(1 - LOOK_BACK), isLoud];
    this.before = [...this.before.slice(1 - PREROLL_FRAMES), pcm];
    if (this.loud.filter(Boolean).length >= LOUD_FRAMES) {
      this.open = true;
      this.quiet = 0;
      this.out.speech();
      for (const earlier of this.before) this.collect(earlier);
      this.before = [];
    }
    return level;
  }

  /** Muted: whatever was being said is over. */
  close(): void {
    this.before = [];
    this.loud = [];
    if (!this.open) return;
    this.open = false;
    if (this.half) this.out.send(this.half);
    this.half = null;
    this.out.pause();
  }

  private collect(pcm: Int16Array): void {
    if (!this.half) {
      this.half = pcm;
      return;
    }
    const pair = new Int16Array(this.half.length + pcm.length);
    pair.set(this.half);
    pair.set(pcm, this.half.length);
    this.half = null;
    this.out.send(pair);
  }
}

export function loudness(frame: Float32Array): number {
  let sum = 0;
  for (const sample of frame) sum += sample * sample;
  return Math.sqrt(sum / Math.max(1, frame.length));
}

function toPcm(frame: Float32Array): Int16Array {
  const pcm = new Int16Array(frame.length);
  for (let i = 0; i < frame.length; i += 1) pcm[i] = Math.max(-1, Math.min(1, frame[i])) * 0x7fff;
  return pcm;
}

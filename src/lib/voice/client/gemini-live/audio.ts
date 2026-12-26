import { loudness } from "./speech-gate";
import { OUTPUT_RATE } from "./protocol";
import { Resampler } from "./resampler";

/** A short head start, so a late packet doesn't tear a hole. */
const LEAD_SECONDS = 0.08;
/** Between two packets the tutor hasn't stopped speaking. */
const STILL_SPEAKING_MS = 250;

/** What the line needs to know about the loudspeaker. */
export interface Player {
  /** Something is still to be heard. */
  readonly busy: boolean;
  /** Seconds of the current answer that have arrived so far. */
  readonly received: number;
  play(pcm: Int16Array): void;
  /** The next packet belongs to a new answer. */
  nextAnswer(): void;
  /** Silence at once. Returns how many seconds of the answer were heard. */
  flush(): number;
  level(): number;
}

export class Loudspeaker implements Player {
  received = 0;
  private readonly output: AnalyserNode;
  private readonly samples: Float32Array<ArrayBuffer>;
  private readonly playing = new Set<AudioBufferSourceNode>();
  private end = 0;
  private began = 0;
  private fresh = true;
  private speaking = false;
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(
    private readonly context: AudioContext,
    private readonly onSpeaking: (speaking: boolean) => void,
  ) {
    this.output = context.createAnalyser();
    this.output.fftSize = 512;
    this.output.connect(context.destination);
    this.samples = new Float32Array(this.output.fftSize);
  }

  get busy(): boolean {
    return this.playing.size > 0;
  }

  nextAnswer(): void {
    this.fresh = true;
  }

  play(pcm: Int16Array): void {
    if (pcm.length < 3) return;
    const buffer = this.context.createBuffer(1, pcm.length, OUTPUT_RATE);
    const channel = buffer.getChannelData(0);
    for (let i = 0; i < pcm.length; i += 1) channel[i] = pcm[i] / 0x8000;
    const source = this.context.createBufferSource();
    source.buffer = buffer;
    source.connect(this.output);

    const start = Math.max(this.end, this.context.currentTime + (this.busy ? 0 : LEAD_SECONDS));
    if (this.fresh) {
      this.fresh = false;
      this.received = 0;
      this.began = start;
    }
    source.start(start);
    this.end = start + buffer.duration;
    this.received += buffer.duration;
    this.playing.add(source);
    source.onended = () => {
      this.playing.delete(source);
      if (!this.busy) this.timer = setTimeout(() => !this.busy && this.setSpeaking(false), STILL_SPEAKING_MS);
    };
    clearTimeout(this.timer);
    this.setSpeaking(true);
  }

  flush(): number {
    const heard = Math.min(this.received, Math.max(0, this.context.currentTime - this.began));
    for (const source of this.playing) {
      source.onended = null;
      source.stop();
    }
    this.playing.clear();
    this.end = 0;
    this.fresh = true;
    clearTimeout(this.timer);
    this.setSpeaking(false);
    return heard;
  }

  level(): number {
    if (!this.busy) return 0;
    this.output.getFloatTimeDomainData(this.samples);
    return Math.min(1, loudness(this.samples) * 4);
  }

  private setSpeaking(speaking: boolean): void {
    if (this.speaking === speaking) return;
    this.speaking = speaking;
    this.onSpeaking(speaking);
  }
}

interface Microphone {
  stop(): void;
}

/** Opens the microphone and delivers frames of 20 milliseconds at 16 kHz. */
export async function openMicrophone(context: AudioContext, onFrame: (frame: Float32Array) => void, onLost: () => void): Promise<Microphone> {
  const stream = await navigator.mediaDevices.getUserMedia({
    // Without echo cancellation the tutor would interrupt itself on a loudspeaker.
    audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 },
  });
  try {
    await context.audioWorklet.addModule("/voice/microphone.js");
    const node = new AudioWorkletNode(context, "lernbuddy-microphone");
    const resampler = new Resampler(context.sampleRate, onFrame);
    node.port.onmessage = ({ data }: MessageEvent<Float32Array>) => resampler.push(data);
    const source = context.createMediaStreamSource(stream);
    source.connect(node);
    // Browsers only run what leads to the loudspeaker. The node itself stays silent.
    node.connect(context.destination);
    for (const track of stream.getAudioTracks()) track.addEventListener("ended", onLost);
    return {
      stop() {
        node.port.onmessage = null;
        source.disconnect();
        node.disconnect();
        for (const track of stream.getTracks()) track.stop();
      },
    };
  } catch (error) {
    for (const track of stream.getTracks()) track.stop();
    throw error;
  }
}

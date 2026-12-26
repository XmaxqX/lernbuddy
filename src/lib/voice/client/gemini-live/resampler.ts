import { INPUT_RATE } from "./protocol";
import { FRAME } from "./speech-gate";

const TAPS = 48;

/** Turns the microphone's sample rate (mostly 44.1 or 48 kHz) into frames of 16 kHz. */
export class Resampler {
  private readonly step: number;
  private readonly filter: Float32Array;
  private input = new Float32Array(TAPS);
  /** Where the next output sample lies in `input`. */
  private position = TAPS / 2;
  private frame = new Float32Array(FRAME);
  private filled = 0;

  constructor(
    rate: number,
    private readonly onFrame: (frame: Float32Array) => void,
  ) {
    this.step = rate / INPUT_RATE;
    this.filter = lowPass(Math.min(0.5, (0.46 * INPUT_RATE) / rate));
  }

  push(block: Float32Array): void {
    const input = new Float32Array(this.input.length + block.length);
    input.set(this.input);
    input.set(block, this.input.length);

    while (this.position + TAPS / 2 + 1 < input.length) {
      const whole = Math.floor(this.position);
      const part = this.position - whole;
      const sample = this.at(input, whole) * (1 - part) + (part > 0 ? this.at(input, whole + 1) * part : 0);
      this.frame[this.filled] = sample;
      this.filled += 1;
      if (this.filled === FRAME) {
        this.onFrame(this.frame);
        this.frame = new Float32Array(FRAME);
        this.filled = 0;
      }
      this.position += this.step;
    }
    const done = Math.max(0, Math.floor(this.position) - TAPS / 2);
    this.input = input.slice(done);
    this.position -= done;
  }

  /** One filtered sample. Without the filter, high sounds would come back as noise. */
  private at(input: Float32Array, center: number): number {
    let sum = 0;
    const start = center - TAPS / 2;
    for (let i = 0; i < TAPS; i += 1) sum += input[start + i] * this.filter[i];
    return sum;
  }
}

/** Windowed sinc filter. `cutoff` is a fraction of the sample rate. */
function lowPass(cutoff: number): Float32Array {
  const filter = new Float32Array(TAPS);
  let sum = 0;
  for (let i = 0; i < TAPS; i += 1) {
    const x = i - TAPS / 2;
    const sinc = x === 0 ? 2 * cutoff : Math.sin(2 * Math.PI * cutoff * x) / (Math.PI * x);
    filter[i] = sinc * (0.54 - 0.46 * Math.cos((2 * Math.PI * i) / (TAPS - 1)));
    sum += filter[i];
  }
  return filter.map((value) => value / sum);
}

// The demo has no keys, so no real model can be asked.
function unavailable(): never {
  throw new Error("There is no real AI in the demo.");
}
export const createGoogle = unavailable;
export const createAnthropic = unavailable;
export const createMistral = unavailable;

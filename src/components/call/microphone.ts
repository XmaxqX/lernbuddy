export type MicrophoneAnswer = "ready" | "denied" | "missing" | "unavailable";

/**
 * Asks for the microphone before a credit is spent. The returned stream stays
 * open for a moment, so phones don't ask a second time when the call connects.
 */
export async function requestMicrophone(): Promise<MicrophoneAnswer> {
  if (!navigator.mediaDevices?.getUserMedia) return "unavailable"; // only happens without https
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    setTimeout(() => stream.getTracks().forEach((track) => track.stop()), 15_000);
    return "ready";
  } catch (error) {
    const name = error instanceof DOMException ? error.name : "";
    if (name === "NotAllowedError" || name === "SecurityError") return "denied";
    if (name === "NotFoundError" || name === "OverconstrainedError") return "missing";
    return "unavailable";
  }
}

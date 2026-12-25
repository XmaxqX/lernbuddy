import type { MicrophoneAnswer } from "../../src/components/call/microphone";

// The demo call is scripted, so nobody has to be asked for the microphone.
export type { MicrophoneAnswer };
export const requestMicrophone = async (): Promise<MicrophoneAnswer> => "ready";

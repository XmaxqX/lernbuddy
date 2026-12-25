import type { TransportEvents } from "@/lib/voice/client/transport";
import type { VoiceConnection } from "@/lib/voice/types";

/**
 * A transport is a component without any output. It connects when it appears,
 * hangs up when it disappears and reports through `events`.
 */
export interface TransportProps {
  connection: VoiceConnection;
  muted: boolean;
  events: TransportEvents;
}

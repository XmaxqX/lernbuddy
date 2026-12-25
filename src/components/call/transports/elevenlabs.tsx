"use client";

import { ConversationProvider, useConversationControls } from "@elevenlabs/react";
import { useEffect } from "react";

import type { TransportProps } from "./types";

/** The real thing: a WebRTC call to the ElevenLabs agent. */
export default function ElevenLabsTransport({ connection, muted, events }: TransportProps) {
  return (
    <ConversationProvider isMuted={muted} serverLocation={connection.region}>
      <Line connection={connection} events={events} />
    </ConversationProvider>
  );
}

function Line({ connection, events }: Omit<TransportProps, "muted">) {
  const { startSession, sendContextualUpdate, sendUserMessage, getInputVolume, getOutputVolume } = useConversationControls();

  useEffect(() => {
    let open = false;
    // Deferred, because a token is good for one conversation only and React may
    // mount twice in development. Leaving the page ends the session by itself.
    const timer = setTimeout(() => {
      startSession({
        conversationToken: connection.token,
        connectionType: "webrtc",
        dynamicVariables: connection.variables,
        overrides: { agent: { language: connection.language } },
        onConnect: () => {
          open = true;
          events.onOpen({
            inform: (text) => attempt(() => sendContextualUpdate(text)),
            prompt: (text) => attempt(() => sendUserMessage(text)),
            levels: () => ({ student: getInputVolume(), tutor: getOutputVolume() }),
          });
        },
        onDisconnect: (details) => {
          if (details.reason === "user") return; // that was us
          if (!open) events.onFailed();
          else if (details.reason === "error") events.onClosed("lost");
          // The agent's own end_call. Everything else is the provider closing the room.
          else events.onClosed(details.context?.type === "end_call" ? "goodbye" : "hung_up");
        },
        onError: (message, context) => {
          console.warn("voice:", message, context);
          if (!open) events.onFailed();
        },
        onMessage: ({ role, message }) => events.onTurn(role === "user" ? "student" : "tutor", message),
        onAgentResponseCorrection: ({ corrected_agent_response }) => events.onCorrection(corrected_agent_response),
        onModeChange: ({ mode }) => events.onSpeaking(mode === "speaking"),
        onAgentToolResponse: ({ tool_name }) => events.onTool(tool_name),
      });
    });
    return () => clearTimeout(timer);
  }, [connection, events, startSession, sendContextualUpdate, sendUserMessage, getInputVolume, getOutputVolume]);

  return null;
}

/** The connection may have dropped a moment ago. onDisconnect takes care of that. */
function attempt(send: () => void) {
  try {
    send();
  } catch (error) {
    console.warn("voice:", error);
  }
}

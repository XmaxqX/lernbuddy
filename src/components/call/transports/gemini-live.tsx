"use client";

import { useEffect, useRef } from "react";

import { Loudspeaker, openMicrophone } from "@/lib/voice/client/gemini-live/audio";
import { GeminiLine, type LineSocket } from "@/lib/voice/client/gemini-live/line";

import type { TransportProps } from "./types";

/** A call to Gemini Live: microphone and loudspeaker here, the conversation in GeminiLine. */
export default function GeminiLiveTransport({ connection, muted, events }: TransportProps) {
  const line = useRef<GeminiLine | null>(null);
  const isMuted = useRef(muted);

  useEffect(() => {
    isMuted.current = muted;
    if (line.current) line.current.muted = muted;
  }, [muted]);

  useEffect(() => {
    let hangUp = () => {};
    // Deferred, because a token is good for one conversation only and React may mount twice in development.
    const timer = setTimeout(() => {
      const context = new AudioContext({ latencyHint: "interactive" });
      let gone = false;
      let closeMicrophone = () => {};
      const stopWakeLock = keepScreenOn();
      const stopWaking = keepRunning(context);
      const current = new GeminiLine({
        connection,
        events,
        player: new Loudspeaker(context, events.onSpeaking),
        openSocket: (url) => new WebSocket(url) as LineSocket,
        callTool: async (name, args) => {
          const response = await fetch(`/api/voice/tools/${name}`, {
            method: "POST",
            headers: { "Content-Type": "application/json", "x-lernbuddy-session": connection.toolToken ?? "" },
            body: JSON.stringify(args),
          });
          if (!response.ok) throw new Error(`tool answered ${response.status}`);
          return (await response.json()) as object;
        },
      });
      current.muted = isMuted.current;
      line.current = current;
      hangUp = () => {
        gone = true;
        current.close();
        closeMicrophone();
        stopWakeLock();
        stopWaking();
        void context.close();
        if (line.current === current) line.current = null;
      };

      openMicrophone(context, current.hear, () => events.onClosed("lost")).then(
        (microphone) => {
          if (gone) return microphone.stop();
          closeMicrophone = microphone.stop;
          // Only now: Google's clock for silent connections starts right away.
          void current.start();
        },
        (error: unknown) => {
          console.warn("voice: no microphone", error);
          if (!gone) events.onFailed();
        },
      );
    });
    return () => {
      clearTimeout(timer);
      hangUp();
    };
  }, [connection, events]);

  return null;
}

/** Phones pause the sound after an incoming call or until the first tap. */
function keepRunning(context: AudioContext): () => void {
  const resume = () => {
    if (context.state !== "running" && context.state !== "closed") void context.resume().catch(() => {});
  };
  resume();
  context.addEventListener("statechange", resume);
  document.addEventListener("visibilitychange", resume);
  document.addEventListener("pointerdown", resume);
  return () => {
    context.removeEventListener("statechange", resume);
    document.removeEventListener("visibilitychange", resume);
    document.removeEventListener("pointerdown", resume);
  };
}

/** Nobody touches the phone during a call, and a dark screen would end it. */
function keepScreenOn(): () => void {
  let lock: WakeLockSentinel | null = null;
  let done = false;
  const request = async () => {
    if (document.visibilityState !== "visible") return;
    const next = await navigator.wakeLock?.request("screen").catch(() => null);
    if (done) void next?.release();
    else lock = next ?? null;
  };
  void request();
  document.addEventListener("visibilitychange", request);
  return () => {
    done = true;
    document.removeEventListener("visibilitychange", request);
    void lock?.release();
  };
}

"use client";

import { useLocale } from "next-intl";
import { type Ref, useImperativeHandle, useLayoutEffect, useRef } from "react";

import { publicEnv } from "@/lib/public-env";

interface TurnstileApi {
  render(element: HTMLElement, options: Record<string, unknown>): string;
  reset(widget: string): void;
  remove(widget: string): void;
}

export interface TurnstileHandle {
  /** A fresh token, as soon as there is one. Null if the check doesn't work here. */
  take(): Promise<string | null>;
}

const SCRIPT = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
const PATIENCE_MS = 20_000;

let script: Promise<TurnstileApi> | undefined;

function load(): Promise<TurnstileApi> {
  script ??= new Promise((resolve, reject) => {
    const element = document.createElement("script");
    element.src = SCRIPT;
    element.async = true;
    element.onload = () => {
      const { turnstile } = window as { turnstile?: TurnstileApi };
      if (turnstile) resolve(turnstile);
      else reject(new Error("Turnstile didn't start"));
    };
    element.onerror = () => {
      script = undefined; // the next page may try again
      element.remove();
      reject(new Error("Turnstile didn't load"));
    };
    document.head.append(element);
  });
  return script;
}

/**
 * Cloudflare's check for bots. Most people never see it; when Cloudflare isn't
 * sure, a box to tick shows up here. Renders nothing while no key is set.
 */
export function Turnstile({ ref, action }: { ref: Ref<TurnstileHandle>; action: string }) {
  const locale = useLocale();
  const box = useRef<HTMLDivElement>(null);
  const widget = useRef<{ api: TurnstileApi; id: string } | null>(null);
  const token = useRef<string | null>(null);
  const broken = useRef(false);
  const waiting = useRef<((token: string | null) => void)[]>([]);

  // Layout effect: it cleans up while the widget is still on the page, which is where Cloudflare looks for it.
  useLayoutEffect(() => {
    if (!publicEnv.turnstileSiteKey) return;
    let gone = false;
    const settle = (value: string | null) => {
      const next = waiting.current.shift();
      if (next) next(value);
      else token.current = value;
    };
    const giveUp = () => {
      broken.current = true;
      for (const resolve of waiting.current.splice(0)) resolve(null);
    };
    load().then((api) => {
      if (gone || !box.current) return;
      const id = api.render(box.current, {
        sitekey: publicEnv.turnstileSiteKey,
        action,
        language: locale,
        theme: "light",
        size: "flexible",
        appearance: "interaction-only",
        callback: settle,
        "expired-callback": () => (token.current = null),
        "error-callback": () => {
          giveUp();
          return true; // handled, no need to fill the console
        },
      });
      widget.current = { api, id };
    }, giveUp);
    return () => {
      gone = true;
      if (widget.current) widget.current.api.remove(widget.current.id);
      widget.current = null;
      token.current = null;
    };
  }, [action, locale]);

  useImperativeHandle(ref, () => ({
    take() {
      if (!publicEnv.turnstileSiteKey || broken.current) return Promise.resolve(null);
      const ready = token.current;
      if (ready) {
        // Every token works once, so get the next one going.
        token.current = null;
        widget.current?.api.reset(widget.current.id);
        return Promise.resolve(ready);
      }
      return new Promise((resolve) => {
        const timer = setTimeout(() => done(null), PATIENCE_MS);
        const done = (value: string | null) => {
          clearTimeout(timer);
          waiting.current = waiting.current.filter((entry) => entry !== done);
          resolve(value);
        };
        waiting.current.push(done);
      });
    },
  }));

  return publicEnv.turnstileSiteKey ? <div ref={box} className="empty:hidden" /> : null;
}

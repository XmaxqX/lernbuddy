"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { type FormEvent, useRef, useState } from "react";
import { toast } from "sonner";

import { Turnstile, type TurnstileHandle } from "@/components/turnstile";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { createClient } from "@/lib/supabase/browser";

type Problem = "errorInvalidEmail" | "errorSend" | "errorRate" | "errorHuman" | "errorCode" | "errorLink" | "errorGoogle";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

interface LoginFormProps {
  next: string;
  initialError: "link" | "google" | null;
  /** Google sign-in is set up in Supabase. */
  google: boolean;
}

export function LoginForm({ next, initialError, google }: LoginFormProps) {
  const t = useTranslations("auth");
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const human = useRef<TurnstileHandle>(null);
  const [problem, setProblem] = useState<Problem | null>(
    initialError === "link" ? "errorLink" : initialError === "google" ? "errorGoogle" : null,
  );

  async function sendCode(address: string) {
    setBusy(true);
    setProblem(null);
    const callback = new URL("/auth/callback", window.location.origin);
    callback.searchParams.set("next", next);
    const { error } = await createClient().auth.signInWithOtp({
      email: address,
      options: {
        emailRedirectTo: callback.toString(),
        shouldCreateUser: true,
        // Supabase checks it, see "Attack protection" in its dashboard. So nobody can go around our page.
        captchaToken: (await human.current?.take()) ?? undefined,
      },
    });
    setBusy(false);
    if (error) {
      setProblem(
        error.status === 429
          ? "errorRate"
          : error.code === "captcha_failed"
            ? "errorHuman"
            : error.code === "email_address_invalid"
              ? "errorInvalidEmail"
              : "errorSend",
      );
      return false;
    }
    setSentTo(address);
    return true;
  }

  async function onSendSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const address = String(new FormData(event.currentTarget).get("email")).trim().toLowerCase();
    setEmail(address);
    if (!EMAIL.test(address)) {
      setProblem("errorInvalidEmail");
      return;
    }
    await sendCode(address);
  }

  async function onCodeSubmit(event: FormEvent) {
    event.preventDefault();
    if (!sentTo) return;
    setBusy(true);
    setProblem(null);
    const { error } = await createClient().auth.verifyOtp({ email: sentTo, token: code.replace(/\D/g, ""), type: "email" });
    if (error) {
      setBusy(false);
      setProblem(error.status === 429 ? "errorRate" : "errorCode");
      return;
    }
    router.replace(next);
    router.refresh();
  }

  async function onGoogle() {
    setBusy(true);
    setProblem(null);
    const callback = new URL("/auth/callback", window.location.origin);
    callback.searchParams.set("next", next);
    callback.searchParams.set("provider", "google");
    const { error } = await createClient().auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: callback.toString() },
    });
    if (error) {
      setBusy(false);
      setProblem("errorGoogle");
    }
  }

  const alert = problem ? (
    <p role="alert" id="login-problem" className="rounded-md bg-redpen-soft px-3 py-2.5 text-redpen">
      {t(problem)}
    </p>
  ) : null;

  if (sentTo) {
    return (
      <form onSubmit={onCodeSubmit} className="flex flex-col gap-5" noValidate>
        <div>
          <h1 className="text-4xl font-bold tracking-tight">{t("sentTitle")}</h1>
          <p className="mt-3 leading-relaxed">{t("sentBody", { email: sentTo })}</p>
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="code">{t("code")}</Label>
          <Input
            id="code"
            name="code"
            inputMode="numeric"
            autoComplete="one-time-code"
            autoFocus
            // Supabase can be set to send 6 to 10 digits.
            maxLength={10}
            value={code}
            onChange={(event) => setCode(event.target.value)}
            aria-invalid={problem === "errorCode"}
            aria-describedby={problem ? "login-problem" : undefined}
            className="h-14 font-heading text-2xl tracking-[0.35em] tabular-nums"
          />
        </div>
        {alert}
        <Turnstile ref={human} action="login" />
        <Button type="submit" disabled={busy || code.replace(/\D/g, "").length < 6}>
          {busy ? t("verifying") : t("verify")}
        </Button>
        <div className="flex flex-col items-start gap-1">
          <Button
            type="button"
            variant="link"
            className="px-0"
            disabled={busy}
            onClick={async () => {
              if (await sendCode(sentTo)) toast(t("resent"));
            }}
          >
            {t("resend")}
          </Button>
          <Button
            type="button"
            variant="link"
            className="px-0"
            onClick={() => {
              setSentTo(null);
              setCode("");
              setProblem(null);
            }}
          >
            {t("otherEmail")}
          </Button>
        </div>
      </form>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="text-4xl font-bold tracking-tight">{t("title")}</h1>
        <p className="mt-3 leading-relaxed">{t("intro")}</p>
      </div>
      {alert}
      {/* post: tapped before the scripts are there, the address must not end up in the URL. */}
      <form method="post" onSubmit={onSendSubmit} className="flex flex-col gap-4" noValidate>
        <div className="flex flex-col gap-2">
          <Label htmlFor="email">{t("email")}</Label>
          <Input
            id="email"
            name="email"
            type="email"
            inputMode="email"
            autoComplete="email"
            placeholder={t("emailPlaceholder")}
            // Not controlled by React, which would empty it if somebody typed faster than the page loads.
            defaultValue={email}
            aria-invalid={problem === "errorInvalidEmail"}
            aria-describedby={problem ? "login-problem" : undefined}
          />
        </div>
        <Turnstile ref={human} action="login" />
        <Button type="submit" disabled={busy}>
          {busy ? t("sending") : t("send")}
        </Button>
      </form>
      {google ? (
        <>
          <div className="flex items-center gap-3 text-sm text-muted-foreground">
            <span className="h-px flex-1 bg-border" />
            {t("or")}
            <span className="h-px flex-1 bg-border" />
          </div>
          <Button type="button" variant="outline" onClick={onGoogle} disabled={busy}>
            {t("google")}
          </Button>
        </>
      ) : null}
    </div>
  );
}

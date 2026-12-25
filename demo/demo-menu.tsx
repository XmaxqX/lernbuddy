import { usePathname } from "next/navigation";
import { useLocale } from "next-intl";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";

import { navigate } from "./navigation";
import type { FileProblem } from "./server/api";
import { rowsOf, update } from "./server/db";
import { fillWithSamples, startFromScratch } from "./server/samples";
import { session } from "./server/session";

declare const __REPOSITORY__: string;

const TEXT = {
  de: {
    title: "Das ist eine Demo",
    about: "Alles läuft in deinem Browser, mit einer erfundenen Schülerin. Chat und Anruf sind vorbereitet, hier antwortet keine echte KI. Neu laden setzt alles zurück.",
    samples: "App mit Beispieldaten",
    scratch: "Als neue Schülerin anfangen",
    landing: "Startseite",
    login: "Anmeldung",
    admin: "Admin-Seite",
    drop: "Verbindung abreißen lassen",
    forward: "Zu den letzten 5 Minuten springen",
    forwarded: "Gleich springt die Uhr. Das dauert bis zu 15 Sekunden.",
    code: "Code auf GitHub",
    loginHint: "In der Demo geht jede E-Mail-Adresse und jeder Code.",
    missing: "Die Dateien von Mia gibt es in der Demo nicht. Deine eigenen kannst du öffnen.",
    embedded: "Öffnen und Herunterladen geht in dieser Vorschau nicht, auf der Website schon.",
    blocked: "Die Datei ist bereit.",
    open: "Öffnen",
  },
  en: {
    title: "This is a demo",
    about: "Everything runs in your browser, with a made-up student. Chat and call are prepared, no real AI is answering here. Reloading resets everything.",
    samples: "App with sample data",
    scratch: "Start as a new student",
    landing: "Start page",
    login: "Sign-in",
    admin: "Admin page",
    drop: "Drop the connection",
    forward: "Jump to the last 5 minutes",
    forwarded: "The clock will jump in a moment. This takes up to 15 seconds.",
    code: "Code on GitHub",
    loginHint: "In the demo any email address and any code will do.",
    missing: "Mia's files don't exist in the demo. You can open your own.",
    embedded: "Opening and downloading doesn't work in this preview, but it does on the website.",
    blocked: "The file is ready.",
    open: "Open",
  },
};

/** A small button on every page that says what this is and leads to the rest. */
export function DemoMenu() {
  const t = TEXT[useLocale()];
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const calling = /^\/call\/./.test(path);

  useEffect(() => {
    const explain = (event: Event) => {
      const { reason, address } = (event as CustomEvent<FileProblem>).detail;
      toast(t[reason], address ? { action: { label: t.open, onClick: () => window.open(address, "_blank") } } : undefined);
    };
    addEventListener("demo:file", explain);
    return () => removeEventListener("demo:file", explain);
  }, [t]);

  const go = (label: string, action: () => void | Promise<void>) => (
    <Button
      variant="outline"
      className="h-auto min-h-11 justify-start py-2 text-left whitespace-normal"
      onClick={() => {
        setOpen(false);
        void action();
      }}
    >
      {label}
    </Button>
  );
  const enter = (href: string, state: { signedIn: boolean; skipLogin?: boolean; admin?: boolean }) => {
    Object.assign(session, { skipLogin: true, admin: false }, state);
    navigate(href);
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={cn(
          "fixed right-3 z-40 min-h-9 rounded-full border border-foreground/15 bg-marker px-3.5 text-sm font-semibold shadow-sm md:right-4",
          calling ? "top-17" : "bottom-20 md:bottom-4",
        )}
      >
        Demo
      </button>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="bottom" className="mx-auto max-h-[92dvh] max-w-2xl gap-0 overflow-y-auto rounded-t-xl pb-6">
          <SheetHeader className="pt-5">
            <SheetTitle>{t.title}</SheetTitle>
            <SheetDescription className="leading-relaxed">{t.about}</SheetDescription>
          </SheetHeader>
          <div className="grid gap-2 px-4 sm:grid-cols-2">
            {calling ? (
              <>
                {go(t.drop, () => (window as { lernbuddyCall?: { drop: () => void } }).lernbuddyCall?.drop())}
                {go(t.forward, () => {
                  const call = rowsOf("voice_sessions").find((row) => row.status === "active");
                  if (call) update("voice_sessions", call, { connected_seconds: Number(call.limit_seconds) - 318 });
                  toast(t.forwarded);
                })}
              </>
            ) : (
              <>
                {go(t.samples, async () => {
                  await fillWithSamples();
                  enter("/home", { signedIn: true });
                })}
                {go(t.scratch, () => {
                  startFromScratch();
                  enter("/welcome", { signedIn: true });
                })}
                {go(t.landing, () => enter("/", { signedIn: false }))}
                {go(t.login, () => {
                  enter("/login", { signedIn: false, skipLogin: false });
                  toast(t.loginHint);
                })}
                {go(t.admin, async () => {
                  if (rowsOf("usage_events").length === 0) await fillWithSamples();
                  enter("/admin", { signedIn: true, admin: true });
                })}
              </>
            )}
            {__REPOSITORY__ ? (
              <Button asChild variant="outline" className="min-h-11 justify-start">
                <a href={__REPOSITORY__} target="_blank" rel="noreferrer">
                  {t.code}
                </a>
              </Button>
            ) : null}
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
}

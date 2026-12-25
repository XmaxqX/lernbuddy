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
import { session, type Tutor } from "./server/session";

declare const __REPOSITORY__: string;

const TEXT = {
  de: {
    title: "Das ist eine Demo",
    about: "Alles läuft in deinem Browser, mit einer erfundenen Schülerin. Im Chat kann eine echte KI antworten, der Anruf ist vorbereitet. Neu laden setzt alles zurück.",
    tutorOn: "Echte KI im Chat einschalten",
    tutorOff: "Echte KI im Chat ausschalten",
    askTitle: "Soll eine echte KI antworten?",
    ask: "Sie ist kostenlos. Dafür gehen deine Nachrichten, Fotos und Dateien an Kilo und den Anbieter der KI, meistens NVIDIA. Sie dürfen sie speichern und damit trainieren, schick also nichts Persönliches. Ab 18, es gelten die <terms>Bedingungen von Kilo</terms>.",
    askYes: "Ja, echte KI",
    askNo: "Nein, vorbereitete Antworten",
    askLater: "Die KI kann sich irren. Umschalten kannst du jederzeit über „Demo“.",
    nowOn: "Ab jetzt antwortet eine echte KI.",
    nowOff: "Ab jetzt kommen vorbereitete Antworten.",
    busy: "Die kostenlose KI ist gerade überlastet. Versuch es gleich nochmal.",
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
    blocked: "Die Datei ist bereit.",
    open: "Öffnen",
  },
  en: {
    title: "This is a demo",
    about: "Everything runs in your browser, with a made-up student. A real AI can answer in the chat, the call is prepared. Reloading resets everything.",
    tutorOn: "Turn on real AI in the chat",
    tutorOff: "Turn off real AI in the chat",
    askTitle: "Should a real AI answer?",
    ask: "It's free. In return, your messages, photos and files go to Kilo and the maker of the AI, usually NVIDIA. They may store them and train on them, so don't send anything personal. 18 and over, <terms>Kilo's terms</terms> apply.",
    askYes: "Yes, real AI",
    askNo: "No, prepared answers",
    askLater: "The AI can be wrong. You can switch at any time with the “Demo” button.",
    nowOn: "From now on a real AI answers.",
    nowOff: "From now on you get prepared answers.",
    busy: "The free AI is overloaded right now. Try again in a moment.",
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
    blocked: "The file is ready.",
    open: "Open",
  },
};

/** A small button on every page that says what this is and leads to the rest. */
export function DemoMenu() {
  const t = TEXT[useLocale()];
  const path = usePathname();
  const [open, setOpen] = useState(false);
  /** Set while the question who should answer is on the screen. A first message may be waiting for it. */
  const [asking, setAsking] = useState<{ decided?: () => void } | null>(null);
  const calling = /^\/call\/./.test(path);
  const atTheTop = /^\/(call|chat)\/./.test(path); // the bottom belongs to the buttons and the newest message

  useEffect(() => {
    const explain = (event: Event) => {
      const { reason, address } = (event as CustomEvent<FileProblem>).detail;
      toast(t[reason], address ? { action: { label: t.open, onClick: () => window.open(address, "_blank") } } : undefined);
    };
    const ask = (event: Event) => setAsking({ decided: (event as CustomEvent<() => void>).detail });
    const busy = () => void toast.error(t.busy);
    addEventListener("demo:file", explain);
    addEventListener("demo:choose-tutor", ask);
    addEventListener("demo:ai-busy", busy);
    return () => {
      removeEventListener("demo:file", explain);
      removeEventListener("demo:choose-tutor", ask);
      removeEventListener("demo:ai-busy", busy);
    };
  }, [t]);

  function choose(tutor: Tutor) {
    Object.assign(session, { tutor });
    if (!asking?.decided) toast(tutor === "ai" ? t.nowOn : t.nowOff);
    asking?.decided?.();
    setAsking(null);
  }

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
          atTheTop ? "top-21" : "bottom-20 md:bottom-4",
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
                {session.tutor === "ai" ? go(t.tutorOff, () => choose("script")) : go(t.tutorOn, () => setAsking({}))}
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
      <Sheet open={asking !== null} onOpenChange={(stays) => !stays && choose(session.tutor ?? "script")}>
        <SheetContent side="bottom" className="mx-auto max-h-[92dvh] max-w-2xl gap-0 overflow-y-auto rounded-t-xl pb-6">
          <SheetHeader className="pt-5">
            <SheetTitle>{t.askTitle}</SheetTitle>
            <SheetDescription className="text-base leading-relaxed text-foreground">
              <WithTerms text={t.ask} />
            </SheetDescription>
          </SheetHeader>
          <div className="grid gap-2 px-4 sm:grid-cols-2">
            <Button size="lg" onClick={() => choose("ai")}>
              {t.askYes}
            </Button>
            <Button size="lg" variant="outline" onClick={() => choose("script")}>
              {t.askNo}
            </Button>
          </div>
          <p className="mt-3 px-4 text-sm leading-relaxed text-muted-foreground">{t.askLater}</p>
        </SheetContent>
      </Sheet>
    </>
  );
}

function WithTerms({ text }: { text: string }) {
  const [before, label, after] = text.split(/<\/?terms>/);
  return (
    <>
      {before}
      <a href="https://kilo.ai/terms" target="_blank" rel="noreferrer" className="text-primary underline underline-offset-4">
        {label}
      </a>
      {after}
    </>
  );
}

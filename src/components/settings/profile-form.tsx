"use client";

import { useTranslations } from "next-intl";
import { useId, useState, useTransition } from "react";
import { toast } from "sonner";

import { updateProfile } from "@/app/actions/account";
import { Chip } from "@/components/coach/day-picker";
import { ModePicker } from "@/components/modes/mode-picker";
import { LanguageSwitch } from "@/components/shell/language-switch";
import { Section } from "@/components/shell/page";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { Profile } from "@/lib/data/profile";

export function ProfileForm({ profile }: { profile: Profile }) {
  const t = useTranslations("settings");
  const common = useTranslations("common");
  const errors = useTranslations("errors");
  const id = useId();
  const [name, setName] = useState(profile.name ?? "");
  const [level, setLevel] = useState(profile.schoolLevel ?? "");
  const [goal, setGoal] = useState(profile.learningGoal ?? "");
  const [mode, setMode] = useState(profile.preferredMode);
  const [language, setLanguage] = useState(profile.tutorLanguage);
  const [pending, startTransition] = useTransition();

  const save = (change: Parameters<typeof updateProfile>[0]) =>
    startTransition(async () => {
      const result = await updateProfile(change).catch(() => ({ ok: false }));
      if (result.ok) toast(common("saved"));
      else toast.error(errors("unknown"));
    });

  return (
    <>
      <Section title={t("about")}>
        <p className="-mt-2 mb-4 text-muted-foreground">{t("aboutHint")}</p>
        <form
          className="flex max-w-md flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            save({ name, level, goal });
          }}
        >
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={`${id}-name`}>{t("name")}</Label>
            <Input id={`${id}-name`} value={name} maxLength={80} autoComplete="given-name" onChange={(event) => setName(event.target.value)} />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={`${id}-level`}>{t("level")}</Label>
            <Input id={`${id}-level`} value={level} maxLength={80} onChange={(event) => setLevel(event.target.value)} />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={`${id}-goal`}>{t("goal")}</Label>
            <Input id={`${id}-goal`} value={goal} maxLength={500} onChange={(event) => setGoal(event.target.value)} />
          </div>
          <Button type="submit" className="self-start" disabled={pending}>
            {common("save")}
          </Button>
        </form>
      </Section>

      <Section title={t("tutoring")}>
        <div className="flex max-w-md flex-col border-y">
          <div className="flex min-h-14 items-center justify-between gap-4 border-b py-1.5">
            <span>{t("mode")}</span>
            <ModePicker
              className="-mr-2"
              value={mode}
              onChange={(next) => {
                setMode(next);
                save({ mode: next });
              }}
            />
          </div>
          <div role="radiogroup" aria-labelledby={`${id}-language`} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b py-2.5">
            <span id={`${id}-language`}>{t("tutorLanguage")}</span>
            <div className="flex gap-2">
              {(["de", "en"] as const).map((code) => (
                <Chip
                  key={code}
                  name="tutor-language"
                  checked={language === code}
                  onChange={() => {
                    setLanguage(code);
                    save({ tutorLanguage: code });
                  }}
                >
                  {code === "de" ? "Deutsch" : "English"}
                </Chip>
              ))}
            </div>
          </div>
          <div className="flex min-h-14 items-center justify-between gap-4 py-1.5">
            <span>{t("uiLanguage")}</span>
            <LanguageSwitch className="-mr-1.5" />
          </div>
        </div>
      </Section>
    </>
  );
}

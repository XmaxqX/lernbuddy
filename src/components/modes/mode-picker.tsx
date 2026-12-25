"use client";

import { Check, ChevronDown } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { LEARNING_MODES, type LearningMode } from "@/lib/tutor/modes";
import { cn } from "@/lib/utils";

interface ModeListProps {
  value: LearningMode;
  onChange: (mode: LearningMode) => void;
  /** The choice is final: a tap or Enter, not a step with the arrow keys. */
  onPick?: (mode: LearningMode) => void;
  name?: string;
}

/** The five learning modes as a list of radio buttons on margin paper. */
export function ModeList({ value, onChange, onPick, name = "mode" }: ModeListProps) {
  const t = useTranslations("modes");
  return (
    <fieldset className="sheet border-y">
      <legend className="sr-only">{t("label")}</legend>
      {LEARNING_MODES.map((mode) => {
        const active = mode === value;
        return (
          <label
            key={mode}
            onClick={(event) => {
              // The browser passes a tap on to the radio button as a second click, and arrow keys only send that one.
              if (!(event.target instanceof HTMLInputElement)) onPick?.(mode);
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter") onPick?.(value);
            }}
            className="sheet-row cursor-pointer border-b last:border-b-0 hover:bg-muted/60 has-focus-visible:outline-3 has-focus-visible:-outline-offset-3 has-focus-visible:outline-ring"
          >
            <span className="flex justify-end py-3.5 pr-3">
              <input type="radio" name={name} value={mode} checked={active} onChange={() => onChange(mode)} className="sr-only" />
              {active ? <Check aria-hidden className="size-6 text-redpen" strokeWidth={3} /> : null}
            </span>
            <span className="py-3 pr-4 pl-3.5">
              <span className={cn("font-semibold", active && "marked -mx-1 px-1")}>{t(mode)}</span>
              <span className="mt-0.5 block leading-snug text-muted-foreground">{t(`${mode}_hint`)}</span>
            </span>
          </label>
        );
      })}
    </fieldset>
  );
}

interface ModeSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  value: LearningMode;
  onChange: (mode: LearningMode) => void;
}

/** The list in a sheet that closes once a mode is picked. Nobody hears about the stops on the way there. */
export function ModeSheet({ open, onOpenChange, value, onChange }: ModeSheetProps) {
  const t = useTranslations("modes");
  const [marked, setMarked] = useState<LearningMode | null>(null);
  const close = (mode: LearningMode) => {
    if (mode !== value) onChange(mode);
    setMarked(null);
    onOpenChange(false);
  };
  return (
    <Sheet open={open} onOpenChange={(next) => (next ? onOpenChange(true) : close(marked ?? value))}>
      <SheetContent
        side="bottom"
        aria-describedby={undefined}
        className="mx-auto max-h-[92dvh] max-w-2xl gap-0 overflow-y-auto rounded-t-xl pb-[env(safe-area-inset-bottom)]"
      >
        <SheetHeader className="pt-5 pb-3">
          <SheetTitle>{t("label")}</SheetTitle>
        </SheetHeader>
        <ModeList value={marked ?? value} onChange={setMarked} onPick={close} />
      </SheetContent>
    </Sheet>
  );
}

interface ModePickerProps {
  value: LearningMode;
  onChange: (mode: LearningMode) => void;
  className?: string;
  disabled?: boolean;
}

/** Shows the current mode; tapping it opens the list. */
export function ModePicker({ value, onChange, className, disabled }: ModePickerProps) {
  const t = useTranslations("modes");
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        type="button"
        variant="ghost"
        className={cn("min-w-0 shrink px-2", className)}
        disabled={disabled}
        aria-haspopup="dialog"
        aria-label={`${t("change")}: ${t(value)}`}
        onClick={() => setOpen(true)}
      >
        <span className="marked truncate px-1">{t(value)}</span>
        <ChevronDown aria-hidden />
      </Button>
      <ModeSheet open={open} onOpenChange={setOpen} value={value} onChange={onChange} />
    </>
  );
}

"use client";

import { useFormatter, useTranslations } from "next-intl";
import { useId, useState } from "react";

import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { addDays, localDate } from "@/lib/dates";
import { cn } from "@/lib/utils";

import { shortDay } from "./day-name";

/** Today where the student is right now. */
export function browserToday(): string {
  return localDate(new Date(), Intl.DateTimeFormat().resolvedOptions().timeZone);
}

export const DEFAULT_TIME = "16:00";

interface DayPickerProps {
  date: string | null;
  time?: string;
  onDate: (date: string | null) => void;
  /** Leave out to ask for a day only. */
  onTime?: (time: string) => void;
}

/** The next days as chips, any other day through the calendar. */
export function DayPicker({ date, time = DEFAULT_TIME, onDate, onTime }: DayPickerProps) {
  const t = useTranslations("coach");
  const format = useFormatter();
  const id = useId();
  const [today] = useState(browserToday);
  const days = [today, addDays(today, 1), addDays(today, 2), addDays(today, 3)];
  const [other, setOther] = useState(date !== null && !days.includes(date));
  const name = (day: string, index: number) => (index === 0 ? t("today") : index === 1 ? t("tomorrow") : shortDay(day, format));

  return (
    <div>
      <fieldset>
        <legend className="mb-1.5 font-medium">{t("when")}</legend>
        <div className="flex flex-wrap gap-2">
          {days.map((day, index) => (
            <Chip
              key={day}
              name={`${id}-day`}
              checked={!other && date === day}
              onChange={() => {
                setOther(false);
                onDate(day);
              }}
            >
              {name(day, index)}
            </Chip>
          ))}
          <Chip name={`${id}-day`} checked={other} onChange={() => setOther(true)}>
            {t("otherDay")}
          </Chip>
        </div>
      </fieldset>
      {other || (onTime && date) ? (
        <div className="mt-3 flex flex-wrap gap-3">
          {other ? (
            <div className="flex flex-col gap-1.5">
              <Label htmlFor={`${id}-date`}>{t("date")}</Label>
              <Input id={`${id}-date`} type="date" min={today} value={date ?? ""} onChange={(event) => onDate(event.target.value || null)} className="w-44" />
            </div>
          ) : null}
          {onTime && date ? (
            <div className="flex flex-col gap-1.5">
              <Label htmlFor={`${id}-time`}>{t("time")}</Label>
              <Input id={`${id}-time`} type="time" value={time} onChange={(event) => onTime(event.target.value || DEFAULT_TIME)} className="w-32" />
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

interface ChipProps {
  name: string;
  type?: "radio" | "checkbox";
  checked: boolean;
  onChange: () => void;
  children: React.ReactNode;
}

/** A choice that gets a swipe of marker when it is picked. */
export function Chip({ name, type = "radio", checked, onChange, children }: ChipProps) {
  return (
    <label
      className={cn(
        "flex min-h-11 cursor-pointer items-center rounded-lg border px-3.5 hover:bg-muted has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-ring",
        checked && "border-foreground",
      )}
    >
      <input type={type} name={name} checked={checked} onChange={onChange} className="sr-only" />
      <span className={cn("-mx-1 px-1", checked && "marked font-medium")}>{children}</span>
    </label>
  );
}

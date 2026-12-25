"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { type FormEvent, useId, useState, useTransition } from "react";
import { toast } from "sonner";

import { grantCredits } from "@/app/actions/admin";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function GrantForm({ studentId }: { studentId: string }) {
  const t = useTranslations("admin");
  const errors = useTranslations("errors");
  const router = useRouter();
  const id = useId();
  const [pending, startTransition] = useTransition();
  const [requestId, setRequestId] = useState(() => crypto.randomUUID());
  const [problem, setProblem] = useState<string | null>(null);

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    setProblem(null);
    startTransition(async () => {
      const result = await grantCredits({
        studentId,
        amount: Number(data.get("amount")),
        note: String(data.get("note") ?? ""),
        requestId,
      }).catch(() => null);
      if (!result) {
        setProblem(errors("unknown"));
        return;
      }
      if (!result.ok) {
        setProblem(t(result.error));
        return;
      }
      setRequestId(crypto.randomUUID());
      form.reset();
      toast(t("granted", { balance: String(result.balance) }));
      router.refresh();
    });
  }

  return (
    <form onSubmit={onSubmit} className="mt-3 grid gap-3 sm:grid-cols-[6rem_1fr_auto] sm:items-end">
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`${id}-amount`}>{t("amount")}</Label>
        <Input
          id={`${id}-amount`}
          name="amount"
          type="number"
          min={-100}
          max={100}
          step={1}
          defaultValue={5}
          required
          aria-describedby={`${id}-hint`}
        />
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`${id}-note`}>{t("note")}</Label>
        <Input id={`${id}-note`} name="note" maxLength={300} />
      </div>
      <Button type="submit" disabled={pending}>
        {t("grant")}
      </Button>
      <p id={`${id}-hint`} className="text-sm text-muted-foreground sm:col-span-3">
        {t("amountHint")}
      </p>
      {problem ? (
        <p role="alert" className="text-redpen sm:col-span-3">
          {problem}
        </p>
      ) : null}
    </form>
  );
}

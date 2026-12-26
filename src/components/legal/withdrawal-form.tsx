"use client";

import { useFormatter, useTranslations } from "next-intl";
import { type ComponentProps, useEffect, useId, useRef, useState, useTransition } from "react";

import { withdraw, type WithdrawResult } from "@/app/actions/withdrawal";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

interface WithdrawalFormProps {
  name: string;
  email: string;
  orderNumber: string;
  contactEmail: string;
}

export function WithdrawalForm({ name, email, orderNumber, contactEmail }: WithdrawalFormProps) {
  const t = useTranslations("legal");
  const [result, setResult] = useState<WithdrawResult | null>(null);
  const [pending, startTransition] = useTransition();

  if (result?.ok) return <Receipt {...result} />;
  return (
    <>
      <p className="mt-3 text-lg leading-relaxed">{t("withdrawIntro")}</p>
      <form
        noValidate
        className="mt-7 flex max-w-md flex-col gap-5"
        onSubmit={(event) => {
          event.preventDefault();
          const fields = new FormData(event.currentTarget);
          const text = (field: string) => String(fields.get(field) ?? "");
          const credits = text("credits").trim();
          startTransition(async () => {
            setResult(
              await withdraw({
                name: text("name"),
                orderNumber: text("orderNumber"),
                credits: credits === "" ? null : Number(credits),
                email: text("email"),
              }).catch(() => ({ ok: false, error: "Failed" }) as const),
            );
          });
        }}
      >
        <Field name="name" label={t("name")} defaultValue={name} autoComplete="name" maxLength={100} required />
        <Field name="orderNumber" label={t("orderNumber")} hint={t("orderHint")} defaultValue={orderNumber} autoComplete="off" autoCapitalize="characters" maxLength={40} required />
        <Field name="credits" label={t("part")} hint={t("partHint")} inputMode="numeric" autoComplete="off" maxLength={4} />
        <Field name="email" type="email" label={t("email")} hint={t("emailHint")} defaultValue={email} autoComplete="email" maxLength={254} required />
        {result ? (
          <p role="alert" className="rounded-md bg-redpen-soft px-3 py-2.5 text-redpen">
            {t(`error${result.error}`, { email: contactEmail })}
          </p>
        ) : null}
        <Button type="submit" size="lg" disabled={pending}>
          {pending ? t("confirming") : t("confirm")}
        </Button>
      </form>
    </>
  );
}

function Field({ label, hint, ...input }: ComponentProps<"input"> & { label: string; hint?: string }) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} aria-describedby={hint ? `${id}-hint` : undefined} {...input} />
      {hint ? (
        <p id={`${id}-hint`} className="text-sm text-muted-foreground">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

function Receipt({ name, email, orderNumber, credits, receivedAt, mailed }: Extract<WithdrawResult, { ok: true }>) {
  const t = useTranslations("legal");
  const format = useFormatter();
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
    window.scrollTo({ top: 0 });
  }, []);

  const facts = [
    [t("doneWhen"), format.dateTime(new Date(receivedAt), { dateStyle: "long", timeStyle: "medium" })],
    [t("doneWhat"), credits === null ? t("wholeOrder", { order: orderNumber }) : t("partOfOrder", { count: credits, order: orderNumber })],
    [t("name"), name],
    [t("email"), email],
  ];
  return (
    <div role="status" className="mt-6 rounded-lg bg-marker px-4 py-4">
      <h2 ref={heading} tabIndex={-1} className="font-heading text-xl font-semibold outline-none">
        {t("doneTitle")}
      </h2>
      <dl className="mt-3 flex flex-col gap-2">
        {facts.map(([label, value]) => (
          <div key={label}>
            <dt className="text-sm">{label}</dt>
            <dd className="font-medium wrap-break-word">{value}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-4 leading-relaxed">{mailed ? t("doneMailed", { email }) : t("doneNotMailed")}</p>
      <p className="mt-2 leading-relaxed">{t("doneNext")}</p>
      <Button variant="outline" className="mt-4 print:hidden" onClick={() => window.print()}>
        {t("print")}
      </Button>
    </div>
  );
}

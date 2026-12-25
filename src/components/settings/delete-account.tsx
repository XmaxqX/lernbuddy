"use client";

import { useTranslations } from "next-intl";
import { useId, useState, useTransition } from "react";

import { deleteMyAccount } from "@/app/actions/account";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export function DeleteAccount() {
  const t = useTranslations("settings");
  const common = useTranslations("common");
  const id = useId();
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const [failed, setFailed] = useState(false);
  const [pending, startTransition] = useTransition();
  const word = t("deleteWord");

  return (
    <>
      <Button variant="destructive" onClick={() => setOpen(true)}>
        {t("deleteAction")}
      </Button>
      <AlertDialog
        open={open}
        onOpenChange={(next) => {
          if (pending) return;
          setOpen(next);
          setTyped("");
          setFailed(false);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("deleteConfirmTitle")}</AlertDialogTitle>
            <AlertDialogDescription id={`${id}-text`}>{t("deleteConfirmBody", { word })}</AlertDialogDescription>
          </AlertDialogHeader>
          <Input aria-labelledby={`${id}-text`} value={typed} autoComplete="off" autoCapitalize="none" onChange={(event) => setTyped(event.target.value)} />
          {failed ? (
            <p role="alert" className="text-redpen">
              {t("deleteFailed")}
            </p>
          ) : null}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={pending}>{common("cancel")}</AlertDialogCancel>
            <Button
              variant="destructive"
              disabled={pending || typed.trim().toLowerCase() !== word}
              onClick={() =>
                startTransition(async () => {
                  const result = await deleteMyAccount().catch(() => ({ ok: false }));
                  if (!result.ok) {
                    setFailed(true);
                    return;
                  }
                  // A full page load on purpose: nothing of the old account stays in memory.
                  // eslint-disable-next-line @next/next/no-location-assign-relative-destination
                  window.location.assign("/?deleted=1");
                })
              }
            >
              {pending ? t("deleting") : t("deleteAction")}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

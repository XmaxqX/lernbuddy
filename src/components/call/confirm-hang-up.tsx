"use client";

import { useTranslations } from "next-intl";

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

interface ConfirmHangUpProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  remainingSeconds: number;
  /** The connection is already gone, so the credit may still come back. */
  interrupted?: boolean;
  onConfirm: () => void;
}

/** Says what is lost: the credit paid for the minutes that are left. */
export function ConfirmHangUp({ open, onOpenChange, remainingSeconds, interrupted, onConfirm }: ConfirmHangUpProps) {
  const t = useTranslations("call");
  const minutes = Math.max(1, Math.floor(remainingSeconds / 60));
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{t("confirmTitle")}</AlertDialogTitle>
          <AlertDialogDescription>
            {interrupted ? t("confirmBodyInterrupted", { minutes }) : t("confirmBody", { minutes })}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{t("keepTalking")}</AlertDialogCancel>
          <Button
            variant="destructive"
            onClick={() => {
              onOpenChange(false);
              onConfirm();
            }}
          >
            {t("hangUp")}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

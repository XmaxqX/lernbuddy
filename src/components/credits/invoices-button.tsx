"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";

/** Opens Stripe's customer portal. */
export function InvoicesButton() {
  const t = useTranslations("credits");
  const errors = useTranslations("errors");
  const [opening, setOpening] = useState(false);
  return (
    <Button
      variant="outline"
      disabled={opening}
      onClick={async () => {
        setOpening(true);
        const answer = await fetch("/api/stripe/portal", { method: "POST" })
          .then((response) => response.json() as Promise<{ url?: string }>)
          .catch(() => null);
        if (answer?.url) return window.location.assign(answer.url);
        toast.error(answer ? errors("unknown") : errors("network"));
        setOpening(false);
      }}
    >
      {t("invoices")}
    </Button>
  );
}

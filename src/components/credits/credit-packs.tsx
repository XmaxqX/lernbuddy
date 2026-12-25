"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import { buyCreditsStub } from "@/app/actions/credits";
import { Button } from "@/components/ui/button";

export function CreditPacks({ packs }: { packs: readonly number[] }) {
  const t = useTranslations("credits");
  const errors = useTranslations("errors");
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [requestId, setRequestId] = useState(() => crypto.randomUUID());

  return (
    <div className="flex flex-wrap gap-2">
      {packs.map((count) => (
        <Button
          key={count}
          variant="outline"
          disabled={pending}
          onClick={() =>
            startTransition(async () => {
              const result = await buyCreditsStub({ pack: count, requestId }).catch(() => ({ ok: false }));
              if (!result.ok) {
                toast.error(errors("unknown"));
                return;
              }
              setRequestId(crypto.randomUUID());
              toast(t("bought", { count }));
              router.refresh();
            })
          }
        >
          {t("pack", { count })}
        </Button>
      ))}
    </div>
  );
}

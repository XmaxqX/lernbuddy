"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";

import { cn } from "@/lib/utils";

interface OrderStatusProps {
  order: { orderNumber: string; credits: number; status: "open" | "paid" | "failed" };
}

/** Back from Stripe. The credits come with a message from Stripe to our server, mostly within seconds. */
export function OrderStatus({ order }: OrderStatusProps) {
  const t = useTranslations("credits");
  const router = useRouter();
  const [long, setLong] = useState(false);
  const waiting = order.status === "open";

  useEffect(() => {
    if (!waiting) return;
    let looks = 0;
    const timer = setInterval(() => {
      looks += 1;
      if (looks === 6) setLong(true);
      if (looks > 40) clearInterval(timer);
      // Often at first, then every now and then.
      if (looks <= 12 || looks % 4 === 0) router.refresh();
    }, 2500);
    return () => clearInterval(timer);
  }, [router, waiting]);

  return (
    <div role="status" className={cn("mt-5 rounded-lg px-4 py-3.5", order.status === "failed" ? "bg-redpen-soft" : "bg-marker")}>
      <p className="font-heading text-lg font-semibold">{t(waiting ? "waitingTitle" : order.status === "paid" ? "paidTitle" : "failedTitle")}</p>
      <p className="mt-0.5 leading-relaxed">
        {waiting
          ? t(long ? "waitingLong" : "waitingBody")
          : order.status === "paid"
            ? t("paidBody", { count: order.credits, order: order.orderNumber })
            : t("failedBody")}
      </p>
    </div>
  );
}

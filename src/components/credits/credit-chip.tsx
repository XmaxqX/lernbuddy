import { Phone } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";

export function CreditChip({ balance }: { balance: number }) {
  const t = useTranslations("credits");
  return (
    <Link
      href="/credits"
      className="inline-flex h-11 items-center gap-2 rounded-md px-2 font-medium hover:bg-muted"
    >
      <Phone aria-hidden className="size-4.5 text-primary" />
      {t("balance", { count: balance })}
    </Link>
  );
}

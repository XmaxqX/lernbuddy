import { CreditChip } from "@/components/credits/credit-chip";
import { AppFrame } from "@/components/shell/app-frame";
import { isAdmin, requireUser } from "@/lib/auth";
import { getBalance } from "@/lib/credits";

export default async function TabsLayout({ children }: LayoutProps<"/">) {
  const user = await requireUser();
  const balance = await getBalance(user.id);
  return (
    <AppFrame admin={isAdmin(user)} status={<CreditChip balance={balance} />}>
      {children}
    </AppFrame>
  );
}

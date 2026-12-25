import { CreditChip } from "@/components/credits/credit-chip";
import { AppFrame } from "@/components/shell/app-frame";
import { isAdmin, requireUser } from "@/lib/auth";
import { getBalance } from "@/lib/credits";

/** Same frame without the phone header and tab bar. */
export default async function FocusLayout({ children }: LayoutProps<"/">) {
  const user = await requireUser();
  const balance = await getBalance(user.id);
  return (
    <AppFrame focus admin={isAdmin(user)} status={<CreditChip balance={balance} />}>
      {children}
    </AppFrame>
  );
}

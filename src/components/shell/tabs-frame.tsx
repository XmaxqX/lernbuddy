import type { ReactNode } from "react";

import { CreditChip } from "@/components/credits/credit-chip";
import { isAdmin, requireUser } from "@/lib/auth";
import { getBalance } from "@/lib/credits";

import { AppFrame } from "./app-frame";

/** The signed-in frame with navigation and credit balance. `focus` leaves out the phone's header and tab bar. */
export async function TabsFrame({ children, focus }: { children: ReactNode; focus?: boolean }) {
  const user = await requireUser();
  const [balance, admin] = await Promise.all([getBalance(user.id), isAdmin(user)]);
  return (
    <AppFrame focus={focus} admin={admin} status={<CreditChip balance={balance} />}>
      {children}
    </AppFrame>
  );
}

import { AppFrame } from "@/components/shell/app-frame";
import { isAdmin, requireUser } from "@/lib/auth";

export default async function TabsLayout({ children }: LayoutProps<"/">) {
  const user = await requireUser();
  return <AppFrame admin={isAdmin(user)}>{children}</AppFrame>;
}

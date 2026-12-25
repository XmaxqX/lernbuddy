import { requireUser } from "@/lib/auth";

export default async function SignedInLayout({ children }: LayoutProps<"/">) {
  await requireUser();
  return children;
}

import { redirect } from "next/navigation";

import { getProfile } from "@/lib/data/profile";

/** Everything in here needs an account, the consent and a look at the welcome questions. */
export default async function SignedInLayout({ children }: LayoutProps<"/">) {
  const profile = await getProfile();
  if (!profile.consentAt || !profile.onboardedAt) redirect("/welcome");
  return children;
}

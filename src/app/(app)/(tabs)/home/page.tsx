import { getTranslations } from "next-intl/server";

import { Button } from "@/components/ui/button";
import { requireUser } from "@/lib/auth";

export default async function HomePage() {
  const [user, t, nav] = await Promise.all([requireUser(), getTranslations("common"), getTranslations("nav")]);
  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-8">
      <h1 className="text-4xl font-bold tracking-tight">{nav("today")}</h1>
      <p className="mt-3">{user.email}</p>
      <form action="/auth/signout" method="post" className="mt-6">
        <Button type="submit" variant="outline">
          {t("signOut")}
        </Button>
      </form>
    </div>
  );
}

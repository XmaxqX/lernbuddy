import Link from "next/link";

import { LanguageSwitch } from "@/components/shell/language-switch";
import { LegalFooter } from "@/components/shell/legal-footer";
import { Wordmark } from "@/components/shell/wordmark";

/** Pages everybody can read, signed in or not. */
export default function LegalLayout({ children }: LayoutProps<"/">) {
  return (
    <>
      <header className="mx-auto flex w-full max-w-2xl items-center justify-between px-4 py-3 print:hidden">
        <Link href="/" className="rounded-md">
          <Wordmark />
        </Link>
        <LanguageSwitch />
      </header>
      <main className="mx-auto w-full max-w-2xl flex-1 px-4 pt-8 pb-14">{children}</main>
      <LegalFooter className="max-w-2xl print:hidden" />
    </>
  );
}

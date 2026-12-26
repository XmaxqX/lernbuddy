import Link from "next/link";
import type { ReactNode } from "react";

import type { LegalText as Text } from "@/lib/legal/text";

/** A legal text as a page: one column, short lines, headings to jump to. */
export function LegalText({ text, asOf, children }: { text: Text; asOf?: string; children?: ReactNode }) {
  return (
    <article>
      <h1 className="text-4xl font-bold tracking-tight">{text.title}</h1>
      {text.intro ? <p className="mt-3 text-lg leading-relaxed">{text.intro}</p> : null}
      {children}
      <LegalSections sections={text.sections} />
      {asOf ? <p className="mt-10 text-sm text-muted-foreground">{asOf}</p> : null}
    </article>
  );
}

export function LegalSections({ sections }: Pick<Text, "sections">) {
  return sections.map((section) => (
    <section key={section.title} className="mt-8">
      <h2 className="text-xl font-semibold">{section.title}</h2>
      {section.paragraphs?.map((paragraph) => <Paragraph key={paragraph}>{withLinks(paragraph)}</Paragraph>)}
      {section.items && section.items.length > 0 ? (
        <dl className="mt-2.5 flex flex-col gap-3">
          {section.items.map(({ name, text }) => (
            <div key={name}>
              <dt className="font-semibold">{name}</dt>
              <dd className="leading-relaxed">{withLinks(text)}</dd>
            </div>
          ))}
        </dl>
      ) : null}
      {section.points ? (
        <ul className="mt-2 flex list-disc flex-col gap-2 pl-5 leading-relaxed marker:text-redpen">
          {section.points.map((point) => (
            <li key={point}>{withLinks(point)}</li>
          ))}
        </ul>
      ) : null}
      {section.closing?.map((paragraph) => <Paragraph key={paragraph}>{withLinks(paragraph)}</Paragraph>)}
    </section>
  ));
}

const Paragraph = ({ children }: { children: ReactNode }) => <p className="mt-2 leading-relaxed wrap-break-word">{children}</p>;

/** [words](/address) becomes a link. */
function withLinks(text: string): ReactNode {
  return text.split(/(\[[^\]]+\]\([^)]+\))/).map((part, index) => {
    const [, words, href] = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(part) ?? [];
    if (!href) return part;
    const look = "text-primary underline underline-offset-4";
    return href.startsWith("/") ? (
      <Link key={index} href={href} className={look}>
        {words}
      </Link>
    ) : (
      <a key={index} href={href} className={look}>
        {words}
      </a>
    );
  });
}

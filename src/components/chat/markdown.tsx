"use client";

import "katex/dist/katex.min.css";

import { memo } from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import rehypeKatex from "rehype-katex";
import remarkBreaks from "remark-breaks";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";

import { type Citation, linkCitations } from "@/lib/tutor/citations";
import { cn } from "@/lib/utils";

/** Models fall back to \( \) and \[ \] now and then; the math plugin only knows dollars. */
export function normalizeMath(text: string): string {
  return text
    .split(/(```[\s\S]*?(?:```|$)|`[^`\n]*`)/)
    .map((part, index) =>
      index % 2 === 1
        ? part
        : part
            .replace(/\\\[([\s\S]+?)\\\]/g, (_, formula: string) => `\n$$\n${formula.trim()}\n$$\n`)
            .replace(/\\\(([\s\S]+?)\\\)/g, (_, formula: string) => `$${formula.trim()}$`)
            .replace(/^[ \t]*\$\$(?!\n)([^\n]+?)\$\$[ \t]*$/gm, (_, formula: string) => `$$\n${formula.trim()}\n$$`),
    )
    .join("");
}

const components: Components = {
  a({ href, children }) {
    if (href?.startsWith("#source-")) {
      return (
        <a
          href={href}
          className="mx-0.5 rounded-sm bg-secondary px-1.5 py-0.5 align-[0.1em] text-xs font-semibold text-primary no-underline"
        >
          {children}
        </a>
      );
    }
    return (
      <a href={href} target="_blank" rel="noopener noreferrer nofollow" className="text-primary underline underline-offset-4">
        {children}
      </a>
    );
  },
  // Pictures in an answer could only come from elsewhere, and loading them would tell that server about the student.
  img: () => null,
  table: ({ children }) => (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-left">{children}</table>
    </div>
  ),
  th: ({ children }) => <th className="border-b-2 border-foreground/30 px-2 py-1.5 font-semibold first:pl-0">{children}</th>,
  td: ({ children }) => <td className="border-b px-2 py-1.5 align-top first:pl-0">{children}</td>,
  pre: ({ children }) => <pre className="overflow-x-auto rounded-md bg-muted p-3 text-sm leading-relaxed">{children}</pre>,
  code: ({ children }) => <code className="rounded-sm bg-muted px-1 py-0.5 font-mono text-[0.9em]">{children}</code>,
};

interface MarkdownProps {
  text: string;
  citations?: Citation[];
  className?: string;
}

export const Markdown = memo(function Markdown({ text, citations = [], className }: MarkdownProps) {
  return (
    <div className={cn("tutor-text", className)}>
      <ReactMarkdown
        // Models put equations on lines of their own without the blank line that Markdown asks for.
        remarkPlugins={[remarkGfm, remarkMath, remarkBreaks]}
        rehypePlugins={[[rehypeKatex, { throwOnError: false, strict: false }]]}
        components={components}
      >
        {linkCitations(normalizeMath(text), citations)}
      </ReactMarkdown>
    </div>
  );
});

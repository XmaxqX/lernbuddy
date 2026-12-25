import type { AnchorHTMLAttributes, MouseEvent } from "react";

import { hrefFor, navigate } from "../navigation";

interface LinkProps extends AnchorHTMLAttributes<HTMLAnchorElement> {
  href: string;
  replace?: boolean;
  scroll?: boolean;
  prefetch?: boolean;
}

export default function Link({ href, replace, scroll, prefetch, onClick, ...rest }: LinkProps) {
  void prefetch; // not an attribute that <a> knows
  function follow(event: MouseEvent<HTMLAnchorElement>) {
    onClick?.(event);
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    navigate(href, { replace, scroll });
  }
  return <a {...rest} href={hrefFor(href)} onClick={follow} />;
}

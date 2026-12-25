"use client";

import { Toaster as Sonner } from "sonner";

export function Toaster() {
  return (
    <Sonner
      position="top-center"
      toastOptions={{
        classNames: {
          toast: "!rounded-lg !border !border-border !bg-foreground !text-background !text-base !font-sans !shadow-lg",
          actionButton: "!bg-background !text-foreground !h-9 !px-3 !text-sm",
        },
      }}
    />
  );
}

import { useRef } from "react"

/**
 * Gives the focus back to the button that opened a dialog. Radix does that only
 * for its own Trigger, and most dialogs here are opened by state.
 */
export function useReturnFocus() {
  const origin = useRef<HTMLElement | null>(null)
  return {
    onOpenAutoFocus() {
      const active = document.activeElement as HTMLElement | null
      // A menu item is gone by the time the dialog closes, its menu button isn't.
      const menuButton = active?.closest("[role=menu]")?.getAttribute("aria-labelledby")
      origin.current = menuButton ? document.getElementById(menuButton) : active
    },
    onCloseAutoFocus(event: Event) {
      if (!origin.current?.isConnected) return
      event.preventDefault()
      origin.current.focus({ preventScroll: true })
    },
  }
}

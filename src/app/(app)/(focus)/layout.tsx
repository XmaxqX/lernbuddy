import { TabsFrame } from "@/components/shell/tabs-frame";

/** Same frame without the phone header and tab bar: a chat needs the full height. */
export default function FocusLayout({ children }: LayoutProps<"/">) {
  return <TabsFrame focus>{children}</TabsFrame>;
}

import { TabsFrame } from "@/components/shell/tabs-frame";

export default function TabsLayout({ children }: LayoutProps<"/">) {
  return <TabsFrame>{children}</TabsFrame>;
}

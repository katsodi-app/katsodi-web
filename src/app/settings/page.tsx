import type { Metadata } from "next";
import { pageMetadata } from "@/lib/site";
import { SettingsScreen } from "@/components/settings-screen";
export const metadata: Metadata = pageMetadata({
  path: "/settings",
  title: "Настройки · Katsodi",
  index: false,
});
export default function Page() {
  return <SettingsScreen />;
}

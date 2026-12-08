import type { Metadata } from "next";
import { pageMetadata } from "@/lib/site";
import { CreditsScreen } from "@/components/credits-screen";
export const metadata: Metadata = pageMetadata({
  path: "/credits",
  title: "Авторы и источники Katsodi — изображения и эмодзи",
  description:
    "Источники изображений, шрифтов, эмодзи и сервисов в Katsodi: авторы и лицензии. Katsodi — проект с открытым кодом.",
});
export default function Page() {
  return <CreditsScreen />;
}

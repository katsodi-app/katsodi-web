import type { Metadata } from "next";
import { Caveat, Oswald } from "next/font/google";
import { OverviewScreen } from "@/components/overview-screen";
import { pageMetadata } from "@/lib/site";

// Display faces for this page only (both OFL, both with Cyrillic). next/font
// self-hosts them, so they load from Katsodi's own origin like Manrope.
const display = Oswald({
  subsets: ["latin", "cyrillic"],
  weight: "700",
  display: "swap",
  variable: "--font-display",
});
const hand = Caveat({
  subsets: ["latin", "cyrillic"],
  weight: "500",
  display: "swap",
  variable: "--font-hand",
});

export const metadata: Metadata = pageMetadata({
  path: "/overview",
  title: "Katsodi — Обзор проекта / Project overview",
  description:
    "Комнаты, музыка, фандомы и демонстрация экрана: всё, чтобы смотреть и слушать вместе. Открытый код. Watch together.",
});
export default function Page() {
  return (
    <div className={`${display.variable} ${hand.variable}`}>
      <OverviewScreen />
    </div>
  );
}

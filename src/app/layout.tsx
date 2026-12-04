import type { Metadata, Viewport } from "next";
import { preload } from "react-dom";
import { WorkspaceProvider } from "@/components/workspace-provider";
import { MusicPlayerProvider } from "@/components/music-player-provider";
import { Shell } from "@/components/shell";
import { ThemeProvider } from "@/components/theme-provider";
import { themeBootstrap } from "@/lib/themes";
import { supabaseConfig } from "@/lib/supabase/config";
import { consentBootstrap } from "@/lib/consent-bootstrap";
import { resourceBootstrap } from "@/lib/platform/performance-policy";
import { PlatformRuntime } from "@/components/platform-runtime";
import "./fonts.css";
import "./globals.css";
import "./brand.css";
import "./components.css";
import "./room.css";
import "./signal.css";
import "./profile-settings.css";
import "./music-library.css";
import "./platform-ux.css";
import "./mobile-home.css";
import "./room-studio.css";
import "./overview.css";
import "./site-footer.css";
export const metadata: Metadata = {
  title: "Katsodi — Better together",
  description:
    "Собирайтесь с друзьями, чтобы вместе смотреть и слушать. Watch, listen, and spend time together.",
  // Installable web app (src/app/manifest.ts); iOS reads these instead.
  appleWebApp: { capable: true, title: "Katsodi", statusBarStyle: "default" },
  // The header logo (AudioLines) on the Obsidian canvas. favicon.ico is
  // linked by its file; setting `icons` here hides app/icon.svg, so it is
  // named explicitly for browsers that prefer a sharp vector icon.
  icons: {
    icon: { url: "/icon.svg", type: "image/svg+xml" },
    apple: "/icons/apple-touch-icon.png",
  },
};
export const viewport: Viewport = { themeColor: "#0c0e11" };
export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  // Both interface languages need these two Manrope subsets (fonts.css) on
  // every page; preloading them lets the font arrive with the stylesheet.
  for (const subset of ["latin", "cyrillic"])
    preload(`/fonts/manrope/manrope-${subset}.woff2`, {
      as: "font",
      type: "font/woff2",
      crossOrigin: "anonymous",
    });
  return (
    <html lang="ru" data-theme="obsidian" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeBootstrap }} />
        <script dangerouslySetInnerHTML={{ __html: consentBootstrap }} />
        <script dangerouslySetInnerHTML={{ __html: resourceBootstrap }} />
      </head>
      <body>
        <PlatformRuntime />
        <ThemeProvider>
          <WorkspaceProvider>
            <MusicPlayerProvider>
              <Shell backendConfigured={!!supabaseConfig()}>{children}</Shell>
            </MusicPlayerProvider>
          </WorkspaceProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}

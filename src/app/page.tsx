import type { Metadata } from "next";
import { SITE_TITLE, pageMetadata, siteStructuredData } from "@/lib/site";
import { StructuredData } from "@/components/structured-data";
import { WelcomePage } from "@/components/welcome-page";
export const metadata: Metadata = pageMetadata({
  path: "/",
  title: SITE_TITLE,
});
export default function Page() {
  return (
    <>
      <StructuredData data={siteStructuredData()} />
      <WelcomePage />
    </>
  );
}

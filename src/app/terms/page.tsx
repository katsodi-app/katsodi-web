import type { Metadata } from "next";
import { LegalDocument } from "@/components/legal-sections";
import { legalDoc } from "@/content/legal";
import { pageMetadata } from "@/lib/site";

const doc = legalDoc("terms");
export const metadata: Metadata = pageMetadata({
  path: "/terms",
  title: `${doc.title} · Katsodi`,
  description: doc.summary,
});

export default function Page() {
  return <LegalDocument doc={doc} />;
}

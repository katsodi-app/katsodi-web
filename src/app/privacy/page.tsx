import type { Metadata } from "next";
import { LegalDocument } from "@/components/legal-sections";
import { legalDoc } from "@/content/legal";
import { pageMetadata } from "@/lib/site";

const doc = legalDoc("privacy");
export const metadata: Metadata = pageMetadata({
  path: "/privacy",
  title: `${doc.title} · Katsodi`,
  description: doc.summary,
});

export default function Page() {
  return <LegalDocument doc={doc} />;
}

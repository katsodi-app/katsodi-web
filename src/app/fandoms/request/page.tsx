import type { Metadata } from "next";
import { pageMetadata } from "@/lib/site";
import { myFandomRequests } from "@/lib/server/community-fandoms";
import { FandomRequestPage } from "@/components/fandom-request";

export const metadata: Metadata = pageMetadata({
  path: "/fandoms/request",
  title: "Предложить фандом · Katsodi",
  index: false,
});
export default async function Page() {
  return <FandomRequestPage state={await myFandomRequests()} />;
}

import type { Metadata } from "next";
import { pageMetadata } from "@/lib/site";
import { AuthRoute } from "@/components/auth-route";
export const metadata: Metadata = pageMetadata({
  path: "/reset-password",
  title: "Новый пароль · Katsodi",
  index: false,
});
export default function Page() {
  return <AuthRoute mode="reset" />;
}

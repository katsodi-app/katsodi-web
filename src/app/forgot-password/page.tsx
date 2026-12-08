import type { Metadata } from "next";
import { pageMetadata } from "@/lib/site";
import { AuthRoute } from "@/components/auth-route";
export const metadata: Metadata = pageMetadata({
  path: "/forgot-password",
  title: "Восстановление пароля · Katsodi",
  index: false,
});
export default function Page({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; error?: string }>;
}) {
  return <AuthRoute mode="forgot" searchParams={searchParams} />;
}

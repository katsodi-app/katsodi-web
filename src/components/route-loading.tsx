"use client";
import { useWorkspace } from "@/components/workspace-provider";
/**
 * The loading screen of the private routes that wait for account data. Public
 * pages have none on purpose: React moves a large finished page behind its
 * fallback in the HTML, so crawlers that do not run scripts saw only this
 * screen instead of the page.
 */
export default function RouteLoading() {
  const { t } = useWorkspace();
  return (
    <div className="brand-loading" role="status" aria-busy="true">
      <div className="brand-loading-title" aria-hidden="true" />
      <div className="brand-loading-grid" aria-hidden="true">
        <span />
        <span />
        <span />
      </div>
      <p>{t.loading}</p>
    </div>
  );
}

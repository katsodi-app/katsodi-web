"use client";
import { Ban } from "lucide-react";
import type { Suspension } from "@/lib/reports";
import { useWorkspace } from "./workspace-provider";

/** Tells the person why nothing works, until when, and where to write. */
export function SuspensionNotice({ suspension }: { suspension: Suspension }) {
  const { t, locale } = useWorkspace();
  const s = t.safety;
  return (
    <div className="notice suspension-notice" role="alert">
      <Ban size={18} aria-hidden="true" />
      <div>
        <strong>
          {suspension.until
            ? s.youUntil.replace(
                "{date}",
                new Date(suspension.until).toLocaleString(locale, {
                  day: "numeric",
                  month: "long",
                  hour: "2-digit",
                  minute: "2-digit",
                }),
              )
            : s.youForever}
        </strong>
        {suspension.reason && <p>{suspension.reason}</p>}
        <a href="/contact" className="text-link">
          {s.appeal}
        </a>
      </div>
    </div>
  );
}

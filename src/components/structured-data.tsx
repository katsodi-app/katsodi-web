"use client";
import { usePathname } from "next/navigation";
import { breadcrumbs } from "@/lib/site";

/**
 * Schema.org JSON-LD for search engines. "<" is escaped so text inside the
 * data (a fandom or track name) can never close the script element.
 */
export function StructuredData({ data }: { data: object }) {
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{
        __html: JSON.stringify(data).replace(/</g, "\\u003c"),
      }}
    />
  );
}

/** Breadcrumb names of the public pages that have no data-driven title. */
const pageNames: Record<string, string> = {
  "/home": "Главная",
  "/rooms": "Комнаты",
  "/network": "Общие комнаты",
  "/fandoms": "Фандомы",
  "/music": "Музыка",
  "/overview": "Обзор проекта",
  "/credits": "Источники",
  "/about": "О Katsodi",
  "/contact": "Контакты",
  "/guidelines": "Правила сообщества",
  "/terms": "Условия использования",
  "/privacy": "Конфиденциальность",
  "/cookies": "Cookie",
  "/copyright": "Авторские права",
};

/**
 * The BreadcrumbList of the current static public page (rendered once in the
 * root layout); data-driven pages such as a fandom add their own.
 */
export function PageBreadcrumbs() {
  const path = usePathname();
  const name = pageNames[path];
  return name ? <StructuredData data={breadcrumbs([{ name, path }])} /> : null;
}

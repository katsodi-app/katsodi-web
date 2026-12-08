"use client";
import { useEffect, useId, useRef, useState } from "react";
import { Check, ChevronDown } from "lucide-react";
import { languages, type Locale } from "@/lib/i18n";
import { Emoji } from "./emoji";
import { useWorkspace } from "./workspace-provider";

/**
 * The interface language: a flag button that opens the list of languages,
 * each with its flag and its own name. Flags are Apple emoji images, so they
 * show on Windows too, where the system font has no flags.
 */
export function LanguagePicker({ showName = false }: { showName?: boolean }) {
  const { locale, setLocale, t } = useWorkspace();
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const items = useRef<(HTMLButtonElement | null)[]>([]);
  const menuId = useId();
  const current = languages.find((l) => l.locale === locale) ?? languages[0];

  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", outside);
    items.current[languages.indexOf(current)]?.focus();
    return () => document.removeEventListener("pointerdown", outside);
  }, [open, current]);

  function choose(value: Locale) {
    setLocale(value);
    setOpen(false);
    root.current
      ?.querySelector<HTMLButtonElement>(".language-picker-button")
      ?.focus();
  }
  function onKeyDown(event: React.KeyboardEvent) {
    if (!open) return;
    const index = items.current.findIndex(
      (item) => item === document.activeElement,
    );
    if (event.key === "Escape") {
      event.preventDefault();
      setOpen(false);
      root.current
        ?.querySelector<HTMLButtonElement>(".language-picker-button")
        ?.focus();
    } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const step = event.key === "ArrowDown" ? 1 : -1;
      items.current[
        (index + step + languages.length) % languages.length
      ]?.focus();
    } else if (event.key === "Tab") setOpen(false);
  }

  return (
    <div className="language-picker" ref={root} onKeyDown={onKeyDown}>
      <button
        type="button"
        className="language-picker-button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-label={`${t.language}: ${current.name}`}
        title={t.language}
        onClick={() => setOpen((value) => !value)}
      >
        <Emoji char={current.flag} label="" eager />
        {showName && <span lang={current.locale}>{current.name}</span>}
        <ChevronDown size={15} aria-hidden />
      </button>
      {open && (
        <div
          className="language-picker-menu"
          role="menu"
          id={menuId}
          aria-label={t.language}
        >
          {languages.map((language, index) => (
            <button
              key={language.locale}
              ref={(item) => {
                items.current[index] = item;
              }}
              type="button"
              role="menuitemradio"
              aria-checked={language.locale === locale}
              lang={language.locale}
              onClick={() => choose(language.locale)}
            >
              <Emoji char={language.flag} label="" />
              <span>{language.name}</span>
              {language.locale === locale && <Check size={16} aria-hidden />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

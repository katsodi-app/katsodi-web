"use client";
import { useSyncExternalStore } from "react";
import { consentKey, consentVersion } from "./consent-bootstrap";
import { clearTaste } from "./taste";

/**
 * The visitor's choices: embedded third-party media (players and websites
 * that may set their own cookies), and personalization (the katsodi_taste
 * cookie that remembers rooms and fandoms opened on this device for "For
 * you" recommendations, src/lib/taste.ts). Everything else Katsodi stores
 * is strictly necessary.
 * Stored on this device; bump `consentVersion` if the choice ever needs to
 * cover something new, which asks everyone again.
 */
export { consentKey, consentVersion };
export type Consent = {
  v: number;
  externalMedia: boolean;
  personalization: boolean;
  at: string;
};

const changed = "katsodi:consent";
let cache: { raw: string | null; value: Consent | null } = {
  raw: null,
  value: null,
};

function read(): Consent | null {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(consentKey);
  } catch {
    return cache.value;
  }
  if (raw === cache.raw) return cache.value;
  let value: Consent | null = null;
  try {
    const parsed = raw ? JSON.parse(raw) : null;
    if (
      parsed &&
      parsed.v === consentVersion &&
      typeof parsed.externalMedia === "boolean" &&
      typeof parsed.personalization === "boolean" &&
      typeof parsed.at === "string"
    )
      value = parsed;
  } catch {
    value = null;
  }
  cache = { raw, value };
  return value;
}

/** Saves a choice; personalization keeps its current value unless given. */
export function saveConsent(externalMedia: boolean, personalization?: boolean) {
  const value: Consent = {
    v: consentVersion,
    externalMedia,
    personalization: personalization ?? read()?.personalization ?? false,
    at: new Date().toISOString(),
  };
  try {
    localStorage.setItem(consentKey, JSON.stringify(value));
  } catch {
    // Storage blocked: keep the choice for this page view only.
    cache = { raw: JSON.stringify(value), value };
  }
  // Without consent the taste cookie must not stay behind.
  if (!value.personalization) clearTaste();
  window.dispatchEvent(new Event(changed));
}

function subscribe(notify: () => void) {
  const onStorage = (event: StorageEvent) => {
    if (event.key === consentKey) notify();
  };
  window.addEventListener(changed, notify);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(changed, notify);
    window.removeEventListener("storage", onStorage);
  };
}

/**
 * `undefined` while rendering on the server (no choice is known yet),
 * `null` when the visitor has not chosen, otherwise their choice.
 */
export function useConsent(): Consent | null | undefined {
  return useSyncExternalStore(subscribe, read, () => undefined);
}

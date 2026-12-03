"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { saveConsent, useConsent } from "@/lib/consent";
import { useLocale } from "./workspace-provider";

/**
 * Asks once about embedded third-party media, with an unticked box for
 * personalized recommendations (the katsodi_taste cookie). Both media
 * choices are equal buttons and save the box as it is; nothing third-party
 * loads and no taste cookie is set before a choice. Changeable on /cookies
 * (CookiePreferences).
 */
export function ConsentBanner() {
  const consent = useConsent();
  const pathname = usePathname();
  const { t } = useLocale();
  const c = t.consent;
  const [personalize, setPersonalize] = useState(false);
  // Not chosen yet: ask. The server (undefined) renders the banner too, so it
  // paints with the page instead of appearing after hydration; a stored
  // choice hides it before first paint (consentBootstrap) and removes it here.
  const unchosen = consent === null;
  useEffect(() => {
    // A choice cleared in another tab must show the banner again.
    if (unchosen) delete document.documentElement.dataset.consent;
  }, [unchosen]);
  // The cookie page has the same controls inline.
  if (consent || pathname === "/cookies") return null;
  return (
    <section
      className="consent-banner"
      role="region"
      aria-labelledby="consent-title"
    >
      <div>
        <h2 id="consent-title">{c.title}</h2>
        <p>
          {c.text}{" "}
          <Link href="/cookies" className="text-link">
            {c.learnMore}
          </Link>
        </p>
        <label className="consent-option">
          <input
            type="checkbox"
            checked={personalize}
            onChange={(event) => setPersonalize(event.target.checked)}
          />
          <span>
            <strong>{c.personalization}</strong>
            <small>{c.personalizationHint}</small>
          </span>
        </label>
      </div>
      <div className="consent-actions">
        <button
          type="button"
          className="button button-secondary"
          onClick={() => saveConsent(false, personalize)}
        >
          {/* With the box ticked this is no longer "necessary only". */}
          {personalize ? c.noPlayers : c.necessaryOnly}
        </button>
        <button
          type="button"
          className="button button-secondary"
          onClick={() => saveConsent(true, personalize)}
        >
          {c.allowMedia}
        </button>
      </div>
    </section>
  );
}

/** The same choice, shown and changeable on the Cookie Policy page. */
export function CookiePreferences() {
  const consent = useConsent();
  const { t, locale } = useLocale();
  const c = t.consent;
  const allowed = consent?.externalMedia === true;
  const personalized = consent?.personalization === true;
  return (
    <div className="cookie-preferences brand-surface">
      <fieldset>
        <legend>{c.preferences}</legend>
        <label>
          <input type="checkbox" checked disabled />
          <span>
            <strong>{c.necessary}</strong>
            <small>{c.necessaryHint}</small>
          </span>
        </label>
        <label>
          <input
            type="checkbox"
            checked={allowed}
            disabled={consent === undefined}
            onChange={(event) => saveConsent(event.target.checked)}
          />
          <span>
            <strong>{c.media}</strong>
            <small>{c.mediaHint}</small>
          </span>
        </label>
        <label>
          <input
            type="checkbox"
            checked={personalized}
            disabled={consent === undefined}
            onChange={(event) => saveConsent(allowed, event.target.checked)}
          />
          <span>
            <strong>{c.personalization}</strong>
            <small>{c.personalizationHint}</small>
          </span>
        </label>
      </fieldset>
      <p role="status" className="form-hint">
        {consent
          ? `${c.saved}: ${allowed ? c.allowedState : c.blockedState}${personalized ? `, ${c.personalizationState}` : ""} · ${new Intl.DateTimeFormat(
              locale,
              { dateStyle: "medium", timeStyle: "short" },
            ).format(new Date(consent.at))}`
          : consent === null
            ? c.notChosen
            : ""}
      </p>
    </div>
  );
}

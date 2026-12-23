"use client";
import Link from "next/link";
import {
  ArrowUpRight,
  Bell,
  Database,
  Download,
  Gauge,
  Languages,
  Palette,
  UserRound,
} from "lucide-react";
import { useWorkspace } from "./workspace-provider";
import { LanguagePicker } from "./language-picker";
import { ThemePicker } from "./theme-picker";
import { PageIntro } from "./page-design";
import {
  InstallSettings,
  PerformanceSettings,
  PushSettings,
  SyncLogSettings,
} from "./platform-settings";

export function SettingsScreen() {
  const { t, clear, ready } = useWorkspace();
  return (
    <>
      <PageIntro
        eyebrow={t.design.settingsEyebrow}
        title={t.settings}
        description={t.settingsIntro}
        motif="settings"
      />
      <div className="settings-layout">
        <nav className="settings-index" aria-label={t.settings}>
          <a href="#appearance">
            <Palette size={17} />
            {t.appearance}
          </a>
          <a href="#preferences">
            <Languages size={17} />
            {t.design.preferences}
          </a>
          <a href="#performance">
            <Gauge size={17} />
            {t.platform.performanceTitle}
          </a>
          <a href="#app">
            <Download size={17} />
            {t.platform.installTitle}
          </a>
          <a href="#notifications">
            <Bell size={17} />
            {t.notices.push}
          </a>
          <a href="#local-storage">
            <Database size={17} />
            {t.storage}
          </a>
          <Link href="/account">
            <UserRound size={17} />
            {t.network.account}
          </Link>
        </nav>
        <div className="settings-surface">
          <div id="appearance" className="settings-surface">
            <ThemePicker />
          </div>
          <div className="settings-card" id="preferences">
            <section>
              <div>
                <h2>{t.language}</h2>
                <p>{t.languageHint}</p>
              </div>
              <LanguagePicker showName />
            </section>
            <PerformanceSettings />
            <InstallSettings />
            <PushSettings />
            <SyncLogSettings />
            <section id="local-storage" className="settings-danger">
              <div>
                <h2>{t.storage}</h2>
                <p>{t.design.dangerHint}</p>
              </div>
              <button
                disabled={!ready}
                className="button button-secondary"
                onClick={() => {
                  if (window.confirm(t.clearConfirm)) clear();
                }}
              >
                {t.clear}
              </button>
            </section>
            <section>
              <div className="settings-account-link">
                <UserRound size={23} />
                <div>
                  <h2>{t.network.account}</h2>
                  <p>{t.design.sessionHint}</p>
                </div>
              </div>
              <Link href="/account" className="text-link">
                <ArrowUpRight size={19} />
                <span className="sr-only">{t.network.account}</span>
              </Link>
            </section>
          </div>
        </div>
      </div>
    </>
  );
}

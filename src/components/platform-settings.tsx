"use client";
import { useEffect, useState, useSyncExternalStore } from "react";
import { Bell, Download, Gauge, ScrollText } from "lucide-react";
import {
  setSyncLog,
  subscribeSyncLog,
  syncLogEnabled,
  syncLogText,
} from "@/lib/sync-log";
import { desktopCapabilities, isDesktopShell } from "@/lib/platform/desktop";
import {
  installState,
  requestInstall,
  subscribeInstall,
  type InstallState,
} from "@/lib/platform/install";
import {
  disablePush,
  enablePush,
  pushState,
  type PushState,
} from "@/lib/platform/push";
import {
  isResourceMode,
  readResourceSignals,
  RESOURCE_MODE_KEY,
  resolveResources,
  resourceModes,
  type ResourceMode,
} from "@/lib/platform/performance-policy";
import { useWorkspace } from "./workspace-provider";

const modeListeners = new Set<() => void>();
function readMode(): ResourceMode {
  try {
    const stored = localStorage.getItem(RESOURCE_MODE_KEY);
    return isResourceMode(stored) ? stored : "auto";
  } catch {
    return "auto";
  }
}
function subscribeMode(listener: () => void) {
  modeListeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    modeListeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

/** Applies a mode to this document; the choice survives reloads. */
function applyMode(mode: ResourceMode) {
  try {
    if (mode === "auto") localStorage.removeItem(RESOURCE_MODE_KEY);
    else localStorage.setItem(RESOURCE_MODE_KEY, mode);
  } catch {
    /* Storage is unavailable: the mode still applies to this page. */
  }
  document.documentElement.dataset.resources = resolveResources(
    mode,
    readResourceSignals(),
  );
  modeListeners.forEach((listener) => listener());
}

/** Settings: Auto, Standard or Low resource. */
export function PerformanceSettings() {
  const { t } = useWorkspace();
  const p = t.platform;
  const stored = useSyncExternalStore<ResourceMode>(
    subscribeMode,
    readMode,
    () => "auto",
  );
  // A choice that storage could not keep still shows for this page.
  const [unsaved, setUnsaved] = useState<ResourceMode | null>(null);
  const mode = unsaved ?? stored;
  const autoChoice = useSyncExternalStore(
    subscribeMode,
    () => resolveResources("auto", readResourceSignals()),
    () => "standard" as const,
  );
  const labels: Record<ResourceMode, string> = {
    auto: p.resourceAuto,
    standard: p.resourceStandard,
    low: p.resourceLow,
  };
  return (
    <section id="performance">
      <div>
        <h2>
          <Gauge size={17} aria-hidden="true" /> {p.performanceTitle}
        </h2>
        <p>{p.performanceHint}</p>
        {mode === "auto" && (
          <p className="settings-note" role="status">
            {autoChoice === "low" ? p.resourceAutoLow : p.resourceAutoStandard}
          </p>
        )}
      </div>
      <select
        aria-label={p.resourceMode}
        value={mode}
        onChange={(event) => {
          const next = event.target.value;
          if (!isResourceMode(next)) return;
          applyMode(next);
          setUnsaved(readMode() === next ? null : next);
        }}
      >
        {resourceModes.map((value) => (
          <option key={value} value={value}>
            {labels[value]}
          </option>
        ))}
      </select>
    </section>
  );
}

/**
 * Settings: the sync diagnostic log for support (lib/sync-log.ts): on or
 * off, and a copy of what it holds.
 */
export function SyncLogSettings() {
  const { t } = useWorkspace();
  const n = t.native;
  const on = useSyncExternalStore(subscribeSyncLog, syncLogEnabled, () => false);
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    const header = `Katsodi web, ${navigator.userAgent}, UTC times`;
    try {
      await navigator.clipboard.writeText(syncLogText(header));
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };
  return (
    <section id="sync-log">
      <div>
        <h2>
          <ScrollText size={17} aria-hidden="true" /> {n.syncLogTitle}
        </h2>
        <p>{n.syncLogHint}</p>
        {copied && (
          <p className="settings-note" role="status">
            {n.syncLogCopied}
          </p>
        )}
      </div>
      <div className="settings-actions">
        <select
          aria-label={n.syncLogTitle}
          value={on ? "on" : "off"}
          onChange={(event) => setSyncLog(event.target.value === "on")}
        >
          <option value="off">{n.syncLogOff}</option>
          <option value="on">{n.syncLogOn}</option>
        </select>
        <button type="button" onClick={copy}>
          {n.syncLogCopy}
        </button>
      </div>
    </section>
  );
}

/**
 * Settings: push notifications in this browser (migration 4000). Asked for
 * by the button only; says plainly when the browser or the server can't.
 */
export function PushSettings() {
  const { t, locale } = useWorkspace();
  const n = t.notices;
  // "": the server has no push keys, or nobody is signed in.
  const [key, setKey] = useState<string | null>(null);
  const [state, setState] = useState<PushState | null>(null);
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let current = true;
    void Promise.all([
      fetch("/api/account/notices")
        .then((response) => (response.ok ? response.json() : null))
        .catch(() => null),
      pushState(),
    ]).then(([notices, now]) => {
      if (!current) return;
      setKey(notices?.pushKey ?? "");
      setState(now);
    });
    return () => {
      current = false;
    };
  }, []);
  const toggle = async () => {
    setPending(true);
    setFailed(false);
    if (state === "on") await disablePush();
    else setFailed(!(await enablePush(key ?? "", locale)));
    setState(await pushState());
    setPending(false);
  };
  if (state === null || key === null) return null;
  const usable = state === "on" || (state === "off" && key !== "");
  return (
    <section id="notifications">
      <div>
        <h2>
          <Bell size={17} aria-hidden="true" /> {n.push}
        </h2>
        <p>{n.pushHint}</p>
        <p className="settings-note" role="status">
          {failed && state === "off"
            ? n.pushFailed
            : state === "on"
              ? n.pushEnabled
              : state === "unsupported"
                ? n.pushUnsupported
                : state === "blocked"
                  ? n.pushBlocked
                  : key === ""
                    ? n.pushUnconfigured
                    : ""}
        </p>
      </div>
      {usable && (
        <button
          className="button button-secondary"
          disabled={pending}
          onClick={() => void toggle()}
        >
          {state === "on" ? n.pushOff : n.pushOn}
        </button>
      )}
    </section>
  );
}

/**
 * Settings: install the site as an app, or say which app this already is.
 * The button appears only when the browser really offered installation.
 */
export function InstallSettings() {
  const { t } = useWorkspace();
  const p = t.platform;
  const state = useSyncExternalStore<InstallState | null>(
    subscribeInstall,
    installState,
    () => null,
  );
  // null: not known yet; "": a shell that reported nothing usable.
  const [desktop, setDesktop] = useState<string | null>(null);
  const [inShell, setInShell] = useState(false);
  useEffect(() => {
    if (!isDesktopShell()) return;
    let current = true;
    void desktopCapabilities().then((capabilities) => {
      if (!current) return;
      setInShell(true);
      setDesktop(capabilities?.appVersion ?? "");
    });
    return () => {
      current = false;
    };
  }, []);
  if (state === null) return null;
  const text = inShell
    ? desktop
      ? p.desktopInfo.replace("{version}", desktop)
      : p.desktopOld
    : state === "installed"
      ? p.installDone
      : state === "ios"
        ? p.installIos
        : state === "available"
          ? p.installHint
          : `${p.installHint} ${p.installUnavailable}`;
  return (
    <section id="app">
      <div>
        <h2>
          <Download size={17} aria-hidden="true" /> {p.installTitle}
        </h2>
        <p>{text}</p>
      </div>
      {!inShell && state === "available" && (
        <button
          className="button button-secondary"
          onClick={() => void requestInstall()}
        >
          {p.installButton}
        </button>
      )}
    </section>
  );
}

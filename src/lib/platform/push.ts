import { removePush, savePush } from "@/lib/server/event-actions";
import { isDesktopShell } from "./desktop";

/**
 * Push notifications of this browser. They need the service worker, which
 * runs only on the published site (install.ts), and the person's consent,
 * asked by a click in Settings and never on its own.
 */
export type PushState = "unsupported" | "blocked" | "off" | "on";

async function registration() {
  if (
    isDesktopShell() ||
    !("serviceWorker" in navigator) ||
    !("PushManager" in window) ||
    !("Notification" in window)
  )
    return undefined;
  return navigator.serviceWorker.getRegistration("/");
}

export async function pushState(): Promise<PushState> {
  try {
    const worker = await registration();
    if (!worker) return "unsupported";
    if (Notification.permission === "denied") return "blocked";
    return (await worker.pushManager.getSubscription()) ? "on" : "off";
  } catch {
    return "unsupported";
  }
}

const save = (subscription: PushSubscription, locale: string) => {
  const { keys } = subscription.toJSON();
  return savePush({
    endpoint: subscription.endpoint,
    p256dh: keys?.p256dh,
    auth: keys?.auth,
    locale,
  });
};

/** Asks the person, then subscribes; false when either did not work out. */
export async function enablePush(
  publicKey: string,
  locale: string,
): Promise<boolean> {
  try {
    const worker = await registration();
    if (!worker || (await Notification.requestPermission()) !== "granted")
      return false;
    const subscription = await worker.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: publicKey,
    });
    if (await save(subscription, locale)) return true;
    await subscription.unsubscribe();
    return false;
  } catch {
    return false;
  }
}

/** Also on signing out: the next person here must not see these notices. */
export async function disablePush(): Promise<void> {
  try {
    const subscription = await (
      await registration()
    )?.pushManager.getSubscription();
    if (!subscription) return;
    const endpoint = subscription.endpoint;
    await subscription.unsubscribe();
    await removePush(endpoint);
  } catch {
    /* A dead subscription is forgotten by the server at the next push. */
  }
}

/** Keeps the server's copy right: this account, this language. */
export async function refreshPush(locale: string): Promise<void> {
  try {
    const subscription = await (
      await registration()
    )?.pushManager.getSubscription();
    if (subscription) await save(subscription, locale);
  } catch {
    /* Tried again on the next visit. */
  }
}

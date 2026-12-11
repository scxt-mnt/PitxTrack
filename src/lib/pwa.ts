// Service worker registration + "Add to Home Screen" helpers.
export type InstallEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };

// Chrome fires "beforeinstallprompt" very early, often before React mounts.
// Catch it here (this file is imported from main.tsx) and hand it over later.
let saved: InstallEvent | null = null;
const subs = new Set<() => void>();
const notify = () => subs.forEach(f => f());

if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", e => { e.preventDefault(); saved = e as InstallEvent; notify(); });
  window.addEventListener("appinstalled", () => { saved = null; notify(); });
}
export const getInstallEvent = () => saved;
export const clearInstallEvent = () => { saved = null; notify(); };
export const onInstallChange = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };

export function registerSW() {
  if (!("serviceWorker" in navigator)) return;
  if (!(import.meta as any).env?.PROD) return;   // skip in dev so it never serves stale code
  const reg = () => navigator.serviceWorker.register("sw.js").catch(e => console.warn("[PWA] SW failed:", e));
  if (document.readyState === "complete") reg(); else window.addEventListener("load", reg);
}

export const isStandalone = () =>
  window.matchMedia?.("(display-mode: standalone)").matches || (navigator as any).standalone === true;

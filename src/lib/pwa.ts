// Service worker registration + "Add to Home Screen" helpers.
export type InstallEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };

export function registerSW() {
  if (!("serviceWorker" in navigator)) return;
  if (!(import.meta as any).env?.PROD) return;   // skip in dev so it never serves stale code
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("sw.js").catch(e => console.warn("[PWA] SW failed:", e));
  });
}

export const isStandalone = () =>
  window.matchMedia?.("(display-mode: standalone)").matches || (navigator as any).standalone === true;

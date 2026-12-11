// Detects Facebook / Messenger / Instagram in-app browsers (they often block GPS)
// and helps the user jump to a real browser.
const ua = () => navigator.userAgent || "";
export const isInApp = () => /FBAN|FBAV|FB_IAB|FBIOS|FBSS|Orca-Android|MessengerLite|MessengerForiOS|Instagram/i.test(ua());
export const isAndroid = () => /Android/i.test(ua());
export const isIOS = () => /iPhone|iPad|iPod/i.test(ua());

const url = () => location.href.split("#")[0];
const bare = () => url().replace(/^https?:\/\//, "");
const scheme = () => location.protocol.replace(":", "");

export function openInChrome() {
  if (isAndroid())
    location.href = `intent://${bare()}#Intent;scheme=${scheme()};package=com.android.chrome;S.browser_fallback_url=${encodeURIComponent(url())};end`;
  else if (isIOS())
    location.href = url().replace(/^http/, "googlechrome"); // https -> googlechromes://
}

// Android: lets the phone pick/open the default browser. iOS: Firefox.
export function openInOther() {
  if (isAndroid())
    location.href = `intent://${bare()}#Intent;scheme=${scheme()};action=android.intent.action.VIEW;category=android.intent.category.BROWSABLE;end`;
  else if (isIOS())
    location.href = "firefox://open-url?url=" + encodeURIComponent(url());
}

export async function copyLink(): Promise<boolean> {
  try { await navigator.clipboard.writeText(url()); return true; } catch {}
  try {
    const t = document.createElement("textarea");
    t.value = url(); t.style.position = "fixed"; t.style.opacity = "0";
    document.body.appendChild(t); t.select();
    const ok = document.execCommand("copy"); t.remove(); return ok;
  } catch { return false; }
}

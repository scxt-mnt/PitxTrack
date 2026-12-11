import { useEffect, useState } from "react";
import { clearInstallEvent, getInstallEvent, isStandalone, onInstallChange } from "../lib/pwa";
import { isAndroid, isInApp, isIOS } from "../lib/inApp";

const KEY = "pitx-install-dismissed";
const SNOOZE_MS = 3 * 24 * 3600 * 1000;   // after "Not now", ask again in 3 days
const snoozed = () => { try { return Date.now() - Number(localStorage.getItem(KEY) || 0) < SNOOZE_MS; } catch { return false; } };

// Toast that slides in over the home screen a moment after load.
// One tap installs where the browser allows it; otherwise it shows the manual steps.
export default function InstallPrompt() {
  const [ev, setEv] = useState(getInstallEvent);
  const [show, setShow] = useState(false);
  const [help, setHelp] = useState(false);

  useEffect(() => onInstallChange(() => setEv(getInstallEvent())), []);
  useEffect(() => { const t = setTimeout(() => setShow(true), 1500); return () => clearTimeout(t); }, []);

  // Installing is impossible inside Messenger/Facebook; the in-app banner handles that case.
  if (!show || isStandalone() || isInApp() || snoozed()) return null;

  const dismiss = () => { try { localStorage.setItem(KEY, String(Date.now())); } catch {} setShow(false); };
  const install = async () => {
    if (!ev) { setHelp(true); return; }
    await ev.prompt();
    const r = await ev.userChoice.catch(() => null);
    clearInstallEvent();
    if (r && r.outcome === "dismissed") dismiss();
  };
  const steps = isIOS() ? 'Tap the Share icon in Safari, then "Add to Home Screen".'
    : isAndroid() ? 'Open the ⋮ menu in Chrome, then tap "Install app" or "Add to Home screen".'
    : 'Click the install icon in the address bar, or open the ⋮ menu and choose "Install PITX Bus Tracker".';

  return (
    <div role="status" className="absolute inset-x-3 bottom-3 z-40 rounded-2xl bg-slate-900 text-white shadow-2xl p-4">
      <div className="flex items-start gap-3">
        <img src="/icons/icon-192.png" alt="" width="40" height="40" className="rounded-xl shrink-0" />
        <div className="flex-1 min-w-0">
          <p className="font-semibold">Install PITX Bus Tracker</p>
          <p className="text-sm text-slate-300 mt-0.5">Add it to your home screen for quick access.</p>
          {help && <p className="text-xs text-slate-300 mt-2">{steps}</p>}
        </div>
      </div>
      <div className="flex gap-2 mt-3">
        <button onClick={install} className="flex-1 h-11 rounded-full bg-blue-600 text-white font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white">{ev ? "Install app" : "How to install"}</button>
        <button onClick={dismiss} className="h-11 px-4 rounded-full bg-white/10 text-white font-semibold">Not now</button>
      </div>
    </div>
  );
}

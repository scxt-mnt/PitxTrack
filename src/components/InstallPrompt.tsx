import { useEffect, useState } from "react";
import { InstallEvent, isStandalone } from "../lib/pwa";
import { isInApp, isIOS } from "../lib/inApp";

const KEY = "pitx-install-dismissed";
const seen = () => { try { return localStorage.getItem(KEY) === "1"; } catch { return false; } };

// Small card on the home screen: one-tap install on Chrome/Edge/Android, instructions on iOS Safari.
export default function InstallPrompt() {
  const [ev, setEv] = useState<InstallEvent | null>(null);
  const [hide, setHide] = useState(seen);
  const [help, setHelp] = useState(false);
  const [done, setDone] = useState(isStandalone);

  useEffect(() => {
    const onPrompt = (e: Event) => { e.preventDefault(); setEv(e as InstallEvent); };
    const onInstalled = () => { setDone(true); setEv(null); };
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => { window.removeEventListener("beforeinstallprompt", onPrompt); window.removeEventListener("appinstalled", onInstalled); };
  }, []);

  const ios = isIOS();
  // Installing is impossible inside Messenger/Facebook; the in-app banner handles that case.
  if (done || hide || isInApp() || (!ev && !ios)) return null;

  const dismiss = () => { try { localStorage.setItem(KEY, "1"); } catch {} setHide(true); };
  const install = async () => {
    if (!ev) { setHelp(true); return; }
    await ev.prompt();
    const r = await ev.userChoice.catch(() => null);
    setEv(null);
    if (r && r.outcome === "dismissed") dismiss();
  };

  return (
    <div className="mx-5 mb-6 rounded-2xl border border-blue-200 bg-blue-50 p-4">
      <div className="flex items-start gap-3">
        <img src="icons/icon-192.png" alt="" width="44" height="44" className="rounded-xl shrink-0" />
        <div className="flex-1 min-w-0">
          <p className="font-semibold text-slate-900">Install PITX Bus Tracker</p>
          <p className="text-sm text-slate-600 mt-0.5">Add it to your home screen for quick access and a full-screen map.</p>
          {help && <p className="text-xs text-slate-600 mt-2">Tap the Share icon in Safari, then "Add to Home Screen".</p>}
        </div>
      </div>
      <div className="flex gap-2 mt-3">
        <button onClick={install} className="flex-1 h-11 rounded-full bg-blue-600 text-white font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600">{ev ? "Install app" : "How to install"}</button>
        <button onClick={dismiss} className="h-11 px-4 rounded-full bg-white text-slate-600 font-semibold border border-slate-200">Not now</button>
      </div>
    </div>
  );
}

import { useState } from "react";
import { isInApp, isAndroid, isIOS, openInChrome, openInOther, copyLink } from "../lib/inApp";

export default function InAppBanner() {
  const [hide, setHide] = useState(false);
  const [copied, setCopied] = useState(false);
  if (hide || !isInApp()) return null;
  const android = isAndroid(), ios = isIOS();
  const b = "w-full h-12 rounded-full font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600";
  return (
    <div role="dialog" aria-label="Open in your browser" className="absolute inset-0 z-[60] bg-slate-900/60 flex items-end">
      <div className="w-full bg-white rounded-t-3xl p-5 pb-6">
        <p className="font-semibold text-lg">Open in your browser</p>
        <p className="text-sm text-slate-600 mt-2">
          Messenger and Facebook's built-in browser often blocks location, so you can't share your bus location here. Open this page in Chrome or another browser to continue.
        </p>
        <div className="mt-4 space-y-2">
          {(android || ios) && <button onClick={openInChrome} className={b + " bg-blue-600 text-white"}>Open in Chrome</button>}
          {(android || ios) && <button onClick={openInOther} className={b + " bg-slate-100 text-slate-700"}>{android ? "Open in another browser" : "Open in Firefox"}</button>}
          <button onClick={async () => { setCopied(await copyLink()); }} className={b + " bg-slate-100 text-slate-700"}>{copied ? "Link copied. Paste it in your browser" : "Copy link"}</button>
        </div>
        {ios && <p className="text-xs text-slate-500 mt-3">For Safari: tap the ⋯ or share icon at the top or bottom, then "Open in Safari" / "Open in browser".</p>}
        {!ios && <p className="text-xs text-slate-500 mt-3">Or tap the ⋮ / ⋯ menu at the top right, then "Open in browser".</p>}
        <button onClick={() => setHide(true)} className="mt-3 w-full h-10 text-sm text-slate-500">Continue here anyway</button>
      </div>
    </div>
  );
}

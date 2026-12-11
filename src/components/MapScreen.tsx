import { useEffect, useMemo, useState, useCallback } from "react";
import MapView, { Focus } from "./MapView";
import BusSheet from "./BusSheet";
import { TripFlow } from "../ui/screens.js";
import { Explainer, DataBadge, Bars, STATE_UI, ROUTE_COLOR, confName, fmtAgo, fmtDist, haversine, reports } from "../ui/shared.js";

const chip = "inline-flex items-center gap-1.5 h-9 px-3 rounded-full bg-white text-sm font-medium text-slate-700 shadow-[0_1px_4px_rgba(15,23,42,.18)] whitespace-nowrap focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600";
const fab = "w-12 h-12 rounded-full bg-white shadow-lg grid place-items-center focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600";

export default function MapScreen({ route, auto, snap, pos, locOn, requestLoc, turnOffLoc, onRoute, onBack }: any) {
  const info = snap.routes[route] || { code: route, name: "Route " + route, geo: [], to_stop: "", length_m: null };
  const buses = useMemo(() => snap.buses.filter((b: any) => b.code === route), [snap.buses, route]);
  const [flow, setFlow] = useState<string | null>(auto ? "intro" : null);
  const [infoOpen, setInfoOpen] = useState(false);
  const [sel, setSel] = useState<string | null>(null);
  const [focus, setFocus] = useState<Focus>(null);
  const [sheetH, setSheetH] = useState(210);
  const color = ROUTE_COLOR[route] || "#2563eb";

  useEffect(() => { if (!buses.some((b: any) => b.trip_id === sel)) setSel(buses.length ? buses[0].trip_id : null); }, [buses, sel]);
  const me = pos && pos.lat != null ? pos : null;
  const b = buses.find((x: any) => x.trip_id === sel) || null;
  const distTo = (x: any) => (me && x.latitude != null ? haversine(me.lat, me.lon, x.latitude, x.longitude) : null);
  const rows = useMemo(() => [...buses].sort((a: any, c: any) => {
    const da = me ? haversine(me.lat, me.lon, a.latitude, a.longitude) : null, dc = me ? haversine(me.lat, me.lon, c.latitude, c.longitude) : null;
    return da != null && dc != null ? da - dc : (c.progress ?? -1) - (a.progress ?? -1);
  }), [buses, me && me.lat, me && me.lon]);

  const session = snap.session, S = session ? session.status : null, ui = (STATE_UI as any)[String(S)];
  const mine = !!(session && session.route === route);
  const counts = snap.counts[route] || { waiting: 0, sharing: 0 };
  const transition = (from: string, to: string) => (window as any).PITX ? (window as any).PITX.onTripChange({ s: from }, { s: to }) : Promise.resolve(null);
  const act: [string, () => any] | null = !mine ? null
    : S === "WAITING_TO_BOARD" ? ["I've boarded", () => transition("WAITING_TO_BOARD", "ON_BOARD").then(() => setFlow("intro"))]
    : S === "ON_BOARD" ? ["Share location", () => setFlow("intro")]
    : S === "SHARING_LOCATION" ? ["Pause sharing", () => transition("SHARING_LOCATION", "LOCATION_SHARING_PAUSED")]
    : S === "LOCATION_SHARING_PAUSED" ? ["Resume sharing", () => transition("LOCATION_SHARING_PAUSED", "SHARING_LOCATION")]
    : null;

  const pick = useCallback((id: string) => { setSel(id); setFocus(f => ({ kind: "bus", id, n: (f?.n ?? 0) + 1 })); }, []);
  const locate = () => {
    const go = () => setFocus(f => ({ kind: "me", n: (f?.n ?? 0) + 1 }));
    if (locOn && me) go(); else requestLoc().then(() => setTimeout(go, 800)).catch(() => {});
  };
  const done = () => { setFlow(null); onBack(); };
  const shareNow = async () => {
    if (!b) return;
    try {
      const P = (window as any).PITX;
      if (mine && (S === "SHARING_LOCATION" || S === "LOCATION_SHARING_PAUSED")) { setFlow("sharing"); return; }
      if (!mine) {
        if (!P || !P.ready) throw new Error("The backend is not connected.");
        await P.join(route, b.label, "ON_BOARD");
      } else if (S === "WAITING_TO_BOARD") {
        await transition("WAITING_TO_BOARD", "ON_BOARD");
      }
      setFlow("intro");
    } catch (e: any) { alert("Could not start sharing: " + ((e && e.message) || e)); }
  };

  const iconBtn = "w-11 h-11 rounded-full grid place-items-center shrink-0 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600";

  return (
    <div className="relative h-full overflow-hidden bg-[#f1f1f1]">
      <MapView route={info} buses={buses} pos={me} sel={sel} onSelect={pick} focus={focus} />

      {/* One slim bar on top: back, route chips, info */}
      <div className="absolute top-0 inset-x-0 z-10 p-3">
        <div className="flex items-center gap-1 h-14 rounded-2xl bg-white shadow-lg px-1.5">
          <button onClick={onBack} aria-label="Back" className={iconBtn}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#0f172a" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M15 18l-6-6 6-6" /></svg>
          </button>
          <div className="flex-1 flex gap-1 justify-center" role="tablist">
            {Object.keys(snap.routes).map(id => {
              const c = (ROUTE_COLOR as any)[id] || "#2563eb", on = id === route;
              return <button key={id} role="tab" aria-selected={on} onClick={() => id !== route && onRoute(id)}
                className="h-10 min-w-[46px] px-2 rounded-lg font-bold text-xs transition focus-visible:outline focus-visible:outline-2"
                style={{ background: on ? c : c + "22", color: on ? "#fff" : c }}>{id}</button>;
            })}
          </div>
          <button onClick={() => setInfoOpen(true)} aria-label="How bus locations work" className={iconBtn + " font-serif font-bold text-slate-600"}>i</button>
        </div>
      </div>

      {/* Map buttons ride above the sheet */}
      <div className="absolute right-3 z-10 flex flex-col gap-3 transition-[bottom] duration-200" style={{ bottom: sheetH + 12 }}>
        {b && b.latitude != null && (
          <button onClick={() => pick(b.trip_id)} aria-label={"Go to bus " + b.label} className={fab}>
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><rect x="4" y="3" width="16" height="14" rx="3" /><path d="M4 11h16M7 21v-3M17 21v-3" /></svg>
          </button>)}
        <button onClick={locate} aria-label="Show my location" className={fab}>
          <svg width="22" height="22" viewBox="0 0 24 24" fill="#64748b"><path d="M3 11l18-8-8 18-2-8-8-2z" /></svg>
        </button>
      </div>

      <BusSheet onHeight={setSheetH}
        header={<div className="px-4 pb-3">
          <div className="flex items-center justify-between gap-2">
            <p className="font-semibold truncate"><span style={{ color }}>{route}</span> to {info.to_stop || "…"}</p>
            <DataBadge snap={snap} />
          </div>
          <div className="mt-3 -mx-4 px-4 flex gap-2 overflow-x-auto pb-1" style={{ scrollbarWidth: "none" }}>
            <span className={chip}><span className={"w-2 h-2 rounded-full " + ui.dot} />{ui.label}</span>
            {act && <button onClick={act[1]} className={chip + " !bg-blue-600 !text-white"}>{act[0]}</button>}
            {locOn ? <button onClick={turnOffLoc} className={chip}>Location on{me && me.accuracy ? " · ±" + Math.round(me.accuracy) + " m" : ""} · Turn off</button>
              : <button onClick={() => requestLoc().catch(() => {})} className={chip}>Use my location</button>}
            <span className={chip}>{counts.waiting} waiting · {counts.sharing} sharing</span>
          </div>
          {locOn && pos.error && <p className="text-xs text-red-600 mt-2">{pos.error}</p>}
        </div>}>

        {b && (
          <div className="rounded-2xl bg-slate-50 p-4 mb-3">
            <p className="text-sm font-semibold">Bus {b.label}</p>
            <p className="text-sm text-slate-600 mt-1">
              {b.latitude != null ? <>Estimated position, updated {fmtAgo(b.updated_at ? Date.parse(b.updated_at) : null)}. {b.count > 0 ? "Based on " + reports(b.count) + "." : ""}</> : "No passenger has shared a location on this trip yet."}
            </p>
            {distTo(b) != null && <p className="text-sm text-slate-600 mt-1">{fmtDist(distTo(b))} from you in a straight line.</p>}
            <p className="text-xs text-slate-500 mt-2">Crowdsourced estimate. Not official PITX tracking.</p>
            <button onClick={shareNow} className="mt-3 w-full h-12 rounded-full bg-green-600 hover:bg-green-700 text-white font-semibold flex items-center justify-center gap-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-green-600">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="#fff"><path d="M3 11l18-8-8 18-2-8-8-2z" /></svg>
              {mine && (S === "SHARING_LOCATION" || S === "LOCATION_SHARING_PAUSED") ? "Manage location sharing" : "Share my location"}
            </button>
          </div>)}

        {rows.length === 0 && <p className="py-8 text-center text-sm text-slate-500">No buses on this route yet. Check back soon.</p>}
        <ul>
          {rows.map((x: any) => {
            const d = distTo(x), on = x.trip_id === sel, c = (ROUTE_COLOR as any)[x.code] || "#2563eb";
            return (
              <li key={x.trip_id}>
                <button onClick={() => pick(x.trip_id)} aria-pressed={on}
                  className={"w-full flex items-center gap-3 rounded-2xl px-2 py-3 text-left min-h-[64px] transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600 " + (on ? "bg-slate-100" : "")}>
                  <svg width="30" height="36" viewBox="0 0 38 46" aria-hidden="true"><path d="M19 2a16 16 0 0 1 16 16c0 11-16 26-16 26S3 29 3 18A16 16 0 0 1 19 2z" fill={c} /><svg x="9" y="8" width="20" height="20" viewBox="0 0 24 24" fill="#fff"><path d="M6 2h12a4 4 0 0 1 4 4v10a2 2 0 0 1-2 2h-1.2v1.7a1.4 1.4 0 0 1-2.8 0V18H8v1.7a1.4 1.4 0 0 1-2.8 0V18H4a2 2 0 0 1-2-2V6a4 4 0 0 1 4-4z" /><rect x="4" y="5.5" width="16" height="4.2" rx="1.2" fill={c} /><circle cx="7.3" cy="14.2" r="1.1" fill={c} /><circle cx="16.7" cy="14.2" r="1.1" fill={c} /></svg></svg>
                  <span className="flex-1 min-w-0">
                    <span className="block text-lg font-semibold leading-tight truncate"><span style={{ color: c }}>{x.label}</span> <span className="text-slate-400 font-normal">→</span> {info.to_stop}</span>
                    <span className="block text-sm text-slate-500 truncate">
                      {x.latitude == null ? "No estimate yet" : (d != null ? fmtDist(d) + " away" : reports(x.count)) + " · updated " + fmtAgo(x.updated_at ? Date.parse(x.updated_at) : null)}
                    </span>
                  </span>
                  <span className="text-right shrink-0">
                    <span className="block text-xl font-bold leading-none">{x.progress != null ? Math.round(x.progress * 100) + "%" : "–"}</span>
                    <span className="mt-1 flex items-center justify-end gap-1 text-xs text-slate-500">{x.latitude != null && <Bars c={confName(x.confidence)} />}of route</span>
                  </span>
                </button>
              </li>);
          })}
        </ul>
        <p className="text-center text-xs text-slate-500 mt-3">Map data © OpenStreetMap contributors</p>
      </BusSheet>

      {flow && <TripFlow key={flow} tripId={sel} route={route} routeInfo={info} start={flow} snap={snap} pos={pos} locOn={locOn} requestLoc={requestLoc} onClose={() => setFlow(null)} onDone={done} />}
      {infoOpen && <Explainer onClose={() => setInfoOpen(false)} />}
    </div>
  );
}

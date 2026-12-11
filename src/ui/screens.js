import { useState, useEffect, useRef, useMemo } from "react";
import { html, BLUE, ROUTE_COLOR, focus, btn, ghost, reports, confName, fmtClock, fmtAgo, fmtDist, haversine, STATE_UI, DataBadge, BusIcon, Bars, ConfChip, STATEMENT, BULLETS, ExplainerBody, Explainer } from "./shared.js";
export function StatusScreen({route, routeInfo, onPick, onBack}){
  return html`<div className="h-full overflow-y-auto bg-white">
    <div className="flex items-center gap-3 p-4">
      <button onClick=${onBack} aria-label="Back" className=${"w-11 h-11 rounded-full bg-slate-100 grid place-items-center "+focus}><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#0f172a" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M15 18l-6-6 6-6"/></svg></button>
      <span className="rounded-full bg-blue-600 text-white text-sm font-bold px-3 py-1">Route ${route}</span>
    </div>
    <div className="px-5 pb-8">
      <h1 className="text-2xl font-semibold tracking-tight">What's your current travel status?</h1>
      <p className="text-sm text-slate-500 mt-1">${routeInfo.name}</p>
      <div className="mt-5 space-y-3">
        <button onClick=${()=>onPick("on")} className=${"w-full text-left rounded-3xl bg-blue-600 text-white p-5 shadow-md hover:bg-blue-700 transition "+focus}>
          <div className="flex items-center gap-3"><span className="w-11 h-11 rounded-2xl bg-white/20 grid place-items-center"><${BusIcon} c="#fff" s=${24}/></span><span className="text-lg font-semibold">Already On Board</span></div>
          <p className="mt-3">I'm currently riding this bus.</p>
          <p className="text-sm text-blue-100 mt-1">You can choose to share your GPS location. Once you do, your phone becomes a location contributor and your reports may help estimate the bus's position.</p>
        </button>
        <button onClick=${()=>onPick("wait")} className=${"w-full text-left rounded-3xl border-2 border-dashed border-amber-400 bg-amber-50 text-amber-950 p-5 hover:bg-amber-100 transition "+focus}>
          <div className="flex items-center gap-3"><span className="w-11 h-11 rounded-2xl bg-amber-200 grid place-items-center"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#92400e" strokeWidth="2" strokeLinecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg></span><span><span className="text-lg font-semibold block leading-tight">Waiting to Board</span><span className="text-xs text-amber-800">Sasakay pa lang</span></span></div>
          <p className="mt-3">I'm still waiting for my bus.</p>
          <p className="text-sm text-amber-800 mt-1">You can view route information and bus updates. Your location is not used to estimate bus positions.</p>
        </button>
      </div>
      <div className="mt-6 rounded-2xl bg-slate-100 p-4"><${ExplainerBody}/></div>
    </div>
  </div>`;
}

export function Home({snap, onOpen}){
  const codes = Object.keys(snap.routes);
  return html`<div className="h-full overflow-y-auto bg-white">
    <div className="px-5 pt-6 pb-4">
      <p className="text-xs text-slate-500">${new Date().toLocaleDateString(undefined,{weekday:"long",day:"numeric",month:"long"})}</p>
      <h1 className="text-2xl font-semibold tracking-tight mt-1">Choose your route</h1>
      <p className="text-sm text-slate-500 mt-2">${STATEMENT}</p>
      <div className="mt-3 flex flex-wrap gap-2"><${DataBadge} snap=${snap}/></div>
    </div>
    <div className="px-5 pb-6 space-y-3">
      ${codes.length ? codes.map(id => {
        const r = snap.routes[id];
        const buses = snap.buses.filter(b=>b.code===id);
        const c = snap.counts[id] || {waiting:0,sharing:0};
        return html`
        <button key=${id} onClick=${()=>onOpen(id)} className=${"w-full text-left rounded-2xl border border-slate-200 bg-white p-4 shadow-sm hover:shadow-md hover:border-blue-300 transition "+focus}>
          <div className="flex items-center gap-4">
            <div className="w-14 h-14 rounded-2xl text-white grid place-items-center text-lg font-bold" style=${{background:ROUTE_COLOR[id]||BLUE}}>${id}</div>
            <div className="flex-1 min-w-0">
              <p className="font-semibold truncate">${r.name || "PITX to "+r.to_stop}</p>
              <p className="text-sm text-slate-500 mt-0.5">${buses.length} bus${buses.length===1?"":"es"} · ${c.waiting} waiting · ${c.sharing} sharing${r.approx?" · route line approximate":""}</p>
            </div>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#94a3b8" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M9 18l6-6-6-6"/></svg>
          </div>
        </button>`}) : html`<div className="rounded-2xl border border-slate-200 bg-slate-50 p-5 text-sm text-slate-600">
          ${snap.error ? html`<p className="font-semibold text-slate-800">Backend unavailable</p><p className="mt-1">${snap.error}</p>` : "Loading routes from the backend…"}
        </div>`}
      <p className="text-xs text-slate-400 pt-2">Updated ${fmtAgo(snap.lastSync)}. Estimates come from live passenger reports, not official PITX tracking.</p>
    </div>
  </div>`;
}

export function TripFlow({tripId, route, routeInfo, start, snap, pos, locOn, requestLoc, onClose, onDone}){
  const trip = snap.buses.find(b=>b.trip_id===tripId) || snap.trips.find(t=>t.id===tripId);
  const label = trip ? trip.label : "";
  const session = snap.session;
  const S = session ? session.status : null;
  const mine = !!(session && session.route===route && session.label===label);
  const [st, setSt] = useState(start || (S==="SHARING_LOCATION"||S==="LOCATION_SHARING_PAUSED" ? "sharing" : S==="ON_BOARD" ? "intro" : "detail"));
  const [ok, setOk] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const conf = confName(trip && trip.confidence);
  const report = snap.lastReport;
  const Foot = ({children}) => html`<div className="p-5 border-t border-slate-100 space-y-2">${children}</div>`;
  const title = st==="detail" ? "Bus details" : st==="completed" ? "Trip completed" : st==="intro" ? "Share my location" : "Location sharing";

  const transition = async (from,to) => {
    if(!window.PITX) return null;
    setBusy(true);
    try { return await PITX.onTripChange({s:from},{s:to}); }
    finally { setBusy(false); }
  };
  const allow = async () => {
    setErr("");
    try { await requestLoc(); }
    catch(e){ setErr(e.message); }
  };
  const startSharing = async () => {
    setErr("");
    if(!ok) return;
    try {
      if(!locOn) await requestLoc();
      await transition("ON_BOARD","SHARING_LOCATION");
      setSt("sharing");
    } catch(e){ setErr(e.message); }
  };

  const me = pos && pos.lat!=null ? pos : null;

  return html`<div className="absolute inset-0 z-30 bg-white flex flex-col" role="dialog" aria-label=${title}>
    <div className="flex items-center gap-3 p-4">
      <button onClick=${onClose} aria-label="Close" className=${"w-11 h-11 rounded-full bg-slate-100 grid place-items-center "+focus}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#0f172a" strokeWidth="2.2" strokeLinecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg></button>
      <h2 className="font-semibold text-lg flex-1">${title}</h2>
    </div>

    ${st==="detail" && html`<div className="flex-1 flex flex-col min-h-0">
      <div className="flex-1 overflow-y-auto px-5 pt-4">
        <div className="flex items-center gap-2"><span className="rounded-full bg-blue-600 text-white text-xs font-bold px-2.5 py-1">${label}</span>${trip && trip.latitude!=null ? html`<${ConfChip} c=${conf}/>` : html`<span className="text-xs text-slate-500">No estimate yet</span>`}</div>
        <div className="grid grid-cols-3 gap-3 text-center mt-4">
          ${[[trip && trip.progress!=null ? Math.round(trip.progress*100)+"%" : "–","route progress"],[trip ? reports(trip.count) : "–","combined"],[fmtAgo(trip && trip.updated_at ? Date.parse(trip.updated_at) : null),"updated"]].map(([v,l])=>html`<div key=${l} className="rounded-2xl bg-slate-100 py-3 px-1"><p className="text-xl font-bold leading-none">${v}</p><p className="text-[11px] text-slate-500 mt-1.5">${l}</p></div>`)}
        </div>
        <p className="text-xs text-slate-500 mt-3">Estimated by combining anonymous reports from passengers who chose to share. Individual locations are never shown.</p>
        <div className="mt-4 rounded-2xl border border-slate-200 p-3">
          <p className="text-sm font-semibold">Route ${route}</p>
          <p className="text-xs text-slate-500 mt-0.5">${routeInfo.name}</p>
          <p className="text-xs text-slate-500 mt-2">${trip && trip.latitude!=null ? "Last estimated position "+fmtAgo(trip.updated_at?Date.parse(trip.updated_at):null)+"." : "No live estimate for this bus yet."}</p>
          ${me && trip && trip.latitude!=null && html`<p className="text-xs text-slate-500 mt-1">Straight-line distance from you: <b>${fmtDist(haversine(me.lat,me.lon,trip.latitude,trip.longitude))}</b></p>`}
        </div>
        ${mine && html`<p className="text-xs text-slate-500 mt-3">You are currently on trip ${session.label}.</p>`}
        ${!mine && session && html`<p className="text-xs text-slate-500 mt-3">Your active trip is ${session.route} / ${session.label}. You are only viewing ${label}.</p>`}
      </div>
      <${Foot}>
        ${mine && S==="WAITING_TO_BOARD" && html`<button disabled=${busy} onClick=${async()=>{await transition("WAITING_TO_BOARD","ON_BOARD");setSt("intro");}} className=${btn}>I've boarded · start sharing</button>`}
        ${mine && S==="ON_BOARD" && html`<button onClick=${()=>setSt("intro")} className=${btn}>Share my location</button>`}
        ${mine && (S==="SHARING_LOCATION"||S==="LOCATION_SHARING_PAUSED") && html`<button onClick=${()=>setSt("sharing")} className=${btn}>Manage sharing</button>`}
        ${!mine && html`<button onClick=${onClose} className=${ghost}>Back to map</button>`}
      </${Foot}>
    </div>`}

    ${st==="intro" && html`<div className="flex-1 flex flex-col min-h-0">
      <div className="flex-1 overflow-y-auto px-5 pt-4">
        <p className="font-semibold">You can share your GPS location</p>
        <p className="text-sm text-slate-600 mt-2">Sharing is voluntary. Once you turn it on, your phone becomes a location contributor, and your reports may help estimate where this bus is.</p>
        <div className="mt-5 rounded-2xl bg-slate-100 p-4"><${ExplainerBody}/></div>
        ${!locOn && html`<div className="mt-5 rounded-2xl bg-slate-100 p-4">
          <p className="font-semibold text-sm">First, allow location access</p>
          <p className="text-xs text-slate-500 mt-1">Your browser asks for location permission separately. Sharing reports with other passengers is a second choice.</p>
          <button onClick=${allow} className=${btn+" mt-3"}>Allow location access</button>
          ${pos && pos.error && html`<p className="text-xs text-red-600 mt-2">${pos.error}</p>`}
        </div>`}
        <label className=${"mt-5 flex items-start gap-3 rounded-2xl border border-slate-200 p-4 cursor-pointer "+(locOn?"":"opacity-50")}>
          <input type="checkbox" disabled=${!locOn} checked=${ok} onChange=${e=>setOk(e.target.checked)} className="mt-1 w-5 h-5 accent-blue-600"/>
          <span className="text-sm"><span className="font-semibold block">Share my location while I travel</span><span className="text-slate-500">Voluntary. Your location is combined with other passengers and never shown individually. You can stop at any time.</span></span>
        </label>
        ${err && html`<p className="text-xs text-red-600 mt-3">${err}</p>`}
      </div>
      <${Foot}><button disabled=${!ok||!locOn||busy} onClick=${startSharing} className=${btn}>Start sharing</button><button onClick=${onClose} className=${ghost}>Not now</button></${Foot}>
    </div>`}

    ${st==="sharing" && html`<div className="flex-1 flex flex-col min-h-0">
      <div className="flex-1 flex flex-col items-center justify-center px-8 text-center">
        ${S==="SHARING_LOCATION"
          ? html`<div className="relative w-20 h-20 grid place-items-center"><span className="pulse2 absolute inset-0 rounded-full bg-green-200"></span><span className="relative w-14 h-14 rounded-full bg-green-500 grid place-items-center"><${BusIcon} c="#fff" s=${26}/></span></div>`
          : html`<div className="w-20 h-20 rounded-full bg-slate-100 grid place-items-center"><svg width="30" height="30" viewBox="0 0 24 24" fill="#64748b"><rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/></svg></div>`}
        <p className="text-xl font-semibold mt-6">${S==="SHARING_LOCATION"?"Sharing location":"Sharing paused"}</p>
        <p className="text-sm text-slate-500 mt-1">Trip ${label}</p>
        <p className="text-sm mt-4 font-medium">Reports sent this trip: ${snap.reportsSent}</p>
        <p className="text-xs text-slate-500 mt-2">${!locOn ? "Location is off, so no reports are being sent." : pos && pos.at ? "Last GPS fix: "+fmtAgo(pos.at)+" · ±"+Math.round(pos.accuracy||0)+" m" : "Waiting for your GPS fix…"}</p>
        ${report && html`<p className="text-xs mt-2 ${report.decision==="ACCEPTED"?"text-green-700":"text-amber-700"}">Last report: ${report.decision}${report.reason?" · "+report.reason:""}</p>`}
        ${!locOn && html`<button onClick=${allow} className=${btn+" mt-4"}>Enable location</button>`}
      </div>
      <${Foot}>
        ${S==="SHARING_LOCATION"
          ? html`<button disabled=${busy} onClick=${()=>transition("SHARING_LOCATION","LOCATION_SHARING_PAUSED")} className=${btn}>Pause sharing</button>`
          : html`<button disabled=${busy} onClick=${async()=>{try{ if(!locOn) await requestLoc(); await transition("LOCATION_SHARING_PAUSED","SHARING_LOCATION"); }catch(e){setErr(e.message);}}} className=${btn}>Resume sharing</button>`}
        <button disabled=${busy} onClick=${async()=>{await transition(S,"TRIP_COMPLETED");setSt("completed");}} className=${ghost}>End trip and stop sharing</button>
        <button onClick=${onClose} className=${ghost}>Back to map</button>
      </${Foot}>
    </div>`}

    ${st==="completed" && html`<div className="flex-1 flex flex-col min-h-0">
      <div className="flex-1 flex flex-col items-center justify-center px-8 text-center">
        <div className="w-20 h-20 rounded-full bg-green-100 grid place-items-center"><svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="#16a34a" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M5 13l4 4L19 7"/></svg></div>
        <p className="text-xl font-semibold mt-5">Trip completed</p>
        <p className="text-sm text-slate-500 mt-1">Location sharing has stopped. Thanks for contributing.</p>
      </div>
      <${Foot}><button onClick=${onDone} className=${btn}>Done</button></${Foot}>
    </div>`}
  </div>`;
}


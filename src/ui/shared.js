import React, { useState, useEffect, useRef, useMemo } from "react";
import htm from "htm";
export const html = htm.bind(React.createElement);
export const BLUE = "#2563eb";
export const ROUTE_COLOR = {C5:"#2563eb", C5R:"#4f46e5", C6:"#0d9488", C6R:"#be185d"};

export const focus = "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600";
export const btn = "w-full h-12 rounded-full font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 transition "+focus;
export const ghost = "w-full h-11 rounded-full font-semibold text-slate-700 bg-slate-100 "+focus;
export const reports = n => n+" passenger report"+(n===1?"":"s");
export const confName = c => ({HIGH:"High",MEDIUM:"Medium",LOW:"Low"}[c] || "Low");
export const fmtClock = ts => ts ? new Date(ts).toLocaleTimeString([], {hour:"2-digit",minute:"2-digit"}) : "–";
export const fmtAgo = ts => {
  if(!ts) return "not synced yet";
  const s = Math.max(0, Math.round((Date.now()-ts)/1000));
  if(s < 5) return "just now";
  if(s < 60) return s+"s ago";
  const m = Math.round(s/60);
  return m < 60 ? m+" min ago" : Math.round(m/60)+"h ago";
};
export const fmtDist = m => m==null ? "–" : m<1000 ? Math.round(m)+" m" : (m/1000).toFixed(1)+" km";
export const haversine = (lat1,lon1,lat2,lon2) => {
  if([lat1,lon1,lat2,lon2].some(v=>typeof v!=="number")) return null;
  const R=6371000, r=x=>x*Math.PI/180;
  const dLat=r(lat2-lat1), dLon=r(lon2-lon1);
  const a=Math.sin(dLat/2)**2 + Math.cos(r(lat1))*Math.cos(r(lat2))*Math.sin(dLon/2)**2;
  return 2*R*Math.asin(Math.sqrt(a));
};
export const STATE_UI = {
  [null]:{label:"No trip",cls:"bg-slate-100 text-slate-600",dot:"bg-slate-400"},
  WAITING_TO_BOARD:{label:"Waiting to board",cls:"bg-amber-50 text-amber-800",dot:"bg-amber-500"},
  ON_BOARD:{label:"On board, not sharing",cls:"bg-blue-50 text-blue-700",dot:"bg-blue-500"},
  SHARING_LOCATION:{label:"Sharing location",cls:"bg-green-50 text-green-700",dot:"bg-green-500"},
  LOCATION_SHARING_PAUSED:{label:"Sharing paused",cls:"bg-slate-100 text-slate-600",dot:"bg-slate-400"},
  TRIP_COMPLETED:{label:"Trip completed",cls:"bg-slate-100 text-slate-600",dot:"bg-slate-400"}
};

export const EMPTY = {configured:false,ready:false,error:"",session:null,routes:{},trips:[],buses:[],counts:{},lastSync:0,reportsSent:0,lastReport:null};

export function useBackend(){
  const [snap,setSnap] = useState(() => window.PITX ? PITX.snapshot() : EMPTY);
  useEffect(()=>{
    if(!window.PITX) return;
    let alive = true, busy = false;
    const push = s => { if(alive) setSnap(s || PITX.snapshot()); };
    const onChange = () => push();
    // One request at a time. Retries the first connection if it failed, skips while the tab is hidden,
    // and refreshes right away when the app comes back to the front or the network returns.
    const tick = async () => {
      if(busy || document.hidden) return;
      busy = true;
      try { push(PITX.ready ? await PITX.sync() : await PITX.init()); }
      catch(e){ console.warn("[PITX] sync failed:", e); }
      finally { busy = false; }
    };
    window.addEventListener("pitx:change", onChange);
    document.addEventListener("visibilitychange", tick);
    window.addEventListener("focus", tick);
    window.addEventListener("online", tick);
    tick();
    const id = setInterval(tick, 3000);
    return ()=>{ alive=false; clearInterval(id); window.removeEventListener("pitx:change", onChange);
      document.removeEventListener("visibilitychange", tick); window.removeEventListener("focus", tick); window.removeEventListener("online", tick); };
  },[]);
  return snap;
}

export function useGeolocation(on){
  const [pos,setPos] = useState({lat:null,lon:null,accuracy:null,at:0,error:""});
  const ref = useRef(pos);
  useEffect(()=>{ ref.current = pos; }, [pos]);
  useEffect(()=>{
    if(!on) return;
    if(!navigator.geolocation){
      setPos(p=>({...p,error:"This browser does not support geolocation."}));
      return;
    }
    const onOk = p=>setPos({lat:p.coords.latitude,lon:p.coords.longitude,accuracy:p.coords.accuracy,at:Date.now(),error:""});
    const id = navigator.geolocation.watchPosition(
      onOk,
      e=>setPos(p=>({...p,error:e.code===1?"Location permission denied.":(e.message||"Location unavailable.")})),
      {enableHighAccuracy:true, maximumAge:5000, timeout:20000}
    );
    // Browsers only call watchPosition when the position changes, so a bus stopped in traffic goes quiet
    // and its reports stop. Ask again whenever no fix has arrived for ~10 s.
    const ka = setInterval(()=>{
      if(Date.now() - ref.current.at < 9000) return;
      navigator.geolocation.getCurrentPosition(onOk, ()=>{}, {enableHighAccuracy:true, maximumAge:0, timeout:8000});
    }, 10000);
    return ()=>{ navigator.geolocation.clearWatch(id); clearInterval(ka); };
  }, [on]);
  return [pos, ref];
}

export const DataBadge = ({snap}) => {
  const age = snap.lastSync ? Math.round((Date.now()-snap.lastSync)/1000) : null;
  const stale = !snap.lastSync || age > 30;
  const cls = snap.ready && !stale ? "bg-green-50 border-green-200 text-green-800"
    : snap.configured ? "bg-amber-50 border-amber-200 text-amber-800"
    : "bg-slate-100 border-slate-200 text-slate-600";
  const dot = snap.ready && !stale ? "bg-green-500" : snap.configured ? "bg-amber-500" : "bg-slate-400";
  const txt = !snap.configured ? "Backend not configured"
    : !snap.ready ? (snap.error ? "Backend unavailable" : "Connecting…")
    : stale ? "Live backend · stale" : "Live · "+fmtAgo(snap.lastSync);
  return html`<span title=${snap.error||""} className=${"inline-flex items-center gap-1.5 rounded-full border text-[11px] font-medium px-2.5 py-1 "+cls}><span className=${"w-1.5 h-1.5 rounded-full "+dot}></span>${txt}</span>`;
};

export const BusIcon = ({c="currentColor", s=20}) => html`<svg width=${s} height=${s} viewBox="0 0 24 24" fill="none" stroke=${c} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><rect x="4" y="3" width="16" height="14" rx="3"/><path d="M4 11h16M7 21v-3M17 21v-3"/><circle cx="8" cy="14" r=".6" fill=${c}/><circle cx="16" cy="14" r=".6" fill=${c}/></svg>`;

export const Bars = ({c}) => { const k={High:3,Medium:2,Low:1}[c], col={High:"#16a34a",Medium:"#d97706",Low:"#dc2626"}[c];
  return html`<svg width="16" height="14" viewBox="0 0 16 14" aria-hidden="true">${[0,1,2].map(i=>html`<rect key=${i} x=${i*6} y=${12-i*5} width="4" height=${2+i*5} rx="1" fill=${i<k?col:"#cbd5e1"}/>`)}</svg>`; };
export const ConfChip = ({c}) => html`<span className="inline-flex items-center gap-1.5 text-xs font-medium rounded-full px-2.5 py-1 bg-slate-100 text-slate-700"><${Bars} c=${c}/>${c} confidence</span>`;

export const STATEMENT = "Bus locations are estimated from GPS reports voluntarily shared by passengers traveling on the same route. This is not official GPS tracking provided by PITX.";
export const BULLETS = ["Your phone is a voluntary GPS contributor, and only after you choose to share.","Your individual location is never displayed publicly.","Your reports are combined with other participating passengers.","More reliable, independent reports improve the estimate.","Passengers waiting to board are never included.","You can stop sharing at any time."];
export const ExplainerBody = () => html`<div><p className="text-sm text-slate-700">${STATEMENT}</p><ul className="mt-3 space-y-1.5 text-xs text-slate-500 list-disc pl-4">${BULLETS.map(x=>html`<li key=${x}>${x}</li>`)}</ul></div>`;
export const Explainer = ({onClose}) => html`<div className="absolute inset-0 z-40 bg-slate-900/40 flex items-end" onClick=${onClose}>
  <div className="w-full bg-white rounded-t-3xl p-5 pb-6" onClick=${e=>e.stopPropagation()} role="dialog" aria-label="How bus locations work">
    <p className="font-semibold text-lg mb-3">How bus locations work</p><${ExplainerBody}/>
    <button onClick=${onClose} className=${btn+" mt-5"}>Got it</button></div></div>`;


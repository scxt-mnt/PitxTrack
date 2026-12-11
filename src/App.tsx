import { useEffect, useRef, useState } from "react";
import MapScreen from "./components/MapScreen";
import InAppBanner from "./components/InAppBanner";
import InstallPrompt from "./components/InstallPrompt";
import { Home, StatusScreen } from "./ui/screens.js";
import { haversine, useBackend, useGeolocation } from "./ui/shared.js";
import { judgeFix, OFF_ROUTE_STRIKES, ARRIVE_STRIKES, ARRIVE_AUTO_END_MS, ARRIVE_SNOOZE_MS } from "./lib/tripGuard";

const PITX = () => (window as any).PITX;

export default function App() {
  const snap = useBackend();
  const [v, setV] = useState<any>({ n: "home" });
  const [locOn, setLocOn] = useState(false);
  const [pos, posRef] = useGeolocation(locOn) as [any, any];
  const restored = useRef(false);
  const statusRef = useRef<string | null>(null);
  const routeRef = useRef<any>(null);
  const strikes = useRef({ off: 0, near: 0, snoozeUntil: 0 });
  const arriveTimer = useRef<any>(null);
  const hadSession = useRef(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [arrive, setArrive] = useState(false);
  const session = snap.session;
  const status = session ? session.status : null;
  statusRef.current = status;
  routeRef.current = session ? snap.routes[session.route] : null;

  const requestLoc = () => new Promise((resolve, reject) => {
    if (!navigator.geolocation) { reject(new Error("Geolocation is not supported by this browser.")); return; }
    navigator.geolocation.getCurrentPosition(
      p => { setLocOn(true); resolve(p); },
      e => reject(new Error(e.code === 1 ? "Location permission was denied." : (e.message || "Unable to get your location."))),
      { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 });
  });
  const turnOffLoc = () => {
    setLocOn(false);
    if (status === "SHARING_LOCATION" && PITX()) PITX().onTripChange({ s: "SHARING_LOCATION" }, { s: "LOCATION_SHARING_PAUSED" });
  };

  const clearArrive = () => { clearTimeout(arriveTimer.current); arriveTimer.current = null; setArrive(false); };
  const pauseSharing = (msg: string) => {
    if (PITX()) PITX().onTripChange({ s: "SHARING_LOCATION" }, { s: "LOCATION_SHARING_PAUSED" });
    setLocOn(false);
    setNotice(msg);
  };
  const endTrip = async (msg?: string) => {
    clearArrive();
    try {
      await PITX().onTripChange({ s: statusRef.current || "SHARING_LOCATION" }, { s: "TRIP_COMPLETED" });
      if (msg) setNotice(msg);
    } catch (e: any) { setNotice("Couldn't end the trip: " + ((e && e.message) || e)); }
  };

  // Submit real device coordinates while sharing. A fix is only sent if it still looks like
  // someone riding this route: fixes that stay off the route line pause sharing, and
  // reaching the end of the route asks whether the trip is over.
  useEffect(() => {
    strikes.current.off = 0; strikes.current.near = 0;
    if (!session || session.status !== "SHARING_LOCATION" || !PITX()) { clearArrive(); return; }
    const send = () => {
      const p = posRef.current;
      if (!p || !p.at || Date.now() - p.at > 30000) return;
      const v = judgeFix(routeRef.current, p.lat, p.lon, p.accuracy);
      if (v.kind === "skip") return;
      if (v.kind === "off") {
        if (++strikes.current.off >= OFF_ROUTE_STRIKES)
          pauseSharing("You seem to have left the route, so location sharing was paused. Resume it if you're still on the bus.");
        return;
      }
      strikes.current.off = 0;
      PITX().submitReport(p.lat, p.lon, p.accuracy);
      if (v.nearEnd && Date.now() > strikes.current.snoozeUntil) {
        if (++strikes.current.near >= ARRIVE_STRIKES && !arriveTimer.current) {
          setArrive(true);
          arriveTimer.current = setTimeout(() => endTrip("Your trip was ended automatically near the end of the route."), ARRIVE_AUTO_END_MS);
        }
      } else if (!v.nearEnd) {
        strikes.current.near = 0;
        if (arriveTimer.current) clearArrive();
      }
    };
    send();
    const id = setInterval(send, 10000);
    return () => clearInterval(id);
  }, [session && session.id, session && session.status]);

  // Once the trip is over, stop the phone's GPS as well.
  useEffect(() => {
    if (session) hadSession.current = true;
    else if (hadSession.current) { hadSession.current = false; setLocOn(false); clearArrive(); }
  }, [!!session]);
  useEffect(() => () => clearTimeout(arriveTimer.current), []);
  useEffect(() => { if (!notice) return; const t = setTimeout(() => setNotice(null), 12000); return () => clearTimeout(t); }, [notice]);

  useEffect(() => { if (session && session.status === "SHARING_LOCATION") setLocOn(true); }, [session && session.id, session && session.status]);

  useEffect(() => {
    if (restored.current || !snap.ready) return;
    restored.current = true;
    if (snap.session) setV({ n: "map", route: snap.session.route });
  }, [snap.ready, snap.session]);

  const open = (id: string) => (snap.session && snap.session.route) ? setV({ n: "map", route: id }) : setV({ n: "status", route: id });

  const pickTrip = (route: string) => {
    const list = snap.buses.filter((b: any) => b.code === route);
    if (!list.length) { const t = snap.trips.find((x: any) => x.code === route); return t ? t.label : null; }
    if (pos.lat != null)
      return [...list].sort((a: any, b: any) => (haversine(pos.lat, pos.lon, a.latitude, a.longitude) ?? 1e12) - (haversine(pos.lat, pos.lon, b.latitude, b.longitude) ?? 1e12))[0].label;
    return [...list].sort((a: any, b: any) => (b.progress ?? -1) - (a.progress ?? -1))[0].label;
  };

  const pick = async (k: string) => {
    const route = v.route, label = pickTrip(route);
    if (!label) { alert("No trips are available for this route yet."); return; }
    try {
      if (!PITX() || !PITX().ready) throw new Error("The backend is not connected.");
      await PITX().join(route, label, k === "on" ? "ON_BOARD" : "WAITING_TO_BOARD");
      setV({ n: "map", route, auto: k === "on" });
    } catch (e: any) { alert("Could not start trip: " + ((e && e.message) || e)); }
  };

  return (
    <div className="h-full flex items-center justify-center md:p-6">
      <div className="relative w-full h-full md:h-[780px] md:max-h-[92vh] md:w-[390px] md:rounded-[44px] md:border-[10px] md:border-slate-900 md:shadow-2xl overflow-hidden bg-white">
        {v.n === "map" ? <MapScreen key={v.route} route={v.route} auto={v.auto} snap={snap} pos={pos} locOn={locOn}
            requestLoc={requestLoc} turnOffLoc={turnOffLoc} onRoute={(r: string) => setV({ n: "map", route: r })} onBack={() => setV({ n: "home" })} />
          : v.n === "status" ? <StatusScreen route={v.route} routeInfo={snap.routes[v.route] || { name: "" }} onPick={pick} onBack={() => setV({ n: "home" })} />
          : <div className="h-full flex flex-col bg-white"><div className="flex-1 min-h-0"><Home snap={snap} onOpen={open} /></div><div className="shrink-0 pt-3"><InstallPrompt /></div></div>}
        {notice && (
          <div role="status" className="absolute top-3 inset-x-3 z-50 rounded-2xl bg-slate-900 text-white text-sm p-3 shadow-lg flex items-start gap-3">
            <span className="flex-1">{notice}</span>
            <button onClick={() => setNotice(null)} className="font-semibold shrink-0">OK</button>
          </div>
        )}
        {arrive && (
          <div role="alertdialog" aria-label="Trip finished?" className="absolute inset-x-3 bottom-3 z-50 rounded-2xl bg-white shadow-2xl border border-slate-200 p-4">
            <p className="font-semibold">You're near the end of the route. Has your trip finished?</p>
            <p className="text-xs text-slate-500 mt-1">If you don't answer, sharing stops by itself in 3 minutes.</p>
            <div className="flex gap-2 mt-3">
              <button onClick={() => endTrip("Trip ended. Location sharing has stopped.")} className="flex-1 h-11 rounded-full bg-blue-600 text-white font-semibold">End trip</button>
              <button onClick={() => { strikes.current.snoozeUntil = Date.now() + ARRIVE_SNOOZE_MS; strikes.current.near = 0; clearArrive(); }} className="flex-1 h-11 rounded-full bg-slate-100 text-slate-700 font-semibold">Still riding</button>
            </div>
          </div>
        )}
        <InAppBanner />
      </div>
    </div>
  );
}

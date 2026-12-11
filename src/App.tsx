import { useEffect, useRef, useState } from "react";
import MapScreen from "./components/MapScreen";
import { Home, StatusScreen } from "./ui/screens.js";
import { haversine, useBackend, useGeolocation } from "./ui/shared.js";

const PITX = () => (window as any).PITX;

export default function App() {
  const snap = useBackend();
  const [v, setV] = useState<any>({ n: "home" });
  const [locOn, setLocOn] = useState(false);
  const [pos, posRef] = useGeolocation(locOn) as [any, any];
  const restored = useRef(false);
  const session = snap.session;
  const status = session ? session.status : null;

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

  // Submit real device coordinates while sharing; skip reports without a fresh fix.
  useEffect(() => {
    if (!session || session.status !== "SHARING_LOCATION" || !PITX()) return;
    const send = () => {
      const p = posRef.current;
      if (!p || !p.at || Date.now() - p.at > 30000) return;
      PITX().submitReport(p.lat, p.lon, p.accuracy);
    };
    send();
    const id = setInterval(send, 10000);
    return () => clearInterval(id);
  }, [session && session.id, session && session.status]);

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
          : <Home snap={snap} onOpen={open} />}
      </div>
    </div>
  );
}

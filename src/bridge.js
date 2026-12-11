import { createClient } from "@supabase/supabase-js";
window.supabase = { createClient };
/* ============================================================================
   PITX backend bridge (device identity, no sign-in).
   Talks directly to Supabase (PostgREST + RPCs). There is no fallback data
   source: if the backend is unreachable the UI shows that state.
   ========================================================================== */
const ROUTE_GEO = {
  C5: [[14.509501,120.991495],[14.507287,120.990859],[14.508095,120.988648],[14.513006,120.990205],[14.517141,120.990731],[14.517451,120.992743],[14.516935,120.997126],[14.516883,121.000315],[14.516705,121.001118],[14.524185,121.000823],[14.52712,120.999739],[14.528272,121.001984],[14.527827,121.004897],[14.529455,121.004818],[14.533539,121.003629],[14.537693,121.003314],[14.539052,121.013155],[14.539741,121.015283],[14.540957,121.01802],[14.542693,121.020539],[14.561604,121.042965],[14.563096,121.044176],[14.564691,121.04499],[14.570941,121.046763],[14.572503,121.047463],[14.58229,121.054443],[14.583961,121.055431],[14.592651,121.058475],[14.592753,121.058621],[14.592805,121.058877],[14.589069,121.063272],[14.588663,121.064302],[14.589788,121.08085],[14.590653,121.085816],[14.589152,121.102503],[14.587576,121.109144],[14.586498,121.114875],[14.578068,121.141774],[14.577511,121.143155],[14.577973,121.144331],[14.579425,121.145599],[14.579785,121.146929],[14.580829,121.147443],[14.581325,121.147929],[14.581601,121.149464],[14.58186,121.149882],[14.584195,121.152202],[14.584659,121.152979],[14.585941,121.152981],[14.586456,121.153394],[14.586804,121.154156],[14.586631,121.155965],[14.586855,121.158592],[14.586774,121.160997],[14.586247,121.164046],[14.586884,121.165146],[14.58771,121.165729],[14.587922,121.166116],[14.5877,121.16731],[14.586922,121.16829],[14.586844,121.168791],[14.587468,121.170617],[14.587829,121.173978],[14.587691,121.176235],[14.587488,121.17644]]
};

/* ---- Route catalogue --------------------------------------------------------
   C5  PITX -> Antipolo via BGC / C-5 / Pasig / Ortigas Ext   (unchanged)
   C5R Antipolo -> PITX via the same corridor                  (was labelled "C6" before)
   C6  PITX -> Antipolo via NAIA / Bicutan / C6 / Taytay       (Malanday Metrolink, from 5 Oct 2026)
   C6R Antipolo -> PITX via the same corridor
   The C6 line below follows the published stop list but its middle section is a
   coarse hand-placed polyline. The database now holds the same line (see
   migrate_routes_c5r_c6.sql). Once you replace it with a road-snapped one, set
   approx:false on C6 and C6R below to remove the "route line approximate" note. */
const _hav = (a, b) => {
  const R = 6371000, r = x => x * Math.PI / 180;
  const dLat = r(b[0] - a[0]), dLon = r(b[1] - a[1]);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(r(a[0])) * Math.cos(r(b[0])) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
};
const _len = line => Math.round(line.slice(1).reduce((t, p, i) => t + _hav(line[i], p), 0));
const C6_MID = [[14.5185,121.0125],[14.5215,121.0235],[14.5225,121.0340],[14.5200,121.0450],[14.5060,121.0485],[14.4960,121.0500],[14.4905,121.0590],[14.4980,121.0760],[14.5100,121.0930],[14.5220,121.1090],[14.5385,121.1245],[14.5530,121.1330],[14.5680,121.1400]];
ROUTE_GEO.C5R = [...ROUTE_GEO.C5].reverse();
ROUTE_GEO.C6 = [
  ...ROUTE_GEO.C5.slice(0, 9),                                                   // PITX, Macapagal Blvd, Seaside Dr, NAIA Rd (shared with C5)
  ...C6_MID,                                                                     // Andrews, Sales, Lawton, Bicutan, C6, Highway 2000, Taytay (approx)
  ...ROUTE_GEO.C5.slice(ROUTE_GEO.C5.findIndex(p => p[0] === 14.584195))         // Ortigas Ave Taytay -> Antipolo (shared with C5)
];
ROUTE_GEO.C6R = [...ROUTE_GEO.C6].reverse();
const ROUTE_ORDER = ["C5", "C5R", "C6", "C6R"];
const ROUTE_META = {
  C5:  { name: "PITX to Antipolo via C-5", to_stop: "Antipolo", length_m: 28323 },
  C5R: { name: "Antipolo to PITX via C-5", to_stop: "PITX",     length_m: 28323 },
  C6:  { name: "PITX to Antipolo via C6",  to_stop: "Antipolo", length_m: _len(ROUTE_GEO.C6), approx: true },
  C6R: { name: "Antipolo to PITX via C6",  to_stop: "PITX",     length_m: _len(ROUTE_GEO.C6), approx: true }
};
window.PITX = (() => {
  // Backend config is fixed at build time. It used to be overridable with
  // ?supabase=...&key=... (saved to localStorage), which let a crafted link send
  // this device's token and GPS reports to someone else's server. To use another
  // project, change the two values below and rebuild.
  const CONFIG = {
    url: "https://arqdvybxxircleebsqwb.supabase.co",
    anonKey: "sb_publishable_as0dUvbCnWvWmiG6ZZM4iA_R-lP8d2d"
  };
  // Remove any override that an earlier build (or a crafted link) already saved.
  try { localStorage.removeItem("pitx.supabase.url"); localStorage.removeItem("pitx.supabase.key"); } catch {}
  const TOKEN_KEY = "pitx.device.token";

  const S = { sb:null, ready:false, error:"", configured:!!(CONFIG.url && CONFIG.anonKey),
              routes:{}, trips:[], tripById:{}, session:null, pending:null,
              buses:[], counts:{}, lastSync:0, reportsSent:0, lastReport:null };

  const emit = () => { try { window.dispatchEvent(new Event("pitx:change")); } catch {} };

  function token() {
    let t = null;
    try { t = localStorage.getItem(TOKEN_KEY); } catch {}
    if (!t || !/^[A-Za-z0-9_-]{32,128}$/.test(t)) {
      const a = new Uint8Array(32);
      if (window.crypto && crypto.getRandomValues) crypto.getRandomValues(a);
      else for (let i = 0; i < a.length; i++) a[i] = Math.floor(Math.random() * 256);
      t = btoa(String.fromCharCode(...a)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
      try { localStorage.setItem(TOKEN_KEY, t); } catch {}
    }
    return t;
  }

  const routeCode = id => {
    const r = Object.values(S.routes).find(x => x.id === id);
    return r ? r.code : null;
  };
  const tripFor = (code, label) =>
    S.trips.find(t => t.bus_label === label && routeCode(t.route_id) === code) || null;

  function geojsonToLatLon(g) {
    if (!g || !Array.isArray(g.coordinates)) return [];
    return g.coordinates.map(c => [c[1], c[0]]);
  }

  // Interpolate along a route line (fraction 0..1) -> [lat, lon].
  function pointAt(code, f) {
    const line = (S.routes[code] && S.routes[code].geo) || ROUTE_GEO[code] || [];
    if (!line.length) return [null, null];
    f = Math.max(0, Math.min(1, Number(f) || 0));
    const seg = [];
    let total = 0;
    for (let i = 1; i < line.length; i++) {
      const d = Math.hypot(line[i][0] - line[i-1][0], line[i][1] - line[i-1][1]);
      seg.push(d); total += d;
    }
    if (!total) return line[0];
    let want = f * total;
    for (let i = 0; i < seg.length; i++) {
      if (want <= seg[i] || i === seg.length - 1) {
        const t = seg[i] ? Math.min(1, want / seg[i]) : 0;
        return [line[i][0] + (line[i+1][0] - line[i][0]) * t,
                line[i][1] + (line[i+1][1] - line[i][1]) * t];
      }
      want -= seg[i];
    }
    return line[line.length - 1];
  }

  async function loadCatalog() {
    const [{ data: routes, error: e1 }, { data: trips, error: e2 }] = await Promise.all([
      S.sb.from("routes").select("id,code,name,to_stop"),
      S.sb.from("trips").select("id,route_id,bus_label,status")
    ]);
    if (e1) throw e1;
    if (e2) throw e2;
    S.routes = {};
    for (const r of routes || []) {
      const m = ROUTE_META[r.code] || {};
      S.routes[r.code] = {
        ...r,
        name: m.name || r.name,
        to_stop: m.to_stop || r.to_stop,
        geo: ROUTE_GEO[r.code] || [],
        length_m: m.length_m ?? null,
        approx: !!m.approx
      };
    }
    const ordered = {};
    for (const c of ROUTE_ORDER) if (S.routes[c]) ordered[c] = S.routes[c];
    for (const c of Object.keys(S.routes)) if (!ordered[c]) ordered[c] = S.routes[c];
    S.routes = ordered;
    S.trips = trips || [];
    S.tripById = {};
    for (const t of S.trips) S.tripById[t.id] = t;
  }

  // route_map is created by 04_production.sql. If it is not installed yet,
  // keep the embedded road-snapped geometry so the map still renders.
  async function loadRouteGeometry() {
    const { data, error } = await S.sb.from("route_map").select("code,name,to_stop,geojson,length_m");
    if (error) {
      console.warn("[PITX] route_map unavailable, using embedded geometry:", error.message);
      return;
    }
    for (const row of data || []) {
      const r = S.routes[row.code];
      if (!r) continue;
      const geo = geojsonToLatLon(row.geojson);
      if (geo.length > 1) r.geo = geo;
      if (row.name) r.name = row.name;
      if (row.to_stop) r.to_stop = row.to_stop;
      if (row.length_m != null) r.length_m = row.length_m;
    }
  }

  async function loadCounts() {
    const { data, error } = await S.sb.from("route_passenger_counts")
      .select("route_code,waiting,sharing");
    if (error) throw error;
    S.counts = {};
    for (const c of data || []) S.counts[c.route_code] = { waiting: c.waiting, sharing: c.sharing };
  }

  async function loadBuses() {
    const live = await S.sb.from("live_buses")
      .select("trip_id,bus_label,route_code,latitude,longitude,progress_fraction,confidence_level,confidence_score,report_count,updated_at");
    if (!live.error) {
      S.buses = (live.data || []).map(b => ({
        trip_id: b.trip_id, label: b.bus_label, code: b.route_code,
        latitude: b.latitude, longitude: b.longitude,
        progress: b.progress_fraction, confidence: b.confidence_level,
        score: b.confidence_score, count: b.report_count ?? 0, updated_at: b.updated_at
      })).sort((a, b) => (a.code || "").localeCompare(b.code || "") || (a.label || "").localeCompare(b.label || ""));
      return;
    }
    console.warn("[PITX] live_buses unavailable, using bus_estimates:", live.error.message);
    const est = await S.sb.from("bus_estimates")
      .select("trip_id,progress_fraction,confidence_level,confidence_score,report_count,updated_at");
    if (est.error) throw est.error;
    S.buses = (est.data || []).map(e => {
      const t = S.tripById[e.trip_id];
      if (!t) return null;
      const code = routeCode(t.route_id);
      let lat = null, lon = null;
      if (e.progress_fraction != null) [lat, lon] = pointAt(code, e.progress_fraction);
      return {
        trip_id: e.trip_id, label: t.bus_label, code,
        latitude: lat, longitude: lon,
        progress: e.progress_fraction, confidence: e.confidence_level,
        score: e.confidence_score, count: e.report_count ?? 0, updated_at: e.updated_at
      };
    }).filter(Boolean).sort((a, b) => (a.code || "").localeCompare(b.code || "") || (a.label || "").localeCompare(b.label || ""));
  }

  async function restoreSession() {
    const { data, error } = await S.sb.from("passenger_sessions")
      .select("id,status,trip_id,route_id,last_active_at")
      .neq("status", "TRIP_COMPLETED")
      .order("last_active_at", { ascending: false })
      .limit(1).maybeSingle();
    if (error) throw error;
    S.session = data || null;
    return S.session;
  }

  function describeSession() {
    const s = S.session;
    if (!s) return null;
    const t = S.tripById[s.trip_id];
    if (!t) return null;
    return { id: s.id, status: s.status, route: routeCode(t.route_id), label: t.bus_label, trip_id: s.trip_id };
  }

  async function init() {
    if (!S.configured || !window.supabase) {
      S.error = S.configured ? "The Supabase library did not load (check your connection)." : "No backend configured.";
      emit();
      return snapshot();
    }
    if (S.sb && S.ready) return snapshot();   // a failed first connect can be retried
    try {
      S.sb = window.supabase.createClient(String(CONFIG.url).replace(/\/+$/, ""), CONFIG.anonKey, {
        auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
        // cache:"no-store" stops in-app browsers (Messenger/Facebook) from replaying old GET responses.
        global: { headers: { "x-device-token": token() }, fetch: (u, o) => window.fetch(u, { ...o, cache: "no-store" }) }
      });
      const { error } = await S.sb.rpc("register_device", { p_token: token() });
      if (error) throw error;
      S.ready = true;
      await loadCatalog();
      await loadRouteGeometry();
      await loadBuses();
      await loadCounts();
      await restoreSession();
      S.lastSync = Date.now();
      S.error = "";
    } catch (e) {
      S.ready = false;
      const raw = String((e && e.message) || e);
      let host = ""; try { host = new URL(CONFIG.url).host; } catch {}
      S.error = /failed to fetch|networkerror|load failed/i.test(raw)
        ? "Can't reach the backend" + (host ? " (" + host + ")" : "") + ". Check your connection, that the Supabase project is not paused, and that this page is not inside a preview that blocks network requests."
        : raw;
      console.warn("[PITX] backend unavailable:", e);
    }
    emit();
    return snapshot();
  }

  function join(code, label, status) {
    if (!S.ready) return Promise.reject(new Error("Backend is not connected."));
    const trip = tripFor(code, label);
    if (!trip) return Promise.reject(new Error("No backend trip for " + code + "/" + label));
    S.reportsSent = 0;
    S.lastReport = null;
    // Keep the in-flight join so a quick "I've boarded" tap waits for the session.
    S.pending = (async () => {
      try {
        const { data, error } = await S.sb.rpc("join_trip", { p_trip_id: trip.id, p_status: status });
        if (error) throw error;
        S.session = data;
        await loadCounts();
        emit();
        return data;
      } finally {
        S.pending = null;
      }
    })();
    return S.pending;
  }

  async function call(name, args) {
    if (S.pending) { try { await S.pending; } catch { return null; } }
    if (!S.ready || !S.session) return null;
    try {
      const { data, error } = await S.sb.rpc(name, args);
      if (error) throw error;
      if (data && data.id) S.session = data;
      await Promise.allSettled([loadCounts(), loadBuses()]);   // show my own change in the counts right away
      emit();
      return data;
    } catch (e) {
      S.error = String((e && e.message) || e);
      console.warn("[PITX] " + name + " failed:", e);
      emit();
      return null;
    }
  }

  const markBoarded  = () => call("mark_boarded", { _id: S.session.id });
  const enableSharing = () => call("enable_location_sharing", { _id: S.session.id, p_consent: true });
  const pauseSharing = () => call("pause_location_sharing", { _id: S.session.id });
  const resumeSharing = () => call("resume_location_sharing", { _id: S.session.id });
  async function complete() {
    const r = await call("complete_trip_session", { _id: S.session.id });
    S.session = null;
    await loadCounts();
    emit();
    return r;
  }

  // Real device coordinates only. Never derives a position from a route line.
  async function submitReport(lat, lon, accuracy) {
    if (!S.ready || !S.session) return { ok:false, error:"No active trip." };
    if (typeof lat !== "number" || typeof lon !== "number") return { ok:false, error:"No GPS fix." };
    const acc = (typeof accuracy === "number" && accuracy > 0) ? accuracy : 25;
    try {
      const { data, error } = await S.sb.rpc("submit_location_report", {
        p_session_id: S.session.id,
        p_latitude: lat, p_longitude: lon,
        p_accuracy_m: acc,
        p_captured_at: new Date().toISOString(),
        p_speed_mps: null, p_heading_deg: null
      });
      if (error) throw error;
      const row = Array.isArray(data) ? data[0] : data;
      S.reportsSent += 1;
      loadBuses().then(emit).catch(() => {});   // pull the new estimate without waiting for the next poll
      S.lastReport = {
        decision: row && row.decision ? String(row.decision) : "UNKNOWN",
        reason: row && row.reason ? String(row.reason) : "",
        accuracy: acc,
        at: Date.now()
      };
      emit();
      return { ok:true, decision: S.lastReport.decision, reason: S.lastReport.reason };
    } catch (e) {
      S.lastReport = { decision:"ERROR", reason:String((e && e.message) || e), accuracy: acc, at: Date.now() };
      S.error = S.lastReport.reason;
      emit();
      return { ok:false, error: S.lastReport.reason };
    }
  }

  async function sync() {
    if (!S.ready) return snapshot();
    try {
      await loadBuses();
      await loadCounts();
      S.lastSync = Date.now();
      S.error = "";
    } catch (e) {
      S.error = String((e && e.message) || e);
    }
    return snapshot();
  }

  function snapshot() {
    return {
      configured: S.configured, ready: S.ready, error: S.error,
      session: describeSession(),
      routes: S.routes,
      trips: S.trips.map(t => ({ id: t.id, label: t.bus_label, status: t.status, code: routeCode(t.route_id) })),
      buses: S.buses,
      counts: S.counts,
      lastSync: S.lastSync,
      reportsSent: S.reportsSent,
      lastReport: S.lastReport
    };
  }

  function onTripChange(prev, next) {
    return (async () => {
      const from = prev && prev.s, to = next && next.s;
      if (!to || from === to) return;
      if (S.pending) { try { await S.pending; } catch { return; } }
      if (!S.ready || !S.session) return;
      if (to === "ON_BOARD") await markBoarded();
      else if (to === "SHARING_LOCATION")
        from === "LOCATION_SHARING_PAUSED" ? await resumeSharing() : await enableSharing();
      else if (to === "LOCATION_SHARING_PAUSED") await pauseSharing();
      else if (to === "TRIP_COMPLETED") await complete();
      emit();
    })();
  }

  return { init, join, onTripChange, submitReport, sync, snapshot, describeSession, pointAt,
           get ready() { return S.ready; },
           get configured() { return S.configured; },
           get error() { return S.error; },
           counts: code => S.counts[code] || { waiting:0, sharing:0 },
           session: () => S.session };
})();

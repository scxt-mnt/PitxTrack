import { memo, useEffect, useRef, useState } from "react";
import maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { MAIN_STYLE, FALLBACK_STYLE } from "../lib/mapStyle";
import { nearestOnRoute, bearingAt, metersPerPx, LL } from "../lib/geo";
import { ROUTE_COLOR } from "../ui/shared.js";

export const PEEK = 210;           // visible height of the collapsed bottom sheet (px)
const CORRIDOR_PX = 260;           // minimum distance from the route the camera may rest (also scales with screen size)
const PAD = { top: 84, bottom: PEEK + 24, left: 28, right: 28 };

export type Focus = { kind: "bus" | "me" | "route"; id?: string; n: number } | null;

// The label comes from the database, so it is only ever set as text / attribute,
// never parsed as HTML. The SVG markup below is static (colour comes from --c).
const PIN_SVG = `<svg width="38" height="46" viewBox="0 0 38 46"><path d="M19 2a16 16 0 0 1 16 16c0 11-16 26-16 26S3 29 3 18A16 16 0 0 1 19 2z" fill="var(--c)" stroke="#fff" stroke-width="2.5"/></svg>
    <svg class="glyph" width="20" height="20" viewBox="0 0 24 24" fill="#fff" aria-hidden="true"><path d="M6 2h12a4 4 0 0 1 4 4v10a2 2 0 0 1-2 2h-1.2v1.7a1.4 1.4 0 0 1-2.8 0V18H8v1.7a1.4 1.4 0 0 1-2.8 0V18H4a2 2 0 0 1-2-2V6a4 4 0 0 1 4-4z"/><rect x="4" y="5.5" width="16" height="4.2" rx="1.2" fill="var(--c)"/><circle cx="7.3" cy="14.2" r="1.1" fill="var(--c)"/><circle cx="16.7" cy="14.2" r="1.1" fill="var(--c)"/></svg>`;
const pinEl = (code: string, label: string, color: string) => {
  const root = document.createElement("div");
  root.style.setProperty("--c", color);
  const btn = document.createElement("button");
  btn.className = "pin";
  btn.setAttribute("aria-label", "Bus " + label);
  const ring = document.createElement("span"); ring.className = "ring";
  const tag = document.createElement("span"); tag.className = "tag"; tag.textContent = label;
  btn.append(ring, tag);
  btn.insertAdjacentHTML("beforeend", PIN_SVG);
  const dir = document.createElement("span"); dir.className = "dir";
  dir.insertAdjacentHTML("beforeend", '<svg width="12" height="12" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2l8 19-8-4.5L4 21z" fill="#fff"/></svg>');
  btn.appendChild(dir);
  root.appendChild(btn);
  return root;
};
const dotEl = (cls: string, text?: string) => {
  const d = document.createElement("div");
  d.className = cls; if (text) d.textContent = text; return d;
};

// White chevron that MapLibre repeats along the route line, pointing the way buses travel (start -> end).
const arrowImage = () => {
  const c = document.createElement("canvas"); c.width = c.height = 32;
  const x = c.getContext("2d")!;
  x.lineWidth = 5; x.lineCap = "round"; x.lineJoin = "round"; x.strokeStyle = "#fff";
  x.beginPath(); x.moveTo(11, 7); x.lineTo(22, 16); x.lineTo(11, 25); x.stroke();
  return x.getImageData(0, 0, 32, 32);
};

// Faint wake behind each bus: its last few estimated positions.
const TRAIL_POINTS = 10;
const trailJSON = (t: Map<string, LL[]>): any => ({
  type: "FeatureCollection",
  features: [...t.values()].filter(p => p.length > 1).map(p => ({ type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: p } })),
});

type Pin = { m: maplibregl.Marker; el: HTMLElement; raf: number; at: LL };

type Props = { route: any; buses: any[]; pos: any; sel: string | null; onSelect: (id: string) => void; focus: Focus };

function MapView({ route, buses, pos, sel, onSelect, focus }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const [ready, setReady] = useState(false);
  const lineRef = useRef<LL[]>([]);
  const boundsRef = useRef<maplibregl.LngLatBounds | null>(null);
  const fit = useRef<{ zoom: number; center: maplibregl.LngLat | null }>({ zoom: 0, center: null });
  const pins = useRef(new Map<string, Pin>());
  const trails = useRef(new Map<string, LL[]>());
  const ends = useRef<maplibregl.Marker[]>([]);
  const meM = useRef<maplibregl.Marker | null>(null);
  // The current route painter lives here so the map can repaint after a style
  // swap without waiting for React (and without ever losing the line).
  const drawRef = useRef<() => void>(() => {});
  const dataRef = useRef<any>(null);
  const live = useRef({ buses, pos, onSelect });
  live.current = { buses, pos, onSelect };

  // ---- map + camera rules ---------------------------------------------------
  useEffect(() => {
    const map = new maplibregl.Map({
      container: box.current!, style: MAIN_STYLE, center: [121.0, 14.55], zoom: 10,
      attributionControl: false, dragRotate: false, pitchWithRotate: false, maxPitch: 0,
      renderWorldCopies: false, fadeDuration: 0,
    });
    map.touchZoomRotate.disableRotation();
    map.addControl(new maplibregl.AttributionControl({ compact: true, customAttribution: "Route © OpenStreetMap" }), "bottom-left");
    (window as any).__pitxMap = map;

    // The base style may fail once (offline, blocked, slow). Fall back exactly
    // once, and only before the first style has loaded: a tile error while
    // zooming must never wipe the route layers.
    let settled = false, fell = false, timer = 0;
    const settle = () => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      setReady(true);
    };
    const fallback = () => {
      if (settled || fell) return;
      fell = true;
      map.setStyle(FALLBACK_STYLE);
    };
    map.on("load", settle);
    // Every style load (initial or fallback) repaints the route immediately.
    map.on("style.load", () => {
      drawRef.current();
      if (!settled) settle();
    });
    // Belt and braces: if a style is still settling (sprites/glyphs) when the
    // route effect first runs, repaint as soon as the style is usable again.
    map.on("styledata", () => { try { if (!map.getSource("route")) drawRef.current(); } catch {} });
    map.on("idle", () => drawRef.current());
    timer = window.setTimeout(() => { if (!settled) fallback(); }, 6000);

    // Soft rails: pan and zoom freely, then glide back if the view rests away from the route.
    // Only reacts to the person's own pan/zoom (not to our own animations), and the corridor is
    // wide, so zooming in and looking around the streets next to the route never feels stuck.
    map.on("moveend", (ev: any) => {
      if (!ev.originalEvent) return;
      const f = fit.current, c = map.getCenter();
      if (!f.center) return;
      if (map.getZoom() <= f.zoom + 0.05) {            // full-route view: keep it framed
        if (Math.hypot(c.lng - f.center.lng, c.lat - f.center.lat) > 1e-5) map.easeTo({ center: f.center, duration: 300 });
        return;
      }
      const n = nearestOnRoute(lineRef.current, [c.lng, c.lat]);
      const el = box.current;
      const lim = Math.max(CORRIDOR_PX, el ? Math.min(el.clientWidth, el.clientHeight) * 0.9 : 0);
      if (n && n.dist > lim * metersPerPx(map.getZoom(), c.lat))
        map.easeTo({ center: n.lngLat, duration: 350 });
    });

    const ro = new ResizeObserver(() => {
      map.resize();
      const b = boundsRef.current; if (!b) return;
      const cam = map.cameraForBounds(b, { padding: PAD });
      if (!cam || cam.zoom == null) return;
      const atMin = map.getZoom() <= fit.current.zoom + 0.05;
      fit.current = { zoom: cam.zoom, center: maplibregl.LngLat.convert(cam.center as any) };
      map.setMinZoom(cam.zoom);
      if (atMin || map.getZoom() < cam.zoom) map.jumpTo({ center: fit.current.center!, zoom: cam.zoom });
    });
    ro.observe(box.current!);
    mapRef.current = map;
    return () => {
      clearTimeout(timer);
      ro.disconnect();
      map.remove();
      mapRef.current = null;
      pins.current.clear();
    };
  }, []);

  // ---- route line + start/end -------------------------------------------------
  useEffect(() => {
    const map = mapRef.current; if (!map || !ready) return;
    const line: LL[] = (route.geo || []).map(([la, lo]: number[]) => [lo, la]);
    lineRef.current = line;
    if (line.length < 2) { drawRef.current = () => {}; return; }
    const color = ROUTE_COLOR[route.code] || "#2563eb";
    const data: any = { type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: line } };
    dataRef.current = data;

    const draw = () => {
      // Do not gate on isStyleLoaded(): right after the first style.load the
      // style can still report "not loaded" while sprites/glyphs resolve, and
      // gating there is what used to leave the route missing.
      if (!map.getStyle()) return;
      try {
        const src = map.getSource("route") as maplibregl.GeoJSONSource | undefined;
        if (!src) map.addSource("route", { type: "geojson", data });
        else if (dataRef.current !== data) src.setData(data);
        const before = map.getStyle().layers.find(l => l.type === "symbol")?.id;   // street names stay above
        if (!map.getLayer("route-casing"))
          map.addLayer({ id: "route-casing", type: "line", source: "route", layout: { "line-cap": "round", "line-join": "round" },
            paint: { "line-color": "#fff", "line-width": ["interpolate", ["linear"], ["zoom"], 8, 5, 16, 15] } }, before);
        if (!map.getSource("trails")) map.addSource("trails", { type: "geojson", data: trailJSON(trails.current) });
        if (!map.getLayer("bus-trails"))
          map.addLayer({ id: "bus-trails", type: "line", source: "trails", layout: { "line-cap": "round", "line-join": "round" },
            paint: { "line-color": color, "line-opacity": 0.35, "line-width": ["interpolate", ["linear"], ["zoom"], 8, 8, 16, 24] } }, before);
        if (!map.getLayer("route-line"))
          map.addLayer({ id: "route-line", type: "line", source: "route", layout: { "line-cap": "round", "line-join": "round" },
            paint: { "line-color": color, "line-width": ["interpolate", ["linear"], ["zoom"], 8, 3, 16, 9] } }, before);
        if (!map.hasImage("route-arrow")) map.addImage("route-arrow", arrowImage(), { pixelRatio: 2 });
        if (!map.getLayer("route-arrows"))
          map.addLayer({ id: "route-arrows", type: "symbol", source: "route",
            layout: { "symbol-placement": "line", "symbol-spacing": 90, "icon-image": "route-arrow",
              "icon-size": ["interpolate", ["linear"], ["zoom"], 8, 0.45, 16, 0.85],
              "icon-allow-overlap": true, "icon-ignore-placement": true, "icon-rotation-alignment": "map" } }, before);
        map.setPaintProperty("route-line", "line-color", color);
      } catch { /* style was replaced mid-call; the next style event repaints */ }
    };
    drawRef.current = draw;
    draw();
    // First paint can race the style's sprite/glyph load; try once more next frame.
    requestAnimationFrame(draw);

    ends.current.forEach(m => m.remove()); ends.current = [];
    const startName = (route.name || "").split(" to ")[0] || "Start";
    [[line[0], startName, "end-dot"], [line[line.length - 1], route.to_stop || "End", "end-dot end-dot-fill"]].forEach(([ll, name, cls]: any) => {
      const el = dotEl(cls); el.style.setProperty("--c", color); el.setAttribute("title", name);
      const tag = document.createElement("span"); tag.textContent = name; el.appendChild(tag);
      ends.current.push(new maplibregl.Marker({ element: el }).setLngLat(ll).addTo(map));
    });
    const b = line.reduce((bb, c) => bb.extend(c), new maplibregl.LngLatBounds(line[0], line[0]));
    boundsRef.current = b;
    map.setMinZoom(0);
    map.fitBounds(b, { padding: PAD, animate: false });
    fit.current = { zoom: map.getZoom(), center: map.getCenter() };
    map.setMinZoom(fit.current.zoom);
  }, [ready, route.code, route.geo]);

  // ---- bus pins: glide between estimates, following the route ---------------
  useEffect(() => {
    const map = mapRef.current; if (!map || !ready) return;
    const seen = new Set<string>();
    for (const b of buses) {
      if (b.latitude == null || b.longitude == null) continue;
      seen.add(b.trip_id);
      const to: LL = [b.longitude, b.latitude];
      const tr = trails.current.get(b.trip_id) || [], last = tr[tr.length - 1];
      if (!last || Math.abs(last[0] - to[0]) > 1e-5 || Math.abs(last[1] - to[1]) > 1e-5) {
        tr.push(to); if (tr.length > TRAIL_POINTS) tr.shift(); trails.current.set(b.trip_id, tr);
      }
      let p = pins.current.get(b.trip_id);
      if (!p) {
        const el = pinEl(b.code, b.label, ROUTE_COLOR[b.code] || "#2563eb");
        el.addEventListener("click", e => { e.stopPropagation(); live.current.onSelect(b.trip_id); });
        const m = new maplibregl.Marker({ element: el, anchor: "bottom" }).setLngLat(to).addTo(map);
        p = { m, el, raf: 0, at: to }; pins.current.set(b.trip_id, p);
      } else if (p.at[0] !== to[0] || p.at[1] !== to[1]) {
        // Start from where the pin is drawn right now, so an unfinished glide never jumps back.
        const now = p.m.getLngLat(), from: LL = [now.lng, now.lat], t0 = performance.now(), cur = p;
        cancelAnimationFrame(cur.raf); cur.at = to;
        const fb = cur.el.firstElementChild as HTMLElement | null;
        if (fb) { fb.classList.remove("fresh"); void fb.offsetWidth; fb.classList.add("fresh"); }
        const step = (t: number) => {
          // About the poll interval, so the bus keeps moving until the next update arrives.
          const k = Math.min(1, (t - t0) / 2800), e = k * (2 - k);
          const raw: LL = [from[0] + (to[0] - from[0]) * e, from[1] + (to[1] - from[1]) * e];
          // Snap the in-between frame to the road so the bus follows the route
          // instead of cutting across corners between estimates.
          const snap = nearestOnRoute(lineRef.current, raw);
          cur.m.setLngLat(snap ? snap.lngLat : raw);
          if (k < 1) cur.raf = requestAnimationFrame(step);
        };
        cur.raf = requestAnimationFrame(step);
      }
      const dir = p.el.querySelector(".dir") as HTMLElement | null;
      const br = bearingAt(lineRef.current, to);
      if (dir) { dir.style.display = br == null ? "none" : ""; if (br != null) (dir.firstElementChild as HTMLElement).style.transform = `rotate(${br}deg)`; }
      const btn = p.el.firstElementChild as HTMLElement | null;
      btn?.classList.toggle("sel", b.trip_id === sel);
      p.el.style.zIndex = b.trip_id === sel ? "5" : "1";
    }
    pins.current.forEach((p, id) => { if (!seen.has(id)) { cancelAnimationFrame(p.raf); p.m.remove(); pins.current.delete(id); } });
    trails.current.forEach((_, id) => { if (!seen.has(id)) trails.current.delete(id); });
    try { (map.getSource("trails") as maplibregl.GeoJSONSource | undefined)?.setData(trailJSON(trails.current)); } catch {}
  }, [ready, buses, sel]);

  // ---- my location (blue dot) -------------------------------------------------
  useEffect(() => {
    const map = mapRef.current; if (!map || !ready) return;
    if (!pos || pos.lat == null) { meM.current?.remove(); meM.current = null; return; }
    if (!meM.current) meM.current = new maplibregl.Marker({ element: dotEl("me-dot") }).setLngLat([pos.lon, pos.lat]).addTo(map);
    else meM.current.setLngLat([pos.lon, pos.lat]);
  }, [ready, pos]);

  // ---- programmatic focus (stays inside the route corridor) -------------------
  useEffect(() => {
    const map = mapRef.current; if (!map || !ready || !focus) return;
    let target: LL | null = null;
    if (focus.kind === "bus") {
      const b = live.current.buses.find(x => x.trip_id === focus.id);
      if (b && b.latitude != null) target = [b.longitude, b.latitude];
    } else if (focus.kind === "me") {
      const p = live.current.pos; if (p && p.lat != null) target = [p.lon, p.lat];
    } else if (boundsRef.current) {
      map.fitBounds(boundsRef.current, { padding: PAD, duration: 500 }); return;
    }
    if (!target) return;
    const zoom = Math.max(map.getZoom(), 14.5);
    const n = nearestOnRoute(lineRef.current, target);
    if (n && n.dist > CORRIDOR_PX * metersPerPx(zoom, target[1])) target = n.lngLat;
    map.easeTo({ center: target, zoom, duration: 600 });
  }, [focus?.n]);

  return <div ref={box} style={{ position: "absolute", inset: 0 }} aria-label="Live route map" />;
}
export default memo(MapView);

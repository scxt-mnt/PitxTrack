import { nearestOnRoute, LL } from "./geo";

// Rules for deciding whether a GPS fix still looks like "a person on the bus".
export const OFF_ROUTE_MIN_M = 150;        // closer than this to the route line is always fine
export const OFF_ROUTE_MAX_M = 400;        // never allow more than this, however poor the GPS
export const OFF_ROUTE_STRIKES = 3;        // consecutive off-route fixes (about 30 s) before sharing is paused
export const MAX_ACCURACY_M = 200;         // fixes worse than this are not sent and do not count as off-route
export const ARRIVE_M = 150;               // "near the end of the route"
export const ARRIVE_STRIKES = 2;           // consecutive fixes near the end before asking "trip finished?"
export const ARRIVE_AUTO_END_MS = 3 * 60 * 1000;   // end the trip if the question is ignored
export const ARRIVE_SNOOZE_MS = 10 * 60 * 1000;    // after "still riding", do not ask again for this long

export type Verdict = { kind: "ok" | "off" | "skip"; dist: number | null; nearEnd: boolean };

const flat = (a: LL, b: LL) => {
  const R = 111320, k = Math.cos((a[1] * Math.PI) / 180);
  return Math.hypot((b[0] - a[0]) * k * R, (b[1] - a[1]) * R);
};

/** route.geo is [[lat, lon], ...]. Routes flagged approx never trigger the off-route check, because their line is not road-accurate. */
export function judgeFix(route: any, lat: number, lon: number, accuracy: number | null | undefined): Verdict {
  const geo: number[][] = route && Array.isArray(route.geo) ? route.geo : [];
  if (geo.length < 2) return { kind: "ok", dist: null, nearEnd: false };
  const acc = typeof accuracy === "number" && accuracy > 0 ? accuracy : 25;
  if (acc > MAX_ACCURACY_M) return { kind: "skip", dist: null, nearEnd: false };
  const end = geo[geo.length - 1];
  const nearEnd = flat([lon, lat], [end[1], end[0]]) <= ARRIVE_M;
  if (route.approx) return { kind: "ok", dist: null, nearEnd };
  const hit = nearestOnRoute(geo.map(([la, lo]) => [lo, la] as LL), [lon, lat]);
  const limit = Math.min(OFF_ROUTE_MAX_M, Math.max(OFF_ROUTE_MIN_M, 2 * acc));
  return { kind: hit && hit.dist > limit ? "off" : "ok", dist: hit ? hit.dist : null, nearEnd };
}

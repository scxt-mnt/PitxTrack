export type LL = [number, number]; // [lng, lat]

/** Nearest point on the route polyline to p, with distance in metres (local flat approximation). */
export function nearestOnRoute(line: LL[], p: LL) {
  if (line.length < 2) return null;
  const R = 111320, k = Math.cos((p[1] * Math.PI) / 180);
  let best: LL | null = null, bd = Infinity;
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1], b = line[i];
    const ax = (a[0] - p[0]) * k * R, ay = (a[1] - p[1]) * R;
    const dx = (b[0] - a[0]) * k * R, dy = (b[1] - a[1]) * R;
    const len2 = dx * dx + dy * dy;
    const t = len2 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len2)) : 0;
    const d = Math.hypot(ax + t * dx, ay + t * dy);
    if (d < bd) { bd = d; best = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; }
  }
  return best ? { lngLat: best, dist: bd } : null;
}

/** Metres per screen pixel at a MapLibre zoom (512px tiles). */
export const metersPerPx = (zoom: number, lat: number) =>
  (78271.517 * Math.cos((lat * Math.PI) / 180)) / Math.pow(2, zoom);

/** Direction of travel (degrees clockwise from north) of the route segment nearest to p. The route runs start -> end. */
export function bearingAt(line: LL[], p: LL): number | null {
  if (line.length < 2) return null;
  const R = 111320, k = Math.cos((p[1] * Math.PI) / 180);
  let bd = Infinity, deg: number | null = null;
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1], b = line[i];
    const ax = (a[0] - p[0]) * k * R, ay = (a[1] - p[1]) * R;
    const dx = (b[0] - a[0]) * k * R, dy = (b[1] - a[1]) * R;
    const len2 = dx * dx + dy * dy;
    if (!len2) continue;
    const t = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len2));
    const d = Math.hypot(ax + t * dx, ay + t * dy);
    if (d < bd) { bd = d; deg = ((Math.atan2(dx, dy) * 180) / Math.PI + 360) % 360; }
  }
  return deg;
}

import type { StyleSpecification } from "maplibre-gl";

// Simple light-gray OpenStreetMap vector style (OpenFreeMap "Positron"): free, no API key.
export const MAIN_STYLE = "https://tiles.openfreemap.org/styles/positron";

// Fallback if the vector style can't load: plain OSM raster tiles, washed out to light gray.
export const FALLBACK_STYLE: StyleSpecification = {
  version: 8,
  sources: { osm: { type: "raster", tileSize: 256, maxzoom: 19,
    tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"], attribution: "© OpenStreetMap contributors" } },
  layers: [
    { id: "bg", type: "background", paint: { "background-color": "#f1f1f1" } },
    { id: "osm", type: "raster", source: "osm",
      paint: { "raster-saturation": -1, "raster-contrast": -0.35, "raster-brightness-min": 0.35, "raster-fade-duration": 0 } },
  ],
};

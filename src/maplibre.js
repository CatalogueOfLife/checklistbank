import * as maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
// MapLibre v6 is ESM-only and can't locate its worker inside a bundle; let Vite
// emit the worker as its own chunk and hand MapLibre the URL. This also serves
// the col-browser distribution map, which uses the same maplibre-gl module.
import maplibreWorkerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url";
import { configure } from "col-browser/config";
import "./colBrowser";

maplibregl.setWorkerUrl(maplibreWorkerUrl);

export { maplibregl };

// The base map: basemapStyle in env.json, or col-browser's bundled COL Positron
// style of its own release (CARTO's open Positron design on GBIF's keyless
// vector tiles).
export const BASEMAP_STYLE = configure().basemapStyle;

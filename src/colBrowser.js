// Points the col-browser components and helpers (the distribution map, area
// shapes, GBIF layer) at this environment's APIs. Imported first in main.jsx.
import { configure } from "col-browser/config";
import config from "./config";

configure({
  dataApi: config.dataApi,
  // col-browser adds the version to GBIF paths itself.
  gbifApi: config.gbifApi.replace(/\/v1\/?$/, ""),
  // Without one, col-browser's bundled base map of its own release applies.
  ...(config.basemapStyle ? { basemapStyle: config.basemapStyle } : {}),
});

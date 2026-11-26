// Loads everything the names index tabs show for one entry: the usages and the
// usage extensions (vernacular names, properties, distributions, media) across
// all datasets, with the metadata of their datasets. The services have no
// filter by dataset origin and no sorting, so the tabs load all records once
// and filter and sort them in the browser. The map and the table of the
// distribution tab share one load through the cache.
import axios from "axios";
import DataLoader from "dataloader";
import config from "../../config";
import { getDatasetsBatch } from "../../api/dataset";

const EXTENSION_PAGE = 1000;
const USAGE_PAGE = 500;
// Stops paging through a name with an extreme number of records.
export const MAX_RECORDS = 20000;
// Entries kept in the cache, so moving between tabs and back doesn't reload.
const CACHE_SIZE = 20;

const cache = new Map();
const cached = (key, load) => {
  if (cache.has(key)) {
    const p = cache.get(key);
    // Most recently used last.
    cache.delete(key);
    cache.set(key, p);
    return p;
  }
  const p = load().catch((err) => {
    cache.delete(key);
    throw err;
  });
  cache.set(key, p);
  while (cache.size > CACHE_SIZE) cache.delete(cache.keys().next().value);
  return p;
};

const datasetLoader = new DataLoader((keys) => getDatasetsBatch(keys), {
  maxBatchSize: 100,
});

// The dataset/simple metadata per key; a dataset the service doesn't return
// maps to null.
export const loadDatasets = async (keys) => {
  const list = await datasetLoader.loadMany(keys);
  return new Map(keys.map((k, i) => [k, list[i] instanceof Error ? null : list[i]]));
};

const withDatasets = async ({ records, truncated }) => {
  const keys = [...new Set(records.map((r) => r.datasetKey))];
  const datasets = await loadDatasets(keys);
  return { records, truncated, datasets };
};

// Pages until an empty page: the service can return short pages before the
// last one, so a short page doesn't mean there is nothing more.
export const loadExtension = (nidx, endpoint) =>
  cached(`${endpoint}:${nidx}`, async () => {
    const records = [];
    let truncated = true;
    for (let offset = 0; offset < MAX_RECORDS; offset += EXTENSION_PAGE) {
      const res = await axios(
        `${config.dataApi}nameusage/${endpoint}?nidx=${nidx}&offset=${offset}&limit=${EXTENSION_PAGE}`
      );
      const rows = res?.data || [];
      if (rows.length === 0) {
        truncated = false;
        break;
      }
      records.push(...rows);
    }
    return withDatasets({ records, truncated });
  });

// All usages of the entry, from a paged envelope that says when it is the last.
export const loadUsages = (nidx) =>
  cached(`usages:${nidx}`, async () => {
    const records = [];
    let truncated = true;
    for (let offset = 0; offset < MAX_RECORDS; offset += USAGE_PAGE) {
      const res = await axios(
        `${config.dataApi}nidx/${nidx}/usages?offset=${offset}&limit=${USAGE_PAGE}`
      );
      const page = res?.data || {};
      records.push(...(page.result || []));
      if (page.last !== false || !page.result?.length) {
        truncated = false;
        break;
      }
    }
    return withDatasets({ records, truncated });
  });

// GBIF indexes occurrences against the Catalogue of Life as this checklist,
// keyed by COL taxon ids.
export const GBIF_CHECKLIST = "7ddf754f-d193-4cc9-b351-99906754a03b";
const GBIF_FILTER =
  "hasCoordinate=true&hasGeospatialIssue=false&occurrenceStatus=PRESENT";
const GBIF_API = config.gbifApi.replace(/v1\/?$/, "");
// The COL project, whose extended releases GBIF uses.
const COL_PROJECT = 3;

export const gbifTileUrl = (taxonKey) =>
  `${GBIF_API}v2/map/occurrence/density/{z}/{x}/{y}@1x.png?srs=EPSG%3A3857&style=iNaturalist.poly&bin=hex&hexPerTile=64&${GBIF_FILTER}&checklistKey=${GBIF_CHECKLIST}&taxonKey=${encodeURIComponent(taxonKey)}`;

// The COL taxon of the entry in the latest COL extended release that has a
// usage of it, the accepted name for a synonym.
export const colTaxon = ({ records, datasets }) => {
  const inXR = records.filter((r) => {
    const d = datasets.get(r.datasetKey);
    return d?.origin === "xrelease" && d.sourceKey === COL_PROJECT;
  });
  if (!inXR.length) return null;
  const latest = Math.max(...inXR.map((r) => r.datasetKey));
  const usages = inXR.filter((r) => r.datasetKey === latest);
  const acc = usages.find((u) => !u.accepted);
  if (acc) return { id: acc.id, label: acc.label, datasetKey: latest };
  const syn = usages.find((u) => u.accepted?.id);
  return syn
    ? { id: syn.accepted.id, label: syn.accepted.label, datasetKey: latest }
    : null;
};

// The GBIF occurrences with coordinates of the entry's COL taxon, or null when
// COL doesn't have the name or GBIF can't be reached. Uses fetch, not axios,
// so no ChecklistBank login token goes to GBIF.
export const loadGbif = (nidx) =>
  cached(`gbif:${nidx}`, async () => {
    const col = colTaxon(await loadUsages(nidx));
    if (!col) return null;
    const q = `checklistKey=${GBIF_CHECKLIST}&taxonKey=${encodeURIComponent(col.id)}`;
    try {
      const res = await fetch(
        `${GBIF_API}v1/occurrence/search?${q}&${GBIF_FILTER}&limit=0`
      );
      if (!res.ok) return null;
      const { count } = await res.json();
      return {
        col,
        count: count ?? 0,
        searchUrl: `https://www.gbif.org/occurrence/search?checklist_key=${GBIF_CHECKLIST}&taxon_key=${encodeURIComponent(col.id)}&has_coordinate=true&has_geospatial_issue=false&occurrence_status=present`,
      };
    } catch (e) {
      console.warn("GBIF lookup failed", e);
      return null;
    }
  });

// The environments of the entry's COL taxon, which decide whether its map
// opens on the countries with their EEZ. Null when COL doesn't have the name or
// the taxon can't be loaded. Uses fetch, so it stays on the read only server.
export const loadColEnvironments = (nidx) =>
  cached(`environments:${nidx}`, async () => {
    const col = colTaxon(await loadUsages(nidx));
    if (!col) return null;
    try {
      const res = await fetch(
        `${config.dataApi}dataset/${col.datasetKey}/taxon/${encodeURIComponent(col.id)}`
      );
      if (!res.ok) return null;
      return (await res.json())?.environments || null;
    } catch (e) {
      return null;
    }
  });

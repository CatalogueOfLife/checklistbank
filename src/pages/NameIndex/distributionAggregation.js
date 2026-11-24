// Pure helpers for the names index distribution map: which datasets to show,
// and how their distribution records collapse into one entry per area.
import {
  ESTABLISHMENT_MEANS,
  MISSING_COLOR,
} from "../Taxon/DistributionsMap/establishmentMeans";

export const MIXED_COLOR = "#8E7CC3";

const MEANS_COLOR = Object.fromEntries(
  ESTABLISHMENT_MEANS.map((m) => [m.key, m.color])
);

// Same normalisation as the taxon distribution map: unknown values count as
// uncertain, a missing value as none.
export const meansKey = (v) => {
  if (v == null || v === "") return null;
  const k = String(v)
    .toLowerCase()
    .replace(/[^a-z]/g, "");
  return MEANS_COLOR[k] ? k : "uncertain";
};

// Records with a free text area, or without any area id, can't be mapped.
export const isText = (r) =>
  !r?.area?.gazetteer || r.area.gazetteer === "text" || !r.area.id;

export const globalId = (area) =>
  area.globalId || `${area.gazetteer}:${area.id}`;

// The Annual Checklists 2000-2019 are external datasets with aliases COL00 to COL19.
const LEGACY_COL = /^COL\d{2}$/;

// Keeps external datasets and, per project, only its latest release, preferring
// extended releases. Projects and the legacy Annual Checklists are left out:
// otherwise every monthly COL release lists the same areas again.
// `datasets` are dataset/simple objects; returns the kept keys and the left out
// datasets with a reason.
export const filterDatasets = (datasets) => {
  const kept = new Set();
  const excluded = [];
  const releases = new Map();
  datasets.forEach((d) => {
    if (d.origin === "project") {
      excluded.push({ dataset: d, reason: "project" });
    } else if (d.origin === "external" && LEGACY_COL.test(d.alias || "")) {
      excluded.push({ dataset: d, reason: "legacy Annual Checklist" });
    } else if (d.origin === "release" || d.origin === "xrelease") {
      const sk = d.sourceKey ?? `?${d.key}`;
      if (!releases.has(sk)) releases.set(sk, []);
      releases.get(sk).push(d);
    } else {
      kept.add(d.key);
    }
  });
  releases.forEach((list) => {
    const xr = list.filter((d) => d.origin === "xrelease");
    const latest = (xr.length ? xr : list).reduce((a, b) =>
      b.key > a.key ? b : a
    );
    list.forEach((d) => {
      if (d === latest) kept.add(d.key);
      else excluded.push({ dataset: d, reason: "older release" });
    });
  });
  return { kept, excluded };
};

// One entry per area, sorted by name, each with its records grouped by dataset.
export const aggregateAreas = (records) => {
  const areas = new Map();
  records.forEach((r) => {
    if (isText(r)) return;
    const gid = globalId(r.area);
    if (!areas.has(gid)) {
      areas.set(gid, {
        globalId: gid,
        gazetteer: r.area.gazetteer,
        id: r.area.id,
        name: r.area.name,
        records: [],
      });
    }
    const a = areas.get(gid);
    if (!a.name && r.area.name) a.name = r.area.name;
    a.records.push(r);
  });
  return [...areas.values()].sort((a, b) =>
    (a.name || a.globalId).localeCompare(b.name || b.globalId)
  );
};

// The colour of the establishment means all records of an area agree on, or
// MIXED_COLOR when they don't. Records without establishment means don't
// disagree with anything, so they only decide the colour when none has one.
export const areaColor = (area) => {
  const keys = new Set(
    area.records.map((r) => meansKey(r.establishmentMeans)).filter(Boolean)
  );
  if (keys.size > 1) return MIXED_COLOR;
  return keys.size === 0 ? MISSING_COLOR : MEANS_COLOR[[...keys][0]];
};

// The records of an area per dataset, with the distinct values of the
// establishment fields, in the order the datasets first appear.
export const sourcesOf = (area) => {
  const byDataset = new Map();
  area.records.forEach((r) => {
    if (!byDataset.has(r.datasetKey)) {
      byDataset.set(r.datasetKey, {
        datasetKey: r.datasetKey,
        taxonID: r.taxonID,
        dataset: r.dataset,
        details: new Set(),
      });
    }
    const s = byDataset.get(r.datasetKey);
    [r.establishmentMeans, r.degreeOfEstablishment, r.threatStatus]
      .filter((v) => v != null && v !== "")
      .forEach((v) => s.details.add(v));
  });
  return [...byDataset.values()].map((s) => ({
    ...s,
    details: [...s.details],
  }));
};

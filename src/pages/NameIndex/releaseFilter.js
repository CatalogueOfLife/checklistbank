// Which datasets the names index tabs show when only the latest releases are
// wanted: every project publishes a release (and an extended release) per
// month, each repeating the names, vernaculars and areas of the one before.

// The Annual Checklists 2000-2019 are external datasets with aliases COL00 to COL19.
const LEGACY_COL = /^COL\d{2}$/;

// Keeps external datasets and, per project, its latest release and its latest
// extended release. Projects and the legacy Annual Checklists are left out too.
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
      const group = `${d.origin}:${d.sourceKey ?? `?${d.key}`}`;
      if (!releases.has(group)) releases.set(group, []);
      releases.get(group).push(d);
    } else {
      kept.add(d.key);
    }
  });
  releases.forEach((list) => {
    const latest = list.reduce((a, b) => (b.key > a.key ? b : a));
    list.forEach((d) => {
      if (d === latest) kept.add(d.key);
      else
        excluded.push({
          dataset: d,
          reason:
            d.origin === "xrelease" ? "older extended release" : "older release",
        });
    });
  });
  return { kept, excluded };
};

// The records to show, each with its dataset attached, and the datasets left
// out. `datasets` maps dataset keys to their metadata; records of a dataset
// without metadata always stay in.
export const selectRecords = (records, datasets, latestOnly) => {
  let excluded = [];
  let keep = () => true;
  if (latestOnly) {
    const known = [...datasets.values()].filter(Boolean);
    const filtered = filterDatasets(known);
    excluded = filtered.excluded;
    keep = (r) => !datasets.get(r.datasetKey) || filtered.kept.has(r.datasetKey);
  }
  return {
    records: records
      .filter(keep)
      .map((r) => ({ ...r, dataset: datasets.get(r.datasetKey) })),
    excluded,
  };
};

export const LATEST_ONLY_NOTE =
  "projects, legacy Annual Checklists and all but the latest release and extended release of each project, which repeat the same records";

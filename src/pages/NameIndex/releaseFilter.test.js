import { describe, it, expect } from "vitest";
import { filterDatasets, selectRecords } from "./releaseFilter";

const datasets = [
  { key: 1, origin: "external", alias: "WoRMS" },
  { key: 2, origin: "external", alias: "COL09" },
  { key: 3, origin: "project" },
  { key: 10, origin: "release", sourceKey: 3 },
  { key: 11, origin: "xrelease", sourceKey: 3 },
  { key: 12, origin: "release", sourceKey: 3 },
  { key: 13, origin: "xrelease", sourceKey: 3 },
  { key: 20, origin: "release", sourceKey: 7 },
  { key: 21, origin: "release", sourceKey: 7 },
];

describe("filterDatasets", () => {
  it("keeps externals and the latest release and extended release of each project", () => {
    const { kept, excluded } = filterDatasets(datasets);
    expect([...kept].sort((a, b) => a - b)).toEqual([1, 12, 13, 21]);
    expect(
      Object.fromEntries(excluded.map((e) => [e.dataset.key, e.reason]))
    ).toEqual({
      2: "legacy Annual Checklist",
      3: "project",
      10: "older release",
      11: "older extended release",
      20: "older release",
    });
  });
});

describe("selectRecords", () => {
  const byKey = new Map(datasets.map((d) => [d.key, d]));
  byKey.set(99, null);
  const records = [1, 2, 3, 10, 13, 99].map((datasetKey) => ({ datasetKey }));

  it("keeps the latest releases and datasets without metadata", () => {
    const { records: shown, excluded } = selectRecords(records, byKey, true);
    expect(shown.map((r) => r.datasetKey)).toEqual([1, 13, 99]);
    expect(shown[0].dataset).toBe(byKey.get(1));
    expect(excluded).toHaveLength(5);
  });

  it("keeps everything when not filtering", () => {
    const { records: shown, excluded } = selectRecords(records, byKey, false);
    expect(shown).toHaveLength(6);
    expect(excluded).toEqual([]);
  });
});

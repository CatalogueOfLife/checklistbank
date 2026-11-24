import { describe, it, expect } from "vitest";
import {
  aggregateAreas,
  areaColor,
  filterDatasets,
  isText,
  MIXED_COLOR,
  sourcesOf,
} from "./distributionAggregation";
import { MISSING_COLOR } from "../Taxon/DistributionsMap/establishmentMeans";

const rec = (datasetKey, gazetteer, id, extra = {}) => ({
  datasetKey,
  taxonID: `t${datasetKey}`,
  area: { gazetteer, id, name: `${gazetteer} ${id}` },
  ...extra,
});

describe("filterDatasets", () => {
  it("keeps externals and the latest extended release of each project", () => {
    const { kept, excluded } = filterDatasets([
      { key: 1, origin: "external", alias: "WoRMS" },
      { key: 2, origin: "external", alias: "COL09" },
      { key: 3, origin: "project" },
      { key: 10, origin: "release", sourceKey: 3 },
      { key: 11, origin: "xrelease", sourceKey: 3 },
      { key: 12, origin: "release", sourceKey: 3 },
      { key: 20, origin: "release", sourceKey: 7 },
      { key: 21, origin: "release", sourceKey: 7 },
    ]);
    expect([...kept].sort((a, b) => a - b)).toEqual([1, 11, 21]);
    expect(
      Object.fromEntries(excluded.map((e) => [e.dataset.key, e.reason]))
    ).toEqual({
      2: "legacy Annual Checklist",
      3: "project",
      10: "older release",
      12: "older release",
      20: "older release",
    });
  });
});

describe("aggregateAreas", () => {
  it("groups records by area and skips text areas", () => {
    const areas = aggregateAreas([
      rec(1, "iso", "DE"),
      rec(2, "iso", "DE"),
      rec(1, "mrgid", "7963"),
      rec(1, "text", "Europe"),
      { datasetKey: 1, area: { name: "nowhere" } },
    ]);
    expect(areas.map((a) => [a.globalId, a.records.length])).toEqual([
      ["iso:DE", 2],
      ["mrgid:7963", 1],
    ]);
  });

  it("treats free text and id less areas as text", () => {
    expect(isText({ area: { gazetteer: "text", id: "x" } })).toBe(true);
    expect(isText({ area: { gazetteer: "iso" } })).toBe(true);
    expect(isText({})).toBe(true);
    expect(isText({ area: { gazetteer: "iso", id: "DE" } })).toBe(false);
  });
});

describe("areaColor", () => {
  const area = (...means) => ({
    records: means.map((m) => ({ establishmentMeans: m })),
  });
  it("uses the means all datasets agree on", () => {
    expect(areaColor(area("native", "Native"))).toBe("#87C55F");
    expect(areaColor(area(null, ""))).toBe(MISSING_COLOR);
  });
  it("flags disagreeing datasets", () => {
    expect(areaColor(area("native", "introduced"))).toBe(MIXED_COLOR);
  });
  it("ignores records without establishment means", () => {
    expect(areaColor(area("native", null, ""))).toBe("#87C55F");
  });
});

describe("sourcesOf", () => {
  it("lists each dataset once with its distinct details", () => {
    const [a] = aggregateAreas([
      rec(1, "iso", "DE", { establishmentMeans: "native" }),
      rec(2, "iso", "DE", {
        establishmentMeans: "introduced",
        threatStatus: "LC",
      }),
      rec(1, "iso", "DE", {
        establishmentMeans: "native",
        degreeOfEstablishment: "native",
      }),
    ]);
    expect(sourcesOf(a).map((s) => [s.datasetKey, s.details])).toEqual([
      [1, ["native"]],
      [2, ["introduced", "LC"]],
    ]);
  });
});

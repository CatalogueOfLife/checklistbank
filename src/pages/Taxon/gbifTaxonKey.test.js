import { describe, expect, it } from "vitest";
import { gbifTaxonKey } from "./gbifTaxonKey";

describe("gbifTaxonKey", () => {
  const taxon = { id: "4GK65", identifier: ["worms:137084"] };
  it("uses the taxon id in COL releases", () => {
    expect(gbifTaxonKey(taxon, { sourceKey: 3, origin: "release" })).toBe("4GK65");
    expect(gbifTaxonKey(taxon, { sourceKey: 3, origin: "xrelease" })).toBe("4GK65");
  });
  it("needs a col identifier elsewhere", () => {
    expect(gbifTaxonKey(taxon, { key: 3, origin: "project" })).toBe(null);
    expect(gbifTaxonKey(taxon, { sourceKey: 1010, origin: "release" })).toBe(null);
    expect(gbifTaxonKey(taxon, null)).toBe(null);
    expect(
      gbifTaxonKey({ id: "x", identifier: ["tsn:1", "COL:6MB3T"] }, { origin: "external" })
    ).toBe("6MB3T");
    expect(gbifTaxonKey({ id: "x", identifier: ["col:"] }, null)).toBe(null);
  });
});

// The key of a taxon in GBIF's Catalogue of Life checklist, which GBIF indexes
// by the ids of the latest COL extended release, or null. COL releases keep
// their taxon ids, so in any COL release the taxon id is the key; other
// datasets can link a taxon to COL with a col: identifier.
export const COL_PROJECT = 3;

const isColRelease = (dataset) =>
  dataset?.sourceKey === COL_PROJECT &&
  (dataset?.origin === "release" || dataset?.origin === "xrelease");

export const gbifTaxonKey = (taxon, dataset) => {
  if (!taxon?.id) return null;
  if (isColRelease(dataset)) return taxon.id;
  const col = (taxon.identifier || []).find(
    (i) => typeof i === "string" && /^col:./i.test(i)
  );
  return col ? col.slice(4) : null;
};

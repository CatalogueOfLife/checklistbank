import config from "../../config";
import { formatTime } from "../../dateTime";

/**
 * A logo linking to the dataset page on GBIF, shown after the origin on the
 * metadata page, 22px high to fit the row.
 *
 * A dataset ChecklistBank registered in GBIF (`registered` is the dataset's
 * gbifRegistered) gets GBIF's green data publisher logo,
 * public/images/gbif_publisher_logo.svg, the green variant cut unaltered from
 * GBIF's publisher logo guidelines (https://www.gbif.org/logos). Any other
 * dataset with a GBIF key, e.g. one synced from GBIF, gets the plain GBIF logo.
 */
const GbifLink = ({ gbifKey, registered }) => (
  <a
    href={`${config.gbifUrl}dataset/${gbifKey}`}
    target="_blank"
    rel="noreferrer"
    title={
      registered
        ? `Registered with GBIF by ChecklistBank on ${formatTime(registered, "LL")}. View this dataset on GBIF`
        : "View this dataset on GBIF"
    }
    style={{ display: "inline-flex" }}
  >
    {registered ? (
      <img
        src="/images/gbif_publisher_logo.svg"
        alt="GBIF data publisher"
        style={{ height: 22, width: 22 }}
      />
    ) : (
      <img src="/images/gbif_logo.svg" alt="GBIF" style={{ height: 22 }} />
    )}
  </a>
);

export default GbifLink;

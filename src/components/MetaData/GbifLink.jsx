import config from "../../config";
import { formatTime } from "../../dateTime";

/**
 * A logo linking to the dataset page on GBIF, shown next to the origin on the
 * metadata page.
 *
 * A dataset ChecklistBank registered in GBIF (`registered` is the dataset's
 * gbifRegistered) gets GBIF's green data publisher logo and the date it was
 * registered. GBIF's guidelines ask for the official artwork, unaltered, at
 * 60px to 100px on the web: https://www.gbif.org/logos.
 * public/images/gbif_publisher_logo.svg is the green variant cut from GBIF's
 * publisher logo guidelines PDF, not redrawn.
 * Any other dataset with a GBIF key, e.g. one synced from GBIF, gets the plain
 * GBIF logo.
 */
const GbifLink = ({ gbifKey, registered }) => {
  const href = `${config.gbifUrl}dataset/${gbifKey}`;
  if (!registered) {
    return (
      <a href={href} target="_blank" rel="noreferrer" title="View this dataset on GBIF" style={{ display: "inline-flex" }}>
        <img src="/images/gbif_logo.svg" alt="GBIF" style={{ height: 28 }} />
      </a>
    );
  }
  const date = formatTime(registered, "LL");
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 12 }}>
      <a
        href={href}
        target="_blank"
        rel="noreferrer"
        title={`Published in GBIF by ChecklistBank on ${date}. View this dataset on GBIF`}
        style={{ display: "inline-flex" }}
      >
        <img
          src="/images/gbif_publisher_logo.svg"
          alt="GBIF data publisher"
          style={{ width: 60, height: 60 }}
        />
      </a>
      <span>Published in GBIF by ChecklistBank on {date}</span>
    </span>
  );
};

export default GbifLink;

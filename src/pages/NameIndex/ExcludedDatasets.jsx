import React from "react";
import { NavLink } from "react-router-dom";
import { Popover, Typography } from "antd";
import { LATEST_ONLY_NOTE } from "./releaseFilter";

const datasetName = (d) => d?.alias || d?.title || `Dataset ${d?.key}`;

// "N datasets left out: …" with the left out datasets in a popover, for the
// tabs of a names index entry showing only the latest releases.
const ExcludedDatasets = ({ excluded }) => {
  if (!excluded?.length) return null;
  const sorted = [...excluded].sort((a, b) => b.dataset.key - a.dataset.key);
  return (
    <>
      <Popover
        title="Datasets left out"
        content={
          <ul
            style={{
              margin: 0,
              paddingLeft: 16,
              maxHeight: 300,
              overflowY: "auto",
            }}
          >
            {sorted.map(({ dataset: d, reason }) => (
              <li key={d.key}>
                <NavLink to={`/dataset/${d.key}`}>{datasetName(d)}</NavLink>{" "}
                <Typography.Text type="secondary">{reason}</Typography.Text>
              </li>
            ))}
          </ul>
        }
      >
        <a>{excluded.length.toLocaleString()} datasets left out</a>
      </Popover>
      {`: ${LATEST_ONLY_NOTE}.`}
    </>
  );
};

export default ExcludedDatasets;

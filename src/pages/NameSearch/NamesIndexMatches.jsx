import React, { useEffect, useState } from "react";
import { NavLink } from "react-router-dom";
import { Typography } from "antd";
import axios from "axios";
import config from "../../config";

const LIMIT = 10;

// The names index entries for a scientific name search, as comma separated
// links above the results of the cross dataset search.
const NamesIndexMatches = ({ q }) => {
  const [entries, setEntries] = useState([]);
  const [more, setMore] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setEntries([]);
    setMore(false);
    if (!q) return;
    // One extra row tells whether there are more: the service gives no total.
    axios(
      `${config.dataApi}nidx/pattern?q=${encodeURIComponent(q)}&limit=${LIMIT + 1}`
    )
      .then((res) => {
        if (cancelled) return;
        const rows = res?.data || [];
        setEntries(rows.slice(0, LIMIT));
        setMore(rows.length > LIMIT);
      })
      // The names index is extra information: the search works without it.
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [q]);

  if (!entries.length) return null;
  return (
    <div style={{ marginBottom: 8 }}>
      <Typography.Text type="secondary">Names index: </Typography.Text>
      {entries.map((e, i) => (
        <React.Fragment key={e.key}>
          {i > 0 && ", "}
          <NavLink to={`/namesindex/${e.key}`}>{e.scientificName}</NavLink>
        </React.Fragment>
      ))}
      {more && (
        <>
          {", "}
          <NavLink to={`/namesindex?q=${encodeURIComponent(q)}`}>more…</NavLink>
        </>
      )}
    </div>
  );
};

export default NamesIndexMatches;

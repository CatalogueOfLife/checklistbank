import React, { useEffect, useMemo, useState } from "react";
import { NavLink } from "react-router-dom";
import { Tooltip, Table, Typography } from "antd";
import withContext from "../../components/hoc/withContext";
import { loadUsages } from "./nidxData";
import { selectRecords } from "./releaseFilter";
import ExcludedDatasets from "./ExcludedDatasets";
import Classification from "../NameSearch/Classification";
import TaxGroupIcon from "../NameSearch/TaxGroupIcon";
import { resizableComponents, useResizableColumns } from "./resizableColumns";

const SYNONYM_STATUS = ["synonym", "ambiguous synonym", "misapplied"];

// Link to the usage in its source dataset, synonyms included.
const usageUri = (record) =>
  `/dataset/${record?.datasetKey}/nameusage/${encodeURIComponent(record?.id)}`;

// Prefer "{alias}: {title}" — the alias is the most recognizable disambiguator
// between releases — falling back to the title alone. The title is rendered in
// a smaller font; the alias stays at the regular size.
const datasetTitleStyle = { fontSize: "0.85em" };
const datasetLabel = (record) =>
  record?.datasetAlias ? (
    <>
      {record.datasetAlias}:{" "}
      <span style={datasetTitleStyle}>{record.datasetTitle}</span>
    </>
  ) : (
    <span style={datasetTitleStyle}>{record?.datasetTitle}</span>
  );
const datasetLabelText = (record) =>
  record?.datasetAlias
    ? `${record.datasetAlias}: ${record.datasetTitle}`
    : record?.datasetTitle;

// Render the expanded classification smaller and indented further than the
// dataset title in the row above it.
const classificationStyle = { fontSize: "x-small", paddingLeft: "3rem" };

// Plain scientific name + authorship, used for alphabetical sorting of the
// name column (the response only carries the HTML label, no plain `label`).
const plainLabel = (record) =>
  [record?.name, record?.authorship].filter(Boolean).join(" ");

// Build antd column filter options from the loaded rows: one distinct entry per
// value, ordered by `sortBy` (numeric or string).
const buildFilters = (rows, valueOf, textOf, sortBy) => {
  const map = new Map();
  rows.forEach((r) => {
    const value = valueOf(r);
    if (value != null && value !== "" && !map.has(value)) {
      map.set(value, { value, text: textOf(r), _sort: sortBy(r) });
    }
  });
  return Array.from(map.values())
    .sort((a, b) =>
      typeof a._sort === "number" && typeof b._sort === "number"
        ? a._sort - b._sort
        : String(a._sort).localeCompare(String(b._sort))
    )
    .map(({ value, text }) => ({ value, text }));
};

const RelatedNames = ({ nidxKey, latestOnly, addError, rank }) => {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setData(null);
    loadUsages(nidxKey)
      .then((d) => !cancelled && setData(d))
      .catch((err) => !cancelled && addError(err))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [nidxKey]);

  const { records: rows, excluded } = useMemo(
    () =>
      data
        ? selectRecords(data.records, data.datasets, latestOnly)
        : { records: [], excluded: [] },
    [data, latestOnly]
  );
  const rankOrder = (r) => (rank || []).indexOf(r);

  const columns = [
    {
      title: "Dataset",
      dataIndex: "datasetTitle",
      key: "datasetLabel",
      width: 260,
      ellipsis: { showTitle: false },
      render: (text, record) => (
        <Tooltip title={datasetLabelText(record)}>
          <NavLink to={{ pathname: usageUri(record) }} end>
            {datasetLabel(record)}
          </NavLink>
        </Tooltip>
      ),
    },
    {
      title: "Group",
      dataIndex: "group",
      key: "group",
      width: 70,
      align: "center",
      filters: buildFilters(
        rows,
        (r) => r.group,
        (r) => (
          <>
            <TaxGroupIcon group={r.group} size={16} /> {r.group}
          </>
        ),
        (r) => r.group
      ),
      onFilter: (value, record) => record.group === value,
      sorter: (a, b) => (a.group || "").localeCompare(b.group || ""),
      render: (group) =>
        group ? <TaxGroupIcon group={group} size={20} /> : null,
    },
    {
      title: "Scientific Name",
      dataIndex: ["labelHtml"],
      key: "scientificName",
      width: 320,
      filters: buildFilters(
        rows,
        (r) => r.labelHtml,
        (r) => <span dangerouslySetInnerHTML={{ __html: r.labelHtml }} />,
        (r) => plainLabel(r)
      ),
      onFilter: (value, record) => record.labelHtml === value,
      sorter: (a, b) => plainLabel(a).localeCompare(plainLabel(b)),
      render: (text) => <span dangerouslySetInnerHTML={{ __html: text }} />,
    },
    {
      title: "Status",
      dataIndex: ["status"],
      key: "status",
      width: 220,
      filters: buildFilters(
        rows,
        (r) => r.status,
        (r) => r.status,
        (r) => r.status
      ),
      onFilter: (value, record) => record.status === value,
      sorter: (a, b) => (a.status || "").localeCompare(b.status || ""),
      render: (text, record) =>
        SYNONYM_STATUS.includes(text) && record.accepted?.labelHtml ? (
          <>
            {text} {text === "misapplied" ? "to " : "of "}
            <span
              dangerouslySetInnerHTML={{ __html: record.accepted.labelHtml }}
            />
          </>
        ) : (
          text
        ),
    },
    {
      title: "Rank",
      dataIndex: ["rank"],
      key: "rank",
      width: 100,
      filters: buildFilters(
        rows,
        (r) => r.rank,
        (r) => r.rank,
        (r) => rankOrder(r.rank)
      ),
      onFilter: (value, record) => record.rank === value,
      sorter: (a, b) => rankOrder(a.rank) - rankOrder(b.rank),
    },
  ];

  const resizableCols = useResizableColumns(columns);

  return (
    <>
      <Typography.Paragraph type="secondary">
        All name usages across every ChecklistBank dataset that share this name,
        linked via the names index.
      </Typography.Paragraph>
      {data && (
        <div style={{ marginBottom: 8 }}>
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
            {rows.length.toLocaleString()} usages from{" "}
            {new Set(rows.map((r) => r.datasetKey)).size.toLocaleString()}{" "}
            datasets
            {data.truncated &&
              `, from the first ${data.records.length.toLocaleString()} usages only`}
            . <ExcludedDatasets excluded={excluded} />
          </Typography.Text>
        </div>
      )}
      <Table
        size="small"
        components={resizableComponents}
        columns={resizableCols}
        dataSource={rows}
        loading={loading}
        rowKey={(record) => `${record.datasetKey}_${record.id}`}
        pagination={{
          pageSize: 100,
          showSizeChanger: false,
          hideOnSinglePage: true,
        }}
        expandable={{
          rowExpandable: (record) => Boolean(record?.classification?.length),
          expandedRowRender: (record) => (
            <div style={classificationStyle}>
              <Classification
                classification={record.classification}
                baseUri={`/dataset/${record.datasetKey}`}
              />
            </div>
          ),
        }}
      />
    </>
  );
};

const mapContextToProps = ({ addError, rank }) => ({ addError, rank });
export default withContext(mapContextToProps)(RelatedNames);

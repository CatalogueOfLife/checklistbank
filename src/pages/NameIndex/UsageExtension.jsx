import React, { useEffect, useMemo, useState } from "react";
import { NavLink } from "react-router-dom";
import {
  Table,
  Row,
  Col,
  Tooltip,
  Image,
  Empty,
  Card,
  Typography,
  Pagination,
  Spin,
} from "antd";
import withContext from "../../components/hoc/withContext";
import { truncate } from "../../components/util";
import { resizableComponents, useResizableColumns } from "./resizableColumns";
import { loadExtension } from "./nidxData";
import { selectRecords } from "./releaseFilter";
import { datasetSortValue, sorterOf, sortRows } from "./sortRows";
import ExcludedDatasets from "./ExcludedDatasets";
import _ from "lodash";

const PAGE_SIZE = 100;

// Gallery thumbnail: serve a resized, cached copy from the GBIF image cache,
// but fall back to the original URL if the cache can't fetch it (e.g. Wikimedia
// Special:FilePath URLs redirect and the proxy 404s on them). The zoom preview
// always uses the full-size original.
const CachedImage = ({ url, title }) => {
  const cached = `https://api.gbif.org/v1/image/unsafe/x360/${url}`;
  const [src, setSrc] = useState(cached);
  return (
    <Image
      src={src}
      preview={{ src: url }}
      alt={title || ""}
      height={180}
      style={{ objectFit: "cover" }}
      onError={() => {
        if (src !== url) setSrc(url);
      }}
    />
  );
};

// Link to the actual usage in the source dataset when the record carries a
// taxonID, otherwise fall back to the dataset itself.
const usagePath = (record) =>
  record.taxonID != null
    ? `/dataset/${record.datasetKey}/nameusage/${encodeURIComponent(record.taxonID)}`
    : `/dataset/${record.datasetKey}`;

// Prefer "{alias}: {title}" — the alias is the most recognizable
// disambiguator between releases — falling back to the title alone. The title
// is rendered in a smaller font; the alias stays at the regular size.
const datasetTitleStyle = { fontSize: "0.85em" };
const datasetLabel = (dataset) =>
  dataset?.alias ? (
    <>
      {dataset.alias}: <span style={datasetTitleStyle}>{dataset.title}</span>
    </>
  ) : (
    <span style={datasetTitleStyle}>{dataset?.title}</span>
  );
const datasetLabelText = (dataset) =>
  dataset?.alias ? `${dataset.alias}: ${dataset.title}` : dataset?.title;

// Shared Dataset column linking to the usage in the source dataset.
// `ellipsis` clips the label to the column width with a CSS ellipsis rather
// than hard-truncating at a fixed character count.
const datasetColumn = {
  title: "Dataset",
  dataIndex: ["dataset", "title"],
  key: "dataset",
  width: 220,
  ellipsis: { showTitle: false },
  sorter: sorterOf(datasetSortValue),
  render: (text, record) => (
    <Tooltip title={datasetLabelText(record.dataset)}>
      <NavLink to={{ pathname: usagePath(record) }} end>
        {datasetLabel(record.dataset)}
      </NavLink>
    </Tooltip>
  ),
};

// One kind of usage extension (vernacular names, properties, distributions or
// media) of all usages of a names index entry. All records are loaded and
// sorted by `sortBy`, a list of functions giving the values to sort on in
// order; with `latestOnly` only the latest releases of projects are shown.
const UsageExtension = ({
  nidxKey,
  endpoint,
  columns,
  sortBy = [datasetSortValue],
  gallery = false,
  description,
  latestOnly,
  addError,
}) => {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [page, setPage] = useState(1);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setData(null);
    loadExtension(nidxKey, endpoint)
      .then((d) => !cancelled && setData(d))
      .catch((err) => !cancelled && addError(err))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [nidxKey, endpoint]);

  const { records, excluded } = useMemo(() => {
    if (!data) return { records: [], excluded: [] };
    const sel = selectRecords(data.records, data.datasets, latestOnly);
    return { ...sel, records: sortRows(sel.records, sortBy) };
  }, [data, latestOnly]);

  useEffect(() => {
    setPage(1);
  }, [nidxKey, endpoint, latestOnly]);

  // Hooks must run unconditionally (the gallery branch returns early below).
  const tableColumns = useResizableColumns([datasetColumn, ...(columns || [])]);

  const summary = data && (
    <Typography.Text type="secondary" style={{ fontSize: 12 }}>
      {records.length.toLocaleString()} records from{" "}
      {new Set(records.map((r) => r.datasetKey)).size.toLocaleString()}{" "}
      datasets
      {data.truncated &&
        `, from the first ${data.records.length.toLocaleString()} records only`}
      .{" "}
      <ExcludedDatasets excluded={excluded} />
    </Typography.Text>
  );

  const intro = (
    <>
      {description && (
        <Typography.Paragraph type="secondary" style={{ marginBottom: 4 }}>
          {description}
        </Typography.Paragraph>
      )}
      <div style={{ marginBottom: 8 }}>{summary}</div>
    </>
  );

  if (gallery) {
    const shown = records.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
    return (
      <Spin spinning={loading}>
        {intro}
        {records.length === 0 && !loading ? (
          <Empty />
        ) : (
          <Image.PreviewGroup>
            <Row gutter={[16, 16]}>
              {shown.map((m) => (
                <Col key={`${m.datasetKey}_${m.id}`}>
                  <Card
                    size="small"
                    style={{ width: 220 }}
                    styles={{ body: { padding: "8px" } }}
                    cover={
                      m.type === "image" && m.url ? (
                        <CachedImage url={m.url} title={m.title} />
                      ) : null
                    }
                  >
                    <Card.Meta
                      title={
                        m.link ? (
                          <a href={m.link} target="_blank" rel="noreferrer">
                            <Tooltip title={m.title}>
                              {truncate(m.title || m.url, 30)}
                            </Tooltip>
                          </a>
                        ) : (
                          <Tooltip title={m.title}>
                            {truncate(m.title || m.url, 30)}
                          </Tooltip>
                        )
                      }
                      description={
                        <>
                          <NavLink to={{ pathname: usagePath(m) }} end>
                            {datasetLabel(m?.dataset)}
                          </NavLink>
                          {m.capturedBy && (
                            <div style={{ fontSize: "11px", color: "#999" }}>
                              {truncate(m.capturedBy, 32)}
                            </div>
                          )}
                        </>
                      }
                    />
                  </Card>
                </Col>
              ))}
            </Row>
          </Image.PreviewGroup>
        )}
        {records.length > PAGE_SIZE && (
          <Row justify="end" style={{ marginTop: 10 }}>
            <Pagination
              current={page}
              pageSize={PAGE_SIZE}
              total={records.length}
              showSizeChanger={false}
              onChange={setPage}
            />
          </Row>
        )}
      </Spin>
    );
  }

  return (
    <>
      {intro}
      <Table
        size="small"
        components={resizableComponents}
        columns={tableColumns}
        dataSource={records}
        loading={loading}
        rowKey={(record) => `${record.datasetKey}_${record.id}`}
        pagination={{
          current: page,
          pageSize: PAGE_SIZE,
          showSizeChanger: false,
          hideOnSinglePage: true,
          onChange: setPage,
        }}
        expandable={{
          expandedRowRender: (record) => (
            // `dataset` is augmented client-side for the Dataset column; the
            // verbatimKey and audit fields are noise here. Omit them so the
            // expanded JSON shows only the meaningful record content.
            <pre>
              {JSON.stringify(
                _.omit(record, [
                  "dataset",
                  "verbatimKey",
                  "created",
                  "createdBy",
                  "modified",
                  "modifiedBy",
                ]),
                null,
                2
              )}
            </pre>
          ),
        }}
      />
    </>
  );
};

const mapContextToProps = ({ addError }) => ({ addError });
export default withContext(mapContextToProps)(UsageExtension);

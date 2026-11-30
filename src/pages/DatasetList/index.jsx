import { useEffect, useState } from "react";
import axios from "axios";
import { NavLink } from "react-router-dom";
import withRouter from "../../withRouter";
import {
  LockOutlined,
  UnlockOutlined,
  PlusOutlined,
  SettingOutlined,
  InfoCircleOutlined,
} from "@ant-design/icons";
import {
  Table,
  Alert,
  Row,
  Col,
  Button,
  Tooltip,
  Tag,
  ConfigProvider,
  Empty,
  Popconfirm,
  Select,
  Popover,
  Modal,
  Checkbox,
  App,
} from "antd";
import config from "../../config";
import qs from "query-string";
import Layout from "../../components/LayoutNew";
import { formatTime } from "../../dateTime";
import history from "../../history";
import Auth from "../../components/Auth";
import SearchBox from "./SearchBox";
import ToolHeader from "../tools/ToolHeader";
import DatasetLogo from "./DatasetLogo";
import ImportButton from "../../components/job/ImportButton";
import JobStatusTag from "../../components/job/JobStatusTag";
import withContext from "../../components/hoc/withContext";
import PublisherFilterDropdown from "./PublisherFilterDropdown";
import DatasetDetails from "./DatasetDetails";
import DatasetNavLink from "./DatasetNavLink";
import { buildSearchQuery, asArray } from "./searchQuery";
import {
  HIDE_COLUMNS_STORAGE_KEY,
  excludedFrom,
  visibleFrom,
} from "./columnPrefs";
import { getRowTypes, taxGroupIconUrl } from "../../api/enumeration";
import TaxGroupIcon, { filterRedundantGroups, computeGroupDepths } from "../NameSearch/TaxGroupIcon";
const { isEditorOrAdmin, canEditDataset } = Auth;
import _ from "lodash";

const PAGE_SIZE = 25;

// Canonical dataset-search query params (mirrors the backend DatasetSearchRequest @QueryParam
// names plus the paging params). The JAX-RS backend matches param NAMES case-sensitively, so a
// hand-typed/bookmarked URL using e.g. `sortby` instead of `sortBy` would be silently dropped.
// parseSearch() normalizes incoming keys to their canonical casing before we use/forward them.
const DATASET_SEARCH_PARAMS = [
  "q", "alias", "code", "private", "releasedFrom", "contributesTo",
  "hasSourceDataset", "hasGbifKey", "gbifRegistered", "gbifKey", "gbifPublisherKey", "publisher",
  "lastImportState", "editor", "reviewer", "origin", "type", "license",
  "group", "rowType", "modified", "modifiedBefore", "modifiedBy",
  "created", "createdBefore", "createdBy", "issued", "issuedBefore",
  "minSize", "sortBy", "reverse", "limit", "offset", "full",
];
const CANONICAL_PARAM_BY_LOWER = Object.fromEntries(
  DATASET_SEARCH_PARAMS.map((p) => [p.toLowerCase(), p])
);
const parseSearch = (search) =>
  Object.fromEntries(
    Object.entries(qs.parse(search || "")).map(([k, v]) => [
      CANONICAL_PARAM_BY_LOWER[k.toLowerCase()] || k,
      v,
    ])
  );

const DatasetList = ({
  user,
  datasetType,
  datasetOrigin,
  license,
  projectKey,
  recentDatasets,
  jobStatus,
  taxGroup,
  addError,
  location,
}) => {
  const { notification } = App.useApp();
  const [selectedRowKeys, setSelectedRowKeys] = useState([]);
  const [selectedRows, setSelectedRows] = useState([]);
  const [data, setData] = useState([]);
  const [excludeColumns, setExcludeColumns] = useState(
    JSON.parse(localStorage.getItem(HIDE_COLUMNS_STORAGE_KEY)) ||
      ["key", "doi", "version", "origin", "group", "imported", "lastImportAttempt", "lastImportState", "created", "modified", "issued", "private"]
  );
  const [params, setParams] = useState({});
  const [pagination, setPagination] = useState({
    pageSize: PAGE_SIZE,
    current: 1,
    showQuickJumper: true,
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  // Track previous location.search for componentDidUpdate logic
  const [prevLocationSearch, setPrevLocationSearch] = useState(null);

  const [columnsModalOpen, setColumnsModalOpen] = useState(false);

  // Help for the "Contains" filter. Says what selecting several entities does -
  // they narrow, since the backend ANDs repeated rowType params - and sends
  // people to the Formats page for which entities each format actually has.
  // Kept inside the component: module level JSX is evaluated at import time and
  // the test transform does not inject the JSX runtime plugin-react does.
  const rowTypeHelp = (
    <span>
      Only datasets whose data contains <b>all</b> of the selected entities.
      <br />
      Entities are named per data format &mdash; see{" "}
      <NavLink to={{ pathname: "/about/formats" }}>Formats</NavLink> for what
      each format holds.
    </span>
  );

  // Row type filter vocabulary, fetched live off /vocab/term?classOnly=true
  const [rowTypes, setRowTypes] = useState([]);
  useEffect(() => {
    getRowTypes().then(setRowTypes);
  }, []);

  const getData = (currentParams, currentPagination) => {
    const { pageSize: limit, current } = currentPagination;

    setLoading(true);
    const queryParams = { ...currentParams };
    if (!queryParams.q) {
      delete queryParams.q;
    }
    if (!queryParams.origin && !queryParams.releasedFrom) {
      queryParams.origin = ["external", "project"];
    }

    const newParamsWithPaging = {
      ...queryParams,
      limit,
      offset: (current - 1) * limit,
      full: false,
    };
    history.push({
      pathname: "/dataset",
      search: `?${qs.stringify(newParamsWithPaging)}`,
    });
    axios(`${config.dataApi}dataset?${qs.stringify(newParamsWithPaging)}`)
      .then((res) => {
        setLoading(false);
        setData(res.data.result);
        setError(null);
        setPagination((prev) => ({ ...prev, total: res.data.total }));
      })
      .catch((err) => {
        setLoading(false);
        setError(err);
        setData([]);
      });
  };

  // componentDidMount equivalent
  useEffect(() => {
    const initialParams = parseSearch(_.get({ location }, "location.search"));
    if (!_.isEmpty(initialParams)) {
      const newPagination = {
        pageSize: initialParams.limit || PAGE_SIZE,
        current:
          Number(initialParams.offset || 0) / Number(initialParams.limit || PAGE_SIZE) + 1,
        showQuickJumper: true,
      };
      setParams(initialParams);
      setPagination(newPagination);
      getData(initialParams, newPagination);
    }
    setPrevLocationSearch(location.search);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // componentDidUpdate equivalent — watches releasedFrom changes in location.search
  useEffect(() => {
    if (prevLocationSearch === null) {
      // Skip initial mount (handled above)
      return;
    }
    const prevParams = parseSearch(prevLocationSearch);
    const currentParams = parseSearch(location.search);
    if (currentParams.releasedFrom !== prevParams.releasedFrom) {
      let newParams = { ...currentParams };
      if (!newParams.releasedFrom) {
        newParams.origin = ["project", "external"];
      }
      const newPagination = {
        pageSize: newParams.limit || PAGE_SIZE,
        current: 0 / Number(newParams.limit || PAGE_SIZE) + 1,
        showQuickJumper: true,
      };
      setParams(newParams);
      setPagination(newPagination);
      getData(newParams, newPagination);
    }
    setPrevLocationSearch(location.search);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.search]);

  const updateSearch = (newSearchParams) => {
    let newParams = { ...params };
    _.forEach(newSearchParams, (v, k) => {
      newParams[k] = v;
    });
    Object.keys(newSearchParams).forEach((param) => {
      if (!newSearchParams[param]) {
        delete newParams[param];
      }
    });
    const newPagination = {
      pageSize: PAGE_SIZE,
      current: 1,
      showQuickJumper: true,
    };
    setParams(newParams);
    setPagination(newPagination);
    getData(newParams, newPagination);
  };


  const handleTableChange = (newPagination, filters, sorter, extra) => {
    const query = buildSearchQuery(
      parseSearch(_.get({ location }, "location.search")),
      filters,
      sorter,
      extra?.action
    );

    setParams(query);
    setPagination(newPagination);
    getData(query, newPagination);
  };

  // Persisting moved here from ColumnFilter2, which owned the localStorage write
  // before the settings modal replaced it.
  const handleColumns = (cols) => {
    localStorage.setItem(HIDE_COLUMNS_STORAGE_KEY, JSON.stringify(cols));
    setExcludeColumns(cols);
  };

  const importDatasets = async (rows) => {
    for (const dataset of rows.filter((d) => d.origin === "external")) {
      try {
        await axios.post(`${config.dataApi}importer`, {
          datasetKey: dataset.key,
          priority: true,
          force: true,
        });
        notification.open({
          title: `Import started`,
          description: `Dataset: ${dataset?.alias || dataset.key}`,
        });
      } catch (err) {
        addError(err);
        notification.error({
          title: `Error`,
          description: `It was not possible to import ${dataset?.alias || dataset.key}`,
        });
      }
    }
    setSelectedRows([]);
    setSelectedRowKeys([]);
  };

  const deleteDatasets = async (rows) => {
    for (const dataset of rows) {
      try {
        await axios.delete(`${config.dataApi}dataset/${dataset.key}`);
        notification.open({
          title: `Deletion triggered`,
          description: `Dataset: ${dataset?.alias || dataset.key}`,
        });
      } catch (err) {
        addError(err);
        notification.error({
          title: `Error`,
          description: `It was not possible to delete ${dataset?.alias || dataset.key}`,
        });
      }
    }
    setSelectedRows([]);
    setSelectedRowKeys([]);
  };

  const getConfirmText = (action) => {
    const maxDatasets = 5;
    return (
      <>
        Do you want to {action}
        <ul>
          {selectedRows.slice(0, maxDatasets).map((d) => (
            <li>{d?.alias || d.key}</li>
          ))}
        </ul>
        {selectedRows.length > maxDatasets && (
          <span>and {selectedRows.length - maxDatasets} more datasets? </span>
        )}
      </>
    );
  };

  const defaultColumns = [
    {
      title: "Key",
      dataIndex: "key",
      key: "key",
      width: 70,
      render: (text, record) => (
        <DatasetNavLink text={text} record={record} />
      ),
      sorter: true,
    },
    {
      title: "DOI",
      dataIndex: "doi",
      key: "doi",
      width: 140,
      render: (doi) =>
        doi ? (
          <a href={`https://doi.org/${doi}`} target="_blank" rel="noopener noreferrer">
            {doi}
          </a>
        ) : null,
    },
    {
      title: "Alias",
      dataIndex: "alias",
      key: "alias",
      width: 160,
      render: (text, record) => (
        <DatasetNavLink text={text} record={record} />
      ),
      sorter: true,
    },
    {
      title: "Title",
      dataIndex: "title",
      key: "title",
      ellipsis: true,
      onCell: () => ({ style: { minWidth: 250 } }),
      onHeaderCell: () => ({ style: { minWidth: 250 } }),
      render: (text, record) => {
        return (
          <Tooltip title={text}>
            {" "}
            <DatasetNavLink text={text} record={record} />
          </Tooltip>
        );
      },
      sorter: true,
    },
    {
      title: "Version",
      dataIndex: "version",
      key: "version",
      width: 140,
    },
    {
      title: "Logo",
      dataIndex: "key",
      key: "logo",
      width: 100,
      render: (text, record) => (
        <DatasetLogo
          datasetKey={record.key}
          private={record.private}
          size="SMALL"
          maxWidth={80}
        />
      ),
    },
    {
      title: "Publisher",
      dataIndex: ["publisher", "name"],
      key: "publisher",
      width: 200,
      sorter: true,
    },
    {
      title: "Origin",
      dataIndex: "origin",
      key: "origin",
      width: 110,
      sorter: true,
    },
    {
      title: "Type",
      dataIndex: "type",
      key: "type",
      width: 110,
      sorter: true,
    },
    {
      title: "Group Coverage",
      dataIndex: "taxonomicGroupScope",
      key: "group",
      width: 180,
      render: (groups) => {
        const filtered = filterRedundantGroups(groups, taxGroup);
        if (!filtered || filtered.length === 0) return null;
        const MAX = 8;
        const visible = filtered.slice(0, MAX);
        const hidden = filtered.length - MAX;
        return (
          <span style={{ display: "inline-flex", flexWrap: "wrap", gap: 2, alignItems: "center" }}>
            {visible.map((g) => (
              <TaxGroupIcon key={g} group={g} size={18} />
            ))}
            {hidden > 0 && (
              <span style={{ fontSize: 11, color: "#888", whiteSpace: "nowrap" }}>+{hidden} more</span>
            )}
          </span>
        );
      },
    },
    {
      title: "License",
      dataIndex: "license",
      key: "license",
      width: 110,
      sorter: true,
    },
    {
      title: "Size",
      dataIndex: "size",
      key: "size",
      width: 90,
      sorter: true,
      render: (text) => {
        try {
          return Number(text).toLocaleString("en-GB");
        } catch (err) {
          console.log(err);
          return "";
        }
      },
    },
    {
      title: "Imported",
      dataIndex: "imported",
      key: "imported",
      width: 130,
      sorter: true,
      render: (date) => {
        return formatTime(date, "MMM Do YYYY");
      },
    },
    {
      title: "Last Import Attempt",
      dataIndex: "lastImportAttempt",
      key: "lastImportAttempt",
      width: 130,
      sorter: true,
      render: (date) => {
        return formatTime(date, "MMM Do YYYY");
      },
    },
    {
      title: "Import State",
      dataIndex: "lastImportState",
      key: "lastImportState",
      width: 120,
      render: (text, record) => (
        <JobStatusTag status={record?.lastImportState} />
      ),
    },
    {
      title: "Issued",
      dataIndex: "issued",
      key: "issued",
      width: 130,
      sorter: true,
    },
    {
      title: "Created",
      dataIndex: "created",
      key: "created",
      width: 130,
      sorter: true,
      render: (date) => {
        return formatTime(date, "MMM Do YYYY");
      },
    },
    {
      title: "Modified",
      dataIndex: "modified",
      key: "modified",
      width: 130,
      sorter: true,
      render: (date) => {
        return formatTime(date, "MMM Do YYYY");
      },
    },
    {
      // when ChecklistBank registered the dataset in GBIF, empty for all others
      // incl. datasets synced from GBIF
      title: "GBIF Registered",
      dataIndex: "gbifRegistered",
      key: "gbifRegistered",
      width: 130,
      filterMultiple: false,
      render: (date) => {
        return formatTime(date, "MMM Do YYYY");
      },
    },
    {
      title: "",
      dataIndex: "private",
      key: "private",
      width: 24,
      render: (text) => {
        return text === true ? (
          <LockOutlined style={{ color: "red" }} />
        ) : (
          <UnlockOutlined style={{ color: "green" }} />
        );
      },
    },
  ];

  // Apply column filters (mutating copies is fine here — new array each render)
  // Publisher: type-ahead suggest rendered in a custom filter dropdown. Flows
  // through handleTableChange -> buildSearchQuery like the enum filters below.
  defaultColumns[6].filterDropdown = (props) => (
    <PublisherFilterDropdown {...props} currentValue={_.get(params, "publisher") || ""} />
  );
  defaultColumns[6].filteredValue = params.publisher
    ? _.isArray(params.publisher)
      ? params.publisher
      : [params.publisher]
    : null;

  defaultColumns[7].filters = datasetOrigin
    ? datasetOrigin.map((i) => ({ text: _.startCase(i), value: i }))
    : [];
  if (params.origin) {
    defaultColumns[7].filteredValue = _.isArray(params.origin) ? params.origin : [params.origin];
  } else {
    defaultColumns[7].filteredValue = null;
  }

  defaultColumns[8].filters = datasetType
    ? datasetType.map((i) => ({ text: _.startCase(i), value: i }))
    : [];
  if (params.type) {
    defaultColumns[8].filteredValue = _.isArray(params.type) ? params.type : [params.type];
  } else {
    defaultColumns[8].filteredValue = null;
  }

  defaultColumns[10].filters = license
    ? license.map((i) => ({ text: _.startCase(i), value: i }))
    : [];
  if (params.license) {
    defaultColumns[10].filteredValue = _.isArray(params.license) ? params.license : [params.license];
  } else {
    defaultColumns[10].filteredValue = null;
  }

  defaultColumns[14].filters = jobStatus
    ? jobStatus.map((i) => ({ text: _.startCase(i?.name), value: i.name }))
    : [];
  if (params.lastImportState) {
    defaultColumns[14].filteredValue = _.isArray(params.lastImportState)
      ? params.lastImportState
      : [params.lastImportState];
  } else {
    defaultColumns[14].filteredValue = null;
  }

  // GBIF Registered: a single choice, sent as gbifRegistered=true|false
  const gbifRegisteredColumn = defaultColumns.find((c) => c.key === "gbifRegistered");
  gbifRegisteredColumn.filters = [
    { text: "Registered by ChecklistBank", value: "true" },
    { text: "Not registered by ChecklistBank", value: "false" },
  ];
  gbifRegisteredColumn.filteredValue =
    params.gbifRegistered !== undefined && params.gbifRegistered !== ""
      ? [String(params.gbifRegistered)]
      : null;

  const groupDepths = computeGroupDepths(taxGroup);
  defaultColumns[9].filters = taxGroup
    ? Object.values(taxGroup).map((g) => ({
        text: (
          <span style={{ display: "inline-flex", alignItems: "center", gap: 6, paddingLeft: (groupDepths[g.name] || 0) * 16 }}>
            <img
              src={taxGroupIconUrl(g.name, 64)}
              alt={g.name}
              style={{ width: 16, height: 16 }}
            />
            {g.name}
          </span>
        ),
        value: g.name,
      }))
    : [];
  if (params.group) {
    defaultColumns[9].filteredValue = _.isArray(params.group) ? params.group : [params.group];
  } else {
    defaultColumns[9].filteredValue = null;
  }

  const filteredColumns = isEditorOrAdmin(user)
    ? [
        ...defaultColumns,
        {
          title: "Action",
          dataIndex: "",
          width: 90,
          key: "__actions__",
          render: (text, record) =>
            record.origin === "external" && canEditDataset(record, user) ? (
              <ImportButton
                key={record.key}
                record={{ datasetKey: record.key }}
              />
            ) : (
              ""
            ),
        },
      ]
    : defaultColumns;

  // Reflect the active sort (from params/URL) on the matching column so its header shows the
  // arrow and antd's controlled sorter state stays in sync with what the backend is sorting by.
  const sortByParam = params.sortBy ? String(params.sortBy).toLowerCase() : null;
  const sortDescending = params.reverse === true || params.reverse === "true";

  // The settings modal offers the data columns only; the Action column is added
  // for editors/admins and is not user hideable, matching the old dropdown.
  const allColumnKeys = defaultColumns.map((c) => c.key);

  const columns = _.filter(
    filteredColumns,
    (v) => !_.includes(excludeColumns, v.key)
  ).map((c) =>
    c.sorter && c.key
      ? {
          ...c,
          sortOrder:
            c.key.toLowerCase() === sortByParam
              ? sortDescending
                ? "descend"
                : "ascend"
              : null,
        }
      : c
  );

  // The Title column has no fixed width so it flexes to fill the remaining
  // space. With many columns selected that leftover can shrink to zero and the
  // title disappears (#1695). Drive the table's horizontal scroll from the
  // total width the visible columns need, counting a minimum for the title, so
  // the title keeps at least TITLE_MIN_WIDTH and the table scrolls instead of
  // collapsing it. When the viewport is wider than the total, the title still
  // flexes to fill the extra space.
  const TITLE_MIN_WIDTH = 300;
  const rowControlsWidth =
    32 + (Auth.isAuthorised(user, ["admin"]) ? 32 : 0); // expand + selection columns
  const scrollX =
    columns.reduce(
      (sum, c) => sum + (typeof c.width === "number" ? c.width : TITLE_MIN_WIDTH),
      0
    ) + rowControlsWidth;

  let queryparams = parseSearch(_.get({ location }, "location.search"));
  const noParams = _.isEmpty(queryparams);

  return (
    <Layout
      openKeys={["dataset"]}
      selectedKeys={["/dataset"]}
      title="Datasets"
    >
      <div
        style={{
          background: "#fff",
          padding: 24,
          minHeight: 280,
          margin: "16px 0",
        }}
      >
        <ToolHeader id="dataset" />
        <div>
          <Row>
            <Col xs={24} sm={24} md={12} lg={12}>
              <SearchBox
                defaultValue={_.get(params, "q")}
                style={{ marginBottom: "10px", width: "50%" }}
                onSearch={(value) => updateSearch({ q: value })}
              />
            </Col>
            <Col xs={24} sm={24} md={12} lg={12}>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 8,
                  paddingLeft: 16,
                }}
              >
                <span style={{ whiteSpace: "nowrap" }}>Contains</span>
                <Popover
                  placement="bottom"
                  content={rowTypeHelp}
                  styles={{ root: { maxWidth: 320 } }}
                >
                  <InfoCircleOutlined
                    style={{ color: "#8c8c8c", cursor: "help" }}
                  />
                </Popover>
                <Select
                  mode="multiple"
                  allowClear
                  showSearch
                  placeholder="Any entity"
                  style={{ flex: 1, minWidth: 180, maxWidth: 320 }}
                  value={asArray(params.rowType)}
                  onChange={(v) =>
                    updateSearch({ rowType: v?.length ? v : undefined })
                  }
                  options={rowTypes.map((t) => ({ value: t, label: t }))}
                />
              </div>
            </Col>
          </Row>
          <Row>
            <Col>
              {" "}
              <NavLink
                to={{
                  pathname: `/dataset`,
                  search: `?releasedFrom=3&sortBy=issued&reverse=false&limit=100`,
                }}
                end
              >
                <Button
                  style={{
                    marginTop: "10px",
                    marginBottom: "10px",
                    marginRight: "10px",
                  }}
                  type="primary"
                >
                  COL Releases
                </Button>
              </NavLink>{" "}
            </Col>
            {user && (
              <Col>
                {" "}
                <NavLink to={{ pathname: `/newdataset` }} end>
                  <Button
                    style={{
                      marginTop: "10px",
                      marginBottom: "10px",
                      marginRight: "10px",
                    }}
                    type="primary"
                  >
                    <PlusOutlined />
                    New Dataset
                  </Button>
                </NavLink>{" "}
              </Col>
            )}
            {!noParams && (
              <Col>
                <Button
                  type="primary"
                  danger
                  style={{
                    marginTop: "10px",
                    marginBottom: "10px",
                    marginRight: "10px",
                  }}
                  onClick={() => {
                    history.push({
                      pathname: "/dataset",
                    });
                    setParams({});
                    setData([]);
                    setPagination({
                      pageSize: PAGE_SIZE,
                      current: 1,
                      showQuickJumper: true,
                    });
                  }}
                >
                  Reset search
                </Button>
              </Col>
            )}
            <Col flex="auto"></Col>
            {recentDatasets && recentDatasets.length > 0 && (
              <Col>
                Recently visited:{" "}
                <div>
                  {recentDatasets.map((d) => (
                    <DatasetNavLink
                      key={d.key}
                      record={d}
                      text={
                        <Tag size="small">{d.alias ? d.alias : d.key}</Tag>
                      }
                    />
                  ))}
                </div>
              </Col>
            )}
          </Row>
          <Row>
            <Col flex="auto"></Col>
            <Col>
              {pagination &&
                !isNaN(pagination.total) &&
                `${(
                  (pagination.current - 1) * pagination.pageSize + 1
                ).toLocaleString("en-GB")} - ${(
                  pagination.current * pagination.pageSize
                ).toLocaleString(
                  "en-GB"
                )} of ${pagination.total.toLocaleString("en-GB")}`}
            </Col>
          </Row>
          {error && <Alert title={error.message} type="error" />}
        </div>
        {!error && (
          <ConfigProvider
            renderEmpty={() =>
              noParams ? (
                <Empty
                  image={Empty.PRESENTED_IMAGE_SIMPLE}
                  description="No search filters specified"
                >
                  <Button
                    type="primary"
                    onClick={() => {
                      const newParams = {
                        limit: PAGE_SIZE,
                        offset: 0,
                        origin: ["project", "external"],
                      };
                      const newPagination = {
                        pageSize: newParams.limit || PAGE_SIZE,
                        current:
                          Number(newParams.offset || 0) /
                            Number(newParams.limit || PAGE_SIZE) +
                          1,
                        showQuickJumper: true,
                      };
                      history.push({
                        pathname: "/dataset",
                        search: `?limit=${PAGE_SIZE}&offset=0`,
                      });
                      setParams(newParams);
                      setPagination(newPagination);
                      getData(newParams, newPagination);
                    }}
                  >
                    Show all datasets
                  </Button>
                </Empty>
              ) : (
                <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} />
              )
            }
          >
            <Modal
              title="Columns"
              open={columnsModalOpen}
              onCancel={() => setColumnsModalOpen(false)}
              footer={null}
              width={680}
            >
              <Checkbox.Group
                style={{ width: "100%" }}
                value={visibleFrom(allColumnKeys, excludeColumns)}
                onChange={(visible) =>
                  handleColumns(excludedFrom(allColumnKeys, visible))
                }
              >
                <Row>
                  {defaultColumns.map((c) => (
                    <Col span={8} key={c.key} style={{ padding: "6px 0" }}>
                      <Checkbox value={c.key}>
                        {c.title || _.startCase(c.key)}
                      </Checkbox>
                    </Col>
                  ))}
                </Row>
              </Checkbox.Group>
            </Modal>
            <Table
              size="middle"
              scroll={{ x: scrollX }}
              columns={columns}
              dataSource={data}
              loading={loading}
              pagination={pagination}
              onChange={handleTableChange}
              expandable={{
                expandedRowRender: (record) => <DatasetDetails record={record} />,
                columnWidth: 32,
                // The leading expand column is the only header cell that is not a
                // data column, so it is where the column settings live.
                columnTitle: (
                  <Tooltip title="Configure columns">
                    <SettingOutlined
                      style={{ cursor: "pointer", color: "#8c8c8c" }}
                      onClick={() => setColumnsModalOpen(true)}
                    />
                  </Tooltip>
                ),
              }}
              rowSelection={
                !Auth.isAuthorised(user, ["admin"])
                  ? null
                  : {
                      selectedRowKeys,
                      onChange: (keys, rows) => {
                        setSelectedRowKeys(keys);
                        setSelectedRows(rows);
                      },
                      selections: [
                        {
                          key: "import",
                          text: (
                            <Popconfirm
                              placement="topLeft"
                              title={getConfirmText("import")}
                              onConfirm={() => importDatasets(selectedRows)}
                              okText="Yes"
                              cancelText="No"
                            >
                              <Button
                                onClick={(e) => e.stopPropagation()}
                                type="primary"
                              >
                                Import {selectedRowKeys.length}{" "}
                                datasets
                              </Button>
                            </Popconfirm>
                          ),
                        },
                        {
                          key: "delete",
                          text: (
                            <Popconfirm
                              placement="topLeft"
                              title={getConfirmText("delete")}
                              onConfirm={() => deleteDatasets(selectedRows)}
                              okText="Yes"
                              cancelText="No"
                            >
                              <Button
                                onClick={(e) => e.stopPropagation()}
                                danger
                              >
                                Delete {selectedRowKeys.length}{" "}
                                datasets
                              </Button>
                            </Popconfirm>
                          ),
                        },
                      ],
                    }
              }
            />
          </ConfigProvider>
        )}
      </div>
    </Layout>
  );
};

const mapContextToProps = ({
  user,
  datasetType,
  datasetOrigin,
  license,
  projectKey,
  recentDatasets,
  jobStatus,
  taxGroup,
  addError,
}) => ({
  user,
  datasetType,
  datasetOrigin,
  license,
  projectKey,
  recentDatasets,
  jobStatus,
  taxGroup,
  addError,
});

export default withRouter(withContext(mapContextToProps)(DatasetList));

import React, { useEffect, useMemo, useState, useRef } from "react";
import axios from "axios";
import { NavLink } from "react-router-dom";
import {
  Table,
  Alert,
  Radio,
  Row,
  Col,
  Form,
  Switch,
  Empty,
  Button,
  Tooltip,
  Tag,
  App,
} from "antd";
import { UpOutlined, DownOutlined, DownloadOutlined } from "@ant-design/icons";
import {
  getJob,
  normalizeJob,
  searchJobs,
  cancelJob,
  humanSize,
  jobResultUrl,
  isDone,
  JOB_STATUS,
  LIVE_STATUS,
} from "../../api/job";
import { downloadRequestOf, downloadParamsKey } from "./searchDownload";
import NamesIndexMatches from "./NamesIndexMatches";
import MergedDataBadge from "../../components/MergedDataBadge";
import config from "../../config";
import qs from "query-string";
import history from "../../history";
import Classification from "./Classification";
import SearchBox from "../DatasetList/SearchBox";
import MultiValueFilter from "./MultiValueFilter";
import DatasetFilter from "./DatasetFilter";
import { isCrossDatasetSearchable } from "./crossDatasetSearch";
import { searchStringOf } from "./searchString";
import RowDetail from "./RowDetail";
import TaxGroupIcon from "./TaxGroupIcon";
import _ from "lodash";
import ErrorMsg from "../../components/ErrorMsg";
import NameAutocomplete from "../project/Assembly/NameAutocomplete";
import DatasetAutocomplete from "../project/Assembly/DatasetAutocomplete";
import withContext from "../../components/hoc/withContext";
import ToolHeader from "../tools/ToolHeader";
import { getDatasetsBatch } from "../../api/dataset";
import { extraFilters } from "./extraFilters";
import DataLoader from "dataloader";
// The facets can name a few hundred source datasets; maxBatchSize keeps each
// /dataset/simple URL within what the servers accept.
const datasetLoader = new DataLoader((ids) => getDatasetsBatch(ids), {
  maxBatchSize: 200,
});
const loadDataset = (key) => datasetLoader.load(Number(key));
// The API returns only the top 10 values of a facet unless told otherwise. A
// COL release has well over 100 source datasets, so the source filters would
// silently miss most of them. facetLimit applies to every requested facet.
const FACET_LIMIT = 1000;
// Facets are split by visibility. Computing a facet is expensive on
// Elasticsearch, so we only ever request the facets whose filter is actually
// on screen. The "basic" facets are always visible; the "advanced" facets sit
// behind the Advanced toggle and are only requested once it is opened.
const BASE_FACETS = ["rank", "issue", "status"];
// Sector/source facets are only shown for non-external datasets (and for
// cross-dataset search, where `dataset` is undefined).
const SECTOR_FACETS = ["sectorMode", "sectorDatasetKey", "secondarySource"];
const ADVANCED_FACETS = [
  "nomStatus",
  "nameType",
  "nomCode",
  "field",
  "authorship",
  "authorshipYear",
  "environment",
  "extinct",
  "group",
  "origin",
];
// Param keys that only appear as advanced filters. If a deep link carries any
// of these we open the Advanced panel so the active filter is visible.
const ADVANCED_PARAM_KEYS = ["secondarySourceGroup", ...ADVANCED_FACETS];
// Cross-dataset ("global") search deliberately offers a small filter set:
// most per-record filters are meaningless across datasets and faceting them
// over the whole index is too costly for Elasticsearch. Only ranks & status
// show by default; the rest sit behind the Advanced toggle and are only
// requested once it is opened.
const CROSS_DATASET_BASE_FACETS = ["rank", "status"];
const CROSS_DATASET_ADVANCED_FACETS = [
  "datasetKey",
  "nameType",
  "extinct",
  "group",
];
const FormItem = Form.Item;
const RadioGroup = Radio.Group;
const PAGE_SIZE = 50;

// Select options for a filter whose values are source dataset keys. The API
// returns facet keys as numbers while URL params are strings, and a selected
// source may not be among the top facet values - either way antd would show
// the selection as a bare key instead of the dataset title.
const sourceDatasetOptions = (facetValues, selected, keyMap) => {
  const options = facetValues.map((s) => ({
    value: String(s.value),
    label: `${keyMap?.[s.value]?.title || s.alias || s.value} (${s.count.toLocaleString("en-GB")})`,
  }));
  const missing = []
    .concat(selected ?? [])
    .map(String)
    .filter((k) => !options.some((o) => o.value === k));
  return [
    ...options,
    ...missing.map((k) => ({ value: k, label: keyMap?.[k]?.title || k })),
  ];
};
const getBaseUri = (projectKey, datasetKey) =>
  projectKey === datasetKey
    ? `/project/${projectKey}`
    : `/dataset/${datasetKey}`;

const getColumns = (projectKey) => [
  {
    title: "",
    dataIndex: ["usage", "merged"],
    key: "merged",
    width: 12,
    render: (text, record) =>
      record?.usage?.merged ? <MergedDataBadge /> : "",
  },
  {
    title: "Scientific Name",
    dataIndex: ["usage", "labelHtml"],
    key: "scientificName",
    render: (text, record) => {
      const uri =
        !_.get(record, "usage.id") ||
        record?.usage?.status === "bare name" ||
        !_.get(record, "usage.status")
          ? `${getBaseUri(
              projectKey,
              _.get(record, "usage.datasetKey")
            )}/name/${encodeURIComponent(_.get(record, "usage.name.id"))}`
          : _.get(record, "usage.accepted")
          ? `${getBaseUri(
              projectKey,
              _.get(record, "usage.datasetKey")
            )}/nameusage/${encodeURIComponent(_.get(record, "usage.id"))}`
          : `${getBaseUri(
              projectKey,
              _.get(record, "usage.datasetKey")
            )}/taxon/${encodeURIComponent(
              _.get(record, "usage.id")
              /* ? _.get(record, "usage.accepted.id")
                : _.get(record, "usage.id") */
            )}`;

      return (
        <>
          <NavLink
            key={_.get(record, "usage.id")}
            to={{
              pathname: uri,
            }}
            end
          >
            <span dangerouslySetInnerHTML={{ __html: text }} />
          </NavLink>
        </>
      );
    },
    width: 200,
    sorter: true,
  },
  {
    title: "Status",
    dataIndex: ["usage", "status"],
    key: "status",
    width: 200,
    render: (text, record) => {
      return !["synonym", "ambiguous synonym", "misapplied"].includes(text) ? (
        text
      ) : (
        <React.Fragment key={_.get(record, "usage.id")}>
          {text} {text === "misapplied" ? "to " : "of "}
          <span
            dangerouslySetInnerHTML={{
              __html: _.get(record, "usage.accepted.labelHtml"),
            }}
          />
        </React.Fragment>
      );
    },
  },
  {
    title: "Rank",
    dataIndex: ["usage", "name", "rank"],
    key: "rank",
    width: 60,
    sorter: true,
  },
  {
    title: "Group",
    dataIndex: ["group"],
    key: "group",
    width: 32,
    render: (group) => group ? <TaxGroupIcon group={group} size={20} /> : null,
  },
  {
    title: "Parents",
    dataIndex: ["usage", "classification"],
    key: "parents",
    width: 180,
    render: (text, record) => {
      return !_.get(record, "classification") ? (
        ""
      ) : (
        <Classification
          key={_.get(record, "usage.id")}
          classification={_.initial(record.classification)}
          maxParents={2}
          datasetKey={_.get(record, "usage.name.datasetKey")}
          baseUri={getBaseUri(projectKey, _.get(record, "usage.datasetKey"))}
        />
      );
    },
  },
];

// Notifications render outside the router (antd's App wraps BrowserRouter), so a
// NavLink in there crashes - navigate through the history shim instead.
const DownloadsLink = () => (
  <a
    href="/user-profile/downloads"
    onClick={(e) => {
      e.preventDefault();
      history.push({ pathname: "/user-profile/downloads" });
    }}
  >
    your downloads
  </a>
);

const NameSearchPage = ({
  rank,
  taxonomicstatus,
  infoGroup,
  issue,
  nomstatus,
  nomCode,
  nametype,
  namefield,
  datasetKey,
  projectKey,
  dataset,
  showSourceDataset,
  location,
  user,
  addError,
}) => {
  // the static antd notification renders nothing under React 19, use the App context one
  const { notification } = App.useApp();
  const isExternal = dataset?.origin === "external";
  // Build the facet list for a request based on what is currently visible.
  // Hidden filters cost ES time for facets nobody sees, so we skip them and
  // re-query when the user opens Advanced (see toggleAdvancedFilters).
  const computeFacets = (advanced) => {
    if (!datasetKey) {
      const facets = [...CROSS_DATASET_BASE_FACETS];
      if (advanced) facets.push(...CROSS_DATASET_ADVANCED_FACETS);
      return facets;
    }
    const facets = [...BASE_FACETS];
    if (!isExternal) facets.push(...SECTOR_FACETS);
    if (advanced) {
      if (!isExternal) facets.push("secondarySourceGroup");
      facets.push(...ADVANCED_FACETS);
    }
    return facets;
  };
  // Param keys that live behind the Advanced toggle for the current mode; a
  // deep link carrying any of them opens the panel so the filter is visible.
  const advancedParamKeys = datasetKey
    ? ADVANCED_PARAM_KEYS
    : CROSS_DATASET_ADVANCED_FACETS;

  const isProject = projectKey === datasetKey;
  const clms = getColumns(isProject ? projectKey : null);
  const buildColumns = () => {
    const cols = datasetKey
      ? clms
      : [
          {
            title: "Dataset",
            dataIndex: ["datasetLabel"],
            key: "datasetLabel",
            render: (text, record) => (
              <NavLink
                key={_.get(record, "usage.id")}
                to={{
                  pathname: `/dataset/${_.get(record, "usage.datasetKey")}`,
                }}
                end
              >
                <span dangerouslySetInnerHTML={{ __html: text }} />
              </NavLink>
            ),
            width: 200,
            sorter: false,
          },
          ...clms,
        ];
    if (showSourceDataset) {
      cols.push({
        title: "Source Dataset",
        dataIndex: ["sectorDatasetKey"],
        key: "sourceDatasetLabel",
        // Link to the source as it is used in the searched project or release,
        // not to the source dataset itself. Names created in the project
        // itself have no sector and hence no source.
        render: (text, record) =>
          record?.sectorDatasetKey == null ? null : (
            <NavLink
              key={_.get(record, "usage.id")}
              to={{
                pathname: isProject
                  ? `/project/${projectKey}/dataset/${record.sectorDatasetKey}/metadata`
                  : `/dataset/${datasetKey}/source/${record.sectorDatasetKey}`,
              }}
              end
            >
              <span
                dangerouslySetInnerHTML={{ __html: record.sourceDatasetLabel }}
              />
            </NavLink>
          ),
        width: 200,
        sorter: false,
      });
    }
    return cols;
  };

  // showSourceDataset derives from the dataset's origin, which may only be
  // known after the first render, so the columns must follow it.
  const columns = useMemo(
    () => buildColumns(),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [showSourceDataset, isProject, projectKey, datasetKey]
  );
  const [data, setData] = useState([]);
  const [sectorDatasetKeyMap, setSectorDatasetKeyMap] = useState({});
  const [secondarySourceMap, setSecondarySourceMap] = useState({});
  const [advancedFilters, setAdvancedFilters] = useState(false);
  // Mirror of advancedFilters readable synchronously inside getData, which is
  // captured at render time and would otherwise see a stale toggle value.
  const advancedRef = useRef(false);
  const [params, setParams] = useState({});
  const [pagination, setPagination] = useState({
    pageSize: PAGE_SIZE,
    current: 1,
    showQuickJumper: true,
    pageSizeOptions: [50, 100, 500, 1000],
  });
  const [loading, setLoading] = useState(false);
  const [downloading, setDownloading] = useState(false);
  // The SearchExport job submitted from this page, polled until it is done.
  // paramsKey ties it to the search it was made for.
  const [downloadJob, setDownloadJob] = useState(null);
  const downloadPollRef = useRef(null);
  const [error, setError] = useState(null);
  const [searched, setSearched] = useState(false);

  const cancelRef = useRef(null);
  // The query string of the last search getData ran, see the location effect
  const lastSearchRef = useRef(null);

  const cancelInFlight = (reason) => {
    if (cancelRef.current && typeof cancelRef.current === "function") {
      cancelRef.current(reason);
      cancelRef.current = null;
    }
  };

  const cancelSearch = () => {
    cancelInFlight("cancelled by user");
    setLoading(false);
  };

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (cancelRef.current && typeof cancelRef.current === "function") {
        cancelRef.current();
      }
    };
  }, []);

  const get = (url, options) => {
    let cancel;
    options = options || {};
    options.cancelToken = new axios.CancelToken(function executor(c) {
      cancel = c;
    });
    let p = axios.get(url, options);
    cancelRef.current = cancel;
    return p;
  };

  // Many COL releases share the title "Catalogue of Life", so the dataset
  // label must be disambiguated. The datasetKey facet already provides a label
  // like "Catalogue of Life (2025-05-17 XR)" for free (no lookup). For rows not
  // covered by the facet (e.g. cross-dataset search with no query term, where
  // faceting is skipped) we fall back to the batched/cached dataset loader and
  // build "Title (alias)" — the alias (e.g. "COL25.5 XR") is the most
  // recognizable disambiguator.
  const datasetLabel = (ds) =>
    ds ? `${ds.title}${ds.alias ? ` (${ds.alias})` : ""}` : undefined;

  const datasetLabelsFromFacets = async (responseData) => {
    const results = _.get(responseData, "result");
    if (!results || !results[0]) return;
    const facetMap = _.keyBy(
      _.get(responseData, "facets.datasetKey") || [],
      "value"
    );
    // Load every key the facet doesn't cover in a single parallel pass so
    // DataLoader can batch them; sequential awaits would defeat batching.
    const missing = _.uniq(
      results
        .map((d) => d?.usage?.datasetKey)
        .filter((k) => k != null && !facetMap[k])
    );
    const loaded = await Promise.all(missing.map((k) => datasetLoader.load(k)));
    const loadedMap = _.keyBy(loaded.filter(Boolean), "key");
    for (const d of results) {
      const dsKey = d?.usage?.datasetKey;
      d.datasetLabel = facetMap[dsKey]
        ? facetMap[dsKey].label
        : datasetLabel(loadedMap[dsKey]);
    }
  };

  // Loads the source datasets named in a facet (for its dropdown labels) and,
  // for the sectorDatasetKey facet, labels each row's Source Dataset column.
  // The batch loader returns the /dataset/simple DTO, which has a title but no
  // label. All keys go through one parallel pass so DataLoader can batch them.
  // Selected keys are loaded too, as they may fall outside the top facet values.
  const sectorDatasetLabelsFromFacets = async (
    responseData,
    key = "sectorDatasetKey",
    selected
  ) => {
    const results = _.get(responseData, "result") || [];
    const labelRows = key === "sectorDatasetKey";
    const keys = _.uniq(
      [
        ...(_.get(responseData, `facets.${key}`) || []).map((f) => f?.value),
        ...(labelRows ? results.map((d) => d?.[key]) : []),
        ...[].concat(selected ?? []),
      ]
        .filter((k) => k != null && k !== "")
        .map(Number)
        .filter((k) => !Number.isNaN(k))
    );
    if (keys.length === 0) return {};
    const loaded = await Promise.all(keys.map((k) => datasetLoader.load(k)));
    const keyMap = _.keyBy(loaded.filter(Boolean), "key");
    if (labelRows) {
      for (const d of results) {
        if (d?.[key] != null) {
          d.sourceDatasetLabel = keyMap[d[key]]?.title ?? String(d[key]);
        }
      }
    }
    return keyMap;
  };

  const preloadSelectedLabels = (selected, setMap) => {
    const keys = []
      .concat(selected ?? [])
      .map(Number)
      .filter((k) => !Number.isNaN(k));
    if (keys.length === 0) return;
    Promise.all(keys.map((k) => datasetLoader.load(k))).then((loaded) =>
      setMap((prev) => ({ ...prev, ..._.keyBy(loaded.filter(Boolean), "key") }))
    );
  };

  const getData = async (currentParams, currentPagination) => {
    const { pageSize: limit, current } = currentPagination;

    // Cancel any in-flight request before starting a new one. This replaces
    // the previous cancel-then-retry toggle, which re-fired the request on
    // unmount and made the page impossible to leave during a long search.
    cancelInFlight("cancelled by a newer search");
    const paramsForRequest = { ...currentParams };
    // A search over a whole release takes seconds; label the selected sources
    // right away instead of only once the facets have come back.
    preloadSelectedLabels(paramsForRequest.sectorDatasetKey, setSectorDatasetKeyMap);
    preloadSelectedLabels(paramsForRequest.secondarySource, setSecondarySourceMap);
    // facet is derived from the visible filters (computeFacets), not stored or
    // round-tripped through the URL — this keeps the URL clean and guarantees
    // we never request facets for hidden filters.
    delete paramsForRequest.facet;
    if (!paramsForRequest.q) {
      delete paramsForRequest.q;
    }
    const newParamsWithPaging = {
      ...paramsForRequest,
      limit,
      offset: (current - 1) * limit,
    };

    const search = searchStringOf(currentParams, currentPagination);
    lastSearchRef.current = search;
    if (window.location.search !== `?${search}`) {
      history.push({
        pathname: _.get({ location }, "location.pathname"),
        search: `?${search}`,
      });
    }
    // Without a term and a dataset, e.g. Search on an empty box, switching
    // what to search in, or removing the last dataset, the cross dataset
    // search goes back to its prompt instead of sending a pointless request.
    if (!datasetKey && !isCrossDatasetSearchable(paramsForRequest)) {
      setSearched(false);
      setLoading(false);
      setData([]);
      setError(null);
      setPagination((prev) => ({ ...prev, total: 0 }));
      return;
    }
    setSearched(true);
    setLoading(true);
    const url = datasetKey
      ? `${config.dataApi}dataset/${datasetKey}/nameusage/search`
      : `${config.dataApi}nameusage/search`;
    try {
      // Cross-dataset search with no query term must not facet at all — a
      // facet over the whole index without a term is the most expensive query
      // we can send. Single-dataset search keeps its facets either way.
      const facet =
        !datasetKey && !paramsForRequest.q
          ? []
          : computeFacets(advancedRef.current);
      const requestParams = datasetKey
        ? { ...newParamsWithPaging, facet, facetLimit: FACET_LIMIT }
        : { ...newParamsWithPaging, facet };
      const res = await get(`${url}?${qs.stringify(requestParams)}`);
      if (!datasetKey) {
        // only do this if it is a cross dataset search
        await datasetLabelsFromFacets(res.data);
      }

      const newSectorDatasetKeyMap = await sectorDatasetLabelsFromFacets(
        res.data,
        "sectorDatasetKey",
        paramsForRequest.sectorDatasetKey
      );

      const newSecondarySourceMap = await sectorDatasetLabelsFromFacets(
        res.data,
        "secondarySource",
        paramsForRequest.secondarySource
      );

      setSectorDatasetKeyMap(newSectorDatasetKeyMap || {});
      setSecondarySourceMap(newSecondarySourceMap || {});
      setLoading(false);
      setData(res.data);
      setError(null);
      setPagination((prev) => ({ ...prev, total: res.data.total }));
    } catch (err) {
      if (axios.isCancel(err)) {
        // Cancelled by a newer search, the Stop button, or unmount — just
        // stop. A newer search has already taken over the loading state.
        return;
      }
      setLoading(false);
      setError(err);
      setData([]);
    }
  };

  // Downloading the result of a search is a background job on the backend: it streams the whole
  // result set out of Elasticsearch, so it is not bounded by the deep paging limit the table hits.
  // The endpoint takes the very same request as the search, but it only reads filters from the
  // query string: q, content, type, sortBy etc. must go in the JSON body or they are silently
  // dropped (see downloadRequestOf). The job is then polled so the button shows its progress until the archive
  // is ready - without that the page looks idle and invites a second click.
  const stopDownloadPolling = () => {
    if (downloadPollRef.current) {
      clearInterval(downloadPollRef.current);
      downloadPollRef.current = null;
    }
  };

  const followDownload = (job, paramsKey) => {
    stopDownloadPolling();
    setDownloadJob({ ...job, paramsKey });
    if (isDone(job.status)) return;
    downloadPollRef.current = setInterval(async () => {
      try {
        const j = await getJob(job.key);
        setDownloadJob({ ...j, paramsKey });
        if (isDone(j.status)) stopDownloadPolling();
      } catch (err) {
        stopDownloadPolling();
      }
    }, config.pollingHeartBeat || 5000);
  };

  useEffect(() => stopDownloadPolling, []);

  const downloadNotice = (title) =>
    notification.info({
      title,
      description: (
        <>
          The download is being prepared in the background. The Download
          button shows its progress, you will get an email with the link when
          it is ready, and you can find it later under{" "}
          <DownloadsLink />
          .
        </>
      ),
      duration: 0,
      key: "search-download",
    });

  const downloadSearch = async () => {
    const { query, body } = downloadRequestOf(params);
    const paramsKey = downloadParamsKey(params);
    setDownloading(true);
    try {
      const res = await axios.post(
        `${config.dataApi}dataset/${datasetKey}/export/search?${qs.stringify(
          query
        )}`,
        body
      );
      const job = normalizeJob(res?.data);
      followDownload(
        { ...job, status: job?.status || JOB_STATUS.WAITING },
        paramsKey
      );
      downloadNotice("Download started");
    } catch (err) {
      // A duplicate request and the per user job cap both come back as plain errors that
      // mean nothing to a curator, so say what actually happened.
      const status = err?.response?.status;
      const msg = err?.response?.data?.message || "";
      if (status === 429) {
        notification.warning({
          title: "Too many downloads",
          description: (
            <>
              You already have the maximum number of search downloads running.
              Wait for one to finish and try again, see{" "}
              <DownloadsLink />
              .
            </>
          ),
        });
      } else if (status === 400 && msg.includes("identical job")) {
        // attach to the job that is already running for this search
        const live = await searchJobs({
          createdBy: user?.key,
          datasetKey,
          job: "SearchExport",
          status: LIVE_STATUS,
          limit: 1,
        }).catch(() => null);
        const job = live?.result?.[0];
        if (job) {
          followDownload(job, paramsKey);
        }
        downloadNotice("Download already being prepared");
      } else if (addError) {
        addError(err);
      }
    } finally {
      setDownloading(false);
    }
  };

  const cancelDownload = async () => {
    if (!downloadJob?.key) return;
    try {
      const j = await cancelJob(downloadJob.key);
      stopDownloadPolling();
      setDownloadJob(j ? { ...j, paramsKey: downloadJob.paramsKey } : null);
    } catch (err) {
      if (addError) addError(err);
    }
  };

  // The download of the search on screen, if one was submitted from this page.
  const currentDownload =
    downloadJob && downloadJob.paramsKey === downloadParamsKey(params)
      ? downloadJob
      : null;

  const renderDownloadButton = () => {
    const status = currentDownload?.status;
    if (status === JOB_STATUS.FINISHED) {
      return (
        <Button
          size="small"
          type="primary"
          icon={<DownloadOutlined />}
          href={jobResultUrl(currentDownload.key)}
        >
          Download ready
          {currentDownload.result?.size
            ? ` (${humanSize(currentDownload.result.size)})`
            : ""}
        </Button>
      );
    }
    if (status === JOB_STATUS.FAILED) {
      return (
        <>
          <Tooltip title={currentDownload.errorMessage}>
            <Tag color="error">Download failed</Tag>
          </Tooltip>
          <Button size="small" loading={downloading} onClick={downloadSearch}>
            Retry
          </Button>
        </>
      );
    }
    if (status && !isDone(status)) {
      return (
        <>
          <Button size="small" loading disabled>
            Preparing download…
          </Button>
          <Button size="small" type="link" onClick={cancelDownload}>
            Cancel
          </Button>
        </>
      );
    }
    return (
      <Tooltip
        title={
          user
            ? "Download all results of this search as a ColDP archive"
            : "Please login to create downloads"
        }
      >
        {/* span keeps the tooltip alive over a disabled button */}
        <span>
          <Button
            size="small"
            icon={<DownloadOutlined />}
            loading={downloading}
            disabled={!user}
            onClick={downloadSearch}
          >
            Download
          </Button>
        </span>
      </Tooltip>
    );
  };

  // Mount: parse URL params. Only fetch when the URL already carries a query
  // (a deep link or back/forward navigation). An empty URL no longer triggers
  // a search — the user must enter a term or apply a filter first. This avoids
  // the catastrophically expensive empty cross-dataset query that never
  // returns and locks the page.
  useEffect(() => {
    let initialParams = qs.parse(_.get({ location }, "location.search"));
    const isEmpty = _.isEmpty(initialParams);
    if (isEmpty) {
      // Seed sensible form defaults without running a search. Note: no default
      // sortBy — leave ordering to the backend unless the user explicitly sorts
      // via a column header.
      initialParams.content = "SCIENTIFIC_NAME";
    }
    // facet is derived per request (see getData), never persisted.
    delete initialParams.facet;
    if (!initialParams.limit) {
      initialParams.limit = PAGE_SIZE;
    }
    if (!initialParams.offset) {
      initialParams.offset = 0;
    }
    // Open Advanced when a deep link already filters on an advanced facet, so
    // the active filter is visible and its facet gets requested.
    const advancedActive = advancedParamKeys.some(
      (k) => !_.isNil(initialParams[k])
    );
    advancedRef.current = advancedActive;
    setAdvancedFilters(advancedActive);

    const initialPagination = {
      pageSize: initialParams.limit || PAGE_SIZE,
      current:
        Number(initialParams.offset || 0) / Number(initialParams.limit || PAGE_SIZE) + 1,
      showQuickJumper: true,
      pageSizeOptions: [50, 100, 500, 1000],
    };

    setParams(initialParams);
    setPagination(initialPagination);

    if (!isEmpty) {
      getData(initialParams, initialPagination);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Re-fetch when location.search changes (URL-driven navigation)
  useEffect(() => {
    const locationSearch = _.get({ location }, "location.search");
    if (!locationSearch) return;
    let newParams = qs.parse(locationSearch);
    if (_.isEmpty(newParams)) return;
    // facet is derived per request (see getData), never persisted.
    delete newParams.facet;
    if (!newParams.limit) {
      newParams.limit = PAGE_SIZE;
    }
    if (!newParams.offset) {
      newParams.offset = 0;
    }
    // Keep the Advanced panel in sync with deep links / back-forward nav.
    if (advancedParamKeys.some((k) => !_.isNil(newParams[k]))) {
      advancedRef.current = true;
      setAdvancedFilters(true);
    }
    const newPagination = {
      pageSize: newParams.limit || PAGE_SIZE,
      current:
        Number(newParams.offset || 0) / Number(newParams.limit || PAGE_SIZE) + 1,
      showQuickJumper: true,
      pageSizeOptions: [50, 100, 500, 1000],
    };
    // getData writes every search it runs to the URL, and on mount the first
    // search already ran. Searching again here sent each search twice or three
    // times: the browser cancelled the earlier copies, but the server still ran
    // them. Only a URL the page did not just search for, e.g. from back and
    // forward or a link, needs a new search.
    if (searchStringOf(newParams, newPagination) === lastSearchRef.current) {
      return;
    }
    setParams(newParams);
    setPagination(newPagination);
    getData(newParams, newPagination);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location?.search]);

  const handleTableChange = (newPagination, filters, sorter) => {
    let query = _.merge({ ...params }, {
      ...filters,
    });

    if (sorter && sorter.field) {
      if (sorter.field[sorter.field.length - 1] === "labelHtml") {
        query.sortBy = "name";
      } else if (sorter.field[sorter.field.length - 1] === "rank") {
        query.sortBy = "taxonomic";
      } else {
        query.sortBy = sorter.field[sorter.field.length - 1];
      }
    }
    if (sorter && sorter.order === "descend") {
      query.reverse = true;
    } else {
      query.reverse = false;
    }
    setParams(query);
    setPagination(newPagination);
    getData(query, newPagination);
  };

  const updateSearch = (newValues) => {
    let newParams = { ...params };
    _.forEach(newValues, (v, k) => {
      newParams[k] = v;
    });
    const filteredParams = Object.keys(newParams).reduce(
      (acc, cur) => (
        newParams[cur] !== null && (acc[cur] = newParams[cur]), acc
      ),
      {}
    );
    const newPagination = { ...pagination, current: 1 };
    setParams(filteredParams);
    setPagination(newPagination);
    getData(filteredParams, newPagination);
  };

  const resetSearch = () => {
    const newParams = {
      limit: 50,
      offset: 0,
    };
    const newPagination = { ...pagination, current: 1 };
    setParams(newParams);
    setPagination(newPagination);
    getData(newParams, newPagination);
  };

  const toggleAdvancedFilters = () => {
    const next = !advancedFilters;
    advancedRef.current = next;
    setAdvancedFilters(next);
    // Opening Advanced reveals filters whose facets we deliberately skipped;
    // re-run the current query to populate them. Closing needs no new request.
    // Cross-dataset search skips faceting entirely without a query term, so
    // there is nothing new to fetch in that case.
    if (next && searched && (datasetKey || params.q)) {
      getData(params, pagination);
    }
  };

  const getMerge = () => {
    const sectorModeParam = params.sectorMode;
    if (_.isArray(sectorModeParam) && sectorModeParam.length > 0) {
      return sectorModeParam.includes("merge");
    } else if (_.isArray(sectorModeParam) && sectorModeParam.length === 0) {
      return true;
    } else if (!!sectorModeParam) {
      return sectorModeParam === "merge";
    } else {
      return true;
    }
  };

  const { result, facets } = data || {};

  const facetRanks = _.get(facets, "rank")
    ? facets.rank.map((r) => ({
        value: r.value,
        label: `${_.startCase(r.value)} (${r.count.toLocaleString("en-GB")})`,
      }))
    : null;
  const facetIssues = _.get(facets, "issue")
    ? facets.issue.map((i) => ({
        value: i.value,
        label: `${_.startCase(i.value)} (${i.count.toLocaleString("en-GB")})`,
      }))
    : null;
  const facetSectorMode = _.get(facets, "sectorMode")
    ? facets.sectorMode.map((i) => ({
        value: i.value,
        label: `${_.startCase(i.value)} (${i.count.toLocaleString("en-GB")})`,
      }))
    : null;
  const facetSecondarySourceGroup = _.get(facets, "secondarySourceGroup")
    ? facets.secondarySourceGroup.map((s) => ({
        value: s.value,
        label: `${_.startCase(s.value)} (${s.count.toLocaleString("en-GB")})`,
      }))
    : null;
  // Built even before the facets arrive, so a selected source shows its title
  // rather than its bare key while the search is still running.
  const facetSectorDatasetKey = sourceDatasetOptions(
    _.get(facets, "sectorDatasetKey") || [],
    _.get(params, "sectorDatasetKey"),
    sectorDatasetKeyMap
  );
  const facetSecondarySource = sourceDatasetOptions(
    _.get(facets, "secondarySource") || [],
    _.get(params, "secondarySource"),
    secondarySourceMap
  );
  const facetTaxonomicStatus = _.get(facets, "status")
    ? facets.status.map((s) => ({
        value: s.value,
        label: `${_.startCase(s.value)} (${s.count.toLocaleString("en-GB")})`,
      }))
    : null;
  const facetNomStatus = _.get(facets, "nomStatus")
    ? facets["nomStatus"].map((s) => ({
        value: s.value,
        label: `${_.startCase(s.value)} (${s.count.toLocaleString("en-GB")})`,
      }))
    : null;
  const facetNomType = _.get(facets, "nameType")
    ? facets["nameType"].map((s) => ({
        value: s.value,
        label: `${_.startCase(s.value)} (${s.count.toLocaleString("en-GB")})`,
      }))
    : null;
  const facetNomCode = _.get(facets, "nomCode")
    ? facets["nomCode"].map((s) => ({
        value: s.value,
        label: `${_.startCase(s.value)} (${s.count.toLocaleString("en-GB")})`,
      }))
    : null;
  const facetNomField = _.get(facets, "field")
    ? facets.field.map((s) => ({
        value: s.value,
        label: `${_.startCase(s.value)} (${s.count.toLocaleString("en-GB")})`,
      }))
    : null;
  const facetAuthorship = _.get(facets, "authorship")
    ? facets["authorship"].map((s) => ({
        value: s.value,
        label: `${_.startCase(s.value)} (${s.count.toLocaleString("en-GB")})`,
      }))
    : [];
  const facetAuthorshipYear = _.get(facets, "authorshipYear")
    ? facets["authorshipYear"].map((s) => ({
        value: s.value,
        label: `${_.startCase(s.value)} (${s.count.toLocaleString("en-GB")})`,
      }))
    : [];
  const facetExtinct = _.get(facets, "extinct")
    ? facets["extinct"].map((s) => ({
        value: s.value,
        label: `${_.startCase(s.value)} (${s.count.toLocaleString("en-GB")})`,
      }))
    : [];
  const facetEnvironment = _.get(facets, "environment")
    ? facets["environment"].map((s) => ({
        value: s.value,
        label: `${_.startCase(s.value)} (${s.count.toLocaleString("en-GB")})`,
      }))
    : [];
  const facetOrigin = _.get(facets, "origin")
    ? facets["origin"].map((s) => ({
        value: s.value,
        label: `${_.startCase(s.value)} (${s.count.toLocaleString("en-GB")})`,
      }))
    : [];
  const facetDataset = _.get(facets, "datasetKey")
    ? facets["datasetKey"].map((s) => ({
        value: s.value,
        label: `${s.label || s.value} (${s.count.toLocaleString("en-GB")})`,
      }))
    : [];
  const facetTaxGroup = _.get(facets, "group")
    ? facets["group"].map((s) => ({
        value: s.value,
        label: `${
          s.value.startsWith("other")
            ? _.startCase("Other " + s.value.replace(/^(other)/, ""))
            : _.startCase(s.value)
        } (${s.count.toLocaleString("en-GB")})`,
      }))
    : [];
  const merge = getMerge();

  return (
    <div
      style={{
        background: "#fff",
        padding: 24,
        minHeight: 280,
        margin: "16px 0",
      }}
    >
      {!datasetKey && <ToolHeader id="nameusage-search" />}
      <Row>
        {error && (
          <Alert
            style={{ marginBottom: "10px" }}
            description={<ErrorMsg error={error} />}
            type="error"
          />
        )}
      </Row>
      <Row>
        <Col
          xs={24}
          sm={24}
          md={12}
          lg={12}
          style={{ display: "flex", flexFlow: "column" }}
        >
          <SearchBox
            defaultValue={_.get(params, "q") || null}
            onSearch={(value) => updateSearch({ q: value })}
            onResetSearch={(value) => updateSearch({ q: null })}
            style={{ marginBottom: "10px", width: "100%" }}
          />
          {datasetKey && (
            <div style={{ marginTop: "10px" }}>
              <NameAutocomplete
                datasetKey={datasetKey}
                defaultTaxonKey={_.get(params, "TAXON_ID") || null}
                minRank="GENUS"
                onSelectName={(value) => {
                  updateSearch({ TAXON_ID: value.key });
                }}
                onResetSearch={(value) => {
                  updateSearch({ TAXON_ID: null });
                }}
                placeHolder="Filter by higher taxon"
                autoFocus={false}
              />
            </div>
          )}
          {datasetKey &&
            (projectKey === datasetKey ||
              Number(datasetKey) === projectKey ||
              (dataset &&
                ["project", "release", "xrelease"].includes(
                  dataset.origin
                ))) && (
            <div style={{ marginTop: "10px" }}>
              <DatasetAutocomplete
                merge={merge}
                contributesTo={Number(datasetKey)}
                onSelectDataset={(value) => {
                  // DatasetAutocomplete echoes the resolved dataset back
                  // through onSelectDataset whenever it loads the label for an
                  // already-set defaultDatasetKey (on mount / prop change), not
                  // just on a genuine user pick. updateSearch resets paging to
                  // page 1, so without this guard any attempt to page through a
                  // sector-filtered search snapped straight back to offset 0.
                  // Only react to an actual change of the active sector dataset.
                  const current = _.get(params, "sectorDatasetKey");
                  if (String(value.key) !== String(current ?? "")) {
                    updateSearch({ sectorDatasetKey: value.key });
                  }
                }}
                defaultDatasetKey={_.get(params, "sectorDatasetKey") || null}
                onResetSearch={(value) => {
                  updateSearch({ sectorDatasetKey: null });
                }}
                placeHolder="Filter by source dataset"
                autoFocus={false}
              />
            </div>
          )}
          <div style={{ marginTop: "10px" }}>
            <Form layout="inline">
              <FormItem label="Search">
                <RadioGroup
                  onChange={(evt) => {
                    updateSearch({ content: evt.target.value });
                  }}
                  value={params.content || null}
                >
                  <Radio value="SCIENTIFIC_NAME">Scientific name</Radio>
                  <Radio value="AUTHORSHIP">Authorship</Radio>
                  <Radio value="VERNACULAR_NAME">Vernacular name</Radio>
                </RadioGroup>
              </FormItem>
              {datasetKey && (
                <FormItem label="Fuzzy">
                  <Switch
                    checked={(params.type || "").toUpperCase() === "FUZZY"}
                    onChange={(checked) =>
                      updateSearch({ type: checked ? "fuzzy" : null })
                    }
                  />
                </FormItem>
              )}
            </Form>
          </div>
        </Col>
        <Col xs={24} sm={24} md={12} lg={12}>
          {!datasetKey ? (
            // Cross-dataset ("global") search: a deliberately small filter set.
            // Most per-record filters are meaningless across datasets and too
            // costly to facet over the whole index. Only ranks & status show by
            // default; the rest sit behind Advanced and their facets are only
            // requested once it is opened. Filters except the dataset are
            // locked until a query term is entered, since faceting the whole
            // index without a term is prohibitive.
            <React.Fragment>
              <MultiValueFilter
                defaultValue={_.get(params, "rank")}
                onChange={(value) => updateSearch({ rank: value })}
                vocab={facetRanks || rank}
                label="Ranks"
                disabled={!params.q}
              />
              <MultiValueFilter
                defaultValue={_.get(params, "status")}
                onChange={(value) => updateSearch({ status: value })}
                vocab={facetTaxonomicStatus || taxonomicstatus}
                label="Status"
                disabled={!params.q}
              />
              {advancedFilters && (
                <React.Fragment>
                  {/* not locked without a term: without one no facets are
                      requested, so filtering by dataset stays cheap */}
                  <DatasetFilter
                    value={_.get(params, "datasetKey")}
                    onChange={(value) => updateSearch({ datasetKey: value })}
                    facetOptions={facetDataset}
                    loadDataset={loadDataset}
                  />
                  <MultiValueFilter
                    defaultValue={_.get(params, "nameType")}
                    onChange={(value) => updateSearch({ nameType: value })}
                    vocab={facetNomType || nametype}
                    label="Name type"
                    disabled={!params.q}
                  />
                  <MultiValueFilter
                    defaultValue={_.get(params, "extinct")}
                    onChange={(value) => updateSearch({ extinct: value })}
                    vocab={facetExtinct}
                    label="Extinct"
                    disabled={!params.q}
                  />
                  <MultiValueFilter
                    defaultValue={_.get(params, "group")}
                    onChange={(value) => updateSearch({ group: value })}
                    vocab={facetTaxGroup || []}
                    label="Taxonomic group"
                    disabled={!params.q}
                  />
                </React.Fragment>
              )}
              <div style={{ textAlign: "right", marginBottom: "8px" }}>
                <a
                  style={{ marginLeft: 8, fontSize: 12 }}
                  onClick={toggleAdvancedFilters}
                >
                  Advanced{" "}
                  {advancedFilters ? <UpOutlined /> : <DownOutlined />}
                </a>
              </div>
            </React.Fragment>
          ) : (
            <React.Fragment>
              <MultiValueFilter
                defaultValue={_.get(params, "issue")}
                onChange={(value) => updateSearch({ issue: value })}
                vocab={facetIssues || issue.map((i) => i.name)}
                label="Issues"
              />
              <MultiValueFilter
                defaultValue={_.get(params, "rank")}
                onChange={(value) => updateSearch({ rank: value })}
                vocab={facetRanks || rank}
                label="Ranks"
              />
              <MultiValueFilter
                defaultValue={_.get(params, "status")}
                onChange={(value) => updateSearch({ status: value })}
                vocab={facetTaxonomicStatus || taxonomicstatus}
                label="Status"
              />
              {dataset?.origin !== "external" && (
                <MultiValueFilter
                  defaultValue={_.get(params, "sectorMode")}
                  onChange={(value) => updateSearch({ sectorMode: value })}
                  vocab={facetSectorMode || ["attach", "union", "merge"]}
                  label="Sector Mode"
                />
              )}
              {dataset?.origin !== "external" && (
                <MultiValueFilter
                  defaultValue={_.get(params, "sectorDatasetKey")}
                  onChange={(value) =>
                    updateSearch({ sectorDatasetKey: value })
                  }
                  vocab={facetSectorDatasetKey || []}
                  label="Source dataset"
                />
              )}
              {dataset?.origin !== "external" && (
                <MultiValueFilter
                  defaultValue={_.get(params, "secondarySource")}
                  onChange={(value) =>
                    updateSearch({ secondarySource: value })
                  }
                  vocab={facetSecondarySource || []}
                  label="Secondary source"
                />
              )}

              {advancedFilters && (
                <React.Fragment>
                  {dataset?.origin !== "external" && (
                    <MultiValueFilter
                      defaultValue={_.get(params, "secondarySourceGroup")}
                      onChange={(value) =>
                        updateSearch({ secondarySourceGroup: value })
                      }
                      vocab={facetSecondarySourceGroup || infoGroup}
                      label="Secondary information"
                    />
                  )}

                  <MultiValueFilter
                    defaultValue={_.get(params, "nomStatus")}
                    onChange={(value) => updateSearch({ nomStatus: value })}
                    vocab={facetNomStatus || nomstatus.map((n) => n.name)}
                    label="Nomenclatural status"
                  />
                  <MultiValueFilter
                    defaultValue={_.get(params, "nameType")}
                    onChange={(value) => updateSearch({ nameType: value })}
                    vocab={facetNomType || nametype}
                    label="Name type"
                  />
                  <MultiValueFilter
                    defaultValue={_.get(params, "nomCode")}
                    onChange={(value) => updateSearch({ nomCode: value })}
                    vocab={facetNomCode || nomCode}
                    label="Nomenclatural code"
                  />
                  <MultiValueFilter
                    defaultValue={_.get(params, "field")}
                    onChange={(value) => updateSearch({ field: value })}
                    vocab={facetNomField || namefield}
                    label="Name field"
                  />
                  <MultiValueFilter
                    defaultValue={_.get(params, "authorship")}
                    onChange={(value) => updateSearch({ authorship: value })}
                    vocab={facetAuthorship}
                    label="Authorship"
                  />
                  <MultiValueFilter
                    defaultValue={_.get(params, "authorshipYear")}
                    onChange={(value) =>
                      updateSearch({ authorshipYear: value })
                    }
                    vocab={facetAuthorshipYear}
                    label="Authorship Year"
                  />
                  <MultiValueFilter
                    defaultValue={_.get(params, "environment")}
                    onChange={(value) =>
                      updateSearch({ environment: value })
                    }
                    vocab={facetEnvironment}
                    label="Environment"
                  />
                  <MultiValueFilter
                    defaultValue={_.get(params, "extinct")}
                    onChange={(value) => updateSearch({ extinct: value })}
                    vocab={facetExtinct}
                    label="Extinct"
                  />
                  <MultiValueFilter
                    defaultValue={_.get(params, "group")}
                    onChange={(value) => updateSearch({ group: value })}
                    vocab={facetTaxGroup || []}
                    label="Taxonomic group"
                  />
                  <MultiValueFilter
                    defaultValue={_.get(params, "origin")}
                    onChange={(value) => updateSearch({ origin: value })}
                    vocab={facetOrigin}
                    label="Origin"
                  />
                </React.Fragment>
              )}
              <div style={{ textAlign: "right", marginBottom: "8px" }}>
                <a
                  style={{ marginLeft: 8, fontSize: 12 }}
                  onClick={toggleAdvancedFilters}
                >
                  Advanced{" "}
                  {advancedFilters ? <UpOutlined /> : <DownOutlined />}
                </a>
              </div>
            </React.Fragment>
          )}
          <div style={{ textAlign: "right", marginBottom: "8px" }}>
            {loading && (
              <Button
                size="small"
                danger
                onClick={cancelSearch}
                style={{ marginRight: 8 }}
              >
                Stop
              </Button>
            )}
            {/* The download endpoint is dataset scoped, so it has no equivalent in the
                cross dataset search where datasetKey is undefined. */}
            {datasetKey && searched && pagination?.total > 0 && (
              <span style={{ marginRight: 8 }}>{renderDownloadButton()}</span>
            )}
            {pagination &&
              !isNaN(pagination.total) &&
              `${(
                (pagination.current - 1) * pagination.pageSize +
                1
              ).toLocaleString("en-GB")} - ${(
                pagination.current * pagination.pageSize
              ).toLocaleString("en-GB")} of ${pagination.total.toLocaleString(
                "en-GB"
              )}`}
          </div>
        </Col>
      </Row>
      {extraFilters(params).length > 0 && (
        <div style={{ marginBottom: "8px" }}>
          {extraFilters(params).map(([key, values]) => (
            <Tag
              key={key}
              closable
              onClose={(e) => {
                e.preventDefault();
                updateSearch({ [key]: null });
              }}
            >
              {key}: {values.join(", ")}
            </Tag>
          ))}
        </div>
      )}
      {!error && !searched && (
        <Empty
          style={{ marginTop: 48 }}
          description={
            datasetKey
              ? "Enter a search term to begin"
              : "Enter a search term, or pick a dataset under Advanced, to begin"
          }
        />
      )}
      {!datasetKey &&
        searched &&
        params.q &&
        (params.content || "SCIENTIFIC_NAME") === "SCIENTIFIC_NAME" && (
          <NamesIndexMatches q={params.q} />
        )}
      {!error && searched && (
        <Table
          size="small"
          columns={columns}
          scroll={{ x: `${columns.length * 120}px` }}
          dataSource={result}
          loading={loading}
          pagination={pagination}
          onChange={handleTableChange}
          rowKey={(record) =>
            record.usage.id
              ? `${record?.usage?.datasetKey}_${record?.usage?.id}`
              : `${record?.usage?.name?.datasetKey}_${record?.usage?.name?.id}`
          }
          expandable={{
            expandedRowRender: (record) => (
              <RowDetail
                {...record}
                projectKey={projectKey || dataset?.sourceKey}
                baseUri={getBaseUri(
                  projectKey === datasetKey ? projectKey : null,
                  _.get(record, "usage.datasetKey")
                )}
              />
            ),
            rowExpandable: (record) => !record.usage.bareName,
            columnWidth: 32,
          }}
        />
      )}
    </div>
  );
};

const mapContextToProps = ({
  rank,
  taxonomicstatus,
  infoGroup,
  taxGroup,
  issue,
  nomstatus,
  nametype,
  namefield,
  projectKey,
  dataset,
  nomCode,
  user,
  addError,
}) => ({
  rank,
  taxonomicstatus,
  infoGroup,
  taxGroup,
  issue,
  nomstatus,
  nametype,
  namefield,
  projectKey,
  dataset,
  nomCode,
  user,
  addError,
});

export default withContext(mapContextToProps)(NameSearchPage);

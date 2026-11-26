import React, { useEffect, useMemo, useState } from "react";
import Layout from "../../components/LayoutNew";
import PageContent from "../../components/PageContent";
import withRouter from "../../withRouter";
import { Tabs, Table, Segmented, Tooltip } from "antd";
import withContext from "../../components/hoc/withContext";
import Entry from "./Entry";
import RelatedNames from "./RelatedNames";
import UsageExtension from "./UsageExtension";
import NidxDistributionMap from "./NidxDistributionMap";
import axios from "axios";
import config from "../../config";
import history from "../../history";
import { loadUsages } from "./nidxData";
import { selectRecords, LATEST_ONLY_NOTE } from "./releaseFilter";
import { datasetSortValue, sorterOf } from "./sortRows";
import _ from "lodash";

// ?releases=all shows the records of all datasets; by default projects only
// show with their latest release and extended release.
const RELEASES_PARAM = "releases";

// Group tab: the authorship-qualified scientific names bucketed under this
// canonical names index entry, with how many name usages carry each exact
// label. Most frequent first.
const groupColumns = [
  {
    title: "Name",
    dataIndex: "label",
    key: "label",
  },
  {
    title: "Count",
    dataIndex: "count",
    key: "count",
    width: 120,
    align: "right",
    render: (count) => Number(count || 0).toLocaleString(),
  },
];

// Areas sort by name, else by their id.
const areaSortValue = (r) => r?.area?.name || r?.area?.globalId || r?.area?.id;

const NameIndexKey = ({ match, location, addError }) => {
  const [record, setRecord] = useState(null);
  const [usages, setUsages] = useState(null);
  const [activeKey, setActiveKey] = useState("1");
  const sections = {
    "2": "group",
    "3": "related",
    "4": "properties",
    "5": "vernacular",
    "6": "distribution",
    "7": "media",
  };
  const sectionToKey = _.invert(sections);

  useEffect(() => {
    const init = async () => {
      setRecord(null);
      const {
        params: { key, section },
      } = match;
      setActiveKey(sectionToKey[section] || "1");
      try {
        const res = await axios(`${config.dataApi}nidx/${key}`);
        if (res?.data) {
          setRecord(res?.data);
        }
      } catch (err) {
        addError(err);
      }
      setUsages(null);
      try {
        // The same cached load the Related tab renders from, so the count
        // matches the rows shown.
        setUsages(await loadUsages(key));
      } catch (err) {
        if (err?.response?.status > 499) {
          addError(err);
        }
      }
    };
    init();
  }, [match?.params?.key]);

  const latestOnly =
    new URLSearchParams(location?.search).get(RELEASES_PARAM) !== "all";

  const relatedCount = useMemo(
    () =>
      usages
        ? selectRecords(usages.records, usages.datasets, latestOnly).records
            .length
        : 0,
    [usages, latestOnly]
  );

  const onTabChange = (activeKey) => {
    setActiveKey(activeKey);
    const {
      params: { key },
    } = match;
    history.replace({
      pathname: sections[activeKey]
        ? `/namesindex/${key}/${sections[activeKey]}`
        : `/namesindex/${key}`,
      search: location?.search,
    });
  };

  const onReleasesChange = (value) => {
    const params = new URLSearchParams(location?.search);
    if (value === "all") params.set(RELEASES_PARAM, "all");
    else params.delete(RELEASES_PARAM);
    const search = params.toString();
    history.replace({
      pathname: location.pathname,
      search: search ? `?${search}` : "",
    });
  };

  // Copy before sorting so the source record's labels array is left untouched.
  const labels = [...(record?.labels || [])].sort(
    (a, b) => (b.count || 0) - (a.count || 0)
  );

  return (
    <Layout
      title={record ? record.scientificName : ""}
      openKeys={["tools"]}
      selectedKeys={["nameIndexKey"]}
      taxonOrNameKey={record?.nidx}
    >
      <PageContent>
        <Tabs
          activeKey={activeKey}
          onChange={onTabChange}
          defaultActiveKey="1"
          tabBarExtraContent={{
            right: (
              <Tooltip
                title={`Latest releases leaves out ${LATEST_ONLY_NOTE}.`}
                placement="topRight"
              >
                <Segmented
                  size="small"
                  value={latestOnly ? "latest" : "all"}
                  onChange={onReleasesChange}
                  options={[
                    { label: "Latest releases", value: "latest" },
                    { label: "All datasets", value: "all" },
                  ]}
                />
              </Tooltip>
            ),
          }}
          items={[
            {
              key: "1",
              label: "Entry",
              children: record && <Entry record={record} />,
            },
            ...(labels.length
              ? [
                  {
                    key: "2",
                    label: `Group (${labels.length})`,
                    children: (
                      <Table
                        size="small"
                        columns={groupColumns}
                        dataSource={labels}
                        rowKey="label"
                        pagination={false}
                      />
                    ),
                  },
                ]
              : []),
            {
              key: "3",
              label: (
                <span>Related ({relatedCount.toLocaleString()})</span>
              ),
              children: record && (
                <RelatedNames nidxKey={record.nidx} latestOnly={latestOnly} />
              ),
            },
            {
              key: "4",
              label: "Properties",
              children: record && (
                <UsageExtension
                  nidxKey={record.nidx}
                  endpoint="property"
                  latestOnly={latestOnly}
                  description="Taxon properties — key/value facts such as life habit or motility — recorded for usages of this name across all ChecklistBank datasets."
                  sortBy={[
                    (r) => r.property,
                    (r) => r.value,
                    datasetSortValue,
                  ]}
                  columns={[
                    {
                      title: "Property",
                      dataIndex: "property",
                      key: "property",
                      width: 220,
                      sorter: sorterOf((r) => r.property),
                    },
                    {
                      title: "Value",
                      dataIndex: "value",
                      key: "value",
                      sorter: sorterOf((r) => r.value),
                    },
                    { title: "Page", dataIndex: "page", key: "page", width: 120 },
                  ]}
                />
              ),
            },
            {
              key: "5",
              label: "Vernacular",
              children: record && (
                <UsageExtension
                  nidxKey={record.nidx}
                  endpoint="vernacular"
                  latestOnly={latestOnly}
                  description="Common (vernacular) names recorded for usages of this name across all ChecklistBank datasets."
                  sortBy={[datasetSortValue, (r) => r.name]}
                  columns={[
                    {
                      title: "Name",
                      dataIndex: "name",
                      key: "name",
                      sorter: sorterOf((r) => r.name),
                    },
                    {
                      title: "Language",
                      dataIndex: "language",
                      key: "language",
                      width: 100,
                      sorter: sorterOf((r) => r.language),
                    },
                    { title: "Transliteration", dataIndex: "latin", key: "latin" },
                    {
                      title: "Area",
                      key: "area",
                      width: 140,
                      render: (text, r) => r.area || r.country || "",
                    },
                  ]}
                />
              ),
            },
            {
              key: "6",
              label: "Distribution",
              children: record && (
                <>
                  <NidxDistributionMap
                    nidx={record.nidx}
                    latestOnly={latestOnly}
                  />
                  <UsageExtension
                    nidxKey={record.nidx}
                    endpoint="distribution"
                    latestOnly={latestOnly}
                    description="Geographic distributions recorded for usages of this name across all ChecklistBank datasets."
                    sortBy={[
                      areaSortValue,
                      (r) => r.establishmentMeans,
                      datasetSortValue,
                    ]}
                    columns={[
                      {
                        title: "Area",
                        key: "area",
                        sorter: sorterOf(areaSortValue),
                        render: (text, r) => r?.area?.name,
                      },
                      {
                        title: "Gazetteer",
                        key: "gazetteer",
                        width: 120,
                        render: (text, r) => r?.area?.gazetteer,
                      },
                      {
                        title: "Establishment Means",
                        dataIndex: "establishmentMeans",
                        key: "establishmentMeans",
                        width: 160,
                        sorter: sorterOf((r) => r.establishmentMeans),
                      },
                      {
                        title: "Status",
                        dataIndex: "threatStatus",
                        key: "threatStatus",
                        width: 140,
                      },
                    ]}
                  />
                </>
              ),
            },
            {
              key: "7",
              label: "Media",
              children: record && (
                <UsageExtension
                  nidxKey={record.nidx}
                  endpoint="media"
                  latestOnly={latestOnly}
                  gallery
                  description="Images and other media linked to usages of this name across all ChecklistBank datasets."
                />
              ),
            },
          ]}
        />
      </PageContent>
    </Layout>
  );
};

const mapContextToProps = ({ addError }) => ({ addError });
export default withContext(mapContextToProps)(withRouter(NameIndexKey));

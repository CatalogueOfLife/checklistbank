import React, { useEffect, useMemo, useRef, useState } from "react";
import { NavLink } from "react-router-dom";
import { Checkbox, Popover, Spin, Typography } from "antd";
import history from "../../history";
import withContext from "../../components/hoc/withContext";
import { BASEMAP_STYLE, maplibregl } from "../Taxon/DistributionsMap/mapSetup";
import {
  computeWrappedBounds,
  flattenFeatures,
} from "../Taxon/DistributionsMap/geo";
import { isWebglSupported } from "../Taxon/DistributionsMap/webgl";
import {
  ESTABLISHMENT_MEANS,
  MISSING_COLOR,
} from "../Taxon/DistributionsMap/establishmentMeans";
import {
  aggregateAreas,
  areaColor,
  isText,
  MIXED_COLOR,
  sourcesOf,
} from "./distributionAggregation";
import {
  gbifTileUrl,
  loadColEnvironments,
  loadExtension,
  loadGbif,
} from "./nidxData";
import {
  defaultVariant,
  fetchShape,
  hasEezVariant,
} from "../Taxon/DistributionsMap/areaShapes";
import AreaVariantSwitch from "../Taxon/DistributionsMap/AreaVariantSwitch";
import { selectRecords } from "./releaseFilter";

// A map of all distributions recorded for usages of a names index entry, one
// shape per area, coloured by the establishment means the datasets agree on.
// Clicking an area lists the datasets reporting it.

const SOURCE = "nidx-distributions";
const FILL = "nidx-distributions-fill";
const LINE = "nidx-distributions-line";
const GBIF = "nidx-gbif";
const GBIF_VISIBLE = "nidx-gbif-visible";

const readGbifVisible = () => {
  try {
    return localStorage.getItem(GBIF_VISIBLE) !== "false";
  } catch (e) {
    return true;
  }
};
const writeGbifVisible = (v) => {
  try {
    localStorage.setItem(GBIF_VISIBLE, String(v));
  } catch (e) {
    // private window or blocked storage
  }
};

const LEGEND = [
  ...ESTABLISHMENT_MEANS,
  { key: "none", label: "No establishment means", color: MISSING_COLOR },
  { key: "mixed", label: "Datasets disagree", color: MIXED_COLOR },
];

const areaUrl = (a) =>
  `/vocabulary/area/${a.gazetteer}:${encodeURIComponent(a.id)}`;

// Runs fn over items with at most n requests in flight; failures give null.
const pool = async (items, n, fn) => {
  const out = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      try {
        out[i] = await fn(items[i]);
      } catch (e) {
        out[i] = null;
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, worker));
  return out;
};

const esc = (s) =>
  String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

const datasetName = (d, key) => d?.alias || d?.title || `Dataset ${key}`;

const usageUrl = (s) =>
  s.taxonID != null
    ? `/dataset/${s.datasetKey}/nameusage/${encodeURIComponent(s.taxonID)}`
    : `/dataset/${s.datasetKey}`;

// Links carry data-route so the popup's click handler can route them in app.
const popupHtml = (area) => {
  const rows = sourcesOf(area)
    .map(
      (s) =>
        `<li><a href="${esc(usageUrl(s))}" data-route title="${esc(
          s.dataset?.title
        )}">${esc(datasetName(s.dataset, s.datasetKey))}</a>${
          s.details.length
            ? ` <span style="color:#888">${esc(s.details.join(", "))}</span>`
            : ""
        }</li>`
    )
    .join("");
  return `<div style="font-weight:600"><a href="${esc(areaUrl(area))}" data-route>${esc(
    area.name || area.globalId
  )}</a></div><div style="color:#888;margin-bottom:4px">${esc(
    area.globalId
  )}</div><ul style="margin:0;padding-left:16px;max-height:220px;overflow-y:auto">${rows}</ul>`;
};

const routeLinks = (e) => {
  const a = e.target.closest?.("a[data-route]");
  if (
    !a ||
    e.button !== 0 ||
    e.metaKey ||
    e.ctrlKey ||
    e.shiftKey ||
    e.altKey
  ) {
    return;
  }
  e.preventDefault();
  history.push(a.getAttribute("href"));
};

const NidxDistributionMap = ({ nidx, latestOnly, addError }) => {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const areasRef = useRef(new Map());
  const [styleReady, setStyleReady] = useState(false);
  const [webglFailed, setWebglFailed] = useState(false);
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState(null);
  // The shapes of data.areas in one variant.
  const [shapes, setShapes] = useState(null);
  const [shapesLoading, setShapesLoading] = useState(false);
  const [variantChoice, setVariantChoice] = useState(null);
  // The areas the view was last fitted to: switching the variant redraws the
  // shapes without moving the view.
  const fittedRef = useRef(null);
  const [gbif, setGbif] = useState(null);
  const [gbifVisible, setGbifVisible] = useState(readGbifVisible);

  // The GBIF occurrences of the entry's COL taxon.
  useEffect(() => {
    let cancelled = false;
    setGbif(null);
    loadGbif(nidx)
      .then((g) => !cancelled && setGbif(g))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [nidx]);

  useEffect(() => setVariantChoice(null), [nidx]);

  // Records and dataset metadata of a names index entry, with the environments
  // of its COL taxon, which pick the shapes the map opens on.
  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      setLoading(true);
      setData(null);
      try {
        const [{ records, datasets, truncated }, environments] =
          await Promise.all([
            loadExtension(nidx, "distribution"),
            loadColEnvironments(nidx).catch(() => null),
          ]);
        const { records: shown } = selectRecords(records, datasets, latestOnly);
        const areas = aggregateAreas(shown);
        if (cancelled) return;
        setData({
          areas,
          environments,
          datasetCount: new Set(
            shown.filter((r) => !isText(r)).map((r) => r.datasetKey)
          ).size,
          textCount: shown.filter(isText).length,
          truncated,
          total: records.length,
        });
      } catch (err) {
        if (!cancelled) addError(err);
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    load();
    return () => {
      cancelled = true;
    };
  }, [nidx, latestOnly]);

  const variant = variantChoice ?? defaultVariant(data?.environments);
  const hasEez = (data?.areas || []).some(hasEezVariant);

  // The shapes of the areas, again on switching the variant.
  useEffect(() => {
    if (!data) {
      setShapes(null);
      setShapesLoading(false);
      return;
    }
    let cancelled = false;
    setShapesLoading(true);
    pool(data.areas, 6, (a) => fetchShape(a, variant)).then((loaded) => {
      if (cancelled) return;
      setShapes({
        areas: data.areas,
        byId: new Map(data.areas.map((a, i) => [a.globalId, loaded[i]])),
      });
      setShapesLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [data, variant]);

  // Only shapes of the areas shown count.
  const shapeOf = (a) =>
    shapes?.areas === data?.areas ? shapes.byId.get(a.globalId) : undefined;

  // Mount the map once.
  useEffect(() => {
    if (!containerRef.current || mapRef.current || !isWebglSupported()) return;
    let map;
    try {
      map = new maplibregl.Map({
        container: containerRef.current,
        style: BASEMAP_STYLE,
        center: [0, 20],
        zoom: 1,
        attributionControl: false,
      });
    } catch (e) {
      console.warn("Distribution map disabled:", e);
      setWebglFailed(true);
      return;
    }
    map.addControl(
      new maplibregl.AttributionControl({ compact: true }),
      "bottom-right"
    );
    map.addControl(
      new maplibregl.NavigationControl({ showCompass: false }),
      "top-left"
    );
    map.on("load", () => {
      map.addSource(SOURCE, {
        type: "geojson",
        data: { type: "FeatureCollection", features: [] },
      });
      map.addLayer({
        id: FILL,
        type: "fill",
        source: SOURCE,
        paint: { "fill-color": ["get", "_color"], "fill-opacity": 0.45 },
      });
      map.addLayer({
        id: LINE,
        type: "line",
        source: SOURCE,
        paint: { "line-color": ["get", "_color"], "line-width": 1 },
      });
      map.on("click", FILL, (e) => {
        // Areas overlap, e.g. a country and its sea: list all of them.
        const seen = new Set();
        const html = e.features
          .map((f) => f.properties._gid)
          .filter((g) => !seen.has(g) && seen.add(g))
          .map((g) => areasRef.current.get(g))
          .filter(Boolean)
          .map(popupHtml)
          .join('<hr style="border:0;border-top:1px solid #ddd">');
        const popup = new maplibregl.Popup({ maxWidth: "340px" })
          .setLngLat(e.lngLat)
          .setHTML(
            `<div style="max-height:300px;overflow-y:auto">${html}</div>`
          )
          .addTo(map);
        popup.getElement().addEventListener("click", routeLinks);
      });
      map.on("mouseenter", FILL, () => {
        map.getCanvas().style.cursor = "pointer";
      });
      map.on("mouseleave", FILL, () => {
        map.getCanvas().style.cursor = "";
      });
      const attrib = map
        .getContainer()
        .querySelector(".maplibregl-ctrl-attrib");
      if (attrib) attrib.classList.remove("maplibregl-compact-show");
      setStyleReady(true);
    });
    mapRef.current = map;
    const resizeObserver =
      typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(() => map.resize())
        : null;
    if (resizeObserver) resizeObserver.observe(containerRef.current);
    return () => {
      if (resizeObserver) resizeObserver.disconnect();
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // Draw the areas.
  useEffect(() => {
    const map = mapRef.current;
    if (!styleReady || !map) return;
    const features = [];
    areasRef.current = new Map();
    (data?.areas || []).forEach((a) => {
      const shape = shapeOf(a);
      if (!shape) return;
      areasRef.current.set(a.globalId, a);
      const color = areaColor(a);
      flattenFeatures(shape).forEach((f) => {
        if (!f?.geometry) return;
        features.push({
          type: "Feature",
          geometry: f.geometry,
          properties: { _gid: a.globalId, _color: color },
        });
      });
    });
    map.getSource(SOURCE)?.setData({ type: "FeatureCollection", features });
    if (!features.length || fittedRef.current === data.areas) return;
    fittedRef.current = data.areas;
    const bounds = computeWrappedBounds(features);
    const camera =
      bounds && map.cameraForBounds(bounds, { padding: 30, maxZoom: 6 });
    if (camera) {
      // A range from the Arctic to Patagonia fits the wide, low map only far
      // out, repeating the world side by side. Zoom in until one world fills
      // the width instead, cutting off the poles.
      const fillWidth = Math.log2(map.getContainer().clientWidth / 512);
      map.jumpTo({ ...camera, zoom: Math.max(camera.zoom, fillWidth) });
    }
  }, [styleReady, data, shapes]);

  // GBIF occurrences as density hexagons above the areas.
  useEffect(() => {
    const map = mapRef.current;
    if (!styleReady || !map) return;
    if (map.getLayer(GBIF)) map.removeLayer(GBIF);
    if (map.getSource(GBIF)) map.removeSource(GBIF);
    if (!gbif?.count) return;
    map.addSource(GBIF, {
      type: "raster",
      tileSize: 256,
      tiles: [gbifTileUrl(gbif.col.id)],
      attribution: `<a href="${esc(gbif.searchUrl)}" target="_blank" rel="noopener">GBIF</a> occurrence data`,
    });
    map.addLayer({
      id: GBIF,
      type: "raster",
      source: GBIF,
      paint: { "raster-opacity": 0.9 },
      layout: { visibility: gbifVisible ? "visible" : "none" },
    });
  }, [styleReady, gbif]);

  useEffect(() => {
    const map = mapRef.current;
    if (map?.getLayer(GBIF)) {
      map.setLayoutProperty(
        GBIF,
        "visibility",
        gbifVisible ? "visible" : "none"
      );
    }
  }, [gbifVisible]);

  const usedColors = useMemo(
    () => new Set((data?.areas || []).filter(shapeOf).map(areaColor)),
    [data, shapes]
  );
  const shapesReady = !!data && shapes?.areas === data.areas;
  const unmapped = shapesReady ? data.areas.filter((a) => !shapeOf(a)) : [];
  const mappedCount = (data?.areas.length || 0) - unmapped.length;

  if (webglFailed || !isWebglSupported()) {
    return (
      <Typography.Paragraph type="secondary">
        The distribution map can&apos;t be shown because WebGL is not available
        in your browser.
      </Typography.Paragraph>
    );
  }

  const list = (items) => (
    <ul
      style={{ margin: 0, paddingLeft: 16, maxHeight: 300, overflowY: "auto" }}
    >
      {items}
    </ul>
  );

  // Nothing to map: the table below says it all. The map stays mounted, hidden.
  const empty = !loading && shapesReady && mappedCount === 0 && !gbif?.count;

  return (
    <div style={{ marginBottom: 16, display: empty ? "none" : undefined }}>
      <Spin
        spinning={loading || shapesLoading}
        description="Loading distributions…"
      >
        <div style={{ position: "relative" }}>
          <div
            ref={containerRef}
            style={{ height: 420, width: "100%", background: "#f5f5f5" }}
          />
          {(gbif || hasEez) && (
            <div
              style={{
                position: "absolute",
                top: 8,
                right: 8,
                zIndex: 1,
                background: "#fff",
                borderRadius: 4,
                boxShadow: "0 1px 4px rgba(0,0,0,0.2)",
                padding: "4px 8px",
                fontSize: 12,
                display: "flex",
                flexDirection: "column",
                alignItems: "flex-start",
                gap: 4,
              }}
            >
              {hasEez && (
                <AreaVariantSwitch
                  value={variant}
                  onChange={setVariantChoice}
                />
              )}
              {gbif && (
                <div>
                  <Checkbox
                    checked={gbifVisible && gbif.count > 0}
                    disabled={!gbif.count}
                    onChange={(e) => {
                      setGbifVisible(e.target.checked);
                      writeGbifVisible(e.target.checked);
                    }}
                    style={{ fontSize: 12 }}
                  >
                    GBIF occurrences
                  </Checkbox>
                  {gbif.count > 0 ? (
                    <a href={gbif.searchUrl} target="_blank" rel="noreferrer">
                      {gbif.count.toLocaleString()}
                    </a>
                  ) : (
                    <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                      none for COL {gbif.col.id}
                    </Typography.Text>
                  )}
                </div>
              )}
            </div>
          )}
          {usedColors.size > 0 && (
            <div
              style={{
                position: "absolute",
                bottom: 8,
                left: 8,
                zIndex: 1,
                background: "#fff",
                borderRadius: 4,
                boxShadow: "0 1px 4px rgba(0,0,0,0.2)",
                padding: "6px 8px",
                fontSize: 12,
                lineHeight: 1.5,
              }}
            >
              {LEGEND.filter((m) => usedColors.has(m.color)).map((m) => (
                <div
                  key={m.key}
                  style={{ display: "flex", alignItems: "center", gap: 6 }}
                >
                  <span
                    style={{
                      display: "inline-block",
                      width: 12,
                      height: 12,
                      background: m.color,
                      border: "1px solid rgba(0,0,0,0.15)",
                      borderRadius: 2,
                    }}
                  />
                  <span>{m.label}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </Spin>
      {shapesReady && (
        <Typography.Text type="secondary" style={{ fontSize: 12 }}>
          {mappedCount.toLocaleString()} areas from{" "}
          {data.datasetCount.toLocaleString()} datasets
          {data.truncated &&
            `, from the first ${data.total.toLocaleString()} records only`}
          .{" "}
          {unmapped.length > 0 && (
            <>
              <Popover
                title="Areas without a shape"
                content={list(
                  unmapped.map((a) => (
                    <li key={a.globalId}>
                      <NavLink to={areaUrl(a)}>{a.name || a.globalId}</NavLink>{" "}
                      <Typography.Text type="secondary">
                        {a.globalId}
                      </Typography.Text>
                    </li>
                  ))
                )}
              >
                <a>{unmapped.length.toLocaleString()} without a shape</a>
              </Popover>
              {". "}
            </>
          )}
          {data.textCount > 0 &&
            `${data.textCount.toLocaleString()} free text distributions not mapped. `}
        </Typography.Text>
      )}
    </div>
  );
};

const mapContextToProps = ({ addError }) => ({ addError });
export default withContext(mapContextToProps)(NidxDistributionMap);

# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

ChecklistBank UI is a React-based web application for the Catalogue of Life. It provides tools for exploring, importing, and managing taxonomic and nomenclatural data from multiple sources. The application allows authorized users to assemble taxonomic checklists with editorial decisions, duplicate detection, and quality checks.

## Development Commands

### Setup
```bash
npm install                    # Install dependencies
node writeEnums.cjs            # Fetch enumerations from API and write to src/enumeration/
```

### Development
```bash
npm start                      # Start dev server at http://localhost:3000 connecting to the prod ChecklistBank API
npm test                       # Run tests in watch mode
npm run build                  # Production build (runs gitTag.cjs, writeEnums.cjs, build, and compression)
```

### Pre-build Scripts
- `gitTag.cjs` - Writes current git commit SHA to `public/gitVersion.json`
- `writeEnums.cjs` - Fetches enumeration data from the API (rank, taxonomicstatus, issue, nomstatus, etc.) and writes JSON files to `src/enumeration/`

## Architecture

### Environment Configuration

The app uses a multi-environment setup controlled by domain-based detection:
- **Environment files**: `src/env.json` contains configurations for `dev`, `prod`, `test`, `docker`, and `local` environments
- **Selection**: `src/config.js` detects the environment based on `window.location.hostname` (guarded by `src/config.test.js`)
  - `www.checklistbank.org` → prod
  - hostname ending in `localhost` → prod (so the local UI talks to the live API by default)
  - hostname ending in `test.checklistbank.org` → test
  - anything else (including `127.0.0.1`) → dev
- **Environment banner**: non-prod deployments get a grey watermark in the header naming the environment, from the `ENV_BANNER` map in `src/components/LayoutNew/index.jsx` (`public/images/test-env.svg`, `dev-env.svg`). Prod gets none.
- **Environment properties**: Each environment defines `url`, `dataApi`, `gbifApi`, `downloadApi`, and other service endpoints

**Important**: When modifying backend API endpoints or adding new environments, update `src/env.json`. The `loadEnumsFromAPI` flag controls whether enumerations are fetched from API or local JSON files.

### Application State Management

The app uses React Context extensively instead of Redux:

1. **ContextProvider** (`src/components/hoc/ContextProvider.js`)
   - Root-level provider that initializes global application state
   - Loads all enumerations (taxonomic ranks, statuses, issues, etc.) from either API or local JSON files
   - Manages user authentication state (login, logout, whoAmI)
   - Provides color mappings for issues (`ISSUE_COLOR`), duplicates (`DUPLICATE_COLOR`), and taxonomic statuses (`TAXONOMIC_STATUS_COLOR`)
   - Exposes `AppContext` consumed throughout the application

2. **DatasetProvider** (`src/components/hoc/DatasetProvider.js`)
   - Manages current dataset context
   - Used when viewing/editing a specific dataset

3. **SyncProvider** (`src/components/hoc/SyncProvider.js`)
   - Handles synchronization state for catalogue assembly operations

4. **BackgroundProvider** (`src/components/hoc/BackgroundProvider.js`)
   - Manages background task polling and status updates

### Enumeration System

Enumerations are central to the application's data model:

- **Storage**: JSON files in `src/enumeration/` (frequency.json, rank.json, taxonomicstatus.json, issue.json, etc.)
- **Fetching**: `node writeEnums.cjs` script fetches from API and writes to these files
- **Loading**: `src/api/enumeration.js` provides functions to load enumerations
  - Can load from local files (default) or API based on `loadEnumsFromAPI` config flag
  - Each enumeration has a dedicated getter (e.g., `getRank()`, `getTaxonomicStatus()`, `getIssue()`)
- **Usage**: Loaded into `ContextProvider` on app initialization and made available via `AppContext`

**When adding new enumerations**: Add to the `enums` array in `writeEnums.cjs`, create the getter in `src/api/enumeration.js`, and import/load in `ContextProvider`.

### Routing Structure

The app uses React Router 6 with custom route wrappers:
- **PrivateRoute** - Requires authentication
- **AdminRoute** - Requires admin privileges
- Routes are defined in `src/App.jsx`

Major route groups:
- `/` - Home page
- `/dataset/:key/:section?` - Dataset detail pages (metadata, classification, names, references, imports, verbatim, taxon browser, etc.)
- `/project/:projectKey/:section?` - Project (catalogue assembly) pages: sectors, decisions, sync, duplicates, sources, editors, options
- `/tools` - Utilities (name matcher, archive validator, dataset comparison incl. names diff, metadata generator, taxonomic alignment, etc.)
- `/admin` - Admin panels (users, jobs, dataset management, matcher admin)
- `/job/:key` - Page of any single background job (`src/pages/Job/`). Imports, dataset and search downloads and name matching jobs get their own section (`jobKind` in `src/api/job.js`); everything else shows the generic `JobDetail`. Link jobs here with `jobUrl(key)`. It replaced `/tools/name-match/job/:key`, which redirects.

### Vocabulary pages

`src/pages/Vocabulary/` has its own pages for some vocabularies. Everything else goes through `VocabularyKey.jsx`, which shows each value as a heading above a card, or `CompactList` for vocabularies that are only identifiers and labels (`language`, `terms`).

- `/vocabulary/gazetteer`, `/vocabulary/gazetteer/:name` and `/vocabulary/area/:gazetteer:id` read everything from the API: `vocab/gazetteer/{name}/overview.geojson`, `labels.tsv` and `build.json`, and the metadata and shape of a single area. The API serves these files from its clone of [col-gazetteers](https://catalogueoflife.github.io/col-gazetteers/), so what they show is only as current as that clone. The UI only links to that site, for its viewer and readme, and to the GitHub readme of each published gazetteer.
- These pages use native `fetch`, not axios: without the login token axios sends, requests stay on the cached read only server, and its interceptor would replace the page on a 401/403. See `fetchOrNull` in `gazetteers.js`.
- Each card on `/vocabulary/gazetteer` shows `vocab/gazetteer/{name}/map-thumb.png`, a 480×240 image drawn at 240×120. A gazetteer without one, which answers 404, shows none.
- `realm` opens with a drawn world image, `map.svg`, instead of its map, in `GazetteerImage.jsx`. Its elements carry the realm id, which `linkedAreaSvg` in `gazetteers.js` turns into links. Add a gazetteer to `GAZETTEERS_WITH_IMAGE` once it publishes one.
- Colours and the choice of high level areas come from the overview files, not the UI. They are built by `scripts/build_overviews.py` in col-gazetteers.
- Overlaps on the maps usually come from the source data, e.g. `iso:FR` includes `iso:GF`.
- `/vocabulary/geotime` (`GeoTime.jsx`) shows the vocabulary as a time scale or as the usual cards, kept in `?view=`. The selected time span is the anchor, so links work in both views. The scale is one table with one row per time span without children, so rows don't show its length. `buildScale` in `geotimeLayout.js` works out the cells.
- The official chart colours come from the `color` field of the API. `lighten` in `geotimeLayout.js` makes them paler for display: change its `white` default to adjust all of them. The scale scrolls in its own box because `overflowX` on the layout's `Content` stops anything sticking to the window.

### Names index pages

- The tabs of `/namesindex/:key` (`src/pages/NameIndex/`) load all usages and usage extensions of an entry in the browser (`nidxData.js`, cached per entry), as the services can't filter by dataset origin or sort. The map and table of the Distribution tab share one load.
- By default they show only the latest release and extended release of each project, leaving out projects and the legacy Annual Checklists (`releaseFilter.js`); `?releases=all` shows everything.
- The GBIF occurrence layer of the map uses the entry's taxon id in the latest COL extended release, which GBIF indexes as checklist `7ddf754f-…`. GBIF calls use `fetch`, so no login token goes to GBIF.

### Distribution maps (col-browser/map)

- The taxon distribution map is col-browser's `DistributionsMap` from `col-browser/map` (the portal-components repo), the same map the COL portal shows. Change it there and release col-browser; don't fork it here. `src/pages/Taxon/Distributions.jsx` only wraps it with the Map/Table switch and passes `fetchJson` (axios, so descendants of private datasets load with the login token).
- The names index map (`NidxDistributionMap.jsx`) and the area pages (`AreaMap.jsx`, `AreaKey.jsx`) are our own, but take their helpers from `col-browser/map`: area shapes, establishment means colours, bounds, the GBIF layer, `isWebglSupported`.
- `src/colBrowser.js`, imported first in `main.jsx`, points col-browser at this environment's `dataApi` and `gbifApi`. `src/maplibre.js` sets MapLibre's worker URL, which col-browser's map needs too, and gives the base map: `basemapStyle` in `env.json` if set, otherwise col-browser's bundled style of its own release.
- The taxon map shows GBIF occurrences only for taxa GBIF knows: in COL releases and extended releases the taxon id is GBIF's key in the COL checklist; elsewhere a `col:` identifier gives it (`gbifTaxonKey.js`).

### Markers next to names (col-browser/markers)

- The merged icon and the "prov." pill are col-browser's `MergedIcon` and `ProvisionalPill`, the same as on the COL portal. Change their shape or size there. Here they take the darker link blue from `src/components/markerColor.js`; the portal uses the teal of its own links.
- `MergedDataBadge` wraps the icon with the popover that names the source. `MergedToggle`, also from col-browser, is the switch to include merged sources.

### Area shapes and the EEZ variant

- Shapes load through `fetchShape` and `shapeUrl` from `col-browser/map`, with plain `fetch` and a cache per URL.
- iso countries (2-letter ids only; subdivisions and other gazetteers have no variant) can be shown as land or as land with the exclusive economic zone, `vocab/area/iso:XX.geojson?variant=eez`, as GBIF uses them. `AreaVariantSwitch` switches between them; the taxon map has it built in.
- A map opens on the EEZ when the taxon's `environments` include marine (`defaultVariant`), otherwise on the land. The names index map reads them from the entry's COL taxon (`loadColEnvironments` in `nidxData.js`). The area page keeps the choice in `?variant=eez`. Switching only redraws the shapes, it doesn't move the view.

### Component Organization

- **pages/** - Top-level route components (DatasetList, DatasetKey, Admin, project/, tools/, etc.)
- **components/** - Reusable components (forms, visualizations, HOCs)
  - `components/hoc/` - Higher-order components and context providers
  - `components/Auth/` - Authentication components (PrivateRoute, AdminRoute)
  - `components/tree/` - Tree wrapper around antd's `<Tree>` exposing a stable API for the assembly views
- **api/** - API client modules (dataset.js, enumeration.js, user.js, etc.)

Files containing JSX use the `.jsx` extension; pure-JS modules (API clients, helpers, configs, tests) keep `.js`. The split exists because Vite 8 / oxc parses by file extension and won't accept JSX in `.js` files. The repo has a single `git mv` rename history for this — `git log --follow` traces through it.

### Build Configuration (Vite)

The app is built with **Vite 8 / Rolldown** and `@vitejs/plugin-react` v6. Configuration lives in `vite.config.js`:

- **`plugins`**:
  - `react()` - JSX transform via plugin-react v6 (delegates to Vite's built-in oxc transform).
  - `nodePolyfills({ include: ["buffer", "fs", "os", "path", "process", "stream", "util"], globals: { Buffer: true, process: true } })` - csvtojson (NameMatch) pulls in Node builtins. We polyfill only what they actually need.
- **`define: { "process.env.NODE_ENV": '"production"' }`** - The deploy script passes `NODE_ENV=dev` so `writeEnums.cjs` picks the dev API; without this define, the same env var leaks into the bundle and React/plugin-react emit their development variants (extra ~570 KB minified).
- **`server: { port: 3000, host: true }`** - Binds both IPv4 and IPv6 on macOS so `127.0.0.1:3000` works (needed to route the local UI to the dev backend; see Environment Configuration).
- **`build.rollupOptions.output.manualChunks`** - Splits Highcharts, MapLibre, antd (+icons + rc-* helpers), and React into named vendor chunks so the browser can cache them independently across deploys. Rolldown only accepts the function form, not the Rollup-classic object form.

### Build Process

`npm run build` runs:
1. `node gitTag.cjs` - Write current git SHA to `public/gitVersion.json`
2. `node writeEnums.cjs` - Fetch enumerations from the API selected by `process.env.NODE_ENV` (dev / prod) and write them under `src/enumeration/`
3. `NODE_ENV=production vite build` - Build into `./dist/`. The explicit `NODE_ENV=production` prefix isolates Vite from the dev API selection in step 2.
4. `gzipper compress ./dist` - Gzip precompressed copies
5. `gzipper compress --brotli ./dist` - Brotli precompressed copies

## Key Dependencies

- **React 19** with React Router 6
- **Ant Design 6** + `@ant-design/icons` v6 - Primary UI component library
- **axios** - HTTP client for API calls
- **Vite 8** + `@vitejs/plugin-react` v6 - Build tool and JSX transform
- **Vitest** - Test runner (replaces Jest + react-scripts)
- **dayjs** with `relativeTime`, `utc`, `localizedFormat` plugins (extended in `src/main.jsx`)
- **MapLibre GL** - Distribution maps (replaces Leaflet). The base map style can be set per environment with `basemapStyle` in `src/env.json`; without it, col-browser's bundled keyless COL Positron style applies
- **col-browser** - The taxon distribution map and the map helpers, from `col-browser/map` (see Distribution maps)
- **Highcharts 12** + `@highcharts/react` v5 - Import-metrics, import-timeline, and taxon-breakdown charts. The React wrapper is the modern scoped package (the legacy `highcharts-react-official` was retired upstream). Use `import { Chart } from "@highcharts/react"` and pass options via the `options` prop — no `highcharts={Highcharts}` prop is needed. For the exporting module, import the UMD module by path: `import "highcharts/modules/exporting"` (the side-effect registers it on the global Highcharts). The ESM masters path (`highcharts/es-modules/...`) does not share state with the UMD `import Highcharts from "highcharts"` entry, which is what Vite resolves.
- **marked** - Markdown rendering
- **NamesDiffView** (`src/components/NamesDiffView/`) - in-house names diff rendering for the dataset comparison's names diff step (`src/pages/tools/TaxonComparer/NamesDiffStep.jsx`), sector sync diffs and import diffs

## API Integration

The app communicates with multiple backend services:
- **ChecklistBank API** (`dataApi`) - Main taxonomic data API
- **GBIF API** (`gbifApi`) - Integration with GBIF services
- **Download API** (`downloadApi`) - Dataset downloads and exports

API client modules in `src/api/` wrap axios calls and provide typed interfaces.

## Testing

- Test framework: **Vitest** (jsdom environment, configured in `vite.config.js` under `test:`)
- Run tests: `npm test` (single-pass; pass `--watch` for watch mode)
- Currently minimal test coverage — `App.test.js`, plus unit tests of pure helpers such as `src/pages/Taxon/gbifTaxonKey.test.js` and `src/pages/NameIndex/*.test.js`. The map helpers are tested in col-browser

## Authentication

- JWT-based authentication
- Token stored in localStorage under the constant `JWT_STORAGE_NAME` (= `col_plus_auth_token`)
- User API functions in `src/api/user.js`: `whoAmI()`, `authenticate()`, `logout()`
- Authentication state managed in ContextProvider

## Migration gotchas (Vite 8 / React 19 / antd 6)

The codebase was migrated from CRA / React 16 / antd 4 in the `modernize-stack` branch. A few patterns to watch for:

- **antd 6 removed child-element APIs.** `<Steps><Step /></Steps>` and `<Tabs><TabPane /></Tabs>` silently render empty — convert to the `items={[...]}` prop. Old `<Button type="danger">` is invalid; use `<Button type="primary" danger>` for the filled red variant or just `<Button danger>` for the outlined one. `Breadcrumb.Item`, `Menu.Item` are similarly deprecated in favour of `items`.
- **Vite 8 / Rolldown CJS interop.** Vite 7 / esbuild auto-unwrapped CJS modules whose exports had `{ __esModule: true, default: X }`; Vite 8 / Rolldown returns the wrapper object on default import. Symptom: `X is not a constructor` or `Element type is invalid: ... got: object`. Known offenders so far: `p-queue` (handled inline in `NameMatch.jsx`), `react-linkify` (since replaced by `linkify-react`; `src/components/Linkify.js` stays the single import point for `<Linkify>`), and deep `antd/lib/*` paths like `antd/lib/input/TextArea` (use the public API instead, e.g. `Input.TextArea`). Pattern when you hit it: `const X = M?.default ?? M;` after the default import.
- **JSX-in-`.js` is no longer accepted.** Vite 8's oxc transform parses by file extension. JSX-bearing files must use `.jsx`.
- **`process.env.NODE_ENV` leaks from shell to bundle.** Vite's `isProduction` is gated on `process.env.NODE_ENV === "production"`, not on `--mode`. The build script prefixes `vite build` with `NODE_ENV=production` and `vite.config.js` adds a `define` for belt-and-suspenders; don't remove either without checking that `writeEnums.cjs`'s NODE_ENV-based API selection is still isolated.
- **No inline `<script>` in `index.html`.** Dev's CSP blocks inline scripts (`default-src 'self' …`), so any conditional initialisation belongs in `src/main.jsx` (or another bundled module) where it ships from `'self'`.
- **Lodash imports must be explicit.** CRA / Webpack used to hoist `lodash` across sibling modules via scope hoisting; Vite 8's stricter ESM resolution does not. If you use `_.get` / `_.startCase` / etc., the file needs `import _ from "lodash"` of its own.

## Related Repositories

- Backend API: https://github.com/CatalogueOfLife/backend
- Frontend (this repo): https://github.com/CatalogueOfLife/checklistbank
- Custom tree component: https://github.com/CatalogueOfLife/tree

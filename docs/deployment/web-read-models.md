# WebGIS live data and caching

The Next.js server needs access to `BEJIR_API_URL`. The geography catalog,
affected facilities, and district geometry come from live endpoints. A fresh
deployment needs no generated catalog, boundaries, facilities, or river files.

The thematic map layers join simplified administrative boundaries to district
parameters on the Next.js server. Selected outlines use Geography detail endpoints.
The river map uses [vector tiles](../api/river-tiles.md) with a bounded GeoJSON
viewport fallback. River summary responses cache the live segment counts for one
hour. Failed requests surface as unavailable data.

## Monthly rainfall

The web loads `/api/v1/spatial-analysis/district-rainfall-monthly?regency_id=...`
per regency, with at most six requests running concurrently. Each source response
is cached for five minutes. The combined page result is not wrapped in
unstable_cache: its roughly 12.8 MB serialized payload exceeds Next's 2 MB entry
limit. Live verification found a largest regional response of 659,702 bytes and
preserved all 82,764 records. Regional request failures are reported separately;
other regions and spatial parameter data remain usable.
As verified on 19 November 2026, it supplies 2015-2024 plus undated observations,
and official class numbers/labels. The latest available year is the default.
Undated rows are kept separate and never assigned a fabricated year.
Rainfall summaries use n_piksel-weighted observations; an all-month value is a
mean of observations, not an annual total. Selected regions and months also
scope classification: use the approved pixel-weighted mode of source classes.
Ties and incomplete class/weight metadata stay unavailable. Annual legend thresholds use the backend-engineer specification in
docs/api/web-integration.md; they are not applied to monthly values. The former regency-classification request is no longer
required by the page. The gateway retains the full documented API contract.


## Browser rainfall views

Do not pass the complete getRainfallPageData result into a Client Component.
It is a server-only read model. The page and `/api/rainfall` build a compact
view with aggregates and table values; raw district/month data stays server-side.
The browser requests views when filters change. This preserves district filters
and all available years without serializing all 82,764 observations on navigation.

# WebGIS live data and display artifacts

Administrative metadata is loaded from `/api/v1/geography/catalog` and facility
counts from `/api/v1/flood/impacts`. Both are deployed on the configured public API.
The web does not fall back to saved catalog or facility snapshots. Failed API
requests produce unavailable/error states instead of dummy or historical backup data.

## Data peta

Batas administratif dan layer tematik dimuat dari FastAPI. Layer sungai memakai tile vektor jika tersedia dan memakai GeoJSON per viewport jika endpoint tile belum aktif. Deploy frontend dan backend tile bersama sesuai [kontrak tile sungai](../api/river-tiles.md).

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

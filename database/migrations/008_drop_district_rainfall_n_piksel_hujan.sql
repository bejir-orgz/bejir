-- The CHIRPS gap fix removed the separate rain-mask pixel count.
--
-- core.district_rainfall_monthly.n_piksel is now the district total from
-- statistik_kecamatan.csv (same value the monthly CSV carries) and is used to
-- weight rainfall aggregation. The old n_piksel_hujan column was 0 for the 7
-- Bekasi districts without coverage and made their weight zero; drop it.
--
-- Apply after the API code that weights by n_piksel is deployed.

ALTER TABLE core.district_rainfall_monthly
    DROP COLUMN IF EXISTS n_piksel_hujan;

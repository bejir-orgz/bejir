-- Precomputed river segment counts per regency for GET /api/v1/rivers/summary.
--
-- The summary is a static aggregate over core.rivers and core.regency. Computing
-- it per request costs several seconds because it runs a spatial join over the
-- full 114k-segment river layer. This materialized view is computed once and the
-- endpoint reads its 27 rows directly.
--
-- Refresh after importing/updating core.rivers or the administrative boundaries:
--
--   REFRESH MATERIALIZED VIEW CONCURRENTLY core.river_regency_summary;
--
-- The unique index is required by REFRESH ... CONCURRENTLY.

CREATE MATERIALIZED VIEW IF NOT EXISTS core.river_regency_summary AS
WITH regency_tiles AS (
    SELECT g.id AS regency_id,
           ST_Subdivide(ST_Transform(g.geom, 3857), 2048) AS tile
    FROM core.regency g
), matched AS (
    SELECT DISTINCT rt.regency_id, r.id AS river_id
    FROM core.rivers r
    JOIN regency_tiles rt ON ST_Intersects(r.geom, rt.tile)
)
SELECT g.id AS regency_id,
       g.name AS regency_name,
       COALESCE(count(m.river_id), 0)::integer AS total
FROM core.regency g
LEFT JOIN matched m ON m.regency_id = g.id
GROUP BY g.id, g.name;

CREATE UNIQUE INDEX IF NOT EXISTS river_regency_summary_regency_idx
    ON core.river_regency_summary (regency_id);

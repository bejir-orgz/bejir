import { hasDistrictSelection, matchesRegionFilter } from "./region-tree";
import { classLabels, dominantClass } from "../geography/aggregation";
import type { AnalysisFilters, AnalysisRow } from "./analysis-types";

export const emptyAnalysisFilters: AnalysisFilters = { query: "", regionIds: [], susceptibility: [] };

const districtLevelIds = (ids: readonly string[]) => ids.map((id) => id.replace(/\/village:.*$/, ""));

export function filterAnalysisRows(rows: readonly AnalysisRow[], year: number, filters: AnalysisFilters) {
  const query = filters.query.trim().toLocaleLowerCase("id-ID");
  const regionIds = districtLevelIds(filters.regionIds);
  const byDistrict = hasDistrictSelection(regionIds);

  const toDistrictRows = (row: AnalysisRow, districts: NonNullable<AnalysisRow["districts"]>): AnalysisRow[] =>
    districts.map((district) => {
      const classification = dominantClass([district]);
      const name = district.district_name || `Kecamatan #${district.district_id}`;
      return {
        ...row,
        id: district.district_id != null ? `${row.id}/${district.district_id}` : `${row.id}/${name}`,
        region: `Kecamatan ${name}`,
        parentRegion: row.region,
        districts: [district],
        susceptibility: classification === null ? null : classLabels[classification - 1],
        population: district.population,
        areaKm2: district.luas_km2,
        elevationM: district.mean_elevasi_m,
      };
    });

  const scoped = rows.flatMap((row) => {
    if (byDistrict) {
      const districts = row.districts?.filter((district) => matchesRegionFilter(regionIds, row.region, district.district_name ?? ""));
      return districts?.length ? toDistrictRows(row, districts) : [];
    }
    if (!matchesRegionFilter(regionIds, row.region)) return [];
    if (query && !row.region.toLocaleLowerCase("id-ID").includes(query)) {
      const matched = row.districts?.filter((d) => d.district_name && `kecamatan ${d.district_name}`.toLocaleLowerCase("id-ID").includes(query));
      return matched?.length ? toDistrictRows(row, matched) : [];
    }
    return [row];
  });

  return scoped.filter((row) => (row.year === null || row.year === year) &&
    (!query || row.region.toLocaleLowerCase("id-ID").includes(query) || (row.parentRegion?.toLocaleLowerCase("id-ID").includes(query) ?? false)) &&
    (!filters.susceptibility.length || (row.susceptibility !== null && filters.susceptibility.includes(row.susceptibility))));
}

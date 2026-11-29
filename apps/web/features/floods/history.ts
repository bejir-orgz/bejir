import { hasDistrictSelection, matchesRegionFilter, regionIdsAtLevel } from "../webgis/region-tree";
import type { FloodHistoryRow, HistoryFilters } from "./types";

export const emptyHistoryFilters: HistoryFilters = { query: "", regionIds: [], floodTypes: [], from: "", to: "" };

export function filterHistoryRows(rows: readonly FloodHistoryRow[], year: number, filters: HistoryFilters) {
  const query = filters.query.trim().toLocaleLowerCase("id-ID");
  const regencyScope = regionIdsAtLevel(filters.regionIds, "regency");
  const districtScope = regionIdsAtLevel(filters.regionIds, "district");
  const districtScoped = hasDistrictSelection(filters.regionIds);
  return rows.filter((row) =>
    row.date.startsWith(`${year}-`) &&
    (districtScoped && !row.district
      ? matchesRegionFilter(regencyScope, row.region)
      : matchesRegionFilter(districtScope, row.region, row.district)) &&
    (!query || row.region.toLocaleLowerCase("id-ID").includes(query) || (row.district?.toLocaleLowerCase("id-ID").includes(query) ?? false)) &&
    (!filters.floodTypes.length || (row.floodType !== null && filters.floodTypes.includes(row.floodType))) &&
    (!filters.from || row.date >= filters.from) &&
    (!filters.to || row.date <= filters.to)
  );
}

export function localDateString(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

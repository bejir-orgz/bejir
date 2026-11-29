import { hasDistrictSelection, matchesRegionFilter } from "../webgis/region-tree";
import { aggregateRainfall, rainfallClassification } from "./summary";
import type { RainfallFilters, RainfallRow } from "./types";

export const emptyRainfallFilters: RainfallFilters = { query: "", regionIds: [], month: "", classifications: [] };

const districtLevelIds = (ids: readonly string[]) => ids.map((id) => id.replace(/\/village:.*$/, ""));

export function filterRainfallRows(rows: readonly RainfallRow[], year: number, filters: RainfallFilters) {
  const query = filters.query.trim().toLocaleLowerCase("id-ID");
  const regionIds = districtLevelIds(filters.regionIds);
  const byDistrict = hasDistrictSelection(regionIds);
  const useMonthly = !!filters.month || year > 0;

  const buildRow = (
    row: RainfallRow,
    id: string,
    region: string,
    parentRegion: string | undefined,
    monthly: RainfallRow["monthly"],
    parameters: RainfallRow["parameters"],
  ): RainfallRow | null => {
    const selectedMonthly = (monthly ?? []).filter((parameter) => !filters.month || parameter.month === Number(filters.month));
    const activeParams = useMonthly && row.monthly ? selectedMonthly : parameters;
    if (!activeParams.length) return null;
    const totals = aggregateRainfall(activeParams);
    return {
      ...row,
      id,
      region,
      ...(parentRegion ? { parentRegion } : {}),
      classification: useMonthly ? rainfallClassification(selectedMonthly) : null,
      month: filters.month ? Number(filters.month) : undefined,
      year: year || undefined,
      monthly,
      parameters: activeParams,
      rainfallMm: totals.average,
      averageMm: totals.average,
      minimumMm: totals.minimum,
      maximumMm: totals.maximum,
    };
  };

  const scoped = rows.flatMap((row) => {
    const yearMonthly = row.monthly?.filter((parameter) => parameter.year === (year || null));
    if (byDistrict) {
      const districtNames = [...new Set([
        ...(yearMonthly ?? []).map((p) => p.district_name),
        ...row.parameters.map((p) => p.district_name),
      ].filter((name): name is string => Boolean(name)))].filter((name) => matchesRegionFilter(regionIds, row.region, name));
      return districtNames.flatMap((name) => {
        const dMonthly = yearMonthly?.filter((p) => p.district_name === name);
        const dParams = row.parameters.filter((p) => p.district_name === name);
        const built = buildRow(row, `${row.id}/${name}`, `Kecamatan ${name}`, row.region, dMonthly, dParams);
        return built ? [built] : [];
      });
    }
    if (!matchesRegionFilter(regionIds, row.region)) return [];
    if (query && !row.region.toLocaleLowerCase("id-ID").includes(query)) {
      const matchedDistricts = [...new Set([
        ...(yearMonthly ?? []).map((p) => p.district_name),
        ...row.parameters.map((p) => p.district_name),
      ].filter((name): name is string => Boolean(name && `kecamatan ${name}`.toLocaleLowerCase("id-ID").includes(query))))];
      if (!matchedDistricts.length) return [];
      return matchedDistricts.flatMap((name) => {
        const dMonthly = yearMonthly?.filter((p) => p.district_name === name);
        const dParams = row.parameters.filter((p) => p.district_name === name);
        const built = buildRow(row, `${row.id}/${name}`, `Kecamatan ${name}`, row.region, dMonthly, dParams);
        return built ? [built] : [];
      });
    }
    const built = buildRow(row, row.id, row.region, undefined, yearMonthly, row.parameters);
    return built ? [built] : [];
  });

  return scoped.filter((row) => (row.monthly !== undefined || (row.period === null ? year === 0 : row.period.startsWith(`${year}-`))) &&
    (!filters.month || row.monthly !== undefined || row.period?.slice(5, 7) === filters.month) &&
    (!query || row.region.toLocaleLowerCase("id-ID").includes(query) || (row.parentRegion?.toLocaleLowerCase("id-ID").includes(query) ?? false)) &&
    (!filters.classifications.length || (row.classification !== null && filters.classifications.includes(row.classification))));
}

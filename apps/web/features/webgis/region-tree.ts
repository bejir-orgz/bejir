import type { RegionNode } from "./types";

/** Retain parent context when a descendant matches a region search. */
export function filterRegionTree(nodes: RegionNode[], query: string): RegionNode[] {
  const term = query.trim().toLocaleLowerCase("id-ID");
  if (!term) return nodes;
  return nodes.flatMap((node) => {
    if (node.name.toLocaleLowerCase("id-ID").includes(term)) return [node];
    const children = filterRegionTree(node.children ?? [], term);
    return children.length ? [{ ...node, children }] : [];
  });
}

export function toggleSelection(ids: string[], id: string): string[] {
  return ids.includes(id) ? ids.filter((value) => value !== id) : [...ids, id];
}

/** The closest explicit choice applies, including to descendants that haven't loaded. */
export function isRegionSelected(choices: readonly string[], id: string): boolean {
  for (let path = id; path; path = path.slice(0, Math.max(path.lastIndexOf("/"), 0))) {
    if (choices.includes(path)) return true;
    if (choices.includes(`!${path}`)) return false;
  }
  return choices.includes(westJavaFilterId) && !choices.includes(`!${westJavaFilterId}`);
}

export function regionCheckState(choices: readonly string[], id: string): boolean | "indeterminate" {
  const selected = isRegionSelected(choices, id);
  const isDescendant = (path: string) =>
    id === westJavaFilterId ? path !== westJavaFilterId : path.startsWith(`${id}/`);
  if (selected) {
    return choices.some((choice) => choice.startsWith("!") && isDescendant(choice.slice(1)))
      ? "indeterminate"
      : true;
  }
  return choices.some((choice) => !choice.startsWith("!") && isDescendant(choice))
    ? "indeterminate"
    : false;
}

export function toggleRegionSelection(choices: string[], id: string): string[] {
  if (id === westJavaFilterId) return choices.includes(id) ? [] : [id];
  const next = choices.filter((choice) => {
    const path = choice.replace(/^!/, "");
    return path !== id && !path.startsWith(`${id}/`);
  });
  const selected = !isRegionSelected(choices, id);
  return selected === isRegionSelected(next, id) ? next : [...next, selected ? id : `!${id}`];
}

export const westJavaFilterId = "province:jawa-barat";

export interface DistrictFilterRow {
  region: string;
  district: string;
}

const normalizeRegionName = (name: string) => {
  const full = name.replace(/^Kab\.\s*/, "Kabupaten ");
  return /^(Kabupaten|Kota)\s/i.test(full) ? full : `Kabupaten ${full}`;
};
export const regionFilterId = (name: string) => `region:${encodeURIComponent(normalizeRegionName(name))}`;
export const districtFilterId = (region: string, district: string) => `${regionFilterId(region)}/district:${encodeURIComponent(district)}`;

/** Build only the administrative levels supplied by the presentation data. */
export function createRegionFilterTree(regions: readonly string[], rows: readonly DistrictFilterRow[] = []): RegionNode[] {
  if (!regions.length) return [];
  return [{
    id: westJavaFilterId,
    name: "Jawa Barat",
    children: [...new Set(regions)].sort((a, b) => normalizeRegionName(a).localeCompare(normalizeRegionName(b), "id-ID")).map((region) => ({
      id: regionFilterId(region),
      name: normalizeRegionName(region),
      children: [...new Set(rows.filter((row) => row.region === region).map((row) => row.district).filter(Boolean))]
        .sort((a, b) => a.localeCompare(b, "id-ID"))
        .map((district) => ({ id: districtFilterId(region, district), name: `Kecamatan ${district}` })),
    })),
  }];
}

/** Selected nodes are combined with OR; all other table filters still apply with AND. */
export function matchesRegionFilter(ids: readonly string[], region: string, district?: string): boolean {
  return !ids.length || isRegionSelected(ids, district ? districtFilterId(region, district) : regionFilterId(region));
}

export const hasDistrictSelection = (ids: readonly string[]) => ids.some((id) => id.includes("/district:"));
export const hasVillageSelection = (ids: readonly string[]) => ids.some((id) => id.includes("/village:"));

/** Roll up positive descendant choices without excluding a whole parent for one excluded child. */
export function regionIdsAtLevel(ids: readonly string[], level: "regency" | "district"): string[] {
  const child = level === "regency" ? "/district:" : "/village:";
  return [...new Set(ids.flatMap((id) => {
    const index = id.indexOf(child);
    if (index < 0) return [id];
    return id.startsWith("!") ? [] : [id.slice(0, index)];
  }))];
}

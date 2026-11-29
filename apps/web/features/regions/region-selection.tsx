"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode, type SetStateAction } from "react";
import type { AdministrativeCatalog } from "../../lib/api/schemas";
import { createRegionFilterTree } from "../webgis/region-tree";
import type { RegionNode } from "../webgis/types";
import { fetchRegionChildren } from "./api";
import { compactMapScope, regionSelectionIndex, translateRegionSelection } from "./selection";

type VillageBranches = Partial<Record<string, RegionNode[] | "error">>;

const RegionSelectionContext = createContext<{
  regionIds: string[]; setRegionIds: (ids: string[]) => void;
  mapRegionIds: string[]; dataRegionIds: string[]; setMapRegionIds: (ids: string[]) => void;
  toMapIds: (ids: readonly string[]) => string[];
  tree: ReturnType<typeof createRegionFilterTree>;
  villageBranches: VillageBranches;
  loadDistrictChildren: (id: string) => void;
  rememberVillageName: (region: RegionNode) => void;
  getVillageName: (id: string) => string | undefined;
} | null>(null);

export function RegionSelectionProvider({ catalog, children }: { catalog: AdministrativeCatalog; children: ReactNode }) {
  const [regionIds, setRegionIds] = useState<string[]>([]);
  const [villageBranches, setVillageBranches] = useState<VillageBranches>({});
  const [villageNames, setVillageNames] = useState<Record<string, string>>({});
  const loadingDistricts = useRef(new Set<string>());
  const pairs = useMemo(() => regionSelectionIndex(catalog), [catalog]);
  const tree = useMemo(() => createRegionFilterTree(catalog.regencies.map((row) => row.name), catalog.districts.flatMap((row) => {
    const parent = catalog.regencies.find((region) => region.id === row.regency_id);
    return parent ? [{ region: parent.name, district: row.name }] : [];
  })), [catalog]);
  const mapRegionIds = useMemo(() => translateRegionSelection(regionIds, pairs, true), [regionIds, pairs]);
  const dataRegionIds = useMemo(() => compactMapScope(mapRegionIds, pairs), [mapRegionIds, pairs]);
  const setMapRegionIds = useCallback((ids: string[]) => setRegionIds(translateRegionSelection(ids, pairs, false)), [pairs]);
  const toMapIds = useCallback((ids: readonly string[]) => translateRegionSelection(ids, pairs, true), [pairs]);
  const loadDistrictChildren = useCallback((id: string) => {
    const loaded = villageBranches[id];
    if (loadingDistricts.current.has(id) || Array.isArray(loaded)) return;
    const [mapId] = toMapIds([id]);
    if (!mapId) return;
    loadingDistricts.current.add(id);
    fetchRegionChildren(mapId).then((children) => {
      const villages = children.map((node) => ({ ...node, id: `${id}/village:${node.id.slice(node.id.lastIndexOf("/") + 1)}` }));
      setVillageBranches((current) => ({ ...current, [id]: villages }));
    }).catch(() => {
      setVillageBranches((current) => ({ ...current, [id]: "error" }));
    }).finally(() => {
      loadingDistricts.current.delete(id);
    });
  }, [toMapIds, villageBranches]);
  const rememberVillageName = useCallback(({ id, name }: RegionNode) => {
    if (id.split("/").length !== 3) return;
    const [filterId] = translateRegionSelection([id], pairs, false);
    if (filterId) setVillageNames((current) => ({ ...current, [filterId]: name }));
  }, [pairs]);
  const getVillageName = useCallback((id: string) => {
    const branch = villageBranches[id.slice(0, id.lastIndexOf("/"))];
    return villageNames[id] ?? (Array.isArray(branch) ? branch.find((node) => node.id === id)?.name : undefined);
  }, [villageBranches, villageNames]);
  useEffect(() => {
    const parents = new Set(regionIds.flatMap((id) => {
      const index = id.lastIndexOf("/village:");
      return index >= 0 && !id.startsWith("!") && !getVillageName(id) ? [id.slice(0, index)] : [];
    }));
    for (const parent of parents) {
      if (villageBranches[parent] === undefined) loadDistrictChildren(parent);
    }
  }, [regionIds, getVillageName, villageBranches, loadDistrictChildren]);
  const value = useMemo(() => ({ regionIds, setRegionIds, mapRegionIds, dataRegionIds, setMapRegionIds, toMapIds, tree, villageBranches, loadDistrictChildren, rememberVillageName, getVillageName }), [regionIds, mapRegionIds, dataRegionIds, setMapRegionIds, toMapIds, tree, villageBranches, loadDistrictChildren, rememberVillageName, getVillageName]);
  return <RegionSelectionContext.Provider value={value}>{children}</RegionSelectionContext.Provider>;
}

export function useRegionSelection() {
  const context = useContext(RegionSelectionContext);
  if (!context) throw new Error("Pilihan daerah harus berada dalam RegionSelectionProvider.");
  return context;
}

export function useRegionalFilters<T extends { regionIds: string[] }>(initial: T) {
  const { regionIds, setRegionIds } = useRegionSelection();
  const [local, setLocal] = useState(initial);
  const filters = { ...local, regionIds };
  function setFilters(action: SetStateAction<T>) {
    const next = typeof action === "function" ? action(filters) : action;
    setLocal(next);
    setRegionIds(next.regionIds);
  }
  return [filters, setFilters] as const;
}

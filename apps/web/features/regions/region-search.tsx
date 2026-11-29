"use client";

import { useEffect, useId, useMemo, useState } from "react";
import Image from "next/image";
import { Input } from "@/components/ui/input";
import { searchRegionMatches } from "./api";
import { useRegionSelection } from "./region-selection";
import type { RegionSearchMatch } from "../geography/search";
import { westJavaFilterId } from "../webgis/region-tree";
import type { RegionNode } from "../webgis/types";

function findRegionName(nodes: readonly RegionNode[], id: string): string | null {
  for (const node of nodes) {
    if (node.id === id) return node.name;
    if (node.children?.length) {
      const match = findRegionName(node.children, id);
      if (match) return match;
    }
  }
  return null;
}

const villageLabels = new Map<string, string>();

function formatMatchTitle(region: RegionSearchMatch): string {
  if (region.parents.length === 1) {
    return `Kecamatan ${region.name.replace(/^(?:Kecamatan|Kec\.?)\s+/i, "")}`;
  }
  if (region.parents.length === 2) {
    return /^(?:Desa|Kelurahan)\s+/i.test(region.name) ? region.name : `Kel./Desa ${region.name}`;
  }
  return region.name;
}

function selectedRegionLabel(regionIds: readonly string[], tree: readonly RegionNode[]): string {
  const positive = regionIds.filter((id) => !id.startsWith("!") && id !== westJavaFilterId);
  if (positive.length !== 1) return "";
  const id = positive[0];
  const villageIdx = id.lastIndexOf("/village:");
  if (villageIdx >= 0) {
    return villageLabels.get(id.slice(villageIdx + 9)) ?? findRegionName(tree, id.slice(0, villageIdx)) ?? "";
  }
  return findRegionName(tree, id) ?? "";
}

export function RegionSearch({ onSelect }: { onSelect?: (region: RegionNode) => void }) {
  const { regionIds, setMapRegionIds, tree } = useRegionSelection();
  const resultsId = useId();
  const [draft, setDraft] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [result, setResult] = useState<{ term: string; matches: RegionSearchMatch[] | null }>();
  const activeLabel = useMemo(() => selectedRegionLabel(regionIds, tree), [regionIds, tree]);
  const query = draft ?? activeLabel;
  const term = query.trim();
  const matches = result?.term === term ? result.matches : undefined;
  useEffect(() => {
    if (!open || !term) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      searchRegionMatches(term, controller.signal).then(
        (matches) => { if (!controller.signal.aborted) setResult({ term, matches }); },
        () => { if (!controller.signal.aborted) setResult({ term, matches: null }); },
      );
    }, 250);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [open, term]);
  function select(region: RegionSearchMatch) {
    const parts = region.id.split("/");
    if (parts.length >= 3) villageLabels.set(parts[2], formatMatchTitle(region));
    setDraft(null);
    setOpen(false);
    if (onSelect) onSelect(region);
    else setMapRegionIds([region.id]);
  }
  return <form role="search" aria-label="Pencarian daerah" className="gis-navbar-search" onBlur={(event) => {
    if (!event.currentTarget.contains(event.relatedTarget)) {
      setOpen(false);
      setDraft(null);
    }
  }} onSubmit={(event) => {
    event.preventDefault();
    if (!term && draft !== null) {
      setMapRegionIds([]);
      setDraft(null);
      setOpen(false);
      return;
    }
    if (open && matches?.length === 1) select(matches[0]);
    else setOpen(true);
  }}>
    <Image src="/icons/navbar-search.svg" alt="" width={16} height={16} />
    <Input id={`${resultsId}-input`} name="region-search" aria-label="Cari daerah" placeholder="Cari daerah" maxLength={100} value={query} aria-controls={open && term ? resultsId : undefined} onFocus={() => { if (matches === null) setResult(undefined); setOpen(true); }} onChange={(event) => { setDraft(event.target.value); setOpen(true); }} onKeyDown={(event) => { if (event.key === "Escape") { setOpen(false); setDraft(null); } }} />
    {open && term && <div id={resultsId} className="gis-search-results">
      {matches == null ? <p role="status">{matches === null ? "Daerah gagal dimuat. Fokuskan pencarian untuk mencoba lagi." : "Memuat daerah…"}</p> : !matches.length ? <p role="status">Daerah tidak ditemukan.</p> : matches.map((region) => {
        const [regency, district] = region.parents;
        return <button type="button" key={region.id} onClick={() => select(region)}>
          {formatMatchTitle(region)}
          {regency && <small className="block text-xs text-neutral-600">
            {district && `Kec. ${district.replace(/^(?:Kecamatan|Kec\.?)\s+/i, "")} · `}{regency}
          </small>}
        </button>;
      })}
    </div>}
  </form>;
}

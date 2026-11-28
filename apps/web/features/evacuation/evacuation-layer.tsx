"use client";

import { useEffect } from "react";
import type { Map as LeafletMap } from "leaflet";
import { getEvacuationCategoryMeta } from "./category-icons";
import { buildMapHoverCardElement } from "@/features/map/hover-tooltip";
import type { EvacuationSite } from "./types";

export function EvacuationLayer({ map, sites, enabled }: {
  map: LeafletMap; sites: EvacuationSite[]; enabled: boolean;
}) {
  useEffect(() => {
    if (!enabled || !sites.length) return;
    let cancelled = false;
    let cleanup: (() => void) | undefined;
    void import("leaflet").then((L) => {
      if (cancelled) return;
      const renderer = L.canvas({ padding: 0.25 }).addTo(map);
      const layer = L.layerGroup().addTo(map);
      for (const site of sites) {
        const meta = getEvacuationCategoryMeta(site.category);
        const content = buildMapHoverCardElement({
          kind: "evacuation",
          name: site.name || "Lokasi evakuasi tanpa nama",
          rawCategory: site.category || meta.label,
          hint: "Klik peta untuk rute terdekat",
        });
        const marker = L.circleMarker([site.latitude, site.longitude], {
          renderer,
          radius: 6.5,
          color: "#ffffff",
          weight: 2,
          fillColor: meta.color,
          fillOpacity: 0.96,
        }).bindTooltip(content, { className: "sibajawa-leaflet-tooltip", direction: "top", offset: [0, -8] });
        marker.on("mouseover", () => {
          marker.setStyle({ radius: 8.5, weight: 2.5 });
        });
        marker.on("mouseout", () => {
          marker.setStyle({ radius: 6.5, weight: 2 });
        });
        marker.addTo(layer);
      }
      cleanup = () => { layer.remove(); renderer.remove(); };
    });
    return () => { cancelled = true; cleanup?.(); };
  }, [map, sites, enabled]);
  return enabled ? <p className="sr-only" role="status">{sites.length} titik evakuasi dari API. Arahkan penunjuk ke titik untuk melihat nama dan kategori lokasi, atau klik peta untuk mencari rute terdekat.</p> : null;
}

"use client";

import {
  IconAdjustmentsHorizontal,
  IconBuildingMosque,
  IconFirstAidKit,
  IconSchool,
  IconShieldCheck,
} from "@tabler/icons-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverAnchor, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { EVACUATION_CATEGORY_META } from "@/features/evacuation/category-icons";
import { EVACUATION_CATEGORIES, type EvacuationCategoryId } from "@/features/evacuation/nearby-fallback";
import { toggleSelection } from "../region-tree";
import type { WorkspaceData, WorkspaceFilters } from "../types";

const categoryIcons: Record<EvacuationCategoryId, typeof IconFirstAidKit> = {
  kesehatan: IconFirstAidKit,
  pendidikan: IconSchool,
  ibadah: IconBuildingMosque,
  umum: IconShieldCheck,
};

export function MapQuickBar({
  layers,
  selectedLayerIds,
  evacuationCategories,
  onEvacuationCategoriesChange,
  onChange,
}: {
  layers: WorkspaceData["layers"];
  selectedLayerIds: string[];
  evacuationCategories: readonly EvacuationCategoryId[];
  onEvacuationCategoriesChange: (categories: EvacuationCategoryId[]) => void;
  onChange: (patch: Partial<WorkspaceFilters>) => void;
}) {
  return (
    <div
      className="gis-quick-bar flex min-w-0 max-w-full"
      role="region"
      aria-label="Pilihan layer peta"
    >
      <div className="gis-layer-options pointer-events-auto flex h-12 max-w-full items-center rounded-r-2xl border border-l-0 border-border bg-card pr-1 pl-5">
        <div className="gis-layer-list flex min-w-0 items-center gap-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {layers.map((layer) => {
            const active = selectedLayerIds.includes(layer.id);
            const button = (
              <Button
                type="button"
                size="sm"
                variant={active ? "default" : "ghost"}
                aria-pressed={active}
                className="gis-layer-button h-9 rounded-xl px-3 text-sm! font-medium!"
                onClick={() => onChange({ layerIds: toggleSelection(selectedLayerIds, layer.id) })}
              >
                {layer.label}
              </Button>
            );
            if (layer.id !== "evacuation") {
              return (
                <div key={layer.id} className="flex shrink-0 items-center gap-1">
                  {button}
                </div>
              );
            }
            return (
              <Popover key={layer.id}>
                <div className="flex shrink-0 items-center gap-1">
                  <PopoverAnchor asChild>{button}</PopoverAnchor>
                  {active && (
                    <PopoverTrigger asChild>
                      <Button type="button" variant="ghost" size="icon-sm" className="gis-layer-filter" title="Filter kategori titik evakuasi" aria-label="Filter kategori titik evakuasi">
                        <IconAdjustmentsHorizontal className="size-5" aria-hidden="true" />
                      </Button>
                    </PopoverTrigger>
                  )}
                </div>
                <PopoverContent align="start" sideOffset={10} className="flex flex-col gap-3 rounded-2xl" aria-labelledby="gis-evacuation-category-title">
                  <h2 id="gis-evacuation-category-title" className="text-sm font-medium">Kategori titik evakuasi</h2>
                  <div className="grid grid-cols-2 gap-2">
                    {EVACUATION_CATEGORIES.map(({ id, label }) => {
                      const selected = evacuationCategories.includes(id);
                      const meta = EVACUATION_CATEGORY_META[id];
                      const Icon = categoryIcons[id];
                      return (
                        <Button
                          key={id}
                          type="button"
                          size="sm"
                          variant={selected ? "default" : "outline"}
                          aria-pressed={selected}
                          className="justify-start gap-2 rounded-xl"
                          onClick={() => onEvacuationCategoriesChange(
                            selected ? evacuationCategories.filter((category) => category !== id) : [...evacuationCategories, id],
                          )}
                        >
                          <span
                            aria-hidden="true"
                            className="inline-grid size-5 shrink-0 place-items-center rounded-full text-white"
                            style={{ backgroundColor: selected ? "rgba(255,255,255,0.22)" : meta.color }}
                          >
                            <Icon className="size-3.5" stroke={2.1} />
                          </span>
                          <span>{label}</span>
                        </Button>
                      );
                    })}
                  </div>
                </PopoverContent>
              </Popover>
            );
          })}
        </div>
        {selectedLayerIds.length > 0 && (
          <Button
            type="button"
            variant="link"
            size="sm"
            className="gis-layer-reset ml-1 text-red-500 no-underline hover:text-red-600 hover:no-underline"
            aria-label="Reset pilihan layer"
            onClick={() => onChange({ layerIds: [] })}
          >
            Reset
          </Button>
        )}
        <p className="sr-only" aria-live="polite">
          {layers.reduce((count, layer) => count + (selectedLayerIds.includes(layer.id) ? layer.count : 0), 0)} layer aktif
        </p>
        <p className="sr-only">
          Titik evakuasi, parameter hujan, rata-rata elevasi, kerawanan, dan tutupan lahan dominan terhubung ke API. Data parameter ditampilkan per kecamatan. Jaringan sungai ditampilkan per area peta.
        </p>
      </div>
    </div>
  );
}

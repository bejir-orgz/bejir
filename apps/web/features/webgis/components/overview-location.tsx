"use client";

import type { MouseEventHandler } from "react";
import { IconMapPin } from "@tabler/icons-react";
import { useRegionSelection } from "@/features/regions/region-selection";
import { westJavaFilterId } from "../region-tree";

export function OverviewLocation({ expanded, onClick }: { expanded: boolean; onClick: MouseEventHandler<HTMLButtonElement> }) {
  const { regionIds, dataRegionIds, tree, getVillageName } = useRegionSelection();
  const selected = regionIds.filter((id) => !id.startsWith("!") && id !== westJavaFilterId);
  const [regencyId, districtId] = selected.length === 1 ? selected[0].split("/") : [];
  const regency = tree[0]?.children?.find((node) => node.id === regencyId);
  const district = regency?.children?.find((node) => node.id === `${regencyId}/${districtId}`);
  const villageName = selected.length === 1 && selected[0].includes("/village:")
    ? getVillageName(selected[0]) ?? "Desa/kelurahan terpilih"
    : undefined;

  const location = !dataRegionIds.length ? "Jawa Barat" : [
    villageName,
    district?.name,
    regency?.name,
  ].filter(Boolean).join(" · ") || "Wilayah terpilih di Jawa Barat";
  const partial = dataRegionIds.length > 0 && dataRegionIds.some((id) => id.startsWith("!"));
  const label = partial && regency ? `Sebagian ${location}` : location;

  return (
    <button
      type="button"
      className="flex shrink-0 cursor-pointer items-center gap-2 rounded-2xl border border-blue-500 bg-transparent px-3 py-1.5 text-left text-xs font-medium text-blue-500 hover:bg-blue-50"
      aria-controls="gis-regions-panel"
      aria-expanded={expanded}
      onClick={onClick}
    >
      <span className="grid size-7 shrink-0 place-items-center" aria-hidden="true">
        <IconMapPin className="size-5" />
      </span>
      <span className="min-w-0 wrap-break-word" aria-live="polite"><span className="sr-only">Pilih lokasi. </span>{label}</span>
    </button>
  );
}

import { IconBuildingMosque, IconFirstAidKit, IconSchool, IconShieldCheck } from "@tabler/icons-react";
import { EVACUATION_CATEGORY_LIST } from "@/features/evacuation/category-icons";
import type { EvacuationCategoryId } from "@/features/evacuation/nearby-fallback";
import { classColors, classLabels } from "@/features/geography/aggregation";
import { landCoverColors } from "@/features/geography/land-cover-colors";
import type { WorkspaceData } from "../types";

const relativeLabels = ["Minimum", "25% rentang", "50% rentang", "75% rentang", "Maksimum"];

const categoryIcons: Record<EvacuationCategoryId, typeof IconFirstAidKit> = {
  kesehatan: IconFirstAidKit,
  pendidikan: IconSchool,
  ibadah: IconBuildingMosque,
  umum: IconShieldCheck,
};

export function LegendSidebar({ layers, hidden }: { layers: WorkspaceData["layers"]; hidden: boolean }) {
  const legends = layers.filter((layer) => ["rainfall", "evacuation", "rivers", "dem", "susceptibility", "land-cover"].includes(layer.id));
  return (
    <aside id="gis-legends-panel" data-hidden={!!hidden} aria-hidden={hidden} inert={hidden} aria-label="Legenda peta" className="gis-left gis-legend-sidebar absolute z-2 [inset:0_auto_0_0] w-[var(--sidebar-width)] bg-white py-4 pr-4 overflow-hidden flex flex-col text-[14px] leading-5 [transform:translateY(0)] [transition:transform_var(--gis-slide-duration)_var(--gis-slide-easing),opacity_160ms_ease,visibility_var(--gis-slide-duration)] [&[data-hidden=true]]:invisible [&[data-hidden=true]]:opacity-0 starting:[&[data-hidden=false]]:opacity-0 [&[data-hidden=true]]:[transform:translateY(-4px)] starting:[&[data-hidden=false]]:[transform:translateY(-4px)] [--sb-thumb-color:#8EC5FF] [--sb-size:5px] motion-reduce:[transition:none]">
      <div className="gis-sidebar-scroll min-h-0 overflow-y-auto pl-[calc(16px_-_var(--sb-size))] [scrollbar-gutter:stable] [direction:rtl]">
      <div dir="ltr">
        <h2 className="text-[24px] leading-8 font-medium">Legenda</h2>
          <div className="mt-4 flex min-w-0 flex-col gap-6">
            {legends.map((layer) => (
              <section key={layer.id} className="flex min-w-0 flex-col gap-2" aria-label={layer.label}>
                <h3 className="text-left text-[14px] leading-5 font-medium text-[var(--gis-blue)]">{layer.label}</h3>
                {layer.id === "rivers" ? (
                  <div className="grid grid-cols-[36px_minmax(0,1fr)] items-center gap-3">
                    <span aria-hidden="true" className="h-0.5 w-full bg-[#0284c7]" />
                    <span>Segmen sungai</span>
                  </div>
                ) : layer.id === "evacuation" ? (
                  <ul className="m-0 flex list-none flex-col gap-2 p-0">
                    {EVACUATION_CATEGORY_LIST.map((cat) => {
                      const Icon = categoryIcons[cat.id];
                      return (
                        <li key={cat.id} className="grid grid-cols-[36px_minmax(0,1fr)] items-center gap-3">
                          <span
                            aria-hidden="true"
                            className="inline-grid size-6 justify-self-center place-items-center rounded-full border-2 border-white text-white shadow-xs"
                            style={{ backgroundColor: cat.color }}
                          >
                            <Icon className="size-3.5" stroke={2.2} />
                          </span>
                          <span>{cat.label}</span>
                        </li>
                      );
                    })}
                  </ul>
                ) : layer.id === "land-cover" ? (
                  <ul className="m-0 flex list-none flex-col gap-2 p-0">
                    {Object.entries(landCoverColors).map(([label, color]) => <li key={label} className="grid grid-cols-[36px_minmax(0,1fr)] items-center gap-3"><span aria-hidden="true" className="h-2 w-full rounded-sm" style={{ backgroundColor: color }} /><span>{label}</span></li>)}
                  </ul>
                ) : (
                  <>
                    {layer.id !== "susceptibility" && <p className="text-[12px] leading-4 text-neutral-500">Sampel skala relatif wilayah yang ditampilkan.</p>}
                    <ul className="m-0 flex list-none flex-col gap-2 p-0">
                      {relativeLabels.map((label, index) => {
                        const fraction = index / (relativeLabels.length - 1);
                        const color = layer.id === "susceptibility" ? classColors[index] : layer.id === "dem"
                          ? `hsl(${120 - fraction * 100} 45% ${80 - fraction * 45}%)`
                          : `hsl(215 80% ${92 - fraction * 57}%)`;
                        return <li key={label} className="grid grid-cols-[36px_minmax(0,1fr)] items-center gap-3"><span aria-hidden="true" className="h-2 w-full rounded-sm" style={{ backgroundColor: color }} /><span>{layer.id === "susceptibility" ? classLabels[index] : label}</span></li>;
                      })}
                    </ul>
                  </>
                )}
              </section>
            ))}
          </div>
      </div>
      </div>
    </aside>
  );
}

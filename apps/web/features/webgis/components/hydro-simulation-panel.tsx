"use client";

import { useMemo, useState } from "react";
import {
  IconChevronDown,
  IconCurrentLocation,
  IconLoader2,
  IconMap,
  IconPlayerPause,
  IconPlayerPlay,
  IconRoute,
  IconX,
} from "@tabler/icons-react";
import { useReducedMotion } from "framer-motion";
import { RadioGroup } from "radix-ui";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { RegionFilter } from "@/components/ui/region-filter";
import { useRegionSelection } from "@/features/regions/region-selection";
import type { SelectedSimRegion } from "@/features/simulation/map-simulation-layer";
import {
  describeClickedPointSimulation,
  type SimulationMode,
  type SimulationParams,
  type SimulationScope,
  type SimulationStats,
} from "@/features/simulation/terrain-pack";

const floodPresets = [
  { label: "Ringan", value: 1.5 },
  { label: "Sedang", value: 3.5 },
  { label: "Ekstrem", value: 7.0 },
];

const slopeThresholds = [
  { label: "Sensitif", value: 14 },
  { label: "Normal", value: 18 },
  { label: "Kuat", value: 24 },
];

const scenarioOptions = [
  { value: "flood", label: "Banjir (DEM)" },
  { value: "landslide", label: "Longsor (Lereng)" },
] as const;

function formatCompactPopulation(count: number): string {
  if (count >= 1_000_000) {
    return `~${(count / 1_000_000).toLocaleString("id-ID", { maximumFractionDigits: 2 })} jt jiwa`;
  }
  return `~${count.toLocaleString("id-ID")} jiwa`;
}

export function HydroSimulationPanel({
  open,
  drawer,
  mode,
  params,
  paused,
  hasTarget,
  selectedRegion,
  stats,
  safeEvacNote,
  locatingUser = false,
  onLocateForSimulation,
  onModeChange,
  onScopeChange,
  onParamsChange,
  onTogglePause,
  onFindSafeEvac,
  onPickExample,
  onResetRegion,
  onClose,
}: {
  open: boolean;
  drawer: boolean;
  mode: SimulationMode;
  scope: SimulationScope;
  params: SimulationParams;
  paused: boolean;
  hasTarget: boolean;
  selectedRegion: SelectedSimRegion | null;
  stats: SimulationStats | null;
  safeEvacNote: string | null;
  locatingUser?: boolean;
  onLocateForSimulation?: () => void;
  onModeChange: (mode: SimulationMode) => void;
  onScopeChange: (scope: SimulationScope) => void;
  onParamsChange: (patch: Partial<SimulationParams>) => void;
  onTogglePause: () => void;
  onFindSafeEvac: () => void;
  onPickExample: (regencyId: number, districtId: number | null) => void;
  onResetRegion: () => void;
  onClose: () => void;
}) {
  const reduced = useReducedMotion();
  const { tree, toMapIds } = useRegionSelection();
  const [regionMenuOpen, setRegionMenuOpen] = useState(false);
  const [panelViewport, setPanelViewport] = useState<HTMLDivElement | null>(null);

  const regencyNodes = useMemo(
    () => tree.flatMap((root) => (root.children?.length ? root.children : [root])),
    [tree],
  );
  const selectedTreeId = useMemo(() => {
    if (!selectedRegion) return null;
    const targetMapId = selectedRegion.districtId !== null
      ? `${selectedRegion.regencyId}/${selectedRegion.districtId}`
      : `${selectedRegion.regencyId}`;
    for (const regency of regencyNodes) {
      if ((toMapIds([regency.id])[0] ?? "") === targetMapId) return regency.id;
      for (const district of regency.children ?? []) {
        if ((toMapIds([district.id])[0] ?? "") === targetMapId) return district.id;
      }
    }
    return null;
  }, [regencyNodes, selectedRegion, toMapIds]);

  function handleRegionFilterChange(nextIds: string[]) {
    const picked = nextIds[0];
    if (!picked) {
      onResetRegion();
      setRegionMenuOpen(false);
      return;
    }
    const mapped = toMapIds([picked])[0] ?? "";
    const [rStr, dStr] = mapped.split("/");
    const regencyId = Number(rStr);
    const districtId = dStr ? Number(dStr) : null;
    if (!Number.isSafeInteger(regencyId) || regencyId <= 0) return;
    onScopeChange(districtId !== null ? "district" : "regency");
    onPickExample(regencyId, districtId);
    setRegionMenuOpen(false);
  }

  const affectedAreaKm2 = stats
    ? stats.affectedAreaKm2.toLocaleString("id-ID", { maximumFractionDigits: 1 })
    : "—";
  const affectedPct = stats
    ? stats.affectedPct.toLocaleString("id-ID", { maximumFractionDigits: 1 })
    : null;
  const affectedBuildings = stats ? `~${stats.affectedBuildings.toLocaleString("id-ID")} unit` : "—";
  const affectedPopulationText = stats ? formatCompactPopulation(stats.affectedPopulation) : null;

  const pointAssessment =
    selectedRegion && selectedRegion.pointSample
      ? describeClickedPointSimulation(selectedRegion.pointSample, selectedRegion.raster.p10DemM, mode, params)
      : null;

  const hasEvacOrigin = Boolean(selectedRegion?.clickedPoint || stats?.focusCenter);

  return (
    <section
      id="gis-hydro-simulation-panel"
      role="dialog"
      aria-modal="false"
      aria-labelledby="gis-sim-title"
      aria-describedby="gis-sim-description"
      data-hidden={!open}
      aria-hidden={!open}
      inert={!open}
      className={`gis-sim-panel gis-popover @container absolute z-2 flex flex-col overflow-hidden rounded-2xl border border-border bg-card py-4 pr-4 text-card-foreground [--sb-size:5px] [--sb-thumb-color:#8EC5FF] min-[1000px]:top-18 min-[1000px]:left-4 min-[1000px]:w-[min(392px,calc(100vw-32px))] min-[1000px]:max-h-[calc(100%-134px)] ${
        regionMenuOpen && !selectedRegion ? "min-[1000px]:h-[calc(100%-134px)] max-[999px]:h-full" : ""
      }`}
    >
      <div aria-hidden="true" className="gis-sim-grip mb-2 h-1 w-10 shrink-0 self-center rounded-full bg-neutral-300 min-[1000px]:hidden" />
      <div ref={setPanelViewport} className="min-h-0 grow overflow-y-auto overscroll-contain pl-[calc(16px_-_var(--sb-size))] [scrollbar-gutter:stable] [direction:rtl]">
      <div dir="ltr" className="flex flex-col gap-4">
      <header className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1">
        <h2 id="gis-sim-title" className="text-2xl leading-8 font-medium">
          Simulasi Peta
        </h2>
        <div className="flex min-h-8 shrink-0 items-center gap-1">
          {!reduced && selectedRegion && (
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              className="text-neutral-600"
              aria-pressed={paused}
              aria-label={paused ? "Putar animasi simulasi" : "Jeda animasi simulasi"}
              title={paused ? "Putar animasi" : "Jeda animasi"}
              onClick={onTogglePause}
            >
              {paused ? (
                <IconPlayerPlay className="size-4" aria-hidden="true" />
              ) : (
                <IconPlayerPause className="size-4" aria-hidden="true" />
              )}
            </Button>
          )}
          {hasTarget && (
            <Button
              type="button"
              variant="link"
              size="sm"
              className="text-red-500 no-underline hover:text-red-600 hover:no-underline"
              aria-label="Reset daerah simulasi"
              onClick={onResetRegion}
            >
              Reset
            </Button>
          )}
          <Button type="button" variant="ghost" size="icon-sm" className="size-11 text-neutral-600 min-[1000px]:hidden" aria-label="Tutup simulasi" onClick={() => { setRegionMenuOpen(false); onClose(); }}>
            <IconX className="size-5" aria-hidden="true" />
          </Button>
        </div>
        <p id="gis-sim-description" className="col-span-full text-xs text-neutral-600">
          Model edukatif berbasis elevasi dan lereng. Hasil berupa estimasi.
        </p>
      </header>

      <div className="flex flex-col gap-3">
        <fieldset className="min-w-0">
          <legend id="gis-sim-kind" className="mb-1.5 text-sm font-medium text-blue-500">Jenis simulasi</legend>
          <RadioGroup.Root
            aria-labelledby="gis-sim-kind"
            orientation="horizontal"
            loop
            value={mode}
            onValueChange={(value) => {
              if (value !== mode && (value === "flood" || value === "landslide")) onModeChange(value);
            }}
            className="grid h-[50px] grid-cols-2 gap-2 rounded-2xl border border-blue-500 bg-blue-100 p-2"
          >
            {scenarioOptions.map(({ value, label }) => (
              <RadioGroup.Item
                key={value}
                value={value}
                onFocus={() => {
                  if (value !== mode) onModeChange(value);
                }}
                className="inline-flex h-8 cursor-pointer items-center justify-center rounded-lg bg-transparent p-2 text-xs leading-4 font-semibold text-neutral-500 transition-colors hover:text-neutral-700 data-[state=checked]:bg-blue-500 data-[state=checked]:text-white motion-reduce:transition-none"
              >
                {label}
              </RadioGroup.Item>
            ))}
          </RadioGroup.Root>
        </fieldset>
        <div className="flex flex-col gap-1.5">
          <span className="text-sm font-medium text-blue-500">Wilayah simulasi</span>
          <Popover open={regionMenuOpen} onOpenChange={setRegionMenuOpen}>
            <PopoverTrigger asChild>
              <Button
                type="button"
                variant={selectedRegion ? "outline" : "filter"}
                className="w-full justify-between rounded-2xl px-3 font-medium! active:scale-100"
                aria-label="Pilih wilayah simulasi"
              >
                <span className="flex min-w-0 items-center gap-2">
                  <IconMap className="size-5 shrink-0" aria-hidden="true" />
                  <span className={`min-w-0 truncate ${selectedRegion ? "font-semibold" : "font-medium"}`}>
                    {selectedRegion ? selectedRegion.title : "Pilih kabupaten/kota atau kecamatan"}
                  </span>
                </span>
                <IconChevronDown className="size-4 shrink-0" aria-hidden="true" />
              </Button>
            </PopoverTrigger>
            <PopoverContent
              align="start"
              side={drawer ? "top" : "bottom"}
              avoidCollisions={drawer}
              collisionBoundary={panelViewport ?? undefined}
              className="w-[var(--radix-popover-trigger-width)] max-w-[calc(100vw_-_32px)] rounded-2xl border-0 bg-transparent p-0"
            >
              <RegionFilter
                regions={regencyNodes}
                value={selectedTreeId ? [selectedTreeId] : []}
                onValueChange={handleRegionFilterChange}
                singleSelect
                showTitle={false}
                className="h-[max(0px,var(--radix-popover-content-available-height))] max-h-none [&>div]:flex-1"
              />
            </PopoverContent>
          </Popover>
          {onLocateForSimulation && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="w-full justify-center rounded-2xl"
              disabled={locatingUser}
              onClick={onLocateForSimulation}
            >
              {locatingUser ? (
                <IconLoader2 className="size-4 animate-spin" aria-hidden="true" />
              ) : (
                <IconCurrentLocation className="size-4 text-[var(--gis-blue)]" aria-hidden="true" />
              )}
              <span>{locatingUser ? "Mendeteksi lokasi aktual..." : "Gunakan Lokasi Saya"}</span>
            </Button>
          )}
        </div>
      </div>

      {selectedRegion && (
        <div className="flex flex-col gap-4 border-t border-border pt-4">
          <div className="flex flex-col gap-2">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0 basis-full @min-[500px]:basis-auto @min-[500px]:flex-1">
                <h3 className="text-base font-medium">{selectedRegion.title}</h3>
                <p className="text-xs text-neutral-600">{selectedRegion.subtitle}</p>
              </div>

              {hasEvacOrigin && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="w-full rounded-2xl"
                  onClick={onFindSafeEvac}
                >
                  <IconRoute className="size-4" aria-hidden="true" />
                  <span>Evakuasi Aman</span>
                </Button>
              )}
            </div>

            {pointAssessment && (
              <p
                className={`text-xs leading-4 font-medium ${
                  pointAssessment.status === "hazard"
                    ? mode === "flood"
                      ? "text-[var(--accent-foreground)]"
                      : "text-[#c2410c]"
                    : "text-[#15803d]"
                }`}
              >
                {pointAssessment.summary}
              </p>
            )}
            {safeEvacNote && (
              <p className="rounded-lg bg-accent px-3 py-2 text-xs text-accent-foreground" role="status">
                {safeEvacNote}
              </p>
            )}
          </div>

          <dl className="grid grid-cols-2 gap-2 tabular-nums @min-[480px]:grid-cols-3">
            <Card className="min-w-0 p-3">
              <dt className="text-xs text-neutral-600">
                {mode === "flood" ? "Estimasi genangan" : "Zona rawan lereng"}
              </dt>
              <dd className="mt-1 text-base font-medium">{stats ? `${affectedAreaKm2} km²` : affectedAreaKm2}</dd>
              {affectedPct !== null && <dd className="text-xs text-neutral-600">{affectedPct}% dari wilayah</dd>}
            </Card>

            <Card className="min-w-0 p-3">
              <dt className="text-xs text-neutral-600">Bangunan &amp; penduduk</dt>
              <dd className="mt-1 text-base font-medium">{affectedBuildings}</dd>
              {affectedPopulationText && <dd className="text-xs text-neutral-600">{affectedPopulationText}</dd>}
            </Card>

            <Card className="col-span-2 min-w-0 p-3 @min-[480px]:col-span-1">
              <dt className="text-xs text-neutral-600">Elevasi &amp; lereng maks.</dt>
              <dd className="mt-1 text-base font-medium">
                {Math.round(selectedRegion.raster.minDemM).toLocaleString("id-ID")} s.d.{" "}
                {Math.round(selectedRegion.raster.maxDemM).toLocaleString("id-ID")} m
              </dd>
              <dd className="text-xs text-neutral-600">
                {selectedRegion.raster.maxSlopeDeg.toLocaleString("id-ID", {
                  minimumFractionDigits: 1,
                  maximumFractionDigits: 1,
                })}°
              </dd>
            </Card>
          </dl>

          {mode === "flood" ? (
            <div className="flex flex-col gap-3 rounded-xl border border-border p-3">
              <div className="flex flex-col gap-2">
                <label htmlFor="gis-sim-water" className="text-sm font-medium">
                  Kenaikan muka air:{" "}
                  <strong className="font-semibold text-neutral-900 tabular-nums">
                    +{params.waterRiseM.toLocaleString("id-ID", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} m
                  </strong>
                </label>
                <div className="grid w-full grid-cols-3 gap-2" role="group" aria-label="Preset kenaikan muka air">
                  {floodPresets.map((preset) => {
                    const active = Math.abs(params.waterRiseM - preset.value) < 0.05;
                    return (
                      <Button
                        key={preset.value}
                        type="button"
                        size="sm"
                        className="w-full"
                        variant={active ? "default" : "outline"}
                        aria-pressed={active}
                        onClick={() => onParamsChange({ waterRiseM: preset.value })}
                      >
                        {preset.label}
                      </Button>
                    );
                  })}
                </div>
              </div>
              <input
                id="gis-sim-water"
                name="sim-water-rise"
                type="range"
                min={0.5}
                max={12.0}
                step={0.5}
                value={params.waterRiseM}
                onChange={(event) => onParamsChange({ waterRiseM: Number(event.target.value) })}
                className="h-5 w-full cursor-pointer accent-primary"
              />
              <div className="flex flex-wrap items-center gap-4 text-xs text-neutral-600">
                <span className="inline-flex items-center gap-1.5">
                  <span className="size-2.5 rounded-xs bg-[#38BDF8]" aria-hidden="true" />
                  Dangkal (&lt;0,5 m)
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="size-2.5 rounded-xs bg-[#2563EB]" aria-hidden="true" />
                  Sedang (0,5 s.d. 2 m)
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="size-2.5 rounded-xs bg-[#1E3A8A]" aria-hidden="true" />
                  Dalam (&gt;2 m)
                </span>
              </div>
            </div>
          ) : (
            <div className="flex flex-col gap-3 rounded-xl border border-border p-3">
              <label htmlFor="gis-sim-rain" className="text-sm font-medium">
                Hujan pemicu:{" "}
                <strong className="font-semibold text-neutral-900 tabular-nums">
                  {params.triggerRainMmDay} mm/hari
                </strong>
              </label>
              <input
                id="gis-sim-rain"
                name="sim-trigger-rain"
                type="range"
                min={40}
                max={220}
                step={10}
                value={params.triggerRainMmDay}
                onChange={(event) => onParamsChange({ triggerRainMmDay: Number(event.target.value) })}
                className="h-5 w-full cursor-pointer accent-primary"
              />
              <div className="flex flex-col gap-2" role="group" aria-label="Ambang kemiringan lereng">
                <span className="text-sm font-medium">
                  Ambang lereng:{" "}
                  <strong className="font-semibold text-neutral-900 tabular-nums">
                    {params.criticalSlopeDeg}°
                  </strong>
                </span>
                <div className="grid grid-cols-3 gap-2">
                  {slopeThresholds.map(({ label, value }) => (
                    <Button
                      key={value}
                      type="button"
                      size="sm"
                      className="w-full"
                      variant={params.criticalSlopeDeg === value ? "default" : "outline"}
                      aria-pressed={params.criticalSlopeDeg === value}
                      onClick={() => onParamsChange({ criticalSlopeDeg: value })}
                    >
                      {label}
                    </Button>
                  ))}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-4 text-xs text-neutral-600">
                <span className="inline-flex items-center gap-1.5">
                  <span className="size-2.5 rounded-xs bg-status-medium" aria-hidden="true" />
                  Waspada
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="size-2.5 rounded-xs bg-status-high" aria-hidden="true" />
                  Siaga
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="size-2.5 rounded-xs bg-status-very-high" aria-hidden="true" />
                  Kritis
                </span>
              </div>
            </div>
          )}
        </div>
      )}
      </div>
      </div>
    </section>
  );
}

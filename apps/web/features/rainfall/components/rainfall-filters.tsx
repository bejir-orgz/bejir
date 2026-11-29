"use client";

import { useState } from "react";

import { IconAlertTriangle, IconCalendarWeek, IconSearch } from "@tabler/icons-react";
import { RegionFilterPopover as RainfallRegionFilter } from "@/components/shared/region-filter-popover";
import { Button } from "@/components/ui/button";
import { CategoryFilter } from "@/components/ui/category-filter";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { CalendarMonth, calendarMonths } from "@/components/ui/calendar-month";
import type { RainfallFilters } from "../types";

export { RainfallRegionFilter };

export function RainfallFiltersBar({ filters, regions, classificationOptions, year, years, monthlyAvailable, onYearChange, onChange }: { filters: RainfallFilters; regions: string[]; classificationOptions: string[]; year: number; years: readonly number[]; monthlyAvailable: boolean; onYearChange: (year: number) => void; onChange: (filters: RainfallFilters) => void }) {
  const [monthOpen, setMonthOpen] = useState(false);
  return <div className="rainfall-filters flex gap-4 max-[900.01px]:flex-wrap max-[900.01px]:gap-2">
    <Popover open={monthOpen} onOpenChange={setMonthOpen}>
      <PopoverTrigger asChild><Button disabled={!monthlyAvailable} variant={filters.month ? "outline" : "filter"} className="rainfall-filter rounded-2xl" data-active={!!filters.month}><IconCalendarWeek className="size-6" /><span>{filters.month ? `${calendarMonths[Number(filters.month) - 1]}${year ? ` ${year}` : ""}` : "Tanggal"}</span></Button></PopoverTrigger>
      <PopoverContent align="start" collisionPadding={16} aria-label="Pilih bulan curah hujan" className="w-auto max-h-[min(calc(100dvh-32px),var(--radix-popover-content-available-height))] overflow-y-auto rounded-2xl border-0 bg-transparent p-0">
        <CalendarMonth year={year} years={years} month={filters.month} onYearChange={onYearChange} onMonthChange={(month) => { onChange({ ...filters, month }); setMonthOpen(false); }} />
      </PopoverContent>
    </Popover>
    <RainfallRegionFilter regions={regions} value={filters.regionIds} onChange={(regionIds) => onChange({ ...filters, regionIds })} />
    <Popover><PopoverTrigger asChild><Button disabled={!classificationOptions.length && !filters.classifications.length} variant={!!filters.classifications.length ? "outline" : "filter"} className="rainfall-filter rounded-2xl" data-active={!!filters.classifications.length}><IconAlertTriangle className="size-6" /><span>{filters.classifications.length ? `${filters.classifications.length} klasifikasi` : "Klasifikasi"}</span></Button></PopoverTrigger><PopoverContent align="start" collisionPadding={16} className="w-[497px] max-w-[calc(100vw_-_32px)] rounded-2xl border-0 bg-transparent p-0"><CategoryFilter variant="klasifikasi" options={classificationOptions.map((label) => ({ value: label, label }))} value={filters.classifications} onValueChange={(classifications) => onChange({ ...filters, classifications })} /></PopoverContent></Popover>
    <label className="rainfall-search flex items-center gap-2 flex-1 min-w-45 h-10 rounded-2xl border border-neutral-300 focus-within:border-blue-500 bg-white px-4 text-neutral-600 transition-colors max-[900.01px]:basis-[100%] [&_input]:min-w-0 [&_input]:w-full [&_input]:h-5 [&_input]:p-0 [&_input]:border-0 [&_input]:outline-none [&_input]:shadow-none [&_input]:bg-transparent [&_input]:text-[14px] [&_input]:leading-5 [&_input]:text-neutral-900 [&_input::placeholder]:text-neutral-500 [&_input::placeholder]:opacity-100 [&_input]:focus:outline-none [&_input]:focus-visible:ring-0 [&_input]:focus-visible:border-0"><IconSearch className="size-4 shrink-0 text-neutral-500" aria-hidden="true" /><Input id="rainfall-region-query" name="rainfall-region-query" aria-label="Cari kota/kabupaten atau kecamatan" placeholder="Cari kota/kabupaten atau kecamatan" value={filters.query} onChange={(event) => onChange({ ...filters, query: event.target.value })} /></label>
  </div>;
}

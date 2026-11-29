"use client";

import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import { IconMenu2, IconX } from "@tabler/icons-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetClose, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { webgisNavigation } from "@/config/navigation";
import { RegionSearch } from "@/features/regions/region-search";
import type { RegionNode } from "@/features/webgis/types";
import "./webgis-header.css";

export function WebgisHeader({ mapCanvas = false, onRegionSelect }: { mapCanvas?: boolean; onRegionSelect?: (region: RegionNode) => void }) {
  const pathname = usePathname();
  return (
    <header className="gis-header" data-canvas={mapCanvas}>
      <Link className="gis-brand" href="/" aria-label="SIBAJAWA, kembali ke beranda"><Image className="gis-brand-logo" src="/images/sibajawa-mark.svg" alt="" width={40} height={40} unoptimized /><span><strong>SIBAJAWA</strong><small>Web GIS Bencana Banjir Jawa Barat</small></span></Link>
      <nav aria-label="Navigasi WebGIS">{webgisNavigation.map((item) => (
        <Button asChild variant="ghost" key={item.href} className={`gis-nav-link text-base! leading-6! max-[639px]:text-sm! max-[639px]:leading-5! ${pathname === item.href ? "gis-nav-active font-medium!" : "font-normal!"}`}>
          <Link href={item.href} aria-current={pathname === item.href ? "page" : undefined}>{item.label}</Link>
        </Button>
      ))}</nav>
      <div className="gis-header-actions">
        <RegionSearch onSelect={onRegionSelect} />
        <Sheet>
          <SheetTrigger asChild>
            <Button type="button" variant="outline" size="icon" className="gis-mobile-menu-trigger size-11 shrink-0 rounded-xl text-primary min-[1000px]:hidden" aria-label="Buka menu navigasi WebGIS">
              <IconMenu2 className="size-5" aria-hidden="true" />
            </Button>
          </SheetTrigger>
          <SheetContent aria-describedby={undefined} showCloseButton={false} className="w-[min(320px,calc(100vw-24px))] overflow-y-auto p-4 motion-reduce:animate-none">
            <div className="flex items-center justify-between gap-3">
              <SheetTitle className="text-base font-medium">Navigasi WebGIS</SheetTitle>
              <SheetClose asChild>
                <Button type="button" variant="ghost" size="icon" className="size-11 rounded-xl" aria-label="Tutup menu navigasi WebGIS">
                  <IconX className="size-5" aria-hidden="true" />
                </Button>
              </SheetClose>
            </div>
            <nav aria-label="Navigasi WebGIS" className="flex flex-col gap-1">
              {webgisNavigation.map(({ href, label }) => (
                <SheetClose asChild key={href}>
                  <Link href={href} aria-current={pathname === href ? "page" : undefined} className="flex min-h-11 items-center rounded-xl px-3 text-sm hover:bg-accent aria-[current=page]:bg-primary aria-[current=page]:font-medium aria-[current=page]:text-primary-foreground">
                    {label}
                  </Link>
                </SheetClose>
              ))}
              <SheetClose asChild>
                <Link href="/" className="mt-2 flex min-h-11 items-center rounded-xl border border-border px-3 text-sm text-primary hover:bg-accent">Beranda</Link>
              </SheetClose>
            </nav>
          </SheetContent>
        </Sheet>
        <Button asChild variant="outline" className="gis-home-link font-medium! text-base! leading-6!">
          <Link href="/">Beranda</Link>
        </Button>
      </div>
    </header>
  );
}

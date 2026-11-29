"use client";

import { flexRender, type Table as TableInstance } from "@tanstack/react-table";
import { useSyncExternalStore, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { IconArrowsHorizontal, IconChevronLeft, IconChevronRight, IconDots } from "@tabler/icons-react";
import { getPageItems } from "@/lib/pagination";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCaption, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

const compactPaginationQuery = "(width < 380px)";
const getCompactPagination = () => window.matchMedia(compactPaginationQuery).matches;
const getServerPagination = () => false;
function subscribeToPaginationWidth(callback: () => void) {
  const media = window.matchMedia(compactPaginationQuery);
  media.addEventListener("change", callback);
  return () => media.removeEventListener("change", callback);
}

export function TablePagination<TData>({ table, label }: { table: TableInstance<TData>; label: string }) {
  const compact = useSyncExternalStore(subscribeToPaginationWidth, getCompactPagination, getServerPagination);
  const { pageIndex } = table.getState().pagination;
  const pages = getPageItems(table.getPageCount(), pageIndex, compact);
  const buttonClass = "size-10 rounded-[10px] p-2 text-primary max-[700px]:size-8 max-[700px]:rounded-lg";
  return (
    <nav aria-label={label} className="data-table-pagination">
      <Button variant="ghost" className={cn(buttonClass, "bg-blue-100")} aria-label="Halaman sebelumnya" disabled={!table.getCanPreviousPage()} onClick={() => table.previousPage()}>
        <IconChevronLeft className="size-6" aria-hidden="true" />
      </Button>
      {pages.map((page, index) => page === "ellipsis" ? (
        <span key={`dots-${index}`} className="grid w-8 place-items-center text-primary max-[479.99px]:w-2.5" aria-hidden="true">
          <IconDots className="size-4 max-[479.99px]:size-2.5" />
        </span>
      ) : (
        <Button key={page} variant="ghost" className={cn(buttonClass, "aria-[current=page]:border aria-[current=page]:border-primary")} aria-label={`Halaman ${page}`} aria-current={pageIndex + 1 === page ? "page" : undefined} onClick={() => table.setPageIndex(page - 1)}>
          {page}
        </Button>
      ))}
      <Button variant="ghost" className={cn(buttonClass, "bg-blue-100")} aria-label="Halaman berikutnya" disabled={!table.getCanNextPage()} onClick={() => table.nextPage()}>
        <IconChevronRight className="size-6" aria-hidden="true" />
      </Button>
    </nav>
  );
}

/** Feature containers own row data, sorting/filter state, and local or server pagination. */
export function DataTable<TData>({ table, caption, loading = false, error, className, captionClassName, footer }: {
  table: TableInstance<TData>;
  caption: string;
  loading?: boolean;
  error?: string;
  className?: string;
  captionClassName?: string;
  footer?: ReactNode;
}) {
  const columnCount = Math.max(1, table.getVisibleLeafColumns().length);
  const rows = table.getRowModel().rows;
  const message = loading ? "Memuat data…" : error || (!rows.length ? "Data tidak ditemukan." : "");

  return (
    <div className={cn("space-y-4", className)} aria-busy={loading}>
      <div data-slot="data-table-frame" className="overflow-hidden rounded-2xl border border-border">
        <p className="flex items-center gap-2 px-4 pt-2 text-xs text-muted-foreground min-[1200px]:hidden">
          <IconArrowsHorizontal className="size-4 shrink-0" aria-hidden="true" />
          Geser tabel untuk melihat kolom lainnya
        </p>
        <Table scrollLabel={caption}>
          <TableCaption className={captionClassName}>{caption}</TableCaption>
          <TableHeader>{table.getHeaderGroups().map((group) => (
            <TableRow key={group.id}>{group.headers.map((header) => (
              <TableHead key={header.id} scope="col" colSpan={header.colSpan} aria-sort={header.column.getCanSort() ? header.column.getIsSorted() === "asc" ? "ascending" : header.column.getIsSorted() === "desc" ? "descending" : "none" : undefined}>
                {header.isPlaceholder ? null : flexRender(header.column.columnDef.header, header.getContext())}
              </TableHead>
            ))}</TableRow>
          ))}</TableHeader>
          <TableBody>
            {message ? <TableRow><TableCell colSpan={columnCount} className="h-24 text-center" role={error ? "alert" : "status"}>{message}</TableCell></TableRow> : rows.map((row) => (
              <TableRow key={row.id} data-state={row.getIsSelected() ? "selected" : undefined}>
                {row.getVisibleCells().map((cell) => <TableCell key={cell.id}>{flexRender(cell.column.columnDef.cell, cell.getContext())}</TableCell>)}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      {footer ?? <nav aria-label="Halaman tabel" className="flex items-center justify-end gap-2">
        <span className="text-xs text-muted-foreground">Halaman {table.getState().pagination.pageIndex + 1}{table.getPageCount() >= 0 ? ` dari ${Math.max(1, table.getPageCount())}` : ""}</span>
        <Button variant="outline" size="sm" disabled={loading || Boolean(error) || !table.getCanPreviousPage()} onClick={() => table.previousPage()}><IconChevronLeft className="size-4" aria-hidden="true" />Sebelumnya</Button>
        <Button variant="outline" size="sm" disabled={loading || Boolean(error) || !table.getCanNextPage()} onClick={() => table.nextPage()}>Berikutnya<IconChevronRight className="size-4" aria-hidden="true" /></Button>
      </nav>}
    </div>
  );
}

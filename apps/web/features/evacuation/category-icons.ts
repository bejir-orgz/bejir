import type { Map as MapLibreMap } from "maplibre-gl";
import { normalizeEvacuationCategory, type EvacuationCategoryId } from "./nearby-fallback";

export interface EvacuationCategoryVisual {
  id: EvacuationCategoryId;
  label: string;
  color: string;
  softBg: string;
  softBorder: string;
  iconImageId: string;
}

export const EVACUATION_CATEGORY_META: Record<EvacuationCategoryId, EvacuationCategoryVisual> = {
  kesehatan: {
    id: "kesehatan",
    label: "Kesehatan",
    color: "#dc2626",
    softBg: "#fef2f2",
    softBorder: "#fecaca",
    iconImageId: "evac-icon-kesehatan",
  },
  pendidikan: {
    id: "pendidikan",
    label: "Pendidikan",
    color: "#2563eb",
    softBg: "#eff6ff",
    softBorder: "#bfdbfe",
    iconImageId: "evac-icon-pendidikan",
  },
  ibadah: {
    id: "ibadah",
    label: "Ibadah",
    color: "#15803d",
    softBg: "#f0fdf4",
    softBorder: "#bbf7d0",
    iconImageId: "evac-icon-ibadah",
  },
  umum: {
    id: "umum",
    label: "Umum",
    color: "#475569",
    softBg: "#f8fafc",
    softBorder: "#cbd5e1",
    iconImageId: "evac-icon-umum",
  },
};

export const EVACUATION_CATEGORY_LIST: readonly EvacuationCategoryVisual[] = [
  EVACUATION_CATEGORY_META.kesehatan,
  EVACUATION_CATEGORY_META.pendidikan,
  EVACUATION_CATEGORY_META.ibadah,
  EVACUATION_CATEGORY_META.umum,
];

export function getEvacuationCategoryMeta(raw: string | null | undefined): EvacuationCategoryVisual {
  return EVACUATION_CATEGORY_META[normalizeEvacuationCategory(raw)];
}

/** Draws a crisp 56x56 high-DPI badge icon (rendered at 28x28 CSS px with pixelRatio: 2). */
function renderCategoryIconImageData(meta: EvacuationCategoryVisual): ImageData | null {
  const size = 56;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  const cx = size / 2;
  const cy = size / 2;
  const radius = 21;

  // Soft drop shadow for clear figure-ground separation over 3D buildings and satellite tiles.
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy + 2, radius + 2, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(15, 23, 42, 0.22)";
  ctx.fill();
  ctx.restore();

  // Crisp white outer ring.
  ctx.beginPath();
  ctx.arc(cx, cy, radius + 2.5, 0, Math.PI * 2);
  ctx.fillStyle = "#ffffff";
  ctx.fill();

  // Category colored disc.
  ctx.beginPath();
  ctx.arc(cx, cy, radius - 1.5, 0, Math.PI * 2);
  ctx.fillStyle = meta.color;
  ctx.fill();

  // Crisp white center glyph per category.
  ctx.fillStyle = "#ffffff";
  ctx.strokeStyle = "#ffffff";
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  if (meta.id === "kesehatan") {
    // Medical cross (+)
    ctx.beginPath();
    ctx.roundRect(cx - 4, cy - 11, 8, 22, 2.5);
    ctx.roundRect(cx - 11, cy - 4, 22, 8, 2.5);
    ctx.fill();
  } else if (meta.id === "pendidikan") {
    // Graduation cap (mortarboard + base + tassel)
    ctx.beginPath();
    ctx.moveTo(cx, cy - 10);
    ctx.lineTo(cx + 12, cy - 3.5);
    ctx.lineTo(cx, cy + 3);
    ctx.lineTo(cx - 12, cy - 3.5);
    ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(cx - 7, cy + 1.5);
    ctx.lineTo(cx - 7, cy + 7.5);
    ctx.quadraticCurveTo(cx, cy + 11.5, cx + 7, cy + 7.5);
    ctx.lineTo(cx + 7, cy + 1.5);
    ctx.lineWidth = 2.6;
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(cx + 10.5, cy - 2);
    ctx.lineTo(cx + 10.5, cy + 6.5);
    ctx.lineWidth = 2.2;
    ctx.stroke();
  } else if (meta.id === "ibadah") {
    // Place of worship dome + minaret pinnacle + arched base
    ctx.beginPath();
    ctx.moveTo(cx, cy - 12.5);
    ctx.quadraticCurveTo(cx + 9.5, cy - 6, cx + 9.5, cy + 1);
    ctx.lineTo(cx + 9.5, cy + 9.5);
    ctx.lineTo(cx - 9.5, cy + 9.5);
    ctx.lineTo(cx - 9.5, cy + 1);
    ctx.quadraticCurveTo(cx - 9.5, cy - 6, cx, cy - 12.5);
    ctx.closePath();
    ctx.fill();

    // Small doorway cutout in category color for crisp silhouette readability.
    ctx.fillStyle = meta.color;
    ctx.beginPath();
    ctx.arc(cx, cy + 5, 3.1, Math.PI, 0);
    ctx.lineTo(cx + 3.1, cy + 10);
    ctx.lineTo(cx - 3.1, cy + 10);
    ctx.closePath();
    ctx.fill();
  } else {
    // Public shelter shield + roof gable
    ctx.beginPath();
    ctx.moveTo(cx, cy - 11.5);
    ctx.lineTo(cx + 10, cy - 6.5);
    ctx.lineTo(cx + 10, cy + 1.5);
    ctx.quadraticCurveTo(cx + 10, cy + 8.5, cx, cy + 12);
    ctx.quadraticCurveTo(cx - 10, cy + 8.5, cx - 10, cy + 1.5);
    ctx.lineTo(cx - 10, cy - 6.5);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = meta.color;
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(cx - 4.2, cy + 0.5);
    ctx.lineTo(cx - 1, cy + 3.8);
    ctx.lineTo(cx + 4.8, cy - 2.6);
    ctx.stroke();
  }

  return ctx.getImageData(0, 0, size, size);
}

/** Registers all 4 category badge icons into a MapLibre instance (idempotent). */
export function registerEvacuationIcons(map: MapLibreMap): void {
  for (const meta of EVACUATION_CATEGORY_LIST) {
    if (map.hasImage(meta.iconImageId)) continue;
    const img = renderCategoryIconImageData(meta);
    if (!img) continue;
    map.addImage(meta.iconImageId, img, { pixelRatio: 2 });
  }
}

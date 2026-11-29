import { getEvacuationCategoryMeta } from "@/features/evacuation/category-icons";
import { landCoverTagStyle } from "@/features/geography/land-cover-colors";

export type HoverCardPayload =
  | {
      kind: "evacuation";
      name: string;
      rawCategory: string;
      hint?: string;
    }
  | {
      kind: "river";
      name: string;
      riverType: string;
    }
  | {
      kind: "district";
      districtName: string;
      metricLabel: string;
      metricValue: string;
      metricLayer?: string;
      swatchColor?: string;
    };

export function thematicTooltipValue(value: string, layer?: string, fillColor?: string): Node {
  let style;
  if (value !== "-" && value !== "—") {
    if (layer === "land-cover") style = landCoverTagStyle(value);
    if (layer === "susceptibility" && fillColor) style = { backgroundColor: fillColor, color: "#111111" };
  }
  if (!style) return document.createTextNode(value);

  const tag = document.createElement("span");
  tag.className = "sibajawa-hover-metric-tag";
  Object.assign(tag.style, style);
  tag.textContent = value;
  return tag;
}

/** Builds a clean, XSS-safe structured hover card DOM node for MapLibre Popup and Leaflet Tooltip. */
export function buildMapHoverCardElement(payload: HoverCardPayload): HTMLDivElement {
  const root = document.createElement("div");
  root.className = "sibajawa-hover-card";

  const topRow = document.createElement("div");
  topRow.className = "sibajawa-hover-top";

  const badge = document.createElement("span");
  badge.className = "sibajawa-hover-badge";

  const dot = document.createElement("span");
  dot.className = "sibajawa-hover-dot";
  dot.setAttribute("aria-hidden", "true");

  const badgeText = document.createElement("span");
  const title = document.createElement("div");
  title.className = "sibajawa-hover-title";

  const sub = document.createElement("div");
  sub.className = "sibajawa-hover-sub";

  if (payload.kind === "evacuation") {
    const meta = getEvacuationCategoryMeta(payload.rawCategory);
    dot.style.backgroundColor = meta.color;
    badge.style.backgroundColor = meta.softBg;
    badge.style.borderColor = meta.softBorder;
    badge.style.color = meta.color;
    badgeText.textContent = meta.label;

    title.textContent = payload.name || "Lokasi evakuasi tanpa nama";
    const categoryNote =
      payload.rawCategory && payload.rawCategory.trim().toLowerCase() !== meta.label.toLowerCase()
        ? payload.rawCategory.trim()
        : "";
    sub.textContent = payload.hint
      ? categoryNote
        ? `${categoryNote} · ${payload.hint}`
        : payload.hint
      : categoryNote || "Titik evakuasi terdata";
  } else if (payload.kind === "river") {
    dot.style.backgroundColor = "#0284c7";
    badge.style.backgroundColor = "#f0f9ff";
    badge.style.borderColor = "#bae6fd";
    badge.style.color = "#0369a1";
    badgeText.textContent = "Jaringan Sungai";

    title.textContent = payload.name || "Sungai tanpa nama";
    sub.textContent = payload.riverType || "Jenis sungai belum tersedia";
  } else {
    dot.style.backgroundColor = payload.swatchColor || "#2563eb";
    badge.style.backgroundColor = "#eff6ff";
    badge.style.borderColor = "#bfdbfe";
    badge.style.color = "#1d4ed8";
    badgeText.textContent = "Kecamatan";

    title.textContent = payload.districtName;
    sub.append(`${payload.metricLabel}: `, thematicTooltipValue(payload.metricValue, payload.metricLayer, payload.swatchColor));
  }

  badge.appendChild(dot);
  badge.appendChild(badgeText);
  topRow.appendChild(badge);
  root.appendChild(topRow);
  root.appendChild(title);
  if (sub.textContent) root.appendChild(sub);

  return root;
}

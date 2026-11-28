import { requestBackend } from "../../lib/api/client";
import { formatStraightDistance } from "./nearby-fallback";
import type { RouteRequest, RouteResponse } from "../../lib/api/schemas";

/** Road path to one chosen site, as line strings in lng,lat order. */
export interface SafeRoute {
  lines: [number, number][][];
  distanceM: number;
  durationMinutes: number;
}

type Geometry = { type?: string; coordinates?: unknown; geometry?: unknown; features?: unknown[] };

/** The API answers with a LineString, a MultiLineString or a wrapper around either. */
function toLines(geometry: unknown): [number, number][][] {
  const node = geometry as Geometry | null;
  if (!node || typeof node !== "object") return [];
  if (node.type === "FeatureCollection" && Array.isArray(node.features)) return node.features.flatMap((f) => toLines((f as Geometry)?.geometry));
  if (node.type === "Feature") return toLines(node.geometry);
  const pair = (point: unknown): [number, number] | null => {
    const [lng, lat] = Array.isArray(point) ? point : [];
    return Number.isFinite(lng) && Number.isFinite(lat) ? [lng as number, lat as number] : null;
  };
  const line = (coords: unknown): [number, number][] =>
    (Array.isArray(coords) ? coords.map(pair).filter((p): p is [number, number] => p !== null) : []);
  if (node.type === "LineString") { const l = line(node.coordinates); return l.length > 1 ? [l] : []; }
  if (node.type === "MultiLineString" && Array.isArray(node.coordinates)) return node.coordinates.map(line).filter((l) => l.length > 1);
  return [];
}

/**
 * The simulation already decided *where* is safe by sampling the terrain; this answers
 * *how to get there* over real roads. Returns null when routing cannot answer, so the
 * caller keeps its straight guide rather than losing the destination entirely.
 */
export async function fetchRouteToSite(
  origin: { lat: number; lng: number },
  evacuationSiteId: number,
  signal?: AbortSignal,
): Promise<SafeRoute | null> {
  const payload: RouteRequest = {
    origin_longitude: origin.lng,
    origin_latitude: origin.lat,
    travel_mode: "driving",
    limit: 1,
    evacuation_site_id: evacuationSiteId,
  };
  try {
    const result = await requestBackend<RouteResponse>("/api/v1/evacuation/routes", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload), signal,
    });
    const route = result.routes[0];
    const lines = toLines(route?.geometry);
    if (!route || !lines.length || !Number.isFinite(route.distance_m)) return null;
    return { lines, distanceM: route.distance_m, durationMinutes: route.duration_minutes };
  } catch {
    return null;
  }
}

/** Road distance and drive time, phrased so it is never mistaken for a straight line. */
export function formatRoadRoute(distanceM: number, durationMinutes: number): string {
  const distance = distanceM < 1000
    ? `${Math.round(distanceM).toLocaleString("id-ID")} m`
    : `${(distanceM / 1000).toLocaleString("id-ID", { maximumFractionDigits: 1 })} km`;
  return `${distance} lewat jalan · ${durationMinutes.toLocaleString("id-ID", { maximumFractionDigits: 0 })} menit berkendara`;
}

/**
 * One sentence for both maps. The destination is checked against the simulated terrain,
 * the road path is not, and saying so is the difference between a hint and a false promise.
 */
export function safeEvacNote(
  match: { name: string; elevationM: number | null; distanceM: number },
  road: SafeRoute | null,
): string {
  const elevation = match.elevationM !== null ? ` (${match.elevationM.toLocaleString("id-ID")} mdpl)` : "";
  if (!road) {
    return `Evakuasi aman terdekat: ${match.name}${elevation} · ${formatStraightDistance(match.distanceM)} garis lurus, di luar zona simulasi. Rute jalan belum dapat dihitung.`;
  }
  return `Evakuasi aman terdekat: ${match.name}${elevation} · ${formatRoadRoute(road.distanceM, road.durationMinutes)}. Tujuan di luar zona simulasi; jalurnya belum memperhitungkan genangan.`;
}

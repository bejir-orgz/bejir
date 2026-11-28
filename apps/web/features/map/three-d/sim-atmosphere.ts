import type { Feature, FeatureCollection, Geometry, Polygon, Position } from "geojson";
import type { SimulationMode, SimulationParams } from "@/features/simulation/terrain-pack";

export interface SimulationAtmosphere {
  intensity: number; // 0 (clear daylight) .. 1 (extreme storm)
  skyColor: string;
  horizonColor: string;
  fogColor: string;
  skyHorizonBlend: number;
  atmosphereBlend: number;
  lightIntensity: number;
  rainOpacity: number;
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function lerpHex(hexA: string, hexB: string, t: number): string {
  const k = clamp01(t);
  const a = Number.parseInt(hexA.slice(1), 16);
  const b = Number.parseInt(hexB.slice(1), 16);
  const ar = (a >> 16) & 255;
  const ag = (a >> 8) & 255;
  const ab = a & 255;
  const br = (b >> 16) & 255;
  const bg = (b >> 8) & 255;
  const bb = b & 255;
  const r = Math.round(ar + (br - ar) * k);
  const g = Math.round(ag + (bg - ag) * k);
  const bl = Math.round(ab + (bb - ab) * k);
  return `#${((1 << 24) | (r << 16) | (g << 8) | bl).toString(16).slice(1)}`;
}

/** Computes normalized 0..1 storm intensity from active simulation mode & parameters. */
export function computeSimulationWeatherIntensity(
  active: boolean,
  mode: SimulationMode,
  params: Pick<SimulationParams, "waterRiseM" | "triggerRainMmDay">,
): number {
  if (!active) return 0;
  if (mode === "flood") {
    // 0.5m -> 0.08, 3.5m -> 0.48, 7.0m -> 0.90, >=8.5m -> 1.0
    return clamp01((params.waterRiseM - 0.5) / 7.5);
  }
  // Landslide rain trigger: 40mm -> 0.05, 140mm -> 0.58, 220mm -> 1.0
  return clamp01((params.triggerRainMmDay - 40) / 180);
}

/** Resolves cohesive MapLibre sky, fog, light, and CSS rain intensity for a given storm intensity (0..1). */
export function resolveSimulationAtmosphere(
  active: boolean,
  mode: SimulationMode,
  params: Pick<SimulationParams, "waterRiseM" | "triggerRainMmDay">,
): SimulationAtmosphere {
  const intensity = computeSimulationWeatherIntensity(active, mode, params);
  return {
    intensity,
    skyColor: lerpHex("#8ec5f8", "#5b7496", intensity),
    horizonColor: lerpHex("#e7f2fc", "#b8cadf", intensity),
    fogColor: lerpHex("#e6eff8", "#c5d4e5", intensity),
    skyHorizonBlend: Number((0.45 + intensity * 0.25).toFixed(2)),
    atmosphereBlend: Number((0.42 + intensity * 0.28).toFixed(2)),
    lightIntensity: Number((0.42 - intensity * 0.14).toFixed(2)),
    rainOpacity: intensity < 0.34 ? 0 : Number(clamp01((intensity - 0.34) / 0.66 * 0.42).toFixed(2)),
  };
}

/** Ensures polygon outer ring winding matches GeoJSON hole convention cleanly for world spotlight mask. */
function signedRingArea(ring: Position[]): number {
  let area = 0;
  for (let i = 0; i < ring.length - 1; i++) {
    area += ring[i][0] * ring[i + 1][1] - ring[i + 1][0] * ring[i][1];
  }
  return area / 2;
}

/** Builds a world-covering dimming polygon with holes punched out for every selected region geometry. */
export function buildSpotlightMaskCollection(features: readonly Feature<Geometry>[]): FeatureCollection<Polygon> {
  const holes: Position[][] = [];
  for (const feature of features) {
    const geom = feature.geometry;
    if (geom.type === "Polygon" && geom.coordinates[0] && geom.coordinates[0].length >= 4) {
      const ring = geom.coordinates[0];
      // World outer ring is CCW (+area); holes must be CW (-area).
      holes.push(signedRingArea(ring) > 0 ? [...ring].reverse() : ring);
    } else if (geom.type === "MultiPolygon") {
      for (const poly of geom.coordinates) {
        if (poly[0] && poly[0].length >= 4) {
          const ring = poly[0];
          holes.push(signedRingArea(ring) > 0 ? [...ring].reverse() : ring);
        }
      }
    }
  }

  if (!holes.length) {
    return { type: "FeatureCollection", features: [] };
  }

  const worldRing: Position[] = [
    [-180, -85],
    [180, -85],
    [180, 85],
    [-180, 85],
    [-180, -85],
  ];

  return {
    type: "FeatureCollection",
    features: [
      {
        type: "Feature",
        geometry: {
          type: "Polygon",
          coordinates: [worldRing, ...holes],
        },
        properties: {},
      },
    ],
  };
}

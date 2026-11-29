import type { Feature, MultiPolygon, Polygon, Position } from "geojson";
import { westJavaBoundary } from "./west-java-boundary";

export interface UserLocation {
  lat: number;
  lng: number;
  accuracyM: number;
  insideWestJava: boolean;
  updatedAt: number;
}

export interface UserLocateRequest {
  location: UserLocation;
  intent: "map" | "simulation";
  nonce: number;
}

function pointInRing(lng: number, lat: number, ring: Position[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0];
    const yi = ring[i][1];
    const xj = ring[j][0];
    const yj = ring[j][1];
    const intersects = yi > lat !== yj > lat && lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi;
    if (intersects) inside = !inside;
  }
  return inside;
}

function pointInMultiPolygon(lng: number, lat: number, geometry: MultiPolygon): boolean {
  for (const poly of geometry.coordinates) {
    if (!poly.length || !pointInRing(lng, lat, poly[0])) continue;
    let inHole = false;
    for (let h = 1; h < poly.length; h++) {
      if (pointInRing(lng, lat, poly[h])) {
        inHole = true;
        break;
      }
    }
    if (!inHole) return true;
  }
  return false;
}

/** Checks whether a WGS84 coordinate falls inside the West Java province outline. */
export function isPointInWestJava(lng: number, lat: number): boolean {
  if (!Number.isFinite(lng) || !Number.isFinite(lat)) return false;
  return pointInMultiPolygon(lng, lat, westJavaBoundary.geometry);
}

/** Builds a geographic accuracy circle polygon around a user GPS fix. */
export function buildAccuracyCirclePolygon(
  lng: number,
  lat: number,
  accuracyM: number,
  steps = 40,
): Feature<Polygon> {
  const clampedRadius = Math.max(20, Math.min(2500, Number.isFinite(accuracyM) ? accuracyM : 50));
  const latRad = (lat * Math.PI) / 180;
  const metersPerDegLat = 111_320;
  const metersPerDegLng = Math.max(1e-6, metersPerDegLat * Math.cos(latRad));
  const dLat = clampedRadius / metersPerDegLat;
  const dLng = clampedRadius / metersPerDegLng;

  const ring: Position[] = [];
  for (let i = 0; i <= steps; i++) {
    const theta = (i / steps) * Math.PI * 2;
    ring.push([lng + Math.cos(theta) * dLng, lat + Math.sin(theta) * dLat]);
  }
  return {
    type: "Feature",
    geometry: {
      type: "Polygon",
      coordinates: [ring],
    },
    properties: { accuracyM: clampedRadius },
  };
}

/** Translates browser GeolocationPositionError codes into actionable Indonesian copy. */
export function describeGeolocationError(code: number | null | undefined): string {
  if (code === 1) {
    return "Izin lokasi ditolak. Aktifkan izin lokasi di browser untuk memakai titik aktual.";
  }
  if (code === 2) {
    return "Lokasi aktual belum tersedia. Periksa GPS atau koneksi perangkat Anda.";
  }
  if (code === 3) {
    return "Permintaan lokasi melebihi batas waktu. Coba tekan tombol Lokasi Saya lagi.";
  }
  return "Gagal mendeteksi lokasi aktual. Anda tetap dapat klik titik manual pada peta.";
}

export function formatUserLocationStatus(location: UserLocation, intent: "map" | "simulation"): string {
  const acc = Math.max(1, Math.round(location.accuracyM)).toLocaleString("id-ID");
  if (!location.insideWestJava) {
    return intent === "simulation"
      ? `Lokasi aktual berada di luar Jawa Barat (±${acc} m). Pilih wilayah Jawa Barat di daftar untuk simulasi.`
      : `Lokasi aktual berada di luar Jawa Barat (±${acc} m). Data banjir & evakuasi khusus wilayah Jawa Barat.`;
  }
  return intent === "simulation"
    ? `Lokasi aktual terdeteksi (±${acc} m). Memuat simulasi wilayah sekitar Anda...`
    : `Lokasi aktual terdeteksi (±${acc} m).`;
}

export function getAutoEvacuationOrigin(
  userLocation: UserLocation | null | undefined,
  evacuationEnabled: boolean,
  simulationActive: boolean,
): { lng: number; lat: number } | null {
  if (!evacuationEnabled || simulationActive || !userLocation?.insideWestJava) return null;
  return { lng: userLocation.lng, lat: userLocation.lat };
}

/** Requests the user's current GPS coordinates from the browser Geolocation API. */
export function requestBrowserLocation(): Promise<UserLocation> {
  return new Promise((resolve, reject) => {
    if (typeof navigator === "undefined" || !("geolocation" in navigator)) {
      reject(new Error("Browser ini tidak mendukung deteksi lokasi GPS."));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const lat = position.coords.latitude;
        const lng = position.coords.longitude;
        const accuracyM = Number.isFinite(position.coords.accuracy) ? position.coords.accuracy : 50;
        resolve({
          lat,
          lng,
          accuracyM,
          insideWestJava: isPointInWestJava(lng, lat),
          updatedAt: Date.now(),
        });
      },
      (error) => {
        reject(new Error(describeGeolocationError(error.code)));
      },
      {
        enableHighAccuracy: true,
        timeout: 10000,
        maximumAge: 30000,
      },
    );
  });
}

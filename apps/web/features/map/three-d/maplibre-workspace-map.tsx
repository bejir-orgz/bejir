"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type {
  CanvasSource,
  ExpressionSpecification,
  GeoJSONSource,
  LngLatBoundsLike,
  Map as MapLibreMap,
  MapMouseEvent,
  Popup,
} from "maplibre-gl";
import type { Feature, FeatureCollection, Geometry, MultiPolygon, Polygon } from "geojson";
import {
  IconCompass,
  IconCurrentLocation,
  IconFocusCentered,
  IconLoader2,
  IconMaximize,
  IconMinus,
  IconPlus,
} from "@tabler/icons-react";
import { Button } from "@/components/ui/button";
import { westJavaBasemap } from "../basemap";
import { westJavaBoundary, westJavaBoundaryColor, westJavaBoundaryWidth } from "../west-java-boundary";
import {
  buildAccuracyCirclePolygon,
  getAutoEvacuationOrigin,
  type UserLocateRequest,
  type UserLocation,
} from "../user-location";
import {
  ensureContourProtocol,
  installNatural3DLayers,
  MAPLIBRE_IDS,
  OPENFREEMAP_LIBERTY_STYLE,
} from "./natural-style";
import { buildSpotlightMaskCollection, resolveSimulationAtmosphere } from "./sim-atmosphere";
import { buildMapHoverCardElement } from "../hover-tooltip";
import type { ThematicCollection, ThematicProperties } from "@/features/geography/thematic-geometry";
import { isRegionSelected } from "@/features/webgis/region-tree";
import { landCoverColor } from "@/features/geography/land-cover-colors";
import { classColors, classLabels } from "@/features/geography/aggregation";
import type { EvacuationSite } from "@/features/evacuation/types";
import { EVACUATION_CATEGORY_META, registerEvacuationIcons } from "@/features/evacuation/category-icons";
import {
  fetchNearestEvacuationSite,
  formatStraightDistance,
  normalizeEvacuationCategory,
} from "@/features/evacuation/nearby-fallback";
import { fetchRouteToSite, safeEvacNote, type SafeRoute } from "@/features/evacuation/safe-route";
import { riverTileMaxZoom, riverTileMinZoom, riverTileTemplate, riverVillageStatus } from "@/features/rivers/tiles";
import type { RiverMode } from "@/features/rivers/use-river-mode";
import { riverViewportLoader } from "@/features/rivers/viewport";
import { requestBackend } from "@/lib/api/client";
import type { RouteRequest, RouteResponse } from "@/lib/api/schemas";
import { useRegionSelection } from "@/features/regions/region-selection";
import type { SelectedSimRegion } from "@/features/simulation/map-simulation-layer";
import {
  computeSimulationStats,
  findNearestSafeEvacuationSite,
  geometryBounds,
  loadTerrainPack,
  pointInGeometry,
  rasterizeGeometryMask,
  renderSimulationToImageData,
  samplePointMetrics,
  type DebrisSeed,
  type RegionRasterMask,
  type SimulationMode,
  type SimulationParams,
  type SimulationScope,
  type SimulationStats,
  type TerrainPack,
} from "@/features/simulation/terrain-pack";
import "maplibre-gl/dist/maplibre-gl.css";

const thematicLabels: Record<string, string> = {
  rainfall: "Parameter rata-rata hujan",
  dem: "Rata-rata elevasi",
  susceptibility: "Kelas kerawanan",
  "land-cover": "Tutupan lahan dominan",
};

const emptyCollection: FeatureCollection = { type: "FeatureCollection", features: [] };
const westJavaSpotlightMask = buildSpotlightMaskCollection([westJavaBoundary]);
const provinceSpotlightOpacity: ExpressionSpecification = [
  "interpolate",
  ["linear"],
  ["zoom"],
  8.5,
  0.54,
  11.5,
  0.34,
  13.0,
  0.22,
];
const simMaskCache3d = new Map<string, RegionRasterMask>();

interface ProjectedRouteOverlay {
  lines: [number, number][][];
  origin: [number, number];
  dest: [number, number];
  color: string;
  dashed: boolean;
  destLabel: string;
}

/** Extracts coordinate chains from GeoJSON route geometry for screen-space 3D projection above buildings. */
function extractLineChains(geometry: Geometry): [number, number][][] {
  if (geometry.type === "LineString") {
    return [geometry.coordinates.map((pt) => [pt[0], pt[1]])];
  }
  if (geometry.type === "MultiLineString") {
    return geometry.coordinates.map((line) => line.map((pt) => [pt[0], pt[1]]));
  }
  return [];
}

/** Subdivides a straight guide line so map.project() follows 3D hill curvature cleanly above rooftops. */
function sampleGuideLine(origin: [number, number], dest: [number, number], steps = 16): [number, number][] {
  const pts: [number, number][] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    pts.push([origin[0] + (dest[0] - origin[0]) * t, origin[1] + (dest[1] - origin[1]) * t]);
  }
  return pts;
}

function thematicFillColor(id: string, row: ThematicProperties, range: [number, number]): string {
  if (id === "susceptibility") {
    return row.kelas_dominan_v2 == null ? "#a3a3a3" : classColors[row.kelas_dominan_v2 - 1] ?? "#a3a3a3";
  }
  if (id === "land-cover") return landCoverColor(row.landcover_dominan);
  const value = id === "dem" ? row.mean_elevasi_m : row.mean_hujan_mm;
  if (value == null) return "#a3a3a3";
  const [min, max] = range;
  const ratio = max === min ? 0.5 : (value - min) / (max - min);
  return id === "dem"
    ? `hsl(${120 - ratio * 100} 45% ${80 - ratio * 45}%)`
    : `hsl(215 80% ${92 - ratio * 57}%)`;
}

function thematicValueText(id: string, row: ThematicProperties): string {
  if (id === "susceptibility") {
    return classLabels[(row.kelas_dominan_v2 ?? 0) - 1] ?? "-";
  }
  if (id === "land-cover") {
    return row.landcover_dominan || "-";
  }
  if (id === "dem") {
    return row.mean_elevasi_m == null
      ? "-"
      : `${row.mean_elevasi_m.toLocaleString("id-ID", { maximumFractionDigits: 1 })} mdpl`;
  }
  return row.mean_hujan_mm == null
    ? "-"
    : `${row.mean_hujan_mm.toLocaleString("id-ID", { maximumFractionDigits: 1 })} mm/thn`;
}

function isGeoJsonSource(source: unknown): source is GeoJSONSource {
  return typeof source === "object" && source !== null && "setData" in source;
}

function isCanvasSource(source: unknown): source is CanvasSource {
  return (
    typeof source === "object" &&
    source !== null &&
    "play" in source &&
    "pause" in source &&
    "getCanvas" in source
  );
}

function isGeometry(value: unknown): value is Geometry {
  return (
    typeof value === "object" &&
    value !== null &&
    "type" in value &&
    typeof value.type === "string" &&
    ["Point", "MultiPoint", "LineString", "MultiLineString", "Polygon", "MultiPolygon"].includes(value.type)
  );
}

function boundsOfGeometry(geometry: Geometry): [[number, number], [number, number]] | null {
  let minLng = Infinity;
  let maxLng = -Infinity;
  let minLat = Infinity;
  let maxLat = -Infinity;
  const visitCoord = (coord: number[]) => {
    if (coord.length < 2) return;
    if (coord[0] < minLng) minLng = coord[0];
    if (coord[0] > maxLng) maxLng = coord[0];
    if (coord[1] < minLat) minLat = coord[1];
    if (coord[1] > maxLat) maxLat = coord[1];
  };
  if (geometry.type === "Point") visitCoord(geometry.coordinates);
  else if (geometry.type === "MultiPoint" || geometry.type === "LineString") {
    for (const c of geometry.coordinates) visitCoord(c);
  } else if (geometry.type === "MultiLineString" || geometry.type === "Polygon") {
    for (const ring of geometry.coordinates) for (const c of ring) visitCoord(c);
  } else if (geometry.type === "MultiPolygon") {
    for (const poly of geometry.coordinates) for (const ring of poly) for (const c of ring) visitCoord(c);
  }
  if (!Number.isFinite(minLng) || !Number.isFinite(minLat)) return null;
  return [
    [minLng, minLat],
    [maxLng, maxLat],
  ];
}

interface DebrisParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  tier: 2 | 3;
}

const defaultPitch = 32;
const maxPitch = 68;
const defaultMinZoom = 4;
const [[south, west], [north, east]] = westJavaBasemap.bounds;
const provinceBounds: LngLatBoundsLike = [[west, south], [east, north]];
const [[panSouth, panWest], [panNorth, panEast]] = westJavaBasemap.panBounds;
const panBounds: LngLatBoundsLike = [[panWest, panSouth], [panEast, panNorth]];
const provincePadding = 28;
const mercatorTileSize = 512;
const basemaps = [
  { id: "terrain", label: "Terrain" },
  { id: "street", label: "Peta Jalan" },
  { id: "satellite", label: "Satelit" },
] as const;

export function MapLibreWorkspaceMap({
  onClassicFallback,
  layerIds,
  regionIds,
  evacuationSites,
  evacuationEnabled,
  simulationOpen,
  simMode,
  simScope,
  simParams,
  simTarget,
  userLocation,
  userLocateRequest,
  locatingUser = false,
  onLocateUser,
  onUserRegionDetected,
  safeEvacRequestNonce,
  onSafeEvacNoteChange,
  dataStatus,
  onSelectSimTarget,
  onSimRegionResolved,
  onSimStatsChange,
  onThematicStatus,
  onRegionStatus,
  onRiverStatus,
  riverMode,
  onRouteStatus,
  onSimStatus,
}: {
  onClassicFallback: () => void;
  layerIds: string[];
  regionIds: string[];
  evacuationSites: EvacuationSite[];
  evacuationEnabled: boolean;
  simulationOpen: boolean;
  simMode: SimulationMode;
  simScope: SimulationScope;
  simParams: SimulationParams;
  simTarget: { regencyId: number; districtId: number | null; point: { lat: number; lng: number } | null } | null;
  userLocation?: UserLocation | null;
  userLocateRequest?: UserLocateRequest | null;
  locatingUser?: boolean;
  onLocateUser?: () => void;
  onUserRegionDetected?: (regionId: string, intent: "map" | "simulation") => void;
  safeEvacRequestNonce: number;
  onSafeEvacNoteChange: (note: string | null) => void;
  dataStatus?: { message: string; retry?: () => void };
  onSelectSimTarget: (target: { regencyId: number; districtId: number | null; point: { lat: number; lng: number } | null }) => void;
  onSimRegionResolved: (region: SelectedSimRegion | null) => void;
  onSimStatsChange: (stats: SimulationStats | null) => void;
  onThematicStatus: (status: { message: string; retry?: () => void } | undefined) => void;
  onRegionStatus: (status: { message: string } | undefined) => void;
  onRiverStatus: (status: { message: string; retry?: () => void } | undefined) => void;
  riverMode?: RiverMode;
  onRouteStatus: (status: { message: string } | undefined) => void;
  onSimStatus: (status: { message: string; retry?: () => void } | undefined) => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const metadataRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const libertyLayerIdsRef = useRef<string[]>([]);
  const popupRef = useRef<Popup | null>(null);
  const simCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const routeOverlayRef = useRef<ProjectedRouteOverlay | null>(null);
  const routeCasingPathRef = useRef<SVGPathElement | null>(null);
  const routeStrokePathRef = useRef<SVGPathElement | null>(null);
  const routeFlowPathRef = useRef<SVGPathElement | null>(null);
  const routeOriginCircleRef = useRef<SVGCircleElement | null>(null);
  const routeOriginPulseRef = useRef<SVGCircleElement | null>(null);
  const routeDestGroupRef = useRef<SVGGElement | null>(null);
  const routeDestCircleRef = useRef<SVGCircleElement | null>(null);
  const routeDestPulseRef = useRef<SVGCircleElement | null>(null);
  const routeDestLabelRef = useRef<SVGTextElement | null>(null);
  const routeDestPillRef = useRef<SVGRectElement | null>(null);
  const userDotGroupRef = useRef<SVGGElement | null>(null);
  const userLocationRef = useRef<UserLocation | null>(null);
  const triggerEvacRouteRef = useRef<((lng: number, lat: number) => void) | null>(null);
  const lastHandledLocateNonceRef = useRef<number>(0);
  const lastHandledSimLocateNonceRef = useRef<number>(0);
  const lastHandledRegionLocateNonceRef = useRef<number>(0);
  const syncRouteOverlayRef = useRef<() => void>(() => {});
  const triggerRouteRevealRef = useRef<() => void>(() => {});
  const basemapGroupRef = useRef<HTMLDivElement | null>(null);
  const basemapBtnRefs = useRef<Map<string, HTMLButtonElement>>(new Map());
  const revealStartRef = useRef<number>(0);
  const lastRegionKeyRef = useRef<string | null>(null);

  const [mapReady, setMapReady] = useState(false);
  const [mapError, setMapError] = useState(false);
  const [zoom, setZoom] = useState(8);
  const [minZoom, setMinZoom] = useState(defaultMinZoom);
  const [bearing, setBearing] = useState(0);
  const [recenterTarget, setRecenterTarget] = useState<
    | { kind: "bounds"; bounds: [[number, number], [number, number]]; label: string }
    | { kind: "point"; lng: number; lat: number; label: string }
    | null
  >(null);
  const [showRecenter, setShowRecenter] = useState(false);
  const [basemap, setBasemap] = useState<(typeof basemaps)[number]["id"]>("terrain");
  const [basemapPill, setBasemapPill] = useState<{ left: number; width: number } | null>(null);
  const [is3d, setIs3d] = useState(true);
  const [showContours, setShowContours] = useState(true);
  const [showBuildings3d, setShowBuildings3d] = useState(true);

  const [thematicCollection, setThematicCollection] = useState<ThematicCollection | null>(null);
  const [thematicAttempt, setThematicAttempt] = useState(0);
  const [pack, setPack] = useState<TerrainPack | null>(null);
  const [simAttempt, setSimAttempt] = useState(0);

  const { tree, toMapIds } = useRegionSelection();
  const regencyNames = useMemo(() => {
    const names = new Map<number, string>();
    const regencyNodes = tree.flatMap((root) => (root.children?.length ? root.children : [root]));
    for (const node of regencyNodes) {
      const mapped = toMapIds([node.id])[0];
      const id = Number(mapped);
      if (Number.isSafeInteger(id) && id > 0) names.set(id, node.name);
    }
    return names;
  }, [tree, toMapIds]);

  const activeThematicIds = useMemo(
    () => layerIds.filter((id) => id in thematicLabels),
    [layerIds],
  );
  const simulationActive = simulationOpen || simTarget !== null;
  const needsDistrictCollection =
    activeThematicIds.length > 0 ||
    simulationActive ||
    Boolean(userLocateRequest?.location.insideWestJava);
  const riversEnabled = layerIds.includes("rivers");

  // 1) Initialize MapLibre GL JS with Natural 3D Terrain, Contours, Sky, and 3D Buildings.
  useEffect(() => {
    let cancelled = false;
    let map: MapLibreMap | undefined;
    let observer: ResizeObserver | undefined;

    async function init() {
      if (!containerRef.current) return;
      try {
        const maplibregl = await import("maplibre-gl");
        if (cancelled || !containerRef.current) return;

        const demSource = ensureContourProtocol(maplibregl);
        const instance = new maplibregl.Map({
          container: containerRef.current,
          style: OPENFREEMAP_LIBERTY_STYLE,
          center: [107.62, -6.92],
          zoom: 8.2,
          minZoom: defaultMinZoom,
          maxZoom: 18.5,
          maxBounds: panBounds,
          pitch: defaultPitch,
          maxPitch,
          bearing: 0,
          attributionControl: false,
          canvasContextAttributes: { antialias: true },
        });
        map = instance;
        mapRef.current = instance;
        const nw = maplibregl.MercatorCoordinate.fromLngLat([panWest, panNorth]);
        const se = maplibregl.MercatorCoordinate.fromLngLat([panEast, panSouth]);
        const updateMinZoom = () => {
          const { clientWidth, clientHeight } = instance.getContainer();
          const { top = 0, right = 0, bottom = 0, left = 0 } = instance.getPadding();
          // Keep the viewport within the pan box so the zoom-out button stops at the camera's real limit.
          const scale = Math.max(
            (clientWidth - left - right) / ((se.x - nw.x) * mercatorTileSize),
            (clientHeight - top - bottom) / ((se.y - nw.y) * mercatorTileSize),
          );
          const panBoxZoom = Math.log2(Math.max(2 ** defaultMinZoom, scale));
          instance.setMinZoom(panBoxZoom);
          setMinZoom(panBoxZoom);
        };

        instance.addControl(new maplibregl.AttributionControl({ compact: true }), "bottom-left");
        const attribution = instance.getContainer().querySelector(".maplibregl-ctrl-attrib");
        if (attribution) {
          attribution.classList.add("maplibregl-compact");
          attribution.classList.remove("maplibregl-compact-show");
          attribution.removeAttribute("open");
          metadataRef.current?.append(attribution);
        }
        popupRef.current = new maplibregl.Popup({
          className: "sibajawa-map-popup",
          closeButton: false,
          closeOnClick: false,
          maxWidth: "280px",
          offset: 12,
        });

        instance.on("error", () => {
          // Individual tile timeouts are non-fatal; only fail if style never loads.
        });

        instance.on("load", () => {
          if (cancelled) return;
          registerEvacuationIcons(instance);
          const libertyLayers = instance.getStyle().layers;
          const belowBuildingsId = installNatural3DLayers(instance, demSource, {
            satellite: false,
            showContours: true,
            showBuildings3d: true,
          });
          libertyLayerIdsRef.current = libertyLayers
            .filter((layer) => layer.type !== "background" && instance.getLayoutProperty(layer.id, "visibility") !== "none")
            .map(({ id }) => id);

          // Install Sibajawa domain sources & layers in strict Z-order.
          const addGeoSource = (id: string) => {
            if (!instance.getSource(id)) instance.addSource(id, { type: "geojson", data: emptyCollection });
          };
          addGeoSource(MAPLIBRE_IDS.thematicSource);
          addGeoSource(MAPLIBRE_IDS.simHitSource);
          addGeoSource(MAPLIBRE_IDS.simOutlineSource);
          addGeoSource(MAPLIBRE_IDS.simPointSource);
          if (!instance.getSource(MAPLIBRE_IDS.regionSpotlightSource)) {
            instance.addSource(MAPLIBRE_IDS.regionSpotlightSource, {
              type: "geojson",
              data: westJavaSpotlightMask,
            });
          }
          addGeoSource(MAPLIBRE_IDS.boundarySource);
          addGeoSource(MAPLIBRE_IDS.userAccuracySource);
          addGeoSource(MAPLIBRE_IDS.evacRouteSource);
          addGeoSource(MAPLIBRE_IDS.evacRoutePointsSource);
          addGeoSource(MAPLIBRE_IDS.evacSitesSource);

          // Offscreen simulation canvas mounted directly underneath 3D buildings so water wraps 3D terrain around houses.
          const simCanvas = document.createElement("canvas");
          simCanvas.width = 768;
          simCanvas.height = 615;
          simCanvasRef.current = simCanvas;

          instance.addSource(MAPLIBRE_IDS.simCanvasSource, {
            type: "canvas",
            canvas: simCanvas,
            animate: false,
            coordinates: [
              [106.35, -5.88],
              [108.86, -5.88],
              [108.86, -7.85],
              [106.35, -7.85],
            ],
          });

          instance.addLayer(
            {
              id: MAPLIBRE_IDS.thematicFillLayer,
              type: "fill",
              source: MAPLIBRE_IDS.thematicSource,
              paint: {
                "fill-color": ["coalesce", ["get", "fillColor"], "#a3a3a3"],
                "fill-opacity": 0.68,
              },
            },
            belowBuildingsId,
          );
          instance.addLayer(
            {
              id: MAPLIBRE_IDS.thematicLineLayer,
              type: "line",
              source: MAPLIBRE_IDS.thematicSource,
              paint: {
                "line-color": "#475569",
                "line-width": 0.6,
                "line-opacity": 0.65,
              },
            },
            belowBuildingsId,
          );
          instance.addLayer(
            {
              id: MAPLIBRE_IDS.simHitFillLayer,
              type: "fill",
              source: MAPLIBRE_IDS.simHitSource,
              paint: {
                "fill-color": "#2563eb",
                "fill-opacity": 0.02,
              },
            },
            belowBuildingsId,
          );
          instance.addLayer(
            {
              id: MAPLIBRE_IDS.simHitLineLayer,
              type: "line",
              source: MAPLIBRE_IDS.simHitSource,
              paint: {
                "line-color": "#334155",
                "line-width": 0.65,
                "line-opacity": 0.32,
              },
            },
            belowBuildingsId,
          );
          instance.addLayer(
            {
              id: MAPLIBRE_IDS.simCanvasLayer,
              type: "raster",
              source: MAPLIBRE_IDS.simCanvasSource,
              paint: {
                "raster-opacity": 0.88,
                "raster-fade-duration": 0,
              },
            },
            belowBuildingsId,
          );
          instance.addLayer(
            {
              id: MAPLIBRE_IDS.regionSpotlightLayer,
              type: "fill",
              source: MAPLIBRE_IDS.regionSpotlightSource,
              paint: {
                "fill-color": "#f8fafc",
                "fill-opacity": provinceSpotlightOpacity,
                "fill-opacity-transition": { duration: 280, delay: 0 },
              },
            },
            belowBuildingsId,
          );
          instance.addLayer(
            {
              id: MAPLIBRE_IDS.boundaryFillLayer,
              type: "fill",
              source: MAPLIBRE_IDS.boundarySource,
              paint: {
                "fill-color": "#3b82f6",
                "fill-opacity": 0.08,
              },
            },
            belowBuildingsId,
          );
          instance.addLayer(
            {
              id: MAPLIBRE_IDS.userAccuracyFillLayer,
              type: "fill",
              source: MAPLIBRE_IDS.userAccuracySource,
              paint: {
                "fill-color": "#2563eb",
                "fill-opacity": 0.13,
              },
            },
            belowBuildingsId,
          );
          instance.addLayer(
            {
              id: MAPLIBRE_IDS.userAccuracyLineLayer,
              type: "line",
              source: MAPLIBRE_IDS.userAccuracySource,
              paint: {
                "line-color": "#2563eb",
                "line-width": 1.25,
                "line-opacity": 0.36,
              },
            },
            belowBuildingsId,
          );

          // Upper overlay layers (above 3D buildings so outlines, evacuation routes, and pins remain crisp).
          instance.addSource("west-java-boundary", { type: "geojson", data: westJavaBoundary });
          instance.addLayer({
            id: "west-java-boundary",
            type: "line",
            source: "west-java-boundary",
            layout: { "line-join": "round" },
            paint: {
              "line-color": westJavaBoundaryColor,
              "line-width": westJavaBoundaryWidth,
              "line-dasharray": [2.4, 1.6],
              "line-opacity": 0.85,
            },
          });
          instance.addLayer({
            id: MAPLIBRE_IDS.boundaryLineLayer,
            type: "line",
            source: MAPLIBRE_IDS.boundarySource,
            paint: { "line-color": "#1d4ed8", "line-width": 2.4 },
          });
          instance.addLayer({
            id: MAPLIBRE_IDS.simOutlineCasingLayer,
            type: "line",
            source: MAPLIBRE_IDS.simOutlineSource,
            paint: { "line-color": "#ffffff", "line-width": 3, "line-opacity": 0.72 },
          });
          instance.addLayer({
            id: MAPLIBRE_IDS.simOutlineStrokeLayer,
            type: "line",
            source: MAPLIBRE_IDS.simOutlineSource,
            paint: { "line-color": "#1d4ed8", "line-width": 1.6, "line-opacity": 0.96 },
          });
          // Far-zoom lightweight category dots (< 11.5) transitioning to 4-category badge icons (>= 11.5).
          instance.addLayer({
            id: MAPLIBRE_IDS.evacSitesLayer,
            type: "circle",
            source: MAPLIBRE_IDS.evacSitesSource,
            maxzoom: 11.5,
            paint: {
              "circle-radius": ["interpolate", ["linear"], ["zoom"], 8, 3.6, 11.5, 5.8],
              "circle-color": [
                "match",
                ["get", "categoryId"],
                "kesehatan",
                EVACUATION_CATEGORY_META.kesehatan.color,
                "pendidikan",
                EVACUATION_CATEGORY_META.pendidikan.color,
                "ibadah",
                EVACUATION_CATEGORY_META.ibadah.color,
                EVACUATION_CATEGORY_META.umum.color,
              ],
              "circle-stroke-color": "#ffffff",
              "circle-stroke-width": 1.6,
              "circle-opacity": 0.95,
            },
          });
          instance.addLayer({
            id: MAPLIBRE_IDS.evacSitesIconsLayer,
            type: "symbol",
            source: MAPLIBRE_IDS.evacSitesSource,
            minzoom: 11.5,
            layout: {
              "icon-image": [
                "match",
                ["get", "categoryId"],
                "kesehatan",
                EVACUATION_CATEGORY_META.kesehatan.iconImageId,
                "pendidikan",
                EVACUATION_CATEGORY_META.pendidikan.iconImageId,
                "ibadah",
                EVACUATION_CATEGORY_META.ibadah.iconImageId,
                EVACUATION_CATEGORY_META.umum.iconImageId,
              ],
              "icon-size": ["interpolate", ["linear"], ["zoom"], 11.5, 0.68, 14, 0.84, 17, 0.98],
              "icon-allow-overlap": ["step", ["zoom"], false, 14.5, true],
              "icon-ignore-placement": false,
              "icon-padding": 2,
            },
          });
          instance.addLayer({
            id: MAPLIBRE_IDS.simPointLayer,
            type: "circle",
            source: MAPLIBRE_IDS.simPointSource,
            paint: {
              "circle-radius": 6,
              "circle-color": "#1d4ed8",
              "circle-stroke-color": "#ffffff",
              "circle-stroke-width": 2.5,
            },
          });
          instance.addLayer({
            id: MAPLIBRE_IDS.evacRouteCasingLayer,
            type: "line",
            source: MAPLIBRE_IDS.evacRouteSource,
            layout: { "line-join": "round", "line-cap": "round" },
            paint: { "line-color": "#ffffff", "line-width": 8, "line-opacity": 0.9 },
          });
          instance.addLayer({
            id: MAPLIBRE_IDS.evacRouteLineLayer,
            type: "line",
            source: MAPLIBRE_IDS.evacRouteSource,
            layout: { "line-join": "round", "line-cap": "round" },
            paint: { "line-color": "#2563eb", "line-width": 4.5, "line-opacity": 0.96 },
          });
          instance.addLayer({
            id: MAPLIBRE_IDS.evacRoutePointsLayer,
            type: "circle",
            source: MAPLIBRE_IDS.evacRoutePointsSource,
            paint: {
              "circle-radius": 7.5,
              "circle-color": ["match", ["get", "role"], "dest", "#16a34a", "#ffffff"],
              "circle-stroke-color": ["match", ["get", "role"], "dest", "#ffffff", "#111827"],
              "circle-stroke-width": 2.5,
            },
          });

          instance.resize();
          updateMinZoom();
          instance.fitBounds(provinceBounds, { padding: provincePadding, pitch: defaultPitch, duration: 0 });
          setZoom(instance.getZoom());
          setBearing(instance.getBearing());
          setMapReady(true);
        });

        const syncRouteOverlay = () => {
          const isProjectable = (pt: { x: number; y: number }) =>
            Number.isFinite(pt.x) && Number.isFinite(pt.y) && Math.abs(pt.x) < 8000 && Math.abs(pt.y) < 8000;

          const userDotEl = userDotGroupRef.current;
          const activeUserLoc = userLocationRef.current;
          if (userDotEl) {
            if (activeUserLoc) {
              const uPt = instance.project([activeUserLoc.lng, activeUserLoc.lat]);
              if (isProjectable(uPt)) {
                userDotEl.style.display = "";
                userDotEl.setAttribute("transform", `translate(${uPt.x.toFixed(1)},${uPt.y.toFixed(1)})`);
              } else {
                userDotEl.style.display = "none";
              }
            } else {
              userDotEl.style.display = "none";
            }
          }

          const data = routeOverlayRef.current;
          const casingEl = routeCasingPathRef.current;
          const strokeEl = routeStrokePathRef.current;
          const flowEl = routeFlowPathRef.current;
          const originEl = routeOriginCircleRef.current;
          const originPulseEl = routeOriginPulseRef.current;
          const destGroupEl = routeDestGroupRef.current;
          const destCircleEl = routeDestCircleRef.current;
          const destPulseEl = routeDestPulseRef.current;
          const destLabelEl = routeDestLabelRef.current;
          const destPillEl = routeDestPillRef.current;
          if (!casingEl || !strokeEl || !originEl || !destGroupEl || !destCircleEl) return;

          if (!data || !data.lines.length) {
            casingEl.setAttribute("d", "");
            strokeEl.setAttribute("d", "");
            if (flowEl) flowEl.setAttribute("d", "");
            originEl.style.display = "none";
            if (originPulseEl) originPulseEl.style.display = "none";
            destGroupEl.style.display = "none";
            return;
          }

          let d = "";
          for (const chain of data.lines) {
            let penDown = false;
            for (let i = 0; i < chain.length; i++) {
              const p = instance.project(chain[i]);
              if (!isProjectable(p)) {
                penDown = false;
                continue;
              }
              d += `${penDown ? "L" : "M"}${p.x.toFixed(1)},${p.y.toFixed(1)}`;
              penDown = true;
            }
          }
          casingEl.setAttribute("d", d);
          strokeEl.setAttribute("d", d);
          if (flowEl) flowEl.setAttribute("d", d);
          strokeEl.setAttribute("stroke", data.color);
          if (data.dashed) {
            strokeEl.setAttribute("stroke-dasharray", "8 6");
          } else {
            strokeEl.removeAttribute("stroke-dasharray");
          }

          const oPt = instance.project(data.origin);
          if (isProjectable(oPt)) {
            originEl.style.display = "";
            originEl.setAttribute("cx", oPt.x.toFixed(1));
            originEl.setAttribute("cy", oPt.y.toFixed(1));
            if (originPulseEl) {
              originPulseEl.style.display = "";
              originPulseEl.setAttribute("cx", oPt.x.toFixed(1));
              originPulseEl.setAttribute("cy", oPt.y.toFixed(1));
              originPulseEl.setAttribute("stroke", data.color);
            }
          } else {
            originEl.style.display = "none";
            if (originPulseEl) originPulseEl.style.display = "none";
          }

          const dPt = instance.project(data.dest);
          if (isProjectable(dPt)) {
            destGroupEl.style.display = "";
            destGroupEl.setAttribute("transform", `translate(${dPt.x.toFixed(1)},${dPt.y.toFixed(1)})`);
            destCircleEl.setAttribute("fill", data.color);
            if (destPulseEl) destPulseEl.setAttribute("stroke", data.color);

            if (destLabelEl && destPillEl) {
              if (destLabelEl.textContent !== data.destLabel) {
                destLabelEl.textContent = data.destLabel;
              }
              const measured = destLabelEl.getComputedTextLength();
              const pillW = Math.min(240, Math.max(64, (measured > 0 ? measured : data.destLabel.length * 6.5) + 16));
              destPillEl.setAttribute("x", (-pillW / 2).toFixed(1));
              destPillEl.setAttribute("width", pillW.toFixed(1));
            }
          } else {
            destGroupEl.style.display = "none";
          }
        };
        syncRouteOverlayRef.current = syncRouteOverlay;

        const triggerRouteReveal = () => {
          syncRouteOverlay();
          if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
          const strokeEl = routeStrokePathRef.current;
          const casingEl = routeCasingPathRef.current;
          if (strokeEl && casingEl) {
            const len = strokeEl.getTotalLength();
            if (Number.isFinite(len) && len > 2) {
              const animOpts: KeyframeAnimationOptions = {
                duration: 440,
                easing: "cubic-bezier(0.23, 1, 0.32, 1)",
              };
              const wasDashed = strokeEl.getAttribute("stroke-dasharray");
              if (!wasDashed) {
                strokeEl.animate(
                  [
                    { strokeDasharray: `${len} ${len}`, strokeDashoffset: len },
                    { strokeDasharray: `${len} ${len}`, strokeDashoffset: 0 },
                  ],
                  animOpts,
                );
              } else {
                strokeEl.animate([{ opacity: 0.15 }, { opacity: 1 }], { duration: 300, easing: "ease-out" });
              }
              casingEl.animate(
                [
                  { strokeDasharray: `${len} ${len}`, strokeDashoffset: len },
                  { strokeDasharray: `${len} ${len}`, strokeDashoffset: 0 },
                ],
                animOpts,
              );
            }
          }
          for (const pulseEl of [routeOriginPulseRef.current, routeDestPulseRef.current]) {
            if (!pulseEl) continue;
            pulseEl.classList.remove("gis-route-pulse");
            void pulseEl.getBoundingClientRect();
            pulseEl.classList.add("gis-route-pulse");
          }
        };
        triggerRouteRevealRef.current = triggerRouteReveal;

        const syncCamera = () => {
          if (cancelled) return;
          setZoom(instance.getZoom());
          setBearing(instance.getBearing());
          syncRouteOverlay();
        };
        instance.on("render", syncRouteOverlay);
        instance.on("move", syncRouteOverlay);
        instance.on("resize", syncRouteOverlay);
        instance.on("moveend", syncCamera);
        instance.on("pitchend", syncCamera);
        instance.on("rotateend", syncCamera);

        observer = new ResizeObserver(() => {
          instance.resize();
          updateMinZoom();
        });
        observer.observe(containerRef.current);
      } catch {
        if (!cancelled) setMapError(true);
      }
    }

    void init();
    return () => {
      cancelled = true;
      observer?.disconnect();
      popupRef.current?.remove();
      popupRef.current = null;
      map?.remove();
      mapRef.current = null;
      simCanvasRef.current = null;
      setMapReady(false);
    };
    // MapLibre instance mounts once; layer visibility is updated below.
  }, []);

  // Switch basemaps without replacing the map style or its data layers.
  useEffect(() => {
    const map = mapRef.current;
    if (!mapReady || !map) return;
    const streetVisible = basemap === "street";
    for (const id of libertyLayerIdsRef.current) {
      map.setLayoutProperty(id, "visibility", streetVisible ? "none" : "visible");
    }
    map.setLayoutProperty(MAPLIBRE_IDS.streetLayer, "visibility", streetVisible ? "visible" : "none");
    map.setLayoutProperty(MAPLIBRE_IDS.hillshadeLayer, "visibility", streetVisible ? "none" : "visible");
    map.setLayoutProperty(MAPLIBRE_IDS.satelliteLayer, "visibility", basemap === "satellite" ? "visible" : "none");
  }, [mapReady, basemap]);

  useEffect(() => {
    const map = mapRef.current;
    if (!mapReady || !map) return;
    const contourVis = showContours ? "visible" : "none";
    if (map.getLayer(MAPLIBRE_IDS.contourLinesLayer)) {
      map.setLayoutProperty(MAPLIBRE_IDS.contourLinesLayer, "visibility", contourVis);
    }
    if (map.getLayer(MAPLIBRE_IDS.contourLabelsLayer)) {
      map.setLayoutProperty(MAPLIBRE_IDS.contourLabelsLayer, "visibility", contourVis);
    }
    if (map.getLayer(MAPLIBRE_IDS.buildings3dLayer)) {
      map.setLayoutProperty(
        MAPLIBRE_IDS.buildings3dLayer,
        "visibility",
        showBuildings3d ? "visible" : "none",
      );
    }
  }, [mapReady, showContours, showBuildings3d]);

  // 3) Fetch 627 district collection once when thematic layers or simulation are enabled.
  useEffect(() => {
    if (!needsDistrictCollection || thematicCollection) return;
    const controller = new AbortController();
    const report = simulationActive ? onSimStatus : onThematicStatus;
    report({ message: "Memuat batas 627 kecamatan Jawa Barat..." });
    fetch("/backend/web/spatial/layers", { signal: controller.signal })
      .then(async (res) => {
        if (!res.ok) throw new Error("Layer parameter kecamatan belum dapat dimuat.");
        const data: ThematicCollection = await res.json();
        if (!controller.signal.aborted) {
          setThematicCollection(data);
          report(undefined);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          report({
            message: "Layer parameter kecamatan belum dapat dimuat.",
            retry: () => setThematicAttempt((v) => v + 1),
          });
        }
      });
    return () => {
      controller.abort();
      report(undefined);
    };
  }, [needsDistrictCollection, thematicCollection, thematicAttempt, simulationActive, onSimStatus, onThematicStatus]);

  // 4) Load terrain & building PNG pack once when simulation opens.
  useEffect(() => {
    if (!simulationActive || pack) return;
    let active = true;
    onSimStatus({ message: "Memuat data kontur DEM, lereng, dan bangunan 3D..." });
    loadTerrainPack()
      .then((loaded) => {
        if (active) {
          setPack(loaded);
          onSimStatus(undefined);
        }
      })
      .catch(() => {
        if (active) {
          onSimStatus({
            message: "Data kontur simulasi belum dapat dimuat.",
            retry: () => setSimAttempt((v) => v + 1),
          });
        }
      });
    return () => {
      active = false;
    };
  }, [simulationActive, pack, simAttempt, onSimStatus]);

  // 5) Render Thematic Layers (DEM, Rainfall, Susceptibility, Land Cover) on 3D terrain.
  useEffect(() => {
    const map = mapRef.current;
    if (!mapReady || !map) return;
    const source = map.getSource(MAPLIBRE_IDS.thematicSource);
    if (!isGeoJsonSource(source)) return;

    const topLayerId = activeThematicIds[activeThematicIds.length - 1];
    if (!topLayerId || !thematicCollection) {
      source.setData(emptyCollection);
      return;
    }

    const field = topLayerId === "dem" ? "mean_elevasi_m" : "mean_hujan_mm";
    const values =
      topLayerId === "dem" || topLayerId === "rainfall"
        ? thematicCollection.features
            .map((f) => f.properties[field])
            .filter((v): v is number => v != null)
        : [0, 1];
    const range: [number, number] = [Math.min(...values), Math.max(...values)];

    const features: Feature[] = thematicCollection.features
      .filter(
        ({ properties }) =>
          !regionIds.length || isRegionSelected(regionIds, `${properties.regency_id}/${properties.district_id}`),
      )
      .map((f) => ({
        type: "Feature",
        geometry: f.geometry,
        properties: {
          fillColor: thematicFillColor(topLayerId, f.properties, range),
          districtName: `Kecamatan ${f.properties.district_name || f.properties.district_id}`,
          metricLayer: topLayerId,
          metricLabel: thematicLabels[topLayerId],
          metricValue: thematicValueText(topLayerId, f.properties),
        },
      }));

    source.setData({ type: "FeatureCollection", features });
  }, [mapReady, activeThematicIds, thematicCollection, regionIds]);

  // 6) Render Selected Administrative Boundary Layer + Spotlight Dimming + FlyTo.
  useEffect(() => {
    const map = mapRef.current;
    if (!mapReady || !map) return;
    const source = map.getSource(MAPLIBRE_IDS.boundarySource);
    const spotlightSource = map.getSource(MAPLIBRE_IDS.regionSpotlightSource);
    if (!isGeoJsonSource(source)) return;

    const ids = regionIds.filter((id) => !id.startsWith("!"));
    if (!ids.length) {
      source.setData(emptyCollection);
      if (isGeoJsonSource(spotlightSource)) spotlightSource.setData(westJavaSpotlightMask);
      if (map.getLayer(MAPLIBRE_IDS.regionSpotlightLayer)) {
        map.setPaintProperty(MAPLIBRE_IDS.regionSpotlightLayer, "fill-opacity", provinceSpotlightOpacity);
      }
      const loc = userLocationRef.current;
      setRecenterTarget(loc ? { kind: "point", lng: loc.lng, lat: loc.lat, label: "Lokasi Saya" } : null);
      return;
    }

    const controller = new AbortController();
    onRegionStatus({ message: "Memuat batas wilayah..." });

    Promise.all(
      ids.map(async (id) => {
        const res = await fetch(`/backend/web/geography/boundary?region=${encodeURIComponent(id)}`, {
          signal: controller.signal,
        });
        if (!res.ok) throw new Error("Batas wilayah gagal dimuat.");
        const json: { name: string; geom: unknown } = await res.json();
        return json;
      }),
    )
      .then((rows) => {
        if (controller.signal.aborted) return;
        const features: Feature[] = [];
        let minLng = Infinity;
        let maxLng = -Infinity;
        let minLat = Infinity;
        let maxLat = -Infinity;

        for (const row of rows) {
          if (!isGeometry(row.geom)) continue;
          features.push({ type: "Feature", geometry: row.geom, properties: { name: row.name } });
          const b = boundsOfGeometry(row.geom);
          if (b) {
            minLng = Math.min(minLng, b[0][0]);
            minLat = Math.min(minLat, b[0][1]);
            maxLng = Math.max(maxLng, b[1][0]);
            maxLat = Math.max(maxLat, b[1][1]);
          }
        }
        source.setData({ type: "FeatureCollection", features });
        if (isGeoJsonSource(spotlightSource)) {
          spotlightSource.setData(features.length ? buildSpotlightMaskCollection(features) : westJavaSpotlightMask);
        }
        if (map.getLayer(MAPLIBRE_IDS.regionSpotlightLayer)) {
          map.setPaintProperty(
            MAPLIBRE_IDS.regionSpotlightLayer,
            "fill-opacity",
            features.length ? 0.28 : provinceSpotlightOpacity,
          );
        }
        if (Number.isFinite(minLng) && Number.isFinite(minLat)) {
          const bounds: [[number, number], [number, number]] = [
            [minLng, minLat],
            [maxLng, maxLat],
          ];
          setRecenterTarget({
            kind: "bounds",
            bounds,
            label: rows.length === 1 && rows[0]?.name ? rows[0].name : "wilayah terpilih",
          });
          const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
          map.fitBounds(
            bounds,
            { padding: 52, duration: reduced ? 0 : 800, pitch: Math.min(map.getMaxPitch(), Math.max(36, map.getPitch())) },
          );
        }
        onRegionStatus(undefined);
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          source.setData(emptyCollection);
          if (isGeoJsonSource(spotlightSource)) spotlightSource.setData(westJavaSpotlightMask);
          if (map.getLayer(MAPLIBRE_IDS.regionSpotlightLayer)) {
            map.setPaintProperty(MAPLIBRE_IDS.regionSpotlightLayer, "fill-opacity", provinceSpotlightOpacity);
          }
          onRegionStatus({ message: "Batas wilayah belum dapat dimuat. Pilih ulang wilayah untuk mencoba lagi." });
        }
      });

    return () => {
      controller.abort();
      onRegionStatus(undefined);
    };
  }, [mapReady, regionIds, onRegionStatus]);

  // 7) Render Evacuation Sites (14,338 points with 4 category badge icons & hover metadata).
  useEffect(() => {
    const map = mapRef.current;
    if (!mapReady || !map) return;
    const source = map.getSource(MAPLIBRE_IDS.evacSitesSource);
    if (!isGeoJsonSource(source)) return;
    if (!evacuationEnabled || !evacuationSites.length) {
      source.setData(emptyCollection);
      return;
    }
    const features: Feature[] = evacuationSites.map((site) => ({
      type: "Feature",
      geometry: { type: "Point", coordinates: [site.longitude, site.latitude] },
      properties: {
        categoryId: normalizeEvacuationCategory(site.category),
        siteName: site.name || "Lokasi evakuasi tanpa nama",
        rawCategory: site.category || "",
      },
    }));
    source.setData({ type: "FeatureCollection", features });
  }, [mapReady, evacuationEnabled, evacuationSites]);

  const riverTiles = riversEnabled ? riverTileTemplate(regionIds) : null;
  const riverRegionKey = regionIds.join(",");
  useEffect(() => {
    const map = mapRef.current;
    if (!mapReady || !map || !riversEnabled || riverMode !== "tiles") return;
    if (!riverTiles) {
      onRiverStatus(riverVillageStatus);
      return () => onRiverStatus(undefined);
    }
    const sourceId = MAPLIBRE_IDS.riversSource;
    const layerId = MAPLIBRE_IDS.riversLineLayer;
    const flowLayerId = MAPLIBRE_IDS.riversFlowLayer;
    let failed = false;
    const clearTiles = () => {
      if (map.getLayer(flowLayerId)) map.removeLayer(flowLayerId);
      if (map.getLayer(layerId)) map.removeLayer(layerId);
      if (map.getSource(sourceId)) map.removeSource(sourceId);
    };
    const loadTiles = () => {
      failed = false;
      clearTiles();
      onRiverStatus({ message: "Memuat jaringan sungai..." });
      map.addSource(sourceId, {
        type: "vector",
        tiles: [window.location.origin + riverTiles],
        minzoom: riverTileMinZoom,
        maxzoom: riverTileMaxZoom,
      });
      map.addLayer({
        id: layerId,
        type: "line",
        source: sourceId,
        "source-layer": "rivers",
        paint: { "line-color": "#0284c7", "line-width": 2.2, "line-opacity": 0.9 },
      }, MAPLIBRE_IDS.simHitFillLayer);
      map.addLayer({
        id: flowLayerId,
        type: "line",
        source: sourceId,
        "source-layer": "rivers",
        minzoom: 11,
        paint: {
          "line-color": "#7dd3fc",
          "line-width": 1.45,
          "line-opacity": 0.82,
          "line-dasharray": [0, 4, 3],
        },
      }, MAPLIBRE_IDS.simHitFillLayer);
    };
    const onData = (event: { sourceId?: string; isSourceLoaded?: boolean }) => {
      if (event.sourceId === sourceId && event.isSourceLoaded && !failed) onRiverStatus(undefined);
    };
    const onError = (event: { error: { message: string }; sourceId?: string }) => {
      if (event.sourceId !== sourceId && !event.error.message.includes("/rivers/tiles/")) return;
      failed = true;
      onRiverStatus({ message: "Jaringan sungai belum dapat dimuat.", retry: loadTiles });
    };
    map.on("sourcedata", onData);
    map.on("error", onError);
    loadTiles();
    return () => {
      map.off("sourcedata", onData);
      map.off("error", onError);
      clearTiles();
      onRiverStatus(undefined);
    };
  }, [mapReady, riversEnabled, riverMode, riverTiles, onRiverStatus]);

  useEffect(() => {
    const map = mapRef.current;
    if (!mapReady || !map || !riversEnabled || riverMode !== "geojson") return;
    const sourceId = MAPLIBRE_IDS.riversSource;
    const layerId = MAPLIBRE_IDS.riversLineLayer;
    const flowLayerId = MAPLIBRE_IDS.riversFlowLayer;
    map.addSource(sourceId, { type: "geojson", data: emptyCollection });
    map.addLayer({
      id: layerId,
      type: "line",
      source: sourceId,
      paint: { "line-color": "#0284c7", "line-width": 2.2, "line-opacity": 0.9 },
    }, MAPLIBRE_IDS.simHitFillLayer);
    map.addLayer({
      id: flowLayerId,
      type: "line",
      source: sourceId,
      minzoom: 11,
      paint: {
        "line-color": "#7dd3fc",
        "line-width": 1.45,
        "line-opacity": 0.82,
        "line-dasharray": [0, 4, 3],
      },
    }, MAPLIBRE_IDS.simHitFillLayer);
    const source = map.getSource(sourceId);
    const loader = riverViewportLoader(riverRegionKey ? riverRegionKey.split(",") : [], (data) => {
      if (isGeoJsonSource(source)) source.setData({ type: "FeatureCollection", features: data.features });
    }, onRiverStatus);
    const load = () => {
      const bounds = map.getBounds();
      void loader.load([bounds.getWest(), bounds.getSouth(), bounds.getEast(), bounds.getNorth()]);
    };
    load();
    map.on("moveend", load);
    return () => {
      loader.abort();
      map.off("moveend", load);
      if (map.getLayer(flowLayerId)) map.removeLayer(flowLayerId);
      if (map.getLayer(layerId)) map.removeLayer(layerId);
      if (map.getSource(sourceId)) map.removeSource(sourceId);
      onRiverStatus(undefined);
    };
  }, [mapReady, riversEnabled, riverMode, riverRegionKey, onRiverStatus]);

  // 8b) Gentle animated river current shimmer on zoom >= 11 (throttled ~12fps, pauses offscreen / reduced motion).
  useEffect(() => {
    const map = mapRef.current;
    if (!mapReady || !map || !riversEnabled) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const dashSequence: number[][] = [
      [0, 4, 3],
      [0.5, 4, 2.5],
      [1, 4, 2],
      [1.5, 4, 1.5],
      [2, 4, 1],
      [2.5, 4, 0.5],
      [3, 4, 0],
      [0, 0.5, 3, 3.5],
      [0, 1.5, 3, 2.5],
      [0, 2.5, 3, 1.5],
      [0, 3.5, 3, 0.5],
    ];
    let step = 0;
    let rafId = 0;
    let lastTs = 0;

    const tick = (now: number) => {
      if (!document.hidden && now - lastTs >= 85) {
        lastTs = now;
        if (map.getZoom() >= 11 && map.getLayer(MAPLIBRE_IDS.riversFlowLayer)) {
          step = (step + 1) % dashSequence.length;
          map.setPaintProperty(MAPLIBRE_IDS.riversFlowLayer, "line-dasharray", dashSequence[step]);
        }
      }
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [mapReady, riversEnabled, riverMode]);

  // 8c) Dynamic 3D Sky & Lighting Atmosphere responding smoothly to simulation intensity.
  const simAtmosphere = useMemo(
    () => resolveSimulationAtmosphere(Boolean(simTarget), simMode, simParams),
    [simTarget, simMode, simParams],
  );

  useEffect(() => {
    const map = mapRef.current;
    if (!mapReady || !map) return;
    try {
      map.setSky({
        "sky-color": simAtmosphere.skyColor,
        "sky-horizon-blend": simAtmosphere.skyHorizonBlend,
        "horizon-color": simAtmosphere.horizonColor,
        "horizon-fog-blend": 0.72,
        "fog-color": simAtmosphere.fogColor,
        "fog-ground-blend": 0.85,
        "atmosphere-blend": simAtmosphere.atmosphereBlend,
      });
      map.setLight({
        anchor: "viewport",
        color: simAtmosphere.intensity > 0.5 ? "#dbeafe" : "#ffffff",
        intensity: simAtmosphere.lightIntensity,
      });
    } catch {
      // Style may be reloading; ignore transient sky/light update errors.
    }
  }, [mapReady, simAtmosphere]);

  // Measure sliding active pill behind Terrain / Peta Jalan / Satelit switcher.
  useEffect(() => {
    const updatePill = () => {
      const btn = basemapBtnRefs.current.get(basemap);
      if (!btn) return;
      setBasemapPill({ left: btn.offsetLeft, width: btn.offsetWidth });
    };
    updatePill();
    const group = basemapGroupRef.current;
    if (!group) return;
    const ro = new ResizeObserver(updatePill);
    ro.observe(group);
    return () => ro.disconnect();
  }, [basemap]);

  // 9) Resolve Simulation Target into Raster Mask + Stats.
  const resolvedSim = useMemo<{ region: SelectedSimRegion; geometries: (Polygon | MultiPolygon)[] } | null>(() => {
    if (!thematicCollection || !pack || !simTarget) return null;

    const matching =
      simScope === "district" && simTarget.districtId !== null
        ? thematicCollection.features.filter((f) => f.properties.district_id === simTarget.districtId)
        : thematicCollection.features.filter((f) => f.properties.regency_id === simTarget.regencyId);

    if (!matching.length) return null;

    const effectiveScope: SimulationScope =
      simScope === "district" && simTarget.districtId !== null ? "district" : "regency";
    const key =
      effectiveScope === "district"
        ? `district:${simTarget.districtId}`
        : `regency:${simTarget.regencyId}`;

    const geometries = matching.map((f) => f.geometry);
    let raster = simMaskCache3d.get(key);
    if (!raster) {
      raster = rasterizeGeometryMask(geometries, pack);
      simMaskCache3d.set(key, raster);
    }

    const regencyName = regencyNames.get(simTarget.regencyId) ?? `Kabupaten #${simTarget.regencyId}`;
    const firstProps = matching[0].properties;
    const title =
      effectiveScope === "district"
        ? `Kecamatan ${firstProps.district_name || firstProps.district_id}`
        : regencyName;
    const subtitle =
      effectiveScope === "district"
        ? regencyName
        : `${matching.length} kecamatan · Jawa Barat`;

    const pointSample = simTarget.point
      ? samplePointMetrics(pack, simTarget.point.lat, simTarget.point.lng)
      : null;

    return {
      geometries,
      region: {
        key,
        scope: effectiveScope,
        title,
        subtitle,
        regencyId: simTarget.regencyId,
        districtId: effectiveScope === "district" ? simTarget.districtId : null,
        landcoverLabel: firstProps.landcover_dominan,
        clickedPoint: simTarget.point,
        pointSample,
        raster,
      },
    };
  }, [thematicCollection, pack, simTarget, simScope, regencyNames]);

  useEffect(() => {
    onSimRegionResolved(resolvedSim ? resolvedSim.region : null);
  }, [resolvedSim, onSimRegionResolved]);

  useEffect(() => {
    if (!resolvedSim || !pack) {
      onSimStatsChange(null);
      return;
    }
    const stats = computeSimulationStats(pack, resolvedSim.region.raster, simMode, simParams);
    onSimStatsChange(stats);
  }, [resolvedSim, pack, simMode, simParams, onSimStatsChange]);

  // 10) Sync simulation selectable outlines + selected region highlight + 3D cinematic camera fly-to.
  useEffect(() => {
    const map = mapRef.current;
    if (!mapReady || !map) return;
    const hitSource = map.getSource(MAPLIBRE_IDS.simHitSource);
    const outlineSource = map.getSource(MAPLIBRE_IDS.simOutlineSource);
    const pointSource = map.getSource(MAPLIBRE_IDS.simPointSource);

    if (isGeoJsonSource(hitSource)) {
      hitSource.setData(simulationOpen && thematicCollection ? thematicCollection : emptyCollection);
    }

    if (!resolvedSim) {
      if (isGeoJsonSource(outlineSource)) outlineSource.setData(emptyCollection);
      if (isGeoJsonSource(pointSource)) pointSource.setData(emptyCollection);
      lastRegionKeyRef.current = null;
      return;
    }

    const accent = simMode === "flood" ? "#1d4ed8" : "#c2410c";
    const isRegencyScope = resolvedSim.region.scope === "regency";
    if (map.getLayer(MAPLIBRE_IDS.simOutlineCasingLayer)) {
      map.setPaintProperty(MAPLIBRE_IDS.simOutlineCasingLayer, "line-width", isRegencyScope ? 2 : 4);
      map.setPaintProperty(MAPLIBRE_IDS.simOutlineCasingLayer, "line-opacity", isRegencyScope ? 0.5 : 0.85);
    }
    if (map.getLayer(MAPLIBRE_IDS.simOutlineStrokeLayer)) {
      map.setPaintProperty(MAPLIBRE_IDS.simOutlineStrokeLayer, "line-color", accent);
      map.setPaintProperty(MAPLIBRE_IDS.simOutlineStrokeLayer, "line-width", isRegencyScope ? 1.15 : 2.2);
    }
    if (map.getLayer(MAPLIBRE_IDS.simPointLayer)) {
      map.setPaintProperty(MAPLIBRE_IDS.simPointLayer, "circle-color", accent);
    }

    if (isGeoJsonSource(outlineSource)) {
      outlineSource.setData({
        type: "FeatureCollection",
        features: resolvedSim.geometries.map((geometry) => ({ type: "Feature", geometry, properties: {} })),
      });
    }

    if (isGeoJsonSource(pointSource)) {
      if (resolvedSim.region.clickedPoint) {
        pointSource.setData({
          type: "FeatureCollection",
          features: [
            {
              type: "Feature",
              geometry: {
                type: "Point",
                coordinates: [resolvedSim.region.clickedPoint.lng, resolvedSim.region.clickedPoint.lat],
              },
              properties: {},
            },
          ],
        });
      } else {
        pointSource.setData(emptyCollection);
      }
    }

    if (lastRegionKeyRef.current !== resolvedSim.region.key) {
      lastRegionKeyRef.current = resolvedSim.region.key;
      revealStartRef.current = performance.now();
      const bbox = geometryBounds(resolvedSim.geometries);
      if (Number.isFinite(bbox.minLng) && Number.isFinite(bbox.minLat)) {
        const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        const padBottom = window.innerWidth < 1000 ? 250 : 215;
        map.fitBounds(
          [
            [bbox.minLng, bbox.minLat],
            [bbox.maxLng, bbox.maxLat],
          ],
          {
            padding: { top: 76, left: 52, right: 52, bottom: padBottom },
            pitch: Math.min(map.getMaxPitch(), 48),
            bearing: reduced ? 0 : -12,
            duration: reduced ? 0 : 950,
          },
        );
      }
    }
  }, [mapReady, simulationOpen, thematicCollection, resolvedSim, simMode]);

  // 11a) Sync actual user GPS accuracy ring and screen-projected blue GPS dot.
  useEffect(() => {
    userLocationRef.current = userLocation ?? null;
    const map = mapRef.current;
    if (!mapReady || !map) return;
    const accSource = map.getSource(MAPLIBRE_IDS.userAccuracySource);
    if (isGeoJsonSource(accSource)) {
      accSource.setData(
        userLocation
          ? {
              type: "FeatureCollection",
              features: [buildAccuracyCirclePolygon(userLocation.lng, userLocation.lat, userLocation.accuracyM)],
            }
          : emptyCollection,
      );
    }
    syncRouteOverlayRef.current();
  }, [mapReady, userLocation]);

  // 11a-ii) Fly to actual user location and trigger evacuation route or simulation district match when requested.
  useEffect(() => {
    const map = mapRef.current;
    if (!mapReady || !map || !userLocateRequest) return;
    const { location, intent, nonce } = userLocateRequest;

    if (lastHandledLocateNonceRef.current !== nonce) {
      lastHandledLocateNonceRef.current = nonce;
      setRecenterTarget({ kind: "point", lng: location.lng, lat: location.lat, label: "Lokasi Saya" });
      const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      map.flyTo({
        center: [location.lng, location.lat],
        zoom: Math.max(map.getZoom(), 14.4),
        pitch: is3d ? Math.min(map.getMaxPitch(), Math.max(42, map.getPitch())) : 0,
        duration: reduced ? 0 : 900,
      });
      const autoOrigin = intent === "map" ? getAutoEvacuationOrigin(location, evacuationEnabled, simulationActive) : null;
      if (autoOrigin) {
        triggerEvacRouteRef.current?.(autoOrigin.lng, autoOrigin.lat);
      }
    }

    if (
      location.insideWestJava &&
      thematicCollection &&
      lastHandledRegionLocateNonceRef.current !== nonce
    ) {
      lastHandledRegionLocateNonceRef.current = nonce;
      for (const feature of thematicCollection.features) {
        if (pointInGeometry(location.lng, location.lat, feature.geometry)) {
          onUserRegionDetected?.(`${feature.properties.regency_id}/${feature.properties.district_id}`, intent);
          break;
        }
      }
    }

    if (
      intent === "simulation" &&
      location.insideWestJava &&
      thematicCollection &&
      lastHandledSimLocateNonceRef.current !== nonce
    ) {
      lastHandledSimLocateNonceRef.current = nonce;
      for (const feature of thematicCollection.features) {
        if (pointInGeometry(location.lng, location.lat, feature.geometry)) {
          onSelectSimTarget({
            regencyId: feature.properties.regency_id,
            districtId: feature.properties.district_id,
            point: { lat: location.lat, lng: location.lng },
          });
          break;
        }
      }
    }
  }, [
    mapReady,
    userLocateRequest,
    is3d,
    evacuationEnabled,
    simulationActive,
    thematicCollection,
    onSelectSimTarget,
    onUserRegionDetected,
  ]);

  // 11b) Respond to "Evakuasi Aman" button inside active simulation (finds nearest site outside flood/landslide zone).
  useEffect(() => {
    const map = mapRef.current;
    if (!mapReady || !map) return;
    const rSrc = map.getSource(MAPLIBRE_IDS.evacRouteSource);
    const pSrc = map.getSource(MAPLIBRE_IDS.evacRoutePointsSource);

    const clearSafeGuide = () => {
      routeOverlayRef.current = null;
      syncRouteOverlayRef.current();
      if (isGeoJsonSource(rSrc)) rSrc.setData(emptyCollection);
      if (isGeoJsonSource(pSrc)) pSrc.setData(emptyCollection);
    };

    if (!safeEvacRequestNonce || !pack || !resolvedSim) {
      clearSafeGuide();
      onSafeEvacNoteChange(null);
      return;
    }

    if (!evacuationSites.length) {
      onSafeEvacNoteChange("Memuat titik evakuasi untuk mencari lokasi aman terdekat...");
      return;
    }

    const stats = computeSimulationStats(pack, resolvedSim.region.raster, simMode, simParams);
    const origin = resolvedSim.region.clickedPoint ?? stats.focusCenter;
    if (!origin) return;

    const match = findNearestSafeEvacuationSite(
      pack,
      resolvedSim.region.raster.p10DemM,
      simMode,
      simParams,
      origin,
      evacuationSites,
    );

    if (!match) {
      clearSafeGuide();
      onSafeEvacNoteChange("Tidak ditemukan titik evakuasi aman pada kategori aktif saat ini.");
      return;
    }

    // Render active safe-evacuation guide in screen-projected SVG so 3D extruded buildings never occlude it.
    if (isGeoJsonSource(rSrc)) rSrc.setData(emptyCollection);
    if (isGeoJsonSource(pSrc)) pSrc.setData(emptyCollection);
    const originCoord: [number, number] = [origin.lng, origin.lat];
    const destCoord: [number, number] = [match.longitude, match.latitude];
    const drawGuide = (road: SafeRoute | null) => {
      routeOverlayRef.current = {
        // A real road path needs no interpolation; the straight fallback still does.
        lines: road ? road.lines : [sampleGuideLine(originCoord, destCoord, 16)],
        origin: originCoord,
        dest: destCoord,
        color: "#15803d",
        dashed: !road,
        destLabel: match.name.length > 28 ? `${match.name.slice(0, 27)}...` : match.name,
      };
      triggerRouteRevealRef.current();
    };
    drawGuide(null);
    const safeRouteController = new AbortController();
    // The destination is already terrain-checked; ask the road network how to reach it.
    void fetchRouteToSite(origin, match.id, safeRouteController.signal).then((road) => {
      if (safeRouteController.signal.aborted) return;
      if (road) drawGuide(road);
      onSafeEvacNoteChange(safeEvacNote(match, road));
    });

    const minLng = Math.min(origin.lng, match.longitude);
    const maxLng = Math.max(origin.lng, match.longitude);
    const minLat = Math.min(origin.lat, match.latitude);
    const maxLat = Math.max(origin.lat, match.latitude);
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const padBottom = window.innerWidth < 1000 ? 250 : 250;
    map.fitBounds(
      [
        [minLng, minLat],
        [maxLng, maxLat],
      ],
      {
        padding: { top: 84, left: 64, right: 64, bottom: padBottom },
        maxZoom: 15.5,
        pitch: Math.min(map.getMaxPitch(), 45),
        duration: reduced ? 0 : 850,
      },
    );

    onSafeEvacNoteChange("Mencari rute jalan ke titik evakuasi aman…");

    return () => {
      safeRouteController.abort();
      clearSafeGuide();
    };
  }, [
    mapReady,
    safeEvacRequestNonce,
    pack,
    resolvedSim,
    simMode,
    simParams,
    evacuationSites,
    onSafeEvacNoteChange,
  ]);

  // 12) Draped 3D Simulation Canvas Renderer (Flood DEM ripples + Landslide slope particles directly on 3D terrain).
  useEffect(() => {
    const map = mapRef.current;
    const canvas = simCanvasRef.current;
    if (!mapReady || !map || !canvas) return;
    const ctx = canvas.getContext("2d");
    const canvasSource = map.getSource(MAPLIBRE_IDS.simCanvasSource);
    if (!ctx || !isCanvasSource(canvasSource)) return;

    const flushOnce = () => {
      canvasSource.play();
      map.triggerRepaint();
      window.requestAnimationFrame(() => canvasSource.pause());
    };

    if (!pack || !resolvedSim) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      flushOnce();
      return;
    }

    if (canvas.width !== pack.meta.width || canvas.height !== pack.meta.height) {
      canvas.width = pack.meta.width;
      canvas.height = pack.meta.height;
    }

    const imgData = ctx.createImageData(pack.meta.width, pack.meta.height);
    const seeds: DebrisSeed[] = [];
    const particles: DebrisParticle[] = [];
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const animateMotion = !reduced;

    const spawnParticle = (seedIdx: number): DebrisParticle => {
      const seed = seeds[seedIdx % seeds.length];
      const speed = seed.tier === 3 ? 0.34 : 0.24;
      return {
        x: seed.x,
        y: seed.y,
        vx: Math.cos(seed.rad) * speed,
        vy: Math.sin(seed.rad) * speed,
        life: Math.random() * 24,
        maxLife: 24 + Math.random() * 18,
        tier: seed.tier,
      };
    };

    let rafId = 0;
    let lastTime = 0;
    let phase = 0;

    const draw = (now: number) => {
      const elapsed = now - revealStartRef.current;
      const revealRaw = reduced || revealStartRef.current === 0 ? 1 : Math.min(1, elapsed / 620);
      const revealProgress = 1 - Math.pow(1 - revealRaw, 3);

      renderSimulationToImageData(
        pack,
        resolvedSim.region.raster,
        simMode,
        simParams,
        revealProgress,
        phase,
        imgData,
        seeds,
      );
      ctx.putImageData(imgData, 0, 0);

      // Draw downslope debris streaks directly onto the draped 3D canvas in landslide mode.
      if (simMode === "landslide" && seeds.length > 0 && revealProgress > 0.45) {
        const targetCount = Math.min(90, seeds.length);
        if (particles.length !== targetCount) {
          particles.length = 0;
          for (let i = 0; i < targetCount; i++) {
            particles.push(spawnParticle(Math.floor((i * seeds.length) / targetCount)));
          }
        }
        ctx.lineCap = "round";
        for (let i = 0; i < particles.length; i++) {
          const p = particles[i];
          if (animateMotion) {
            p.x += p.vx;
            p.y += p.vy;
            p.life += 1;
            if (p.life >= p.maxLife) {
              particles[i] = spawnParticle(Math.floor(Math.random() * seeds.length));
              continue;
            }
          }
          const alpha = animateMotion ? Math.sin((p.life / p.maxLife) * Math.PI) * 0.95 : 0.78;
          ctx.strokeStyle =
            p.tier === 3
              ? `rgba(127, 29, 29, ${alpha.toFixed(2)})`
              : `rgba(154, 52, 18, ${alpha.toFixed(2)})`;
          ctx.lineWidth = p.tier === 3 ? 1.8 : 1.3;
          ctx.beginPath();
          ctx.moveTo(p.x - p.vx * 5, p.y - p.vy * 5);
          ctx.lineTo(p.x, p.y);
          ctx.stroke();
        }
      }

      map.triggerRepaint();
    };

    const tick = (now: number) => {
      const stillRevealing = !reduced && revealStartRef.current > 0 && now - revealStartRef.current < 650;
      if (now - lastTime >= 48 || stillRevealing) {
        lastTime = now;
        if (animateMotion) phase += 0.24;
        draw(now);
      }
      if (animateMotion || stillRevealing) {
        rafId = window.requestAnimationFrame(tick);
      } else {
        canvasSource.pause();
      }
    };

    canvasSource.play();
    draw(performance.now());
    if (animateMotion || (!reduced && performance.now() - revealStartRef.current < 650)) {
      rafId = window.requestAnimationFrame(tick);
    } else {
      window.requestAnimationFrame(() => canvasSource.pause());
    }

    return () => {
      window.cancelAnimationFrame(rafId);
      canvasSource.pause();
    };
  }, [mapReady, pack, resolvedSim, simMode, simParams]);

  // 13) Unified Map Click & Hover Tooltips (Simulation Region Picker OR Evacuation Routing).
  useEffect(() => {
    const map = mapRef.current;
    if (!mapReady || !map) return;

    const canvasEl = map.getCanvas();
    const prevCursor = canvasEl.style.cursor;
    const routingEnabled = evacuationEnabled && !simulationActive;
    if (simulationOpen || routingEnabled) canvasEl.style.cursor = "crosshair";

    let routeController: AbortController | undefined;
    const clearRoute = () => {
      routeOverlayRef.current = null;
      syncRouteOverlayRef.current();
      const rSrc = map.getSource(MAPLIBRE_IDS.evacRouteSource);
      const pSrc = map.getSource(MAPLIBRE_IDS.evacRoutePointsSource);
      if (isGeoJsonSource(rSrc)) rSrc.setData(emptyCollection);
      if (isGeoJsonSource(pSrc)) pSrc.setData(emptyCollection);
    };

    if (routingEnabled) {
      onRouteStatus({
        message: "Mode Evakuasi aktif: klik titik mana saja pada peta untuk menghitung rute berkendara terdekat.",
      });
    } else {
      if (!simulationActive) clearRoute();
      onRouteStatus(undefined);
    }

    const triggerEvacRouteFrom = (originLng: number, originLat: number) => {
      routeController?.abort();
      const active = new AbortController();
      routeController = active;
      clearRoute();
      onRouteStatus({ message: "Mencari rute evakuasi terdekat..." });

      const payload: RouteRequest = {
        origin_longitude: originLng,
        origin_latitude: originLat,
        travel_mode: "driving",
        limit: 1,
      };
      requestBackend<RouteResponse>("/api/v1/evacuation/routes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        signal: active.signal,
      })
        .then((result) => {
          if (active.signal.aborted) return;
          const route = result.routes[0];
          if (!route || !isGeometry(route.geometry)) {
            throw new Error("Tidak ada tujuan evakuasi yang dapat dijangkau.");
          }
          const name = route.evacuation_site.name || "Titik evakuasi";
          const chains = extractLineChains(route.geometry);
          const originCoord: [number, number] = [originLng, originLat];
          const destCoord: [number, number] = [route.evacuation_site.longitude, route.evacuation_site.latitude];
          routeOverlayRef.current = {
            lines: chains.length ? chains : [sampleGuideLine(originCoord, destCoord, 16)],
            origin: originCoord,
            dest: destCoord,
            color: "#2563eb",
            dashed: false,
            destLabel: name.length > 28 ? `${name.slice(0, 27)}...` : name,
          };
          triggerRouteRevealRef.current();
          const b = boundsOfGeometry(route.geometry);
          if (b) {
            const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
            map.fitBounds(b, { padding: 64, maxZoom: 16.5, duration: reduced ? 0 : 850 });
          }
          onRouteStatus({
            message: `Rute berkendara ke ${name} · ${(route.distance_m / 1000).toLocaleString("id-ID", { maximumFractionDigits: 2 })} km · ${route.duration_minutes.toLocaleString("id-ID", { maximumFractionDigits: 1 })} menit`,
          });
        })
        .catch(async (error) => {
          if (active.signal.aborted) return;
          const reason = error instanceof Error ? error.message : "Pencarian rute gagal.";
          try {
            const site = await fetchNearestEvacuationSite(originLng, originLat, active.signal);
            if (active.signal.aborted) return;
            if (!site) {
              onRouteStatus({ message: `${reason} Tidak ada titik evakuasi di sekitar sini.` });
              return;
            }
            const siteLabel = site.name || "Titik evakuasi terdekat";
            const originCoord: [number, number] = [originLng, originLat];
            const destCoord: [number, number] = [site.longitude, site.latitude];
            routeOverlayRef.current = {
              lines: [sampleGuideLine(originCoord, destCoord, 16)],
              origin: originCoord,
              dest: destCoord,
              color: "#b45309",
              dashed: true,
              destLabel: siteLabel.length > 28 ? `${siteLabel.slice(0, 27)}...` : siteLabel,
            };
            triggerRouteRevealRef.current();
            const minLng = Math.min(originLng, site.longitude);
            const maxLng = Math.max(originLng, site.longitude);
            const minLat = Math.min(originLat, site.latitude);
            const maxLat = Math.max(originLat, site.latitude);
            const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
            map.fitBounds(
              [
                [minLng, minLat],
                [maxLng, maxLat],
              ],
              { padding: 64, maxZoom: 16.5, duration: reduced ? 0 : 750 },
            );
            const away = formatStraightDistance(site.distance_m);
            onRouteStatus({
              message: `${reason} Titik terdekat: ${site.name || "tanpa nama"} · ${away} garis lurus, bukan jarak berkendara. Klik lagi untuk mencoba rute.`,
            });
          } catch {
            if (!active.signal.aborted) onRouteStatus({ message: reason });
          }
        });
    };
    triggerEvacRouteRef.current = routingEnabled ? triggerEvacRouteFrom : null;

    const handleClick = (event: MapMouseEvent) => {
      if (simulationOpen && thematicCollection) {
        const { lat, lng } = event.lngLat;
        for (const feature of thematicCollection.features) {
          if (pointInGeometry(lng, lat, feature.geometry)) {
            onSelectSimTarget({
              regencyId: feature.properties.regency_id,
              districtId: feature.properties.district_id,
              point: { lat, lng },
            });
            return;
          }
        }
        return;
      }

      if (routingEnabled) {
        triggerEvacRouteFrom(event.lngLat.lng, event.lngLat.lat);
      } else if (!simulationOpen && window.matchMedia("(hover: none)").matches) {
        showFeatureDetails(event);
      }
    };

    const showFeatureDetails = (event: MapMouseEvent) => {
      const popup = popupRef.current;
      if (!popup) return;
      const queryLayers: string[] = [];
      if (evacuationEnabled && map.getLayer(MAPLIBRE_IDS.evacSitesIconsLayer)) {
        queryLayers.push(MAPLIBRE_IDS.evacSitesIconsLayer);
      }
      if (evacuationEnabled && map.getLayer(MAPLIBRE_IDS.evacSitesLayer)) {
        queryLayers.push(MAPLIBRE_IDS.evacSitesLayer);
      }
      if (riversEnabled && map.getLayer(MAPLIBRE_IDS.riversLineLayer)) queryLayers.push(MAPLIBRE_IDS.riversLineLayer);
      if (activeThematicIds.length > 0 && map.getLayer(MAPLIBRE_IDS.thematicFillLayer)) {
        queryLayers.push(MAPLIBRE_IDS.thematicFillLayer);
      }
      if (!queryLayers.length) {
        popup.remove();
        canvasEl.style.cursor = simulationOpen ? "crosshair" : "";
        return;
      }
      const hits = map.queryRenderedFeatures(event.point, { layers: queryLayers });
      const first = hits[0];
      if (!first) {
        popup.remove();
        canvasEl.style.cursor = simulationOpen ? "crosshair" : "";
        return;
      }

      const props = first.properties ?? {};
      let card: HTMLDivElement | null = null;
      if (first.layer.id === MAPLIBRE_IDS.evacSitesIconsLayer || first.layer.id === MAPLIBRE_IDS.evacSitesLayer) {
        card = buildMapHoverCardElement({
          kind: "evacuation",
          name: typeof props.siteName === "string" ? props.siteName : "Lokasi evakuasi tanpa nama",
          rawCategory: typeof props.rawCategory === "string" ? props.rawCategory : "",
          hint: routingEnabled ? "Klik peta untuk rute terdekat" : undefined,
        });
      } else if (first.layer.id === MAPLIBRE_IDS.riversLineLayer) {
        card = buildMapHoverCardElement({
          kind: "river",
          name: typeof props.name === "string" && props.name ? props.name : "Sungai tanpa nama",
          riverType: typeof props.river_type === "string" && props.river_type ? props.river_type : "Segmen sungai",
        });
      } else if (first.layer.id === MAPLIBRE_IDS.thematicFillLayer && typeof props.districtName === "string") {
        card = buildMapHoverCardElement({
          kind: "district",
          districtName: props.districtName,
          metricLayer: typeof props.metricLayer === "string" ? props.metricLayer : undefined,
          metricLabel: typeof props.metricLabel === "string" ? props.metricLabel : "Parameter",
          metricValue: typeof props.metricValue === "string" ? props.metricValue : "-",
          swatchColor: typeof props.fillColor === "string" ? props.fillColor : undefined,
        });
      }

      if (card) {
        canvasEl.style.cursor = simulationOpen ? "crosshair" : "pointer";
        popup.setLngLat(event.lngLat).setDOMContent(card).addTo(map);
      } else {
        canvasEl.style.cursor = simulationOpen ? "crosshair" : "";
        popup.remove();
      }
    };

    const handleMouseOut = () => {
      canvasEl.style.cursor = simulationOpen ? "crosshair" : "";
      popupRef.current?.remove();
    };

    map.on("click", handleClick);
    map.on("mousemove", showFeatureDetails);
    map.on("mouseout", handleMouseOut);
    return () => {
      triggerEvacRouteRef.current = null;
      routeController?.abort();
      canvasEl.style.cursor = prevCursor;
      map.off("click", handleClick);
      map.off("mousemove", showFeatureDetails);
      map.off("mouseout", handleMouseOut);
      popupRef.current?.remove();
    };
  }, [
    mapReady,
    simulationOpen,
    simulationActive,
    thematicCollection,
    evacuationEnabled,
    riversEnabled,
    activeThematicIds,
    onSelectSimTarget,
    onRouteStatus,
  ]);

  // Auto-calculate evacuation route immediately when the layer is turned on after "Lokasi Saya" was already used.
  useEffect(() => {
    if (!mapReady) return;
    const origin = getAutoEvacuationOrigin(userLocationRef.current, evacuationEnabled, simulationActive);
    if (origin) triggerEvacRouteRef.current?.(origin.lng, origin.lat);
  }, [mapReady, evacuationEnabled, simulationActive]);

  useEffect(() => {
    const map = mapRef.current;
    if (!mapReady || !map || !recenterTarget) {
      setShowRecenter(false);
      return;
    }
    const targetLng =
      recenterTarget.kind === "bounds"
        ? (recenterTarget.bounds[0][0] + recenterTarget.bounds[1][0]) / 2
        : recenterTarget.lng;
    const targetLat =
      recenterTarget.kind === "bounds"
        ? (recenterTarget.bounds[0][1] + recenterTarget.bounds[1][1]) / 2
        : recenterTarget.lat;

    const syncMovedState = () => {
      const targetPt = map.project([targetLng, targetLat]);
      const viewCenter = map.project(map.getCenter());
      setShowRecenter(Math.hypot(targetPt.x - viewCenter.x, targetPt.y - viewCenter.y) > 36);
    };

    map.on("moveend", syncMovedState);
    return () => {
      map.off("moveend", syncMovedState);
    };
  }, [mapReady, recenterTarget]);

  function handleRecenter() {
    const map = mapRef.current;
    if (!mapReady || !map || !recenterTarget) return;
    setShowRecenter(false);
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (recenterTarget.kind === "bounds") {
      map.fitBounds(recenterTarget.bounds, {
        padding: 52,
        duration: reduced ? 0 : 750,
        pitch: Math.min(map.getMaxPitch(), Math.max(36, map.getPitch())),
      });
    } else {
      map.flyTo({
        center: [recenterTarget.lng, recenterTarget.lat],
        zoom: Math.max(map.getZoom(), 14.4),
        pitch: is3d ? Math.min(map.getMaxPitch(), Math.max(42, map.getPitch())) : 0,
        duration: reduced ? 0 : 750,
      });
    }
  }

  function changePerspective(nextIs3d: boolean) {
    const map = mapRef.current;
    if (!mapReady || !map) return;
    setIs3d(nextIs3d);
    map.stop().setMaxPitch(nextIs3d ? maxPitch : 0);
    if (nextIs3d) {
      const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      map.easeTo({ pitch: defaultPitch, duration: reduced ? 0 : 500 });
    }
  }

  if (mapError) {
    return (
      <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-[#e8eee6] p-4 text-center">
        <p className="text-sm font-medium text-neutral-800">Mode 3D WebGL tidak dapat dimuat pada perangkat ini.</p>
        <Button type="button" onClick={onClassicFallback}>
          Beralih ke Peta 2D Klasik
        </Button>
      </div>
    );
  }


  return (
    <section
      className="gis-map absolute inset-0 overflow-hidden bg-[#dce7f0]"
      aria-label="Peta interaktif Jawa Barat"
    >
      <div
        ref={containerRef}
        style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }}
        className="gis-maplibre-map absolute! inset-0! z-0! h-full! w-full! [font-family:inherit]!"
        aria-label={is3d ? "Kanvas peta 3D Jawa Barat. Seret untuk menggeser, klik kanan dan seret untuk memiringkan peta." : "Kanvas peta 2D Jawa Barat. Seret untuk menggeser peta."}
      />

      {/* Subtle atmospheric sky rain curtain synced with simulation intensity (upper horizon only). */}
      {simAtmosphere.rainOpacity > 0 && (
        <div
          className="gis-rain-curtain pointer-events-none absolute inset-x-0 top-0 z-1 h-[46%] transition-opacity duration-300"
          style={{ opacity: simAtmosphere.rainOpacity }}
          aria-hidden="true"
        />
      )}

      {/* Screen-projected 3D route/evacuation guide overlay so active routes and pins never clip under 3D buildings. */}
      <svg
        className="pointer-events-none absolute inset-0 z-1 h-full w-full overflow-visible"
        aria-hidden="true"
      >
        <path
          ref={routeCasingPathRef}
          fill="none"
          stroke="#ffffff"
          strokeWidth={7.5}
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeOpacity={0.94}
        />
        <path
          ref={routeStrokePathRef}
          fill="none"
          stroke="#15803d"
          strokeWidth={3.6}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          ref={routeFlowPathRef}
          className="gis-route-flow-overlay"
          fill="none"
          stroke="#ffffff"
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeOpacity={0.74}
        />
        <circle
          ref={routeOriginPulseRef}
          r={8}
          fill="none"
          stroke="#15803d"
          strokeWidth={2.2}
          style={{ display: "none", opacity: 0 }}
        />
        <circle
          ref={routeOriginCircleRef}
          r={6.5}
          fill="#ffffff"
          stroke="#111827"
          strokeWidth={2.5}
          style={{ display: "none" }}
        />
        <g ref={routeDestGroupRef} style={{ display: "none" }}>
          <circle
            ref={routeDestPulseRef}
            r={9}
            fill="none"
            stroke="#15803d"
            strokeWidth={2.2}
            style={{ opacity: 0 }}
          />
          <circle ref={routeDestCircleRef} r={7.5} fill="#15803d" stroke="#ffffff" strokeWidth={2.5} />
          <rect
            ref={routeDestPillRef}
            y={-34}
            height={22}
            rx={7}
            fill="#ffffff"
            stroke="#cbd5e1"
            strokeWidth={1}
          />
          <text
            ref={routeDestLabelRef}
            y={-19}
            textAnchor="middle"
            fill="#0f172a"
            fontSize={11}
            fontWeight={600}
          />
        </g>
        <g ref={userDotGroupRef} style={{ display: "none" }}>
          <circle
            className="gis-user-gps-pulse"
            r={8.5}
            fill="none"
            stroke="#2563eb"
            strokeWidth={2.4}
          />
          <circle r={7} fill="#2563eb" stroke="#ffffff" strokeWidth={2.75} />
        </g>
      </svg>

      <div className="gis-map-settings gis-maplibre-settings pointer-events-none absolute right-4 bottom-4 left-4 z-2 flex items-end justify-between gap-2 [transition:right_var(--gis-slide-duration)_var(--gis-slide-easing)] motion-reduce:[transition:none]">
        <div className="gis-map-meta flex min-w-0 items-end gap-2">
          <div
            ref={metadataRef}
            className="gis-map-attribution pointer-events-auto min-w-0 max-w-[35vw] shrink-0 text-xs [&_.maplibregl-ctrl]:m-0! [&_.maplibregl-compact-show]:pr-2! [&_.maplibregl-compact-show]:pl-7! [&_.maplibregl-ctrl-attrib-button]:right-auto! [&_.maplibregl-ctrl-attrib-button]:left-0!"
          />
          {dataStatus || !mapReady ? (
            <div className="gis-map-status pointer-events-auto flex min-h-9 w-fit max-w-full flex-wrap items-center gap-x-2 gap-y-1 rounded-xl border border-neutral-200 bg-white px-3 py-1.5 text-xs text-neutral-800" role="status">
              {dataStatus?.message ?? "Memuat peta 3D Jawa Barat..."}
              {dataStatus?.retry ? (
                <Button size="sm" variant="outline" className="h-7 rounded-lg text-xs" onClick={dataStatus.retry}>
                  Coba lagi
                </Button>
              ) : null}
            </div>
          ) : null}
        </div>
        <div className="gis-recenter-slot pointer-events-none flex justify-center min-[1000px]:absolute min-[1000px]:inset-x-0 min-[1000px]:bottom-0">
          {recenterTarget && showRecenter && (
            <button
              type="button"
              onClick={handleRecenter}
              title={`Pusatkan ke ${recenterTarget.label}`}
              aria-label={`Pusatkan peta ke ${recenterTarget.label}`}
              className="pointer-events-auto relative z-10 inline-flex h-[38px] max-w-full cursor-pointer items-center gap-1.5 rounded-xl border border-neutral-200 bg-white px-3 text-xs font-medium whitespace-nowrap text-neutral-700 transition-colors hover:bg-accent hover:text-accent-foreground"
            >
              <IconFocusCentered className="size-4 shrink-0 text-[var(--gis-blue)]" aria-hidden="true" />
              <span>Pusatkan</span>
            </button>
          )}
        </div>
        <div className="gis-basemap-bar relative ml-auto flex min-w-0 max-w-full items-end">
        <div className="gis-camera-controls absolute right-0 bottom-full mb-1.5 flex flex-col items-end gap-2">
        {Math.abs(bearing) > 2 && (
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label="Reset arah kompas ke utara"
            title="Reset arah ke utara"
            className="pointer-events-auto h-9 w-9 rounded-xl border border-neutral-200 bg-white text-neutral-700"
            onClick={() => {
              const map = mapRef.current;
              if (!map) return;
              const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
              map.easeTo({ bearing: 0, duration: reduced ? 0 : 400 });
            }}
          >
            <IconCompass
              className="size-5"
              style={{ transform: `rotate(${-bearing}deg)` }}
              aria-hidden="true"
            />
          </Button>
        )}

        <div className="gis-map-controls pointer-events-auto flex flex-col gap-2 text-[var(--gis-blue)]" role="group" aria-label="Kontrol peta">
          <div className="gis-zoom-controls flex flex-col gap-1.5 rounded-xl border border-neutral-200 bg-white p-1.5">
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              className="h-6 w-6 p-0 dark:hover:bg-accent"
              aria-label="Perbesar peta"
              disabled={zoom >= 18}
              onClick={() => mapRef.current?.zoomIn()}
            >
              <IconPlus className="size-5" aria-hidden="true" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              className="h-6 w-6 p-0 dark:hover:bg-accent"
              aria-label="Perkecil peta"
              disabled={zoom <= minZoom + 0.001}
              onClick={() => mapRef.current?.zoomOut()}
            >
              <IconMinus className="size-5" aria-hidden="true" />
            </Button>
          </div>

          {onLocateUser && (
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              className={`gis-user-locate h-9 w-9 rounded-xl border p-1.5 dark:hover:bg-accent ${
                userLocation
                  ? "border-blue-300 bg-blue-50 text-[var(--gis-blue)]"
                  : "border-neutral-200 bg-white"
              }`}
              aria-label="Gunakan lokasi aktual saya"
              title="Lokasi saya"
              disabled={locatingUser}
              onClick={onLocateUser}
            >
              {locatingUser ? (
                <IconLoader2 className="size-5 animate-spin" aria-hidden="true" />
              ) : (
                <IconCurrentLocation className="size-5" aria-hidden="true" />
              )}
            </Button>
          )}

          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            className="gis-reset-map h-9 w-9 rounded-xl border border-neutral-200 bg-white p-1.5 dark:hover:bg-accent"
            aria-label="Kembali ke Jawa Barat"
            title="Kembali ke Jawa Barat"
            onClick={() => {
              const map = mapRef.current;
              if (!map) return;
              const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
              map.fitBounds(
                provinceBounds,
                { padding: provincePadding, pitch: Math.min(map.getMaxPitch(), defaultPitch), bearing: 0, duration: reduced ? 0 : 750 },
              );
            }}
          >
            <IconMaximize className="size-5" aria-hidden="true" />
          </Button>
        </div>

        <div className="gis-perspective-controls pointer-events-auto flex flex-col gap-1.5 rounded-xl border border-neutral-200 bg-white p-1.5" role="group" aria-label="Perspektif peta">
          {[false, true].map((mode3d) => (
            <Button
              key={String(mode3d)}
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-pressed={is3d === mode3d}
              disabled={!mapReady}
              onClick={() => changePerspective(mode3d)}
              className="h-6 w-6 p-0 text-neutral-600 dark:hover:bg-accent aria-pressed:bg-[var(--gis-blue)] aria-pressed:text-white aria-pressed:hover:bg-accent dark:aria-pressed:hover:bg-accent aria-pressed:hover:text-accent-foreground"
            >
              {mode3d ? "3D" : "2D"}
            </Button>
          ))}
        </div>

        </div>

        <div
          data-sim-open={simulationOpen}
          className={`gis-3d-switcher pointer-events-auto inline-flex max-w-full shrink-0 items-center rounded-xl border border-neutral-200 bg-white p-1 ${
            simulationOpen ? "max-[1279.01px]:hidden" : ""
          }`}
          role="group"
          aria-label="Peta dasar dan lapisan"
        >
          <div className="gis-basemap-overlays inline-flex items-center gap-0.5">
            <button
              type="button"
              aria-pressed={showContours}
              onClick={() => setShowContours((prev) => !prev)}
              className="inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-neutral-600 transition-colors aria-pressed:bg-neutral-100 aria-pressed:text-neutral-900 hover:bg-accent dark:hover:bg-accent/50 hover:text-accent-foreground aria-pressed:hover:bg-accent dark:aria-pressed:hover:bg-accent/50 aria-pressed:hover:text-accent-foreground"
            >
              <span
                aria-hidden="true"
                className={`size-1.5 rounded-full ${showContours ? "bg-[var(--gis-blue)]" : "bg-neutral-300"}`}
              />
              <span>Kontur</span>
            </button>

            <button
              type="button"
              aria-pressed={showBuildings3d}
              onClick={() => setShowBuildings3d((prev) => !prev)}
              className="inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-neutral-600 transition-colors aria-pressed:bg-neutral-100 aria-pressed:text-neutral-900 hover:bg-accent dark:hover:bg-accent/50 hover:text-accent-foreground aria-pressed:hover:bg-accent dark:aria-pressed:hover:bg-accent/50 aria-pressed:hover:text-accent-foreground"
            >
              <span
                aria-hidden="true"
                className={`size-1.5 rounded-full ${showBuildings3d ? "bg-[var(--gis-blue)]" : "bg-neutral-300"}`}
              />
              <span>Bangunan</span>
            </button>
          </div>

          <span className="mx-1.5 hidden h-4 w-px bg-neutral-200 sm:block" aria-hidden="true" />

          <div ref={basemapGroupRef} className="gis-basemap-options relative inline-flex items-center gap-0.5" role="group" aria-label="Peta dasar">
            {basemapPill && (
              <span
                aria-hidden="true"
                className="pointer-events-none absolute top-0 left-0 h-7 rounded-lg bg-[var(--gis-blue)] [transition:transform_200ms_var(--ease-out-strong),width_200ms_var(--ease-out-strong)] motion-reduce:[transition:none]"
                style={{
                  width: `${basemapPill.width}px`,
                  transform: `translate3d(${basemapPill.left}px, 0, 0)`,
                }}
              />
            )}
            {basemaps.map(({ id, label }) => (
              <button
                key={id}
                ref={(el) => {
                  if (el) basemapBtnRefs.current.set(id, el);
                  else basemapBtnRefs.current.delete(id);
                }}
                type="button"
                aria-pressed={basemap === id}
                onClick={() => setBasemap(id)}
                className="relative z-1 h-7 cursor-pointer rounded-lg px-2.5 text-xs font-medium whitespace-nowrap text-neutral-600 transition-colors hover:text-neutral-900 aria-pressed:text-white"
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        </div>
      </div>
    </section>
  );
}

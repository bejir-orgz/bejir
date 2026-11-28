import "../../lib/api/test-setup.mjs";
import test from "node:test";
import assert from "node:assert/strict";
const { fetchRouteToSite, safeEvacNote, formatRoadRoute } = await import("./safe-route.ts");

const origin = { lat: -6.9147, lng: 107.6098 };
const match = { id: 3401, name: "Kampus 2 STIK PPNI", elevationM: 931, distanceM: 1300 };
const line = [[107.61, -6.914], [107.60, -6.912], [107.59, -6.911]];

test("a route to the chosen site is asked for by id and flattened to lines", async () => {
  const original = globalThis.fetch;
  let sent;
  globalThis.fetch = async (input, init) => {
    sent = { url: String(input), body: JSON.parse(init.body) };
    return Response.json({
      route_request_id: "x", origin_longitude: origin.lng, origin_latitude: origin.lat,
      travel_mode: "driving", reachable_destinations: 1,
      routes: [{ evacuation_site: { id: 3401 }, distance_m: 3002, duration_minutes: 4, rank: 1,
        geometry: { type: "LineString", coordinates: line } }],
    });
  };
  try {
    const road = await fetchRouteToSite(origin, 3401);
    assert.equal(sent.body.evacuation_site_id, 3401, "the terrain-checked site must be the destination");
    assert.equal(sent.body.limit, 1);
    assert.deepEqual(road.lines, [line]);
    assert.equal(road.distanceM, 3002);
  } finally { globalThis.fetch = original; }
});

test("wrapped and multi-part geometries are accepted, empty ones are not", async () => {
  const original = globalThis.fetch;
  const reply = (geometry) => Response.json({
    route_request_id: "x", origin_longitude: 0, origin_latitude: 0, travel_mode: "driving",
    reachable_destinations: 1,
    routes: [{ evacuation_site: { id: 1 }, distance_m: 10, duration_minutes: 1, rank: 1, geometry }],
  });
  try {
    globalThis.fetch = async () => reply({ type: "MultiLineString", coordinates: [line, line] });
    assert.equal((await fetchRouteToSite(origin, 1)).lines.length, 2);
    globalThis.fetch = async () => reply({ type: "Feature", geometry: { type: "LineString", coordinates: line } });
    assert.equal((await fetchRouteToSite(origin, 1)).lines.length, 1);
    // A single point is not a path, so the caller should keep its straight guide.
    globalThis.fetch = async () => reply({ type: "LineString", coordinates: [[107.6, -6.9]] });
    assert.equal(await fetchRouteToSite(origin, 1), null);
    globalThis.fetch = async () => new Response(null, { status: 503 });
    assert.equal(await fetchRouteToSite(origin, 1), null, "a routing outage must not throw at the caller");
  } finally { globalThis.fetch = original; }
});

test("the note never lets a road path read as flood-checked, nor a straight line as a drive", () => {
  const road = safeEvacNote(match, { lines: [line], distanceM: 3002, durationMinutes: 4 });
  assert.match(road, /931 mdpl/);
  assert.match(road, /3 km lewat jalan/);
  assert.match(road, /belum memperhitungkan genangan/);
  assert.doesNotMatch(road, /garis lurus/);

  const straight = safeEvacNote(match, null);
  assert.match(straight, /garis lurus/);
  assert.match(straight, /Rute jalan belum dapat dihitung/);
  assert.doesNotMatch(straight, /berkendara/);

  assert.match(formatRoadRoute(840, 2), /^840 m lewat jalan/);
  assert.equal(safeEvacNote({ ...match, elevationM: null }, null).includes("mdpl"), false);
});

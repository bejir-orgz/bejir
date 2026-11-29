import assert from "node:assert/strict";
import test from "node:test";
import "../../lib/api/test-setup.mjs";

const {
  buildAccuracyCirclePolygon,
  describeGeolocationError,
  formatUserLocationStatus,
  getAutoEvacuationOrigin,
  isPointInWestJava,
} = await import("./user-location.ts");

test("isPointInWestJava distinguishes West Java cities from outside-province coordinates", () => {
  // Kota Bandung & Kota Depok are inside West Java.
  assert.equal(isPointInWestJava(107.6191, -6.9175), true);
  assert.equal(isPointInWestJava(106.8224, -6.4025), true);
  // Central Jakarta (Monas) & Semarang are outside West Java.
  assert.equal(isPointInWestJava(106.8272, -6.1754), false);
  assert.equal(isPointInWestJava(110.4203, -6.9667), false);
});

test("buildAccuracyCirclePolygon produces a closed ring with clamped radius", () => {
  const poly = buildAccuracyCirclePolygon(107.62, -6.92, 120, 24);
  const ring = poly.geometry.coordinates[0];
  assert.equal(ring.length, 25);
  assert.deepEqual(ring[0], ring[ring.length - 1]);
  assert.equal(poly.properties?.accuracyM, 120);

  const clampedSmall = buildAccuracyCirclePolygon(107.62, -6.92, 2);
  assert.equal(clampedSmall.properties?.accuracyM, 20);
  const clampedLarge = buildAccuracyCirclePolygon(107.62, -6.92, 50000);
  assert.equal(clampedLarge.properties?.accuracyM, 2500);
});

test("describeGeolocationError and formatUserLocationStatus produce clear Indonesian copy", () => {
  assert.match(describeGeolocationError(1), /ditolak/i);
  assert.match(describeGeolocationError(2), /belum tersedia/i);
  assert.match(describeGeolocationError(3), /batas waktu/i);

  const inside = formatUserLocationStatus(
    { lat: -6.92, lng: 107.62, accuracyM: 35, insideWestJava: true, updatedAt: 1 },
    "simulation",
  );
  assert.match(inside, /±35 m/);
  assert.match(inside, /simulasi/i);

  const outside = formatUserLocationStatus(
    { lat: -6.175, lng: 106.827, accuracyM: 50, insideWestJava: false, updatedAt: 1 },
    "map",
  );
  assert.match(outside, /di luar Jawa Barat/i);
});

test("getAutoEvacuationOrigin returns coordinates only when evacuation routing is active and user is inside West Java", () => {
  const inside = { lat: -6.9175, lng: 107.6191, accuracyM: 25, insideWestJava: true, updatedAt: 1 };
  const outside = { lat: -6.1754, lng: 106.8272, accuracyM: 25, insideWestJava: false, updatedAt: 2 };

  assert.deepEqual(getAutoEvacuationOrigin(inside, true, false), { lng: 107.6191, lat: -6.9175 });
  assert.equal(getAutoEvacuationOrigin(inside, false, false), null);
  assert.equal(getAutoEvacuationOrigin(inside, true, true), null);
  assert.equal(getAutoEvacuationOrigin(outside, true, false), null);
  assert.equal(getAutoEvacuationOrigin(null, true, false), null);
});

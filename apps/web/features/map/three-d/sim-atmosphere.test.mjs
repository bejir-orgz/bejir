import test from "node:test";
import assert from "node:assert/strict";
import "../../../lib/api/test-setup.mjs";

const mod = await import("./sim-atmosphere.ts");

test("resolveSimulationAtmosphere scales cleanly from clear daylight to storm intensity", () => {
  const idle = mod.resolveSimulationAtmosphere(false, "flood", { waterRiseM: 7, triggerRainMmDay: 180 });
  assert.equal(idle.intensity, 0);
  assert.equal(idle.rainOpacity, 0);

  const mild = mod.resolveSimulationAtmosphere(true, "flood", { waterRiseM: 1.5, triggerRainMmDay: 140 });
  const medium = mod.resolveSimulationAtmosphere(true, "flood", { waterRiseM: 3.5, triggerRainMmDay: 140 });
  const extreme = mod.resolveSimulationAtmosphere(true, "flood", { waterRiseM: 7.0, triggerRainMmDay: 140 });

  assert.ok(mild.intensity < medium.intensity && medium.intensity < extreme.intensity);
  assert.equal(mild.rainOpacity, 0);
  assert.ok(medium.rainOpacity > 0 && extreme.rainOpacity > medium.rainOpacity);

  const landslideExtreme = mod.resolveSimulationAtmosphere(true, "landslide", { waterRiseM: 1.5, triggerRainMmDay: 220 });
  assert.equal(landslideExtreme.intensity, 1);
  assert.ok(landslideExtreme.rainOpacity > 0.35);
});

test("buildSpotlightMaskCollection punches CW holes out of a world-covering polygon", () => {
  const empty = mod.buildSpotlightMaskCollection([]);
  assert.equal(empty.features.length, 0);

  const mask = mod.buildSpotlightMaskCollection([
    {
      type: "Feature",
      geometry: {
        type: "Polygon",
        coordinates: [
          [
            [107.5, -7.0],
            [107.7, -7.0],
            [107.7, -6.8],
            [107.5, -6.8],
            [107.5, -7.0],
          ],
        ],
      },
      properties: {},
    },
  ]);

  assert.equal(mask.features.length, 1);
  assert.equal(mask.features[0].geometry.coordinates.length, 2);
  assert.equal(mask.features[0].geometry.coordinates[0][0][0], -180);
});

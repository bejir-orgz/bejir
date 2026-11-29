import assert from "node:assert/strict";
import test from "node:test";
import { createRegionFilterTree, isRegionSelected, matchesRegionFilter, regionCheckState, regionIdsAtLevel, toggleRegionSelection, westJavaFilterId } from "./region-tree.ts";

test("village choices roll up to the available dataset level without excluding a whole parent", () => {
  const tree = createRegionFilterTree(["Kabupaten Bandung"], [{ region: "Kabupaten Bandung", district: "Arjasari" }]);
  const regency = tree[0].children[0].id;
  const district = tree[0].children[0].children[0].id;
  const village = `${district}/village:123`;
  assert.ok(isRegionSelected([district], village));
  assert.deepEqual(regionIdsAtLevel([village], "district"), [district]);
  assert.deepEqual(regionIdsAtLevel([village], "regency"), [regency]);
  const selection = toggleRegionSelection([district], village);
  assert.equal(regionCheckState(selection, district), "indeterminate");
  assert.deepEqual(regionIdsAtLevel(selection, "district"), [district]);
  assert.deepEqual(regionIdsAtLevel(selection, "regency"), [regency]);
});

const regions = ["Kota Contoh A", "Kab. Contoh B"];
const districts = [
  { region: regions[0], district: "Utara" },
  { region: regions[0], district: "Utara" },
  { region: regions[0], district: "Selatan" },
  { region: regions[1], district: "Utara" },
];
const tree = createRegionFilterTree(regions, districts);
const city = tree[0].children.find((node) => node.name === regions[0]);
const regency = tree[0].children.find((node) => node.name === "Kabupaten Contoh B");

test("map selection applies to unloaded descendants and supports overriding a branch", () => {
  const citySelection = toggleRegionSelection([], "14");
  assert.equal(isRegionSelected(citySelection, "14/545/5481"), true);
  assert.equal(isRegionSelected(citySelection, "140/545/5481"), false);

  const withoutDistrict = toggleRegionSelection(citySelection, "14/545");
  assert.equal(isRegionSelected(withoutDistrict, "14/545/5481"), false);
  assert.equal(isRegionSelected(withoutDistrict, "14/546/5482"), true);
  const withVillage = toggleRegionSelection(withoutDistrict, "14/545/5481");
  assert.equal(isRegionSelected(withVillage, "14/545/5481"), true);
  assert.deepEqual(toggleRegionSelection(withVillage, "14/545"), citySelection);
  assert.deepEqual(toggleRegionSelection(withVillage, "14"), []);

  const districtSelection = toggleRegionSelection([], "14/545");
  assert.equal(isRegionSelected(districtSelection, "14/545/5481"), true);
  assert.equal(isRegionSelected(districtSelection, "14/546/5482"), false);
});

test("region tree uses only provided data and deduplicates districts without mutating input", () => {
  assert.equal(tree[0].id, westJavaFilterId);
  assert.equal(city.children.length, 2);
  assert.deepEqual(regions, ["Kota Contoh A", "Kab. Contoh B"]);
  assert.deepEqual(createRegionFilterTree([]), []);
  assert.deepEqual(createRegionFilterTree([regions[0]])[0].children[0].children, []);
});

test("empty and province selections include every supplied region", () => {
  for (const region of regions) {
    assert.equal(matchesRegionFilter([], region), true);
    assert.equal(matchesRegionFilter([westJavaFilterId], region), true);
  }
});

test("multiple regency/city selections form a union and exclude unselected regions", () => {
  assert.equal(matchesRegionFilter([city.id], regions[1]), false);
  assert.equal(matchesRegionFilter([city.id, regency.id], regions[0]), true);
  assert.equal(matchesRegionFilter([city.id, regency.id], regions[1]), true);
  assert.equal(matchesRegionFilter([city.id, regency.id], "Kota Lain"), false);
});

test("district selections are scoped to their parent even when district names repeat", () => {
  const north = city.children.find((node) => node.name === "Kecamatan Utara");
  assert.equal(matchesRegionFilter([north.id], regions[0], "Utara"), true);
  assert.equal(matchesRegionFilter([north.id], regions[1], "Utara"), false);
  assert.equal(matchesRegionFilter([north.id], regions[0], "Selatan"), false);
  assert.equal(matchesRegionFilter([north.id], regions[0]), false);
  assert.equal(matchesRegionFilter([north.id, regency.id], regions[1]), true);
});

test("regionCheckState marks ancestor branches indeterminate when only descendants are selected or excluded", () => {
  const north = city.children.find((node) => node.name === "Kecamatan Utara");
  assert.equal(regionCheckState([north.id], north.id), true);
  assert.equal(regionCheckState([north.id], city.id), "indeterminate");
  assert.equal(regionCheckState([north.id], westJavaFilterId), "indeterminate");
  assert.equal(regionCheckState([north.id], regency.id), false);

  const partialCity = toggleRegionSelection([city.id], north.id);
  assert.equal(regionCheckState(partialCity, city.id), "indeterminate");
  assert.equal(regionCheckState(partialCity, north.id), false);
});

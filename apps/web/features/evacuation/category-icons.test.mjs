import test from "node:test";
import assert from "node:assert/strict";
import "../../lib/api/test-setup.mjs";

const iconsMod = await import("./category-icons.ts");

test("getEvacuationCategoryMeta resolves all 4 categories with distinct colors and image IDs", () => {
  const health = iconsMod.getEvacuationCategoryMeta("Puskesmas / Kesehatan");
  const school = iconsMod.getEvacuationCategoryMeta("SMA / Pendidikan");
  const worship = iconsMod.getEvacuationCategoryMeta("Masjid / Tempat Ibadah");
  const general = iconsMod.getEvacuationCategoryMeta("Balai Warga");

  assert.equal(health.id, "kesehatan");
  assert.equal(school.id, "pendidikan");
  assert.equal(worship.id, "ibadah");
  assert.equal(general.id, "umum");

  const colors = new Set([health.color, school.color, worship.color, general.color]);
  const ids = new Set([health.iconImageId, school.iconImageId, worship.iconImageId, general.iconImageId]);
  assert.equal(colors.size, 4);
  assert.equal(ids.size, 4);
});

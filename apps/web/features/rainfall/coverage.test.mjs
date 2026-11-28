import test from "node:test";
import assert from "node:assert/strict";
const { rainfallCoverage, hasRainfallData, rainfallCoverageNote } = await import("./coverage.ts");

test("kecamatan di luar tabel dianggap tercakup penuh dan tidak diberi catatan", () => {
  assert.equal(rainfallCoverage(1), 1);
  assert.equal(hasRainfallData(1), true);
  assert.equal(rainfallCoverageNote(1), null);
  // Cikarang Barat 97,8% - cukup, jadi sengaja tidak masuk tabel.
  assert.equal(rainfallCoverageNote(498), null);
});

test("tujuh kecamatan tanpa piksel dilaporkan kosong, bukan nol", () => {
  for (const id of [493, 494, 495, 500, 504, 505, 506]) {
    assert.equal(rainfallCoverage(id), 0, `kecamatan ${id} seharusnya tanpa cakupan`);
    assert.equal(hasRainfallData(id), false);
    assert.match(rainfallCoverageNote(id), /di luar cakupan/);
  }
});

test("cakupan sebagian tetap punya data tapi wajib diberi persentasenya", () => {
  // Babelan: 1.338 dari 71.870 piksel. Angkanya ada, tapi tidak mewakili kecamatan.
  assert.equal(hasRainfallData(492), true);
  assert.match(rainfallCoverageNote(492), /2% wilayah/);
  assert.match(rainfallCoverageNote(502), /77% wilayah/);
  // Catatan cakupan sebagian tidak boleh terbaca seolah datanya tidak ada.
  assert.doesNotMatch(rainfallCoverageNote(492), /tidak ada nilai/);
});

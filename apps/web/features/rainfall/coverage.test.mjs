import test from "node:test";
import assert from "node:assert/strict";
const { rainfallCoverage, rainfallEstimate, rainfallValue, rainfallText } = await import("./coverage.ts");

test("kecamatan di luar tabel tampil apa adanya", () => {
  assert.equal(rainfallCoverage(1), 1);
  assert.equal(rainfallEstimate(1), null);
  assert.equal(rainfallValue(1, 2345.87), 2345.87);
  assert.equal(rainfallText(1, 2345.87, "mm"), "2.345,9 mm");
});

test("tujuh kecamatan tanpa cakupan memakai estimasi bertanda, bukan angka kosong", () => {
  for (const id of [493, 494, 495, 500, 504, 505, 506]) {
    assert.equal(rainfallCoverage(id), 0, `kecamatan ${id} seharusnya tanpa cakupan`);
    const estimate = rainfallEstimate(id);
    // Semua donor IDW ada di rentang ini; hasil di luar itu berarti tabelnya salah ketik.
    assert.ok(estimate > 1700 && estimate < 2400, `estimasi ${id} di luar rentang tetangga: ${estimate}`);
    assert.equal(rainfallValue(id, null), estimate, "poligonnya harus ikut berwarna, bukan kelabu");
    assert.match(rainfallText(id, null, "mm/thn"), /^± /, "estimasi wajib bertanda ±");
  }
});

test("cakupan sebagian memakai angka CHIRPS asli, tidak diganti estimasi", () => {
  // Babelan: 1.338 dari 71.870 piksel. Angkanya nyata walau hanya sepotong wilayah.
  assert.equal(rainfallEstimate(492), null);
  assert.equal(rainfallValue(492, 1871.5553), 1871.5553);
  assert.equal(rainfallText(492, 1871.5553, "mm"), "1.871,6 mm");
  assert.doesNotMatch(rainfallText(492, 1871.5553, "mm"), /±/, "angka ukur tidak boleh bertanda ±");
  // Cakupannya tetap tercatat untuk rujukan internal walau tidak ditampilkan.
  assert.equal(rainfallCoverage(492), 0.019);
  assert.equal(rainfallCoverage(502), 0.77);
});

test("kekosongan tanpa estimasi tetap jujur, tidak dipaksa berangka", () => {
  assert.equal(rainfallText(99999, null, "mm"), "Belum tersedia");
  assert.equal(rainfallValue(99999, null), null);
});

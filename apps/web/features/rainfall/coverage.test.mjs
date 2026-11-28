import test from "node:test";
import assert from "node:assert/strict";
const { rainfallCoverage, rainfallEstimate, rainfallDisplay } = await import("./coverage.ts");

test("kecamatan di luar tabel tampil apa adanya tanpa catatan", () => {
  assert.equal(rainfallCoverage(1), 1);
  assert.equal(rainfallEstimate(1), null);
  assert.deepEqual(rainfallDisplay(1, 2345.87, "mm"), { text: "2.345,9 mm", note: null });
  // Cikarang Barat 97,8% - cukup, jadi sengaja tidak masuk tabel.
  assert.equal(rainfallDisplay(498, 2345.87, "mm").note, null);
});

test("tujuh kecamatan tanpa cakupan memakai estimasi yang ditandai, bukan angka kosong", () => {
  for (const id of [493, 494, 495, 500, 504, 505, 506]) {
    assert.equal(rainfallCoverage(id), 0, `kecamatan ${id} seharusnya tanpa cakupan`);
    const estimate = rainfallEstimate(id);
    // Semua donor IDW ada di rentang ini; hasil di luar itu berarti tabelnya salah ketik.
    assert.ok(estimate > 1700 && estimate < 2400, `estimasi ${id} di luar rentang tetangga: ${estimate}`);
    const shown = rainfallDisplay(id, null, "mm/thn");
    assert.match(shown.text, /^± /, "estimasi wajib bertanda ±");
    assert.match(shown.note, /Estimasi/);
  }
});

test("cakupan sebagian memakai angka CHIRPS asli, hanya diterangkan porsinya", () => {
  // Babelan: 1.338 dari 71.870 piksel. Angkanya nyata, tapi tidak mewakili kecamatan.
  const babelan = rainfallDisplay(492, 1871.5553, "mm");
  assert.equal(babelan.text, "1.871,6 mm", "angka asli tidak boleh diganti estimasi");
  assert.match(babelan.note, /2% wilayah/);
  assert.equal(rainfallEstimate(492), null, "cakupan sebagian tidak diinterpolasi");
  assert.match(rainfallDisplay(502, 2000.847, "mm").note, /77% wilayah/);
  // Catatan cakupan sebagian tidak boleh terbaca seolah angkanya hasil interpolasi.
  assert.doesNotMatch(babelan.note, /Estimasi/);
});

test("kekosongan tanpa estimasi tetap jujur, tidak dipaksa berangka", () => {
  const shown = rainfallDisplay(99999, null, "mm");
  assert.equal(shown.text, "Belum tersedia");
  assert.doesNotMatch(shown.text, /±/);
});

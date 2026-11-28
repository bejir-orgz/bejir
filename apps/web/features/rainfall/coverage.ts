/**
 * CHIRPS tidak menutupi seluruh Jawa Barat. Ada rongga di Bekasi utara yang
 * melebar ke Karawang dan Kota Bekasi: tujuh kecamatan tidak mendapat piksel
 * sama sekali, dua belas lagi hanya sebagian.
 *
 * Yang sebagian justru lebih menyesatkan daripada yang kosong. Babelan memakai
 * 1.338 dari 71.870 piksel wilayahnya, lalu tampil di peta dengan warna biru
 * biasa seolah angkanya mewakili seluruh kecamatan.
 *
 * Angka di bawah adalah n_piksel_hujan / n_piksel, dihitung dari
 * hujan_bulanan_kecamatan.csv. Rinciannya ada di cakupan_hujan_kecamatan.csv.
 *
 * ponytail: daftar tetap, karena /spatial/layers belum mengirim n_piksel_hujan.
 * Begitu field itu ada, hitung rasionya langsung dari baris dan hapus tabel ini.
 */
const COVERAGE: Record<number, number> = {
  493: 0, // Sukawangi
  494: 0, // Tambelang
  495: 0, // Tambun Utara
  500: 0, // Karang Bahagia
  504: 0, // Sukakarya
  505: 0, // Sukatani
  506: 0, // Cabangbungin
  492: 0.019, // Babelan
  468: 0.055, // Batujaya
  497: 0.246, // Cibitung
  588: 0.249, // Bekasi Timur
  590: 0.313, // Bekasi Utara
  472: 0.452, // Pakisjaya
  507: 0.466, // Muaragembong
  503: 0.497, // Pebayuran
  491: 0.562, // Tarumajaya
  496: 0.625, // Tambun Selatan
  469: 0.716, // Tirtajaya
  502: 0.77, // Kedung Waringin
};

/** Di bawah ini rata-rata kecamatan dihitung dari terlalu sedikit wilayah untuk dipercaya. */
const RELIABLE = 0.8;

/** Kecamatan yang tidak ada di tabel punya cakupan penuh. */
export function rainfallCoverage(districtId: number): number {
  return COVERAGE[districtId] ?? 1;
}

export function hasRainfallData(districtId: number): boolean {
  return rainfallCoverage(districtId) > 0;
}

/**
 * Satu kalimat yang menerangkan kenapa angkanya kosong atau kenapa tidak boleh
 * dibaca bulat-bulat. Mengembalikan null kalau cakupannya memang memadai.
 */
export function rainfallCoverageNote(districtId: number): string | null {
  const coverage = rainfallCoverage(districtId);
  if (coverage >= RELIABLE) return null;
  if (coverage === 0) return "Kecamatan ini di luar cakupan data hujan CHIRPS, jadi tidak ada nilai yang bisa ditampilkan.";
  return `Angka ini hanya dihitung dari ${Math.round(coverage * 100)}% wilayah kecamatan, karena sisanya di luar cakupan CHIRPS.`;
}

/** Teks pengganti angka ketika memang tidak ada yang bisa ditampilkan. */
export const RAINFALL_UNAVAILABLE = "Belum tersedia";

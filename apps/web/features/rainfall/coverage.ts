/**
 * CHIRPS tidak menutupi seluruh Jawa Barat. Ada rongga di Bekasi utara yang
 * melebar ke Karawang dan Kota Bekasi: tujuh kecamatan tidak mendapat piksel
 * sama sekali, dua belas lagi hanya sebagian.
 *
 * Tujuh yang kosong diisi estimasi IDW (inverse distance weighting, pangkat 2)
 * dari enam kecamatan terdekat yang cakupannya >= 80%. Hujan itu mulus secara
 * spasial dan rongganya hanya ~24 km, jadi interpolasi masih wajar — tapi
 * angkanya tetap estimasi, bukan observasi, dan tooltip harus mengatakannya.
 * Semua hasil jatuh di rentang tetangganya (1.736–2.346 mm), tidak ada yang
 * melompat keluar.
 *
 * Dua belas yang cakupannya sebagian tetap memakai angka CHIRPS aslinya; yang
 * perlu diterangkan hanya seberapa kecil wilayah yang terhitung.
 *
 * Cakupan = n_piksel_hujan / n_piksel dari hujan_bulanan_kecamatan.csv.
 * Rinciannya ada di cakupan_hujan_kecamatan.csv.
 *
 * ponytail: tabel tetap, karena /spatial/layers belum mengirim n_piksel_hujan.
 * Begitu field itu ada, hitung cakupannya langsung dan pindahkan interpolasi
 * ke pipeline raster (gdal_fillnodata) supaya tidak hidup di frontend.
 */
interface RainfallGap {
  /** 0..1 bagian wilayah kecamatan yang tertutup raster CHIRPS. */
  coverage: number;
  /** mm/tahun hasil IDW, hanya untuk kecamatan yang sama sekali tidak tertutup. */
  estimate?: number;
}

const GAPS: Record<number, RainfallGap> = {
  493: { coverage: 0, estimate: 2198 }, // Sukawangi
  494: { coverage: 0, estimate: 2173 }, // Tambelang
  495: { coverage: 0, estimate: 2234 }, // Tambun Utara
  500: { coverage: 0, estimate: 2142 }, // Karang Bahagia
  504: { coverage: 0, estimate: 1964 }, // Sukakarya
  505: { coverage: 0, estimate: 2169 }, // Sukatani
  506: { coverage: 0, estimate: 1864 }, // Cabangbungin
  492: { coverage: 0.019 }, // Babelan
  468: { coverage: 0.055 }, // Batujaya
  497: { coverage: 0.246 }, // Cibitung
  588: { coverage: 0.249 }, // Bekasi Timur
  590: { coverage: 0.313 }, // Bekasi Utara
  472: { coverage: 0.452 }, // Pakisjaya
  507: { coverage: 0.466 }, // Muaragembong
  503: { coverage: 0.497 }, // Pebayuran
  491: { coverage: 0.562 }, // Tarumajaya
  496: { coverage: 0.625 }, // Tambun Selatan
  469: { coverage: 0.716 }, // Tirtajaya
  502: { coverage: 0.77 }, // Kedung Waringin
};

/** Di bawah ini rata-rata kecamatan dihitung dari terlalu sedikit wilayah untuk dipercaya. */
const RELIABLE = 0.8;

/** Kecamatan yang tidak ada di tabel punya cakupan penuh. */
export function rainfallCoverage(districtId: number): number {
  return GAPS[districtId]?.coverage ?? 1;
}

/** Nilai pengganti untuk kecamatan tanpa cakupan sama sekali, null kalau tidak perlu. */
export function rainfallEstimate(districtId: number): number | null {
  return GAPS[districtId]?.estimate ?? null;
}

/**
 * Nilai yang dipakai untuk mewarnai poligon: angka CHIRPS kalau ada, estimasi
 * kalau tidak. Tanpa ini tujuh kecamatan tetap kelabu meski tooltipnya berangka,
 * dan peta masih terbaca rusak.
 */
export function rainfallValue(districtId: number, value: number | null): number | null {
  return value ?? rainfallEstimate(districtId);
}

/**
 * Angka dan keterangannya untuk satu kecamatan, dipakai tooltip 2D maupun 3D.
 * Estimasi selalu diberi tanda ± supaya tidak pernah terbaca sebagai hasil ukur.
 */
export function rainfallDisplay(
  districtId: number,
  value: number | null,
  unit: string,
): { text: string; note: string | null } {
  const format = (mm: number) => `${mm.toLocaleString("id-ID", { maximumFractionDigits: 1 })} ${unit}`;
  const estimate = rainfallEstimate(districtId);
  if (value == null) {
    return estimate === null
      ? { text: "Belum tersedia", note: "Di luar cakupan CHIRPS." }
      : { text: `± ${format(estimate)}`, note: "Estimasi dari kecamatan sekitar, di luar cakupan CHIRPS." };
  }
  const coverage = rainfallCoverage(districtId);
  return {
    text: format(value),
    note: coverage < RELIABLE ? `Terhitung dari ${Math.round(coverage * 100)}% wilayah kecamatan.` : null,
  };
}

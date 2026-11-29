const dataSources = [
  ["Batas Wilayah", "Satu Data Indonesia"],
  ["Bangunan", "Badan Informasi Geospasial (BIG)"],
  ["Histori Banjir", "Galura Data Jabar"],
  ["Tutupan Lahan", "Indonesia Geospasial"],
  ["Populasi", "Galura Data Jabar"],
  ["Sungai", "Badan Informasi Geospasial (BIG)"],
  ["Jalan", "Badan Informasi Geospasial (BIG)"],
  ["Curah Hujan", "Climate Hazards Center, UC Santa Barbara"],
  ["Elevasi / Kemiringan", "Badan Informasi Geospasial (BIG)"],
] as const;

export function DataSources() {
  return (
    <section className="mt-4 text-xs leading-5 text-neutral-600" aria-labelledby="data-sources-title">
      <h2 id="data-sources-title" className="font-medium text-neutral-900">Sumber data</h2>
      <ul className="mt-1 flex list-inside list-disc flex-wrap gap-x-5 gap-y-1">
        {dataSources.map(([dataset, source]) => (
          <li key={dataset}>{dataset} · {source}</li>
        ))}
      </ul>
    </section>
  );
}

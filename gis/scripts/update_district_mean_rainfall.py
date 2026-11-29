#!/usr/bin/env python3
"""Update only mean_hujan_mm from statistik_kecamatan.csv.

The CHIRPS gap fix changed mean_hujan_mm in 23 districts (7 were empty, 16
shifted). Every other statistik column is unchanged, so this script updates
only core.district_hazard_statistics.mean_hujan_mm by district code and leaves
hazard scores, classes, exposure and geometry untouched.

Re-import the monthly rainfall table separately with
import_district_rainfall_monthly.py.

Contoh:

  apps/api/.venv/bin/python gis/scripts/update_district_mean_rainfall.py \
      --csv statistik_kecamatan.csv \
      --dsn postgresql://bejir:bejir123@localhost:5432/bejir
"""

from __future__ import annotations

import argparse
import csv
import os
import sys

NULL_TOKENS = {"", "nan", "none", "null", "na"}


def parse_float(value: str | None) -> float | None:
    if value is None:
        return None
    text = value.strip()
    if text.lower() in NULL_TOKENS:
        return None
    return float(text)


def normalize_dsn(dsn: str) -> str:
    return dsn.replace("postgresql+psycopg://", "postgresql://").replace(
        "postgresql+psycopg2://", "postgresql://"
    )


def load_district_ids(cursor) -> dict[str, int]:
    cursor.execute(
        "SELECT btrim(code), id FROM core.districts WHERE code IS NOT NULL"
    )
    mapping: dict[str, int] = {}
    for code, district_id in cursor.fetchall():
        if code in mapping:
            raise SystemExit(
                f"Kode kecamatan ganda di core.districts: {code} "
                f"({mapping[code]} dan {district_id})"
            )
        mapping[code] = district_id
    return mapping


def read_rows(path: str) -> list[tuple[str, float | None]]:
    with open(path, newline="", encoding="utf-8-sig") as handle:
        reader = csv.DictReader(handle)
        if reader.fieldnames is None:
            raise SystemExit(f"CSV tidak memiliki header: {path}")
        if "code_kec" not in reader.fieldnames:
            raise SystemExit("CSV harus memiliki kolom code_kec.")
        if "mean_hujan_mm" not in reader.fieldnames:
            raise SystemExit("CSV harus memiliki kolom mean_hujan_mm.")

        rows: list[tuple[str, float | None]] = []
        for raw in reader:
            code = (raw.get("code_kec") or "").strip()
            if not code:
                raise SystemExit(f"Baris tanpa code_kec: {raw!r}")
            rows.append((code, parse_float(raw.get("mean_hujan_mm"))))
    return rows


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--csv", required=True, help="Path statistik_kecamatan.csv")
    parser.add_argument(
        "--dsn",
        default=os.environ.get("DATABASE_URL", ""),
        help="DSN PostgreSQL (default: env DATABASE_URL)",
    )
    parser.add_argument(
        "--skip-unmatched",
        action="store_true",
        help="Lewati kode kecamatan yang tidak ada di core.districts",
    )
    args = parser.parse_args()

    if not args.dsn:
        raise SystemExit("DSN kosong. Set DATABASE_URL atau pakai --dsn.")

    try:
        import psycopg
    except ImportError:
        raise SystemExit(
            "psycopg belum terpasang. Jalankan dari venv apps/api atau "
            "pip install psycopg[binary]."
        )

    rows = read_rows(args.csv)
    with psycopg.connect(normalize_dsn(args.dsn)) as connection:
        with connection.cursor() as cursor:
            district_ids = load_district_ids(cursor)

        unmatched = sorted({code for code, _ in rows} - district_ids.keys())
        if unmatched and not args.skip_unmatched:
            preview = ", ".join(unmatched[:10])
            raise SystemExit(
                f"{len(unmatched)} kode kecamatan tidak ditemukan di "
                f"core.districts: {preview}. Periksa format kode "
                "(contoh 32.01.01) atau pakai --skip-unmatched."
            )

        prepared = [
            (mean_hujan_mm, district_ids[code])
            for code, mean_hujan_mm in rows
            if code in district_ids
        ]

        with connection.cursor() as cursor:
            cursor.executemany(
                """
                UPDATE core.district_hazard_statistics
                SET mean_hujan_mm = %s
                WHERE district_id = %s
                """,
                prepared,
            )
            written = cursor.rowcount if cursor.rowcount >= 0 else None
        connection.commit()

    written = len(prepared) if written is None else written
    null_rainfall = sum(1 for _, value in rows if value is None)
    print(
        f"sumber={len(rows)} baris; diupdate={written}; "
        f"mean_hujan NULL={null_rainfall}; dilewati={len(rows) - len(prepared)}"
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())

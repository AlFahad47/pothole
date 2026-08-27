"""Load a road-centreline shapefile into ``road_segment``.

Source of record for rural roads is LGED's open shapefile, published on the
Humanitarian Data Exchange:

    https://data.humdata.org/dataset/bangladesh-roads

Usage::

    python -m gorto_ingest.load_roads data/raw/bgd_trs_roads_lged.shp --source LGED
    python -m gorto_ingest.load_roads data/raw/rhd_roads.shp --source RHD --dry-run

``--dry-run`` reports how every road type in the file would be classified and
writes nothing, which is the sane first step with an unfamiliar release.
"""

import argparse
from collections import Counter
from collections.abc import Iterator
from dataclasses import dataclass

import shapefile
from shapely.geometry import LineString, shape

from gorto_ingest.db import connection
from gorto_ingest.road_classes import classify_lged, classify_rhd

#: Attribute names these files have used for the same thing across releases.
NAME_FIELDS = ("road_name", "name", "rdname", "road_nm")
CODE_FIELDS = ("lged_code", "road_code", "code", "rd_code")
TYPE_FIELDS = ("type", "road_type", "rdtype", "class")


@dataclass(frozen=True, slots=True)
class RoadRow:
    segment_ref: str
    road_name: str | None
    road_code: str | None
    road_class: str
    wkt: str


def _first_present(record: dict, candidates: tuple[str, ...]) -> str | None:
    for key in candidates:
        for actual, value in record.items():
            if actual.lower() == key and value not in (None, ""):
                return str(value).strip()
    return None


def _classify(source: str, road_type: str | None, road_code: str | None) -> str | None:
    return classify_rhd(road_code) if source == "RHD" else classify_lged(road_type)


def read_roads(path: str, source: str) -> Iterator[tuple[RoadRow | None, str | None]]:
    """Yield ``(row, unmapped_type)`` for every feature in the shapefile.

    Geometry is emitted per part, so a multi-part road becomes several
    segments -- nearest-neighbour matching wants simple lines.
    """
    reader = shapefile.Reader(path)

    for index, item in enumerate(reader.iterShapeRecords()):
        record = item.record.as_dict()
        road_name = _first_present(record, NAME_FIELDS)
        road_code = _first_present(record, CODE_FIELDS)
        road_type = _first_present(record, TYPE_FIELDS)

        road_class = _classify(source, road_type, road_code)
        if road_class is None:
            yield None, road_type or road_code or "<blank>"
            continue

        geometry = shape(item.shape.__geo_interface__)
        lines = geometry.geoms if geometry.geom_type == "MultiLineString" else [geometry]

        for part, line in enumerate(lines):
            if not isinstance(line, LineString) or line.is_empty:
                continue
            yield (
                RoadRow(
                    segment_ref=f"{road_code or index}-{part}",
                    road_name=road_name,
                    road_code=road_code,
                    road_class=road_class,
                    wkt=line.wkt,
                ),
                None,
            )


INSERT_SQL = """
    INSERT INTO road_segment (source, segment_ref, road_name, road_code, road_class, geom)
    VALUES (%s, %s, %s, %s, %s, ST_GeomFromText(%s, 4326))
    ON CONFLICT (source, segment_ref) DO UPDATE
        SET road_name = EXCLUDED.road_name,
            road_code = EXCLUDED.road_code,
            road_class = EXCLUDED.road_class,
            geom = EXCLUDED.geom
"""

#: Rows per executemany batch. Large enough to be fast, small enough to watch.
BATCH_SIZE = 2_000


def load(path: str, source: str, dry_run: bool) -> None:
    rows: list[RoadRow] = []
    unmapped: Counter[str] = Counter()

    for row, unmapped_type in read_roads(path, source):
        if row is not None:
            rows.append(row)
        elif unmapped_type is not None:
            unmapped[unmapped_type] += 1

    print(f"{len(rows)} segments ready from {path}")
    if unmapped:
        print("\nUnrecognised road types (add these to road_classes.py):")
        for label, count in unmapped.most_common():
            print(f"  {count:>7}  {label}")

    if dry_run:
        print("\nDry run: nothing written.")
        return

    with connection() as conn, conn.cursor() as cursor:
        for start in range(0, len(rows), BATCH_SIZE):
            batch = rows[start : start + BATCH_SIZE]
            cursor.executemany(
                INSERT_SQL,
                [
                    (source, r.segment_ref, r.road_name, r.road_code, r.road_class, r.wkt)
                    for r in batch
                ],
            )
            conn.commit()
            print(f"  wrote {min(start + BATCH_SIZE, len(rows))}/{len(rows)}")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("shapefile", help="Path to the .shp file")
    parser.add_argument("--source", choices=("LGED", "RHD", "CITY"), required=True)
    parser.add_argument("--dry-run", action="store_true", help="Report classification only")
    args = parser.parse_args()

    load(args.shapefile, args.source, args.dry_run)


if __name__ == "__main__":
    main()

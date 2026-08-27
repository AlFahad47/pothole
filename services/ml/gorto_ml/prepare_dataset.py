"""Turn the RDD2022 archive into a YOLO dataset for Bangladesh.

Reads the selected countries straight out of the 13 GB zip and writes the YOLO
layout in one pass -- no intermediate extraction, so peak disk use is the zip
plus the subset, not the zip plus a full extraction plus the subset.

Usage::

    python -m gorto_ml.prepare_dataset --zip data/raw/rdd2022/RDD2022.zip
    python -m gorto_ml.prepare_dataset --zip ... --countries India --limit 200

`--limit` builds a tiny dataset for checking the pipeline end to end before
committing to a full run.
"""

import argparse
import hashlib
import io
import zipfile
from collections import Counter
from pathlib import Path

import yaml

from gorto_ml.classes import DEFAULT_COUNTRIES, GORTO_CLASSES
from gorto_ml.voc_to_yolo import parse_voc, to_yolo_line

#: Share of images held back for validation.
VAL_SPLIT = 0.15

#: Cap on images with no damage at all.
#:
#: A few negatives teach the model that shadows, patches and manhole covers are
#: not potholes. Too many and it learns that predicting nothing is usually
#: right, which is the failure mode that makes a detector look "quiet" and
#: useless.
MAX_NEGATIVE_SHARE = 0.10


def _is_validation(stem: str) -> bool:
    """Assign an image to train or val deterministically.

    Hashing the filename rather than shuffling means re-running the script
    keeps the same split. A reshuffle would leak validation images into
    training on the next run and quietly inflate the reported accuracy.
    """
    digest = hashlib.sha256(stem.encode()).digest()
    return (digest[0] / 255.0) < VAL_SPLIT


def _open_country_archives(
    archive: zipfile.ZipFile, countries: tuple[str, ...]
) -> dict[str, zipfile.ZipFile]:
    """Return one open archive per wanted country.

    The RDD2022 release nests a zip per country inside the outer archive
    (``RDD2022/India.zip`` and so on) rather than shipping a flat tree. Only
    the wanted countries are read into memory -- which is the whole point, as
    Norway alone is 10.6 GB of the 13 GB download while India and
    China_MotorBike together are 0.72 GB.

    A flat layout is still handled, so an older or re-packed release works.
    """
    nested: dict[str, zipfile.ZipFile] = {}

    for info in archive.infolist():
        if not info.filename.lower().endswith(".zip"):
            continue
        country = Path(info.filename).stem
        if country in countries:
            print(f"  opening {country}.zip ({info.file_size / 1e9:.2f} GB)")
            nested[country] = zipfile.ZipFile(io.BytesIO(archive.read(info.filename)))

    if not nested:
        # Flat layout: the outer archive is itself the tree.
        return dict.fromkeys(countries, archive)  # type: ignore[arg-type]

    return nested


def _member_index(
    archives: dict[str, zipfile.ZipFile], countries: tuple[str, ...]
) -> dict[str, dict]:
    """Pair each training image in the wanted countries with its annotation."""
    pairs: dict[str, dict] = {}

    for country, archive in archives.items():
        for info in archive.infolist():
            if info.is_dir():
                continue

            path = Path(info.filename)
            parts = path.parts
            # Expected: <Country>/train/{images|annotations/xmls}/<file>
            if "train" not in parts:
                continue
            # A flat archive holds every country, so filter by path as well.
            if len(archives) == 1 and country not in parts and country not in countries:
                continue

            stem = path.stem
            entry = pairs.setdefault(stem, {"country": country, "archive": country})

            if path.suffix.lower() in {".jpg", ".jpeg", ".png"}:
                entry["image"] = info.filename
            elif path.suffix.lower() == ".xml":
                entry["annotation"] = info.filename

    return pairs


def _balanced_order(pairs: dict[str, dict], countries: tuple[str, ...]) -> list[tuple[str, dict]]:
    """Interleave images from each country so a `--limit` stays representative.

    Plain alphabetical order would fill a 3,000-image cap with every
    China_MotorBike frame before reaching India at all, training the model
    almost entirely on the smaller subset.
    """
    by_country: dict[str, list[tuple[str, dict]]] = {c: [] for c in countries}
    for stem, entry in sorted(pairs.items()):
        by_country.setdefault(entry["country"], []).append((stem, entry))

    interleaved: list[tuple[str, dict]] = []
    queues = [q for q in by_country.values() if q]
    position = 0
    while queues:
        for queue in list(queues):
            if position < len(queue):
                interleaved.append(queue[position])
            else:
                queues.remove(queue)
        position += 1

    return interleaved


def prepare(zip_path: Path, out_dir: Path, countries: tuple[str, ...], limit: int | None) -> None:
    images_dir = out_dir / "images"
    labels_dir = out_dir / "labels"
    for split in ("train", "val"):
        (images_dir / split).mkdir(parents=True, exist_ok=True)
        (labels_dir / split).mkdir(parents=True, exist_ok=True)

    written = Counter()
    class_counts: Counter[str] = Counter()
    negatives = 0
    skipped_no_image = 0

    with zipfile.ZipFile(zip_path) as outer:
        print(f"Reading {', '.join(countries)} from {zip_path.name}")
        archives = _open_country_archives(outer, countries)
        pairs = _member_index(archives, countries)
        print(f"{len(pairs)} candidate images across {', '.join(countries)}")

        for position, (stem, entry) in enumerate(_balanced_order(pairs, countries)):
            if limit is not None and sum(written.values()) >= limit:
                break

            image_member = entry.get("image")
            annotation_member = entry.get("annotation")
            if image_member is None:
                skipped_no_image += 1
                continue

            source = archives[entry["archive"]]

            lines: list[str] = []
            if annotation_member is not None:
                annotation = parse_voc(
                    source.read(annotation_member).decode("utf-8", errors="replace")
                )
                for box in annotation.boxes:
                    line = to_yolo_line(box, annotation.width, annotation.height)
                    if line is not None:
                        lines.append(line)
                        class_counts[box.label] += 1

            if not lines:
                # Keep a limited number of damage-free images as negatives.
                if negatives >= max(1, int(sum(written.values()) * MAX_NEGATIVE_SHARE)):
                    continue
                negatives += 1

            split = "val" if _is_validation(stem) else "train"
            suffix = Path(image_member).suffix.lower()

            (images_dir / split / f"{stem}{suffix}").write_bytes(source.read(image_member))
            (labels_dir / split / f"{stem}.txt").write_text("\n".join(lines), encoding="utf-8")
            written[split] += 1

            if position % 500 == 0:
                print(f"  {sum(written.values())} written...")

    data_yaml = {
        "path": str(out_dir.resolve()).replace("\\", "/"),
        "train": "images/train",
        "val": "images/val",
        "names": {index: name for index, name in enumerate(GORTO_CLASSES)},
    }
    (out_dir / "data.yaml").write_text(yaml.safe_dump(data_yaml, sort_keys=False), encoding="utf-8")

    print("\n--- dataset ready ---")
    print(f"train images : {written['train']}")
    print(f"val images   : {written['val']}")
    print(f"negatives    : {negatives}")
    if skipped_no_image:
        print(f"skipped (annotation without image): {skipped_no_image}")
    print("\nboxes per class:")
    for name in GORTO_CLASSES:
        print(f"  {name:<16} {class_counts[name]}")
    print(f"\ndata.yaml -> {out_dir / 'data.yaml'}")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--zip", type=Path, required=True, help="RDD2022 zip archive")
    parser.add_argument("--out", type=Path, default=Path("data/processed/gorto-bd"))
    parser.add_argument("--countries", nargs="+", default=list(DEFAULT_COUNTRIES))
    parser.add_argument("--limit", type=int, default=None, help="Cap images, for a smoke run")
    args = parser.parse_args()

    if not args.zip.exists():
        raise SystemExit(f"Archive not found: {args.zip}")

    prepare(args.zip, args.out, tuple(args.countries), args.limit)


if __name__ == "__main__":
    main()

"""Fold the Bangladeshi MWPD dataset into the Gorto training set.

MWPD (Multi-Weather Pothole Detection), Parvin, Munsy and Nur, American
International University Bangladesh. CC BY 4.0,
https://doi.org/10.17632/s5hx9n2jc3.2

Why this dataset: RDD2022 potholes are mostly dry, dark and isolated, while a
Bangladeshi road in monsoon is wet, and a flooded pothole reads *lighter* than
the tarmac around it rather than darker. MWPD covers rain, twilight and night,
which is the gap.

Two things about it have to be handled or the training set is worse than
useless:

1. It ships ~3,087 files but only **871 unique photographs**; the rest are
   pre-baked rotation augmentations. Ultralytics augments during training
   anyway, so keeping every copy only over-samples whichever photos happened to
   be augmented most.

2. Its published train/valid/test split **leaks**: 89 source photographs appear
   in both train and valid, 48 in train and test. A model validated that way is
   scored on pictures it trained on. We re-split by source photograph instead.
"""

import argparse
import os
import re
import zipfile
from collections import Counter
from pathlib import Path

from gorto_ml.classes import GORTO_CLASSES, class_index
from gorto_ml.prepare_dataset import VAL_SPLIT, _is_validation

#: MWPD is single-class; every box is a pothole.
MWPD_CLASS = "pothole"

#: Roboflow exports name files "<source>_jpg.rf.<hash>.jpg".
_ROBOFLOW_NAME = re.compile(r"(.+?)_jpg\.rf\.[0-9a-f]+", re.IGNORECASE)


def source_photo_of(path: str) -> str:
    """Identify the original photograph behind an augmented copy.

    This is the whole leakage defence: splitting on filenames would scatter
    rotations of one photograph across train and validation.
    """
    base = os.path.basename(path)
    match = _ROBOFLOW_NAME.match(base)

    return match.group(1) if match else os.path.splitext(base)[0]


def _index_by_source(archive: zipfile.ZipFile) -> dict[str, dict[str, str]]:
    """One representative image per source photograph, with its label."""
    chosen: dict[str, dict[str, str]] = {}

    for name in sorted(archive.namelist()):
        if "/images/" not in name or not name.lower().endswith((".jpg", ".jpeg", ".png")):
            continue

        source = source_photo_of(name)
        if source in chosen:
            continue

        label = name.replace("/images/", "/labels/").rsplit(".", 1)[0] + ".txt"
        chosen[source] = {"image": name, "label": label}

    return chosen


def merge(zip_path: Path, out_dir: Path, limit: int | None) -> None:
    target_index = class_index(MWPD_CLASS)
    written = Counter()
    boxes = 0
    skipped_no_label = 0

    for split in ("train", "val"):
        (out_dir / "images" / split).mkdir(parents=True, exist_ok=True)
        (out_dir / "labels" / split).mkdir(parents=True, exist_ok=True)

    with zipfile.ZipFile(zip_path) as archive:
        by_source = _index_by_source(archive)
        print(f"{len(by_source)} unique source photographs in {zip_path.name}")

        for position, (source, entry) in enumerate(sorted(by_source.items())):
            if limit is not None and sum(written.values()) >= limit:
                break

            try:
                raw = archive.read(entry["label"]).decode("utf-8", errors="replace")
            except KeyError:
                skipped_no_label += 1
                continue

            lines: list[str] = []
            for line in raw.strip().splitlines():
                parts = line.split()
                if len(parts) != 5:
                    continue
                # Every MWPD class is a pothole; remap onto the Gorto index.
                lines.append(" ".join([str(target_index), *parts[1:]]))

            if not lines:
                continue

            # Split on the source photograph so no rotation of one picture can
            # appear on both sides of the evaluation.
            split = "val" if _is_validation(f"mwpd-{source}") else "train"
            stem = f"mwpd_{source}"
            suffix = Path(entry["image"]).suffix.lower()

            (out_dir / "images" / split / f"{stem}{suffix}").write_bytes(
                archive.read(entry["image"])
            )
            (out_dir / "labels" / split / f"{stem}.txt").write_text(
                "\n".join(lines), encoding="utf-8"
            )
            written[split] += 1
            boxes += len(lines)

            if position % 200 == 0:
                print(f"  {sum(written.values())} written...")

    print("\n--- MWPD merged ---")
    print(f"train images : {written['train']}")
    print(f"val images   : {written['val']}")
    print(f"pothole boxes: {boxes}")
    if skipped_no_label:
        print(f"skipped (no label): {skipped_no_label}")
    print(f"\nsplit ratio held at {VAL_SPLIT:.0%} validation, keyed on source photograph")
    print(f"classes unchanged: {list(GORTO_CLASSES)}")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--zip", type=Path, default=Path("data/raw/mwpd/mwpd.zip"))
    parser.add_argument("--out", type=Path, default=Path("data/processed/gorto-bd"))
    parser.add_argument("--limit", type=int, default=None)
    args = parser.parse_args()

    if not args.zip.exists():
        raise SystemExit(f"Archive not found: {args.zip}")

    merge(args.zip, args.out, args.limit)


if __name__ == "__main__":
    main()

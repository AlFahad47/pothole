"""The canonical class list for the Gorto detector.

This is the single source of truth for what the model predicts and in what
order. Order matters more than it looks: the model emits a score per class
index, and `decodeYoloOutput` in the app turns an index back into a label. If
this list and the trained weights disagree, every detection is silently
mislabelled -- potholes reported as cracks and vice versa.

To keep them honest, `export_tfjs.py` writes this list to `classes.json` beside
the exported model, and the app reads it at load time rather than trusting a
hard-coded copy.
"""

#: Classes the model is trained to predict, in index order.
GORTO_CLASSES: tuple[str, ...] = ("pothole", "crack", "alligator_crack")

#: RDD2022 damage codes mapped onto Gorto classes.
#:
#: D00 (longitudinal) and D10 (transverse) are both linear cracking and are
#: merged: the distinction does not change who fixes it or how urgent it is,
#: and merging roughly doubles the examples for that class.
#:
#: D20 (alligator cracking) is kept separate because it signals structural
#: failure of the base layer -- it is what a pothole looks like shortly before
#: it becomes one, which makes it genuinely useful to report early.
RDD_CODE_TO_CLASS: dict[str, str] = {
    "D00": "crack",
    "D10": "crack",
    "D20": "alligator_crack",
    "D40": "pothole",
}

#: RDD2022 subsets worth training on for Bangladesh.
#:
#: India has the closest road surfaces, traffic mix and damage patterns.
#: China_MotorBike is filmed from a motorbike, which matches the camera height
#: and vibration of a phone clipped to a bike here far better than the
#: car-roof and drone footage in the other subsets.
DEFAULT_COUNTRIES: tuple[str, ...] = ("India", "China_MotorBike")


def class_index(name: str) -> int:
    """Index of a class, as YOLO label files must encode it."""
    return GORTO_CLASSES.index(name)


def class_for_rdd_code(code: str) -> str | None:
    """Gorto class for an RDD2022 damage code, or None if we do not train it."""
    return RDD_CODE_TO_CLASS.get(code.strip().upper())

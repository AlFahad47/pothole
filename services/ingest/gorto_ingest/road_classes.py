"""Mapping agency road-type labels onto Gorto's road classes.

LGED and RHD each describe road types in their own words, and the wording
varies between shapefile releases. Everything unrecognised is reported rather
than silently bucketed, because a road quietly mapped to the wrong class sends
every complaint on it to the wrong department.
"""

#: LGED shapefile "type" values, lower-cased, to Gorto road classes.
LGED_TYPE_MAP: dict[str, str] = {
    "upazila road": "upazila",
    "upazila roads": "upazila",
    "uzr": "upazila",
    "union road": "union",
    "union roads": "union",
    "unr": "union",
    "village road a": "village_a",
    "village road-a": "village_a",
    "vra": "village_a",
    "village road b": "village_b",
    "village road-b": "village_b",
    "vrb": "village_b",
}

#: RHD road classes, usually carried in the road code's first letter.
RHD_CODE_PREFIX_MAP: dict[str, str] = {
    "N": "national",
    "R": "regional",
    "Z": "zilla",
}


def classify_lged(road_type: str | None) -> str | None:
    """Return a Gorto road class, or None when the label is unrecognised."""
    if not road_type:
        return None
    return LGED_TYPE_MAP.get(road_type.strip().lower())


def classify_rhd(road_code: str | None) -> str | None:
    """Derive an RHD class from a road code such as ``N5`` or ``Z1401``."""
    if not road_code:
        return None

    prefix = road_code.strip()[:1].upper()
    return RHD_CODE_PREFIX_MAP.get(prefix)

"""Routing a pothole to the body that must fix it.

This mirrors ``resolveAuthority`` in ``@gorto/core`` on purpose. The handset
needs the answer offline so a rider sees who is responsible before anything is
uploaded; the server needs it because complaints are generated server-side, not
on the phone. The rules therefore live in two languages, and the precedence
table below and its TypeScript twin must be changed together -- both are
covered by tests encoding the same cases.
"""

from dataclasses import dataclass
from enum import StrEnum

RHD_ROAD_CLASSES = frozenset({"national", "regional", "zilla"})
LGED_ROAD_CLASSES = frozenset({"upazila", "union", "village_a", "village_b"})

RHD_NAME = "Roads and Highways Department"
LGED_NAME = "Local Government Engineering Department"

#: Furthest a matched centreline may sit from the report and still mean anything.
MAX_ROAD_MATCH_DISTANCE_M = 60.0

#: Confidence when only the administrative boundary is known.
AREA_ONLY_CONFIDENCE = 0.4

#: Share of confidence that decays with distance from the centreline.
_DISTANCE_CONFIDENCE_WEIGHT = 0.7


class Authority(StrEnum):
    RHD = "RHD"
    LGED = "LGED"
    CITY_CORPORATION = "CITY_CORPORATION"
    POURASHAVA = "POURASHAVA"
    UNKNOWN = "UNKNOWN"


@dataclass(frozen=True, slots=True)
class RoadMatch:
    segment_id: int
    road_name: str | None
    road_code: str | None
    road_class: str
    distance_m: float


@dataclass(frozen=True, slots=True)
class AdminArea:
    division_name: str | None = None
    district_name: str | None = None
    upazila_name: str | None = None
    city_corporation: str | None = None
    pourashava: str | None = None


@dataclass(frozen=True, slots=True)
class AuthorityAssignment:
    authority: Authority
    authority_name: str | None
    road_name: str | None
    road_code: str | None
    road_class: str | None
    confidence: float
    reason: str


def confidence_for_distance(distance_m: float) -> float:
    """Confidence in a match: highest on the centreline, falling with distance."""
    decay = min(1.0, max(0.0, distance_m) / MAX_ROAD_MATCH_DISTANCE_M)
    return 1.0 - decay * _DISTANCE_CONFIDENCE_WEIGHT


def _describe(match: RoadMatch) -> str:
    if match.road_code:
        return f"{match.road_name or 'road'} ({match.road_code})"
    return match.road_name or "this road"


def _usable(match: RoadMatch | None) -> RoadMatch | None:
    if match is None or match.distance_m > MAX_ROAD_MATCH_DISTANCE_M:
        return None
    return match


def resolve_authority(match: RoadMatch | None, area: AdminArea) -> AuthorityAssignment:
    """Decide which body in Bangladesh is answerable for a pothole.

    Precedence:

    1. An RHD-classed road belongs to RHD even inside a city corporation.
    2. An LGED-classed road belongs to LGED wherever it lies.
    3. Otherwise the local body governing the ground: city corporation, then
       pourashava.
    4. Failing that, say so rather than guess.

    Road class outranks the boundary because a class states who built and owns
    the road, while a boundary only states where it happens to run.
    """
    road = _usable(match)
    road_name = road.road_name if road else None
    road_code = road.road_code if road else None
    road_class = road.road_class if road else None

    if road is not None and road.road_class in RHD_ROAD_CLASSES:
        return AuthorityAssignment(
            authority=Authority.RHD,
            authority_name=RHD_NAME,
            road_name=road_name,
            road_code=road_code,
            road_class=road_class,
            confidence=confidence_for_distance(road.distance_m),
            reason=(
                f"{_describe(road)} is a {road.road_class} highway, "
                f"maintained by {RHD_NAME}."
            ),
        )

    if road is not None and road.road_class in LGED_ROAD_CLASSES:
        readable = road.road_class.replace("_", " ")
        return AuthorityAssignment(
            authority=Authority.LGED,
            authority_name=LGED_NAME,
            road_name=road_name,
            road_code=road_code,
            road_class=road_class,
            confidence=confidence_for_distance(road.distance_m),
            reason=(
                f"{_describe(road)} is an {readable} road, "
                f"maintained by {LGED_NAME}."
            ),
        )

    if area.city_corporation:
        return AuthorityAssignment(
            authority=Authority.CITY_CORPORATION,
            authority_name=area.city_corporation,
            road_name=road_name,
            road_code=road_code,
            road_class=road_class,
            confidence=AREA_ONLY_CONFIDENCE,
            reason=(
                f"This street falls inside {area.city_corporation}, which maintains "
                "city roads other than national highways."
            ),
        )

    if area.pourashava:
        return AuthorityAssignment(
            authority=Authority.POURASHAVA,
            authority_name=area.pourashava,
            road_name=road_name,
            road_code=road_code,
            road_class=road_class,
            confidence=AREA_ONLY_CONFIDENCE,
            reason=(
                f"This street falls inside {area.pourashava}, which maintains "
                "municipal roads."
            ),
        )

    return AuthorityAssignment(
        authority=Authority.UNKNOWN,
        authority_name=None,
        road_name=road_name,
        road_code=road_code,
        road_class=road_class,
        confidence=0.0,
        reason="No road segment or local body could be matched to this location.",
    )

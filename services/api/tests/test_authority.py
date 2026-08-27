"""The Python authority rules must agree with the TypeScript ones in @gorto/core.

These cases deliberately mirror packages/core/tests/ownership.test.ts, so a
change to one set of rules that is not made in the other fails here.
"""

from app.authority import AdminArea, Authority, RoadMatch, resolve_authority

RURAL = AdminArea(division_name="Dhaka", district_name="Gazipur", upazila_name="Kaliakair")
DHAKA_NORTH = AdminArea(
    division_name="Dhaka",
    district_name="Dhaka",
    city_corporation="Dhaka North City Corporation",
)
POURASHAVA = AdminArea(
    division_name="Khulna",
    district_name="Jessore",
    pourashava="Jhikargachha Pourashava",
)


def road(**overrides) -> RoadMatch:
    base = {
        "segment_id": 42,
        "road_name": "Dhaka-Aricha Highway",
        "road_code": "N5",
        "road_class": "national",
        "distance_m": 4.0,
    }
    return RoadMatch(**{**base, **overrides})


def test_national_highway_belongs_to_rhd():
    assert resolve_authority(road(), RURAL).authority is Authority.RHD


def test_national_highway_stays_with_rhd_inside_a_city_corporation():
    assert resolve_authority(road(), DHAKA_NORTH).authority is Authority.RHD


def test_regional_and_zilla_roads_belong_to_rhd():
    assert resolve_authority(road(road_class="regional"), RURAL).authority is Authority.RHD
    assert resolve_authority(road(road_class="zilla"), RURAL).authority is Authority.RHD


def test_ordinary_city_street_belongs_to_the_city_corporation():
    assignment = resolve_authority(road(road_class="unclassified"), DHAKA_NORTH)

    assert assignment.authority is Authority.CITY_CORPORATION
    assert assignment.authority_name == "Dhaka North City Corporation"


def test_municipal_street_belongs_to_the_pourashava():
    assignment = resolve_authority(road(road_class="unclassified"), POURASHAVA)

    assert assignment.authority is Authority.POURASHAVA
    assert assignment.authority_name == "Jhikargachha Pourashava"


def test_rural_roads_belong_to_lged():
    for road_class in ("upazila", "union", "village_a", "village_b"):
        assert resolve_authority(road(road_class=road_class), RURAL).authority is Authority.LGED


def test_falls_back_to_city_corporation_without_a_road_match():
    assignment = resolve_authority(None, DHAKA_NORTH)

    assert assignment.authority is Authority.CITY_CORPORATION
    assert assignment.confidence < 0.5


def test_reports_unknown_when_nothing_is_known():
    assert resolve_authority(None, AdminArea()).authority is Authority.UNKNOWN


def test_confidence_falls_with_distance_from_the_centreline():
    near = resolve_authority(road(distance_m=2), RURAL)
    far = resolve_authority(road(distance_m=45), RURAL)

    assert far.confidence < near.confidence


def test_ignores_an_implausibly_distant_road_match():
    assignment = resolve_authority(road(distance_m=200), DHAKA_NORTH)

    assert assignment.authority is Authority.CITY_CORPORATION


def test_carries_the_matched_road_identity_through():
    assignment = resolve_authority(road(), RURAL)

    assert assignment.road_code == "N5"
    assert assignment.road_name == "Dhaka-Aricha Highway"

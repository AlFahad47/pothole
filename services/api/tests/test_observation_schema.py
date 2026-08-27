"""An observation may be seen, felt, or both -- but never neither."""

import pytest
from pydantic import ValidationError

from app.schemas import ObservationIn

BASE = {
    "client_id": "abcdefgh1234",
    "trip_id": "trip-1",
    "model_id": "jolt-detector-v1",
    "lat": 23.8103,
    "lon": 90.4125,
    "gps_accuracy_m": 6.0,
    "captured_at": "2026-08-26T10:00:00Z",
    "severity": "severe",
}

BBOX = {"x": 0.4, "y": 0.6, "width": 0.18, "height": 0.12}


def test_accepts_a_camera_only_sighting():
    observation = ObservationIn(**BASE, label="pothole", confidence=0.82, bbox=BBOX)

    assert observation.source == "vision"
    assert observation.jolt_peak_to_peak is None


def test_accepts_a_sensor_only_strike():
    """The camera cannot see a hole the wheel is already in."""
    observation = ObservationIn(
        **BASE, source="motion", jolt_peak_to_peak=9.4, jolt_roughness=11.2
    )

    assert observation.source == "motion"
    assert observation.bbox is None


def test_accepts_a_strike_confirmed_by_the_camera():
    observation = ObservationIn(
        **BASE,
        source="fused",
        label="pothole",
        confidence=0.61,
        bbox=BBOX,
        jolt_peak_to_peak=12.0,
        jolt_roughness=14.5,
    )

    assert observation.source == "fused"


def test_rejects_a_report_with_no_evidence_at_all():
    with pytest.raises(ValidationError):
        ObservationIn(**BASE)


def test_rejects_an_unknown_source():
    with pytest.raises(ValidationError):
        ObservationIn(**BASE, source="telepathy", jolt_peak_to_peak=9.0)


def test_rejects_an_implausible_jolt():
    # 200 m/s2 is roughly 20g; a phone reporting that has fallen, not driven.
    with pytest.raises(ValidationError):
        ObservationIn(**BASE, source="motion", jolt_peak_to_peak=500.0)


def test_still_rejects_coordinates_outside_bangladesh():
    outside = {**BASE, "lat": 48.85, "lon": 2.35}

    with pytest.raises(ValidationError):
        ObservationIn(**outside, source="motion", jolt_peak_to_peak=9.0)

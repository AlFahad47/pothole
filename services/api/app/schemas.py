"""Wire formats for the public API.

Field names follow the handset payload in apps/mobile/src/lib/api/client.ts.
"""

from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

Severity = Literal["minor", "moderate", "severe", "critical"]
DetectionSource = Literal["vision", "motion", "fused"]
DamageLabel = Literal["pothole", "crack", "ravelling", "edge_break"]

#: Bangladesh's bounding box. A report outside it is a bug or an attack, not a pothole.
BD_MIN_LAT, BD_MAX_LAT = 20.5, 26.7
BD_MIN_LON, BD_MAX_LON = 88.0, 92.7


class BoundingBox(BaseModel):
    x: float = Field(ge=0, le=1)
    y: float = Field(ge=0, le=1)
    width: float = Field(ge=0, le=1)
    height: float = Field(ge=0, le=1)


class ObservationIn(BaseModel):
    """One sighting uploaded from a handset."""

    model_config = ConfigDict(extra="forbid")

    client_id: str = Field(min_length=8, max_length=64)
    trip_id: str = Field(min_length=1, max_length=64)
    model_id: str = Field(min_length=1, max_length=64)
    lat: float = Field(ge=BD_MIN_LAT, le=BD_MAX_LAT)
    lon: float = Field(ge=BD_MIN_LON, le=BD_MAX_LON)
    gps_accuracy_m: float = Field(ge=0, le=10_000)
    captured_at: datetime
    speed_kmh: float | None = Field(default=None, ge=0, le=300)
    severity: Severity

    #: Which sense noticed the defect. A strike felt through the suspension is
    #: stronger evidence than a shape resolved at distance, and an authority is
    #: entitled to know which it is looking at.
    source: DetectionSource = "vision"

    # Camera evidence. Absent on a sensor-only strike.
    label: DamageLabel | None = None
    confidence: float | None = Field(default=None, ge=0, le=1)
    bbox: BoundingBox | None = None

    # Accelerometer evidence. Absent on a camera-only sighting.
    jolt_peak_to_peak: float | None = Field(default=None, ge=0, le=200)
    jolt_roughness: float | None = Field(default=None, ge=0, le=500)

    @model_validator(mode="after")
    def _requires_some_evidence(self) -> "ObservationIn":
        """Reject a report that neither saw nor felt anything.

        Without this a client bug could fill the map with empty rows that no
        authority could act on and no reviewer could verify.
        """
        if self.confidence is None and self.jolt_peak_to_peak is None:
            raise ValueError("An observation needs camera or accelerometer evidence.")
        return self


class ObservationAccepted(BaseModel):
    id: str
    pothole_id: str
    merged_into_existing: bool


class ContractOut(BaseModel):
    """The public procurement record behind a stretch of road."""

    tender_id: str | None
    package_no: str | None
    title: str
    contractor_name: str | None
    procuring_entity: str | None
    contract_value_bdt: float | None
    awarded_on: date | None
    completion_due_on: date | None
    defect_liability_until: date | None
    #: True while the contractor is still obliged to repair defects free of charge.
    under_defect_liability: bool
    source_url: str | None
    match_confidence: float


class PotholeOut(BaseModel):
    id: str
    lat: float
    lon: float
    severity: Severity
    confidence: float
    observation_count: int
    device_count: int
    first_seen_at: datetime
    last_seen_at: datetime
    status: str
    authority: str
    authority_name: str | None
    authority_confidence: float
    authority_reason: str | None = None
    road_name: str | None = None
    road_code: str | None = None
    contract: ContractOut | None = None

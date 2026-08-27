"""Intake for sightings uploaded from handsets."""

import hashlib
import json
import uuid

from fastapi import APIRouter, Depends, File, Form, Header, HTTPException, UploadFile, status
from pydantic import ValidationError
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.db import get_session
from app.schemas import ObservationAccepted, ObservationIn
from app.services.clustering import attach_to_pothole, refresh_pothole_stats
from app.services.road_matcher import assign_authority, contract_for_segment
from app.services.storage import save_evidence_image

router = APIRouter(prefix="/api/v1", tags=["observations"])

_EXISTING_SQL = text("SELECT id, pothole_id FROM observation WHERE client_id = :client_id")

_INSERT_SQL = text("""
    INSERT INTO observation (
        client_id, pothole_id, trip_id, device_hash, model_id, geom,
        gps_accuracy_m, captured_at, speed_kmh, severity, source, label,
        confidence, bbox, jolt_peak_to_peak, jolt_roughness, image_key
    )
    VALUES (
        :client_id, :pothole_id, :trip_id, :device_hash, :model_id,
        ST_SetSRID(ST_MakePoint(:lon, :lat), 4326),
        :gps_accuracy_m, :captured_at, :speed_kmh, :severity, :source, :label,
        :confidence, CAST(:bbox AS jsonb), :jolt_peak_to_peak, :jolt_roughness,
        :image_key
    )
    RETURNING id
""")


def _device_hash(device_id: str | None) -> str | None:
    """Hash the device id rather than storing it.

    Distinct-device counting is the only thing this value is for, and a hash
    supports that without keeping an identifier that could track a rider.
    """
    if not device_id:
        return None
    return hashlib.sha256(device_id.encode("utf-8")).hexdigest()


@router.post(
    "/observations",
    response_model=ObservationAccepted,
    status_code=status.HTTP_201_CREATED,
)
async def create_observation(
    observation: str = Form(...),
    image: UploadFile | None = File(default=None),
    x_device_id: str | None = Header(default=None),
    session: AsyncSession = Depends(get_session),
) -> ObservationAccepted:
    """Accept one sighting, place it on a road, and merge it into a pothole.

    The handset generates ``client_id``, so a retry after a dropped response
    returns the original result instead of creating a second pothole.
    """
    try:
        payload = ObservationIn.model_validate(json.loads(observation))
    except (json.JSONDecodeError, ValidationError) as cause:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_ENTITY, detail=f"Invalid observation: {cause}"
        ) from cause

    already = (
        await session.execute(_EXISTING_SQL, {"client_id": payload.client_id})
    ).first()
    if already is not None:
        return ObservationAccepted(
            id=str(already.id),
            pothole_id=str(already.pothole_id),
            merged_into_existing=True,
        )

    assignment, road = await assign_authority(session, payload.lat, payload.lon)
    contract = (
        await contract_for_segment(session, road.segment_id) if road is not None else None
    )

    pothole_id, merged = await attach_to_pothole(
        session,
        payload,
        assignment,
        road_segment_id=road.segment_id if road else None,
        contract_id=contract["id"] if contract else None,
    )

    image_key = await save_evidence_image(image)

    created = (
        await session.execute(
            _INSERT_SQL,
            {
                "client_id": payload.client_id,
                "pothole_id": uuid.UUID(pothole_id),
                "trip_id": payload.trip_id,
                "device_hash": _device_hash(x_device_id),
                "model_id": payload.model_id,
                "lat": payload.lat,
                "lon": payload.lon,
                "gps_accuracy_m": payload.gps_accuracy_m,
                "captured_at": payload.captured_at,
                "speed_kmh": payload.speed_kmh,
                "severity": payload.severity,
                "source": payload.source,
                "label": payload.label,
                "confidence": payload.confidence,
                "bbox": payload.bbox.model_dump_json() if payload.bbox else None,
                "jolt_peak_to_peak": payload.jolt_peak_to_peak,
                "jolt_roughness": payload.jolt_roughness,
                "image_key": image_key,
            },
        )
    ).first()

    await refresh_pothole_stats(session, pothole_id)

    return ObservationAccepted(
        id=str(created.id), pothole_id=pothole_id, merged_into_existing=merged
    )

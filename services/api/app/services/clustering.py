"""Merging sightings into potholes.

One rider passing the same hole on twenty commutes must not make it look like
twenty potholes, and one rider must not be able to mark a road as damaged on
their own. Both are handled here: sightings within a radius merge into one
pothole row, and the public map filters on how many distinct devices agree.
"""

import uuid

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.authority import AuthorityAssignment
from app.config import get_settings
from app.schemas import ObservationIn

_POINT = "ST_SetSRID(ST_MakePoint(:lon, :lat), 4326)"

_NEARBY_POTHOLE_SQL = text(f"""
    SELECT id
    FROM pothole
    WHERE ST_DWithin(geom::geography, {_POINT}::geography, :radius_m)
    ORDER BY geom <-> {_POINT}
    LIMIT 1
""")

_INSERT_POTHOLE_SQL = text(f"""
    INSERT INTO pothole (
        geom, severity, confidence, observation_count, device_count,
        first_seen_at, last_seen_at, road_segment_id, contract_id,
        authority, authority_name, authority_confidence
    )
    VALUES (
        {_POINT}, :severity, :confidence, 1, 1,
        :captured_at, :captured_at, :road_segment_id, :contract_id,
        :authority, :authority_name, :authority_confidence
    )
    RETURNING id
""")

# Severity only ever climbs: a hole seen once as critical stays critical even
# if a later pass catches it at a glancing angle.
_MERGE_POTHOLE_SQL = text("""
    UPDATE pothole
    SET last_seen_at = GREATEST(last_seen_at, :captured_at),
        first_seen_at = LEAST(first_seen_at, :captured_at),
        confidence = GREATEST(confidence, :confidence),
        severity = CASE
            WHEN array_position(ARRAY['minor','moderate','severe','critical'], :severity)
               > array_position(ARRAY['minor','moderate','severe','critical'], severity)
            THEN :severity ELSE severity
        END
    WHERE id = :pothole_id
    RETURNING id
""")

# Counts are derived from the observation table rather than incremented, so
# they stay correct however many times an upload is retried.
_REFRESH_STATS_SQL = text("""
    UPDATE pothole p
    SET observation_count = stats.total,
        device_count = GREATEST(stats.devices, 1)
    FROM (
        SELECT COUNT(*) AS total,
               COUNT(DISTINCT device_hash) AS devices
        FROM observation
        WHERE pothole_id = :pothole_id
    ) AS stats
    WHERE p.id = :pothole_id
""")


async def refresh_pothole_stats(session: AsyncSession, pothole_id: str) -> None:
    """Recount sightings and distinct devices for a pothole.

    Must be called *after* the observation row is inserted -- the counts are
    read from that table, not incremented in place.
    """
    await session.execute(_REFRESH_STATS_SQL, {"pothole_id": uuid.UUID(pothole_id)})


async def attach_to_pothole(
    session: AsyncSession,
    observation: ObservationIn,
    assignment: AuthorityAssignment,
    road_segment_id: int | None,
    contract_id: int | None,
) -> tuple[str, bool]:
    """Find or create the pothole this sighting belongs to.

    Returns the pothole id and whether it merged into an existing record.
    """
    settings = get_settings()
    location = {"lat": observation.lat, "lon": observation.lon}

    existing = (
        await session.execute(
            _NEARBY_POTHOLE_SQL, {**location, "radius_m": settings.cluster_radius_m}
        )
    ).first()

    if existing is not None:
        await session.execute(
            _MERGE_POTHOLE_SQL,
            {
                "pothole_id": existing.id,
                "captured_at": observation.captured_at,
                "confidence": observation.confidence,
                "severity": observation.severity,
            },
        )
        return str(existing.id), True

    created = (
        await session.execute(
            _INSERT_POTHOLE_SQL,
            {
                **location,
                "severity": observation.severity,
                "confidence": observation.confidence,
                "captured_at": observation.captured_at,
                "road_segment_id": road_segment_id,
                "contract_id": contract_id,
                "authority": assignment.authority.value,
                "authority_name": assignment.authority_name,
                "authority_confidence": assignment.confidence,
            },
        )
    ).first()

    return str(created.id), False

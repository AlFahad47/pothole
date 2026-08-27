"""Read side: the public pothole map and the accountability detail view."""

from datetime import date

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import get_settings
from app.db import get_session
from app.schemas import ContractOut, PotholeOut

router = APIRouter(prefix="/api/v1", tags=["potholes"])

#: Cap on rows per map request, so a whole-country bbox cannot exhaust memory.
MAX_MAP_ROWS = 2000

_BASE_COLUMNS = """
    p.id,
    ST_Y(p.geom) AS lat,
    ST_X(p.geom) AS lon,
    p.severity,
    p.confidence,
    p.observation_count,
    p.device_count,
    p.first_seen_at,
    p.last_seen_at,
    p.status,
    p.authority,
    p.authority_name,
    p.authority_confidence,
    r.road_name,
    r.road_code
"""

_MAP_SQL = text(f"""
    SELECT {_BASE_COLUMNS}
    FROM pothole p
    LEFT JOIN road_segment r ON r.id = p.road_segment_id
    WHERE p.device_count >= :min_devices
      AND p.status <> 'rejected'
      AND p.geom && ST_MakeEnvelope(:min_lon, :min_lat, :max_lon, :max_lat, 4326)
    ORDER BY p.last_seen_at DESC
    LIMIT :limit
""")

_DETAIL_SQL = text(f"""
    SELECT {_BASE_COLUMNS},
           c.tender_id, c.package_no, c.title, c.contractor_name,
           c.procuring_entity, c.contract_value_bdt, c.awarded_on,
           c.completion_due_on, c.defect_liability_until, c.source_url
    FROM pothole p
    LEFT JOIN road_segment r ON r.id = p.road_segment_id
    LEFT JOIN road_contract c ON c.id = p.contract_id
    WHERE p.id = :pothole_id
""")


def _contract_from(row) -> ContractOut | None:
    if row.title is None:
        return None

    liability_until = row.defect_liability_until
    return ContractOut(
        tender_id=row.tender_id,
        package_no=row.package_no,
        title=row.title,
        contractor_name=row.contractor_name,
        procuring_entity=row.procuring_entity,
        contract_value_bdt=float(row.contract_value_bdt) if row.contract_value_bdt else None,
        awarded_on=row.awarded_on,
        completion_due_on=row.completion_due_on,
        defect_liability_until=liability_until,
        under_defect_liability=liability_until is not None and liability_until >= date.today(),
        source_url=row.source_url,
        match_confidence=row.authority_confidence,
    )


def _pothole_from(row, contract: ContractOut | None = None) -> PotholeOut:
    return PotholeOut(
        id=str(row.id),
        lat=row.lat,
        lon=row.lon,
        severity=row.severity,
        confidence=row.confidence,
        observation_count=row.observation_count,
        device_count=row.device_count,
        first_seen_at=row.first_seen_at,
        last_seen_at=row.last_seen_at,
        status=row.status,
        authority=row.authority,
        authority_name=row.authority_name,
        authority_confidence=row.authority_confidence,
        road_name=row.road_name,
        road_code=row.road_code,
        contract=contract,
    )


@router.get("/potholes", response_model=list[PotholeOut])
async def list_potholes(
    min_lon: float = Query(..., ge=-180, le=180),
    min_lat: float = Query(..., ge=-90, le=90),
    max_lon: float = Query(..., ge=-180, le=180),
    max_lat: float = Query(..., ge=-90, le=90),
    limit: int = Query(default=500, ge=1, le=MAX_MAP_ROWS),
    session: AsyncSession = Depends(get_session),
) -> list[PotholeOut]:
    """Potholes inside a map viewport.

    Only potholes seen by at least ``public_map_min_devices`` distinct devices
    are returned, so no single handset can put a road on the public map.
    """
    rows = (
        await session.execute(
            _MAP_SQL,
            {
                "min_lon": min_lon,
                "min_lat": min_lat,
                "max_lon": max_lon,
                "max_lat": max_lat,
                "min_devices": get_settings().public_map_min_devices,
                "limit": limit,
            },
        )
    ).all()

    return [_pothole_from(row) for row in rows]


@router.get("/potholes/{pothole_id}", response_model=PotholeOut)
async def get_pothole(
    pothole_id: str, session: AsyncSession = Depends(get_session)
) -> PotholeOut:
    """One pothole with the procurement record behind its road, if known."""
    row = (await session.execute(_DETAIL_SQL, {"pothole_id": pothole_id})).first()
    if row is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, detail="No such pothole.")

    return _pothole_from(row, _contract_from(row))

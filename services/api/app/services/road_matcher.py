"""Turning a coordinate into an accountable road.

Everything here leans on PostGIS indexes: the ``<->`` operator walks the GiST
index rather than scanning, which matters because the road table holds the
whole LGED network -- hundreds of thousands of segments.
"""

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.authority import AdminArea, AuthorityAssignment, RoadMatch, resolve_authority

_POINT = "ST_SetSRID(ST_MakePoint(:lon, :lat), 4326)"

_NEAREST_ROAD_SQL = text(f"""
    SELECT id,
           road_name,
           road_code,
           road_class,
           ST_Distance(geom::geography, {_POINT}::geography) AS distance_m
    FROM road_segment
    ORDER BY geom <-> {_POINT}
    LIMIT 1
""")

_ADMIN_AREA_SQL = text(f"""
    SELECT level, name_en
    FROM admin_area
    WHERE ST_Contains(geom, {_POINT})
""")

# A contract still inside its defect liability period is the one worth naming,
# because the contractor is obliged to repair the defect at their own cost.
_CONTRACT_SQL = text("""
    SELECT c.id,
           c.tender_id,
           c.package_no,
           c.title,
           c.contractor_name,
           c.procuring_entity,
           c.contract_value_bdt,
           c.awarded_on,
           c.completion_due_on,
           c.defect_liability_until,
           c.source_url,
           l.match_confidence
    FROM contract_road_link l
    JOIN road_contract c ON c.id = l.contract_id
    WHERE l.road_segment_id = :segment_id
    ORDER BY (c.defect_liability_until >= CURRENT_DATE) DESC NULLS LAST,
             l.match_confidence DESC,
             c.awarded_on DESC
    LIMIT 1
""")


async def nearest_road(session: AsyncSession, lat: float, lon: float) -> RoadMatch | None:
    row = (await session.execute(_NEAREST_ROAD_SQL, {"lat": lat, "lon": lon})).first()
    if row is None:
        return None

    return RoadMatch(
        segment_id=row.id,
        road_name=row.road_name,
        road_code=row.road_code,
        road_class=row.road_class,
        distance_m=float(row.distance_m),
    )


async def admin_area_at(session: AsyncSession, lat: float, lon: float) -> AdminArea:
    """Collapse every boundary containing the point into one record.

    A point in Dhaka sits inside a division, a district and a city corporation
    at once, so the rows are folded by level rather than taking the first.
    """
    rows = (await session.execute(_ADMIN_AREA_SQL, {"lat": lat, "lon": lon})).all()
    by_level = {row.level: row.name_en for row in rows}

    return AdminArea(
        division_name=by_level.get("division"),
        district_name=by_level.get("district"),
        upazila_name=by_level.get("upazila"),
        city_corporation=by_level.get("city_corporation"),
        pourashava=by_level.get("pourashava"),
    )


async def contract_for_segment(session: AsyncSession, segment_id: int) -> dict | None:
    row = (await session.execute(_CONTRACT_SQL, {"segment_id": segment_id})).first()
    return dict(row._mapping) if row else None


async def assign_authority(
    session: AsyncSession, lat: float, lon: float
) -> tuple[AuthorityAssignment, RoadMatch | None]:
    """Resolve who must fix a pothole at this coordinate."""
    match = await nearest_road(session, lat, lon)
    area = await admin_area_at(session, lat, lon)

    return resolve_authority(match, area), match

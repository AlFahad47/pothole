-- Gorto schema.
--
-- Two ideas drive the layout:
--   1. An *observation* is one sighting from one handset; a *pothole* is the
--      physical hole several observations agree on. Only potholes go on the
--      public map, so one rider cannot inflate a road's damage count.
--   2. Accountability is a join, not an opinion: pothole -> road segment ->
--      road contract. Every claim the app makes must be traceable to a row.

CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- ---------------------------------------------------------------- reference

-- Road centrelines from LGED (open shapefiles) and RHD.
CREATE TABLE IF NOT EXISTS road_segment (
    id          bigserial PRIMARY KEY,
    source      text NOT NULL CHECK (source IN ('LGED', 'RHD', 'CITY', 'OSM')),
    segment_ref text NOT NULL,
    road_name   text,
    road_code   text,
    road_class  text NOT NULL CHECK (road_class IN (
                    'national', 'regional', 'zilla', 'upazila', 'union',
                    'village_a', 'village_b', 'city_street', 'unclassified')),
    geom        geometry(LineString, 4326) NOT NULL,
    UNIQUE (source, segment_ref)
);
CREATE INDEX IF NOT EXISTS road_segment_geom_idx ON road_segment USING GIST (geom);

-- Division / district / upazila / city corporation / pourashava boundaries.
CREATE TABLE IF NOT EXISTS admin_area (
    id      bigserial PRIMARY KEY,
    level   text NOT NULL CHECK (level IN (
                'division', 'district', 'upazila', 'city_corporation', 'pourashava')),
    name_en text NOT NULL,
    name_bn text,
    geom    geometry(MultiPolygon, 4326) NOT NULL
);
CREATE INDEX IF NOT EXISTS admin_area_geom_idx ON admin_area USING GIST (geom);
CREATE INDEX IF NOT EXISTS admin_area_level_idx ON admin_area (level);

-- Awarded road works, scraped from the public e-GP contract-award search.
CREATE TABLE IF NOT EXISTS road_contract (
    id                    bigserial PRIMARY KEY,
    tender_id             text,
    ocid                  text,
    package_no            text,
    title                 text NOT NULL,
    procuring_entity      text,
    ministry              text,
    contractor_name       text,
    contract_value_bdt    numeric(16, 2),
    awarded_on            date,
    completion_due_on     date,
    -- The lever that makes a complaint stick: inside this window the
    -- contractor must repair defects at their own cost.
    defect_liability_until date,
    source_url            text,
    fetched_at            timestamptz NOT NULL DEFAULT now(),
    UNIQUE (tender_id, package_no)
);

-- Which stretches of road a contract actually covers.
CREATE TABLE IF NOT EXISTS contract_road_link (
    contract_id     bigint NOT NULL REFERENCES road_contract(id) ON DELETE CASCADE,
    road_segment_id bigint NOT NULL REFERENCES road_segment(id) ON DELETE CASCADE,
    -- How the link was established, so weak matches can be shown as weak.
    match_method    text NOT NULL CHECK (match_method IN ('road_code', 'name_fuzzy', 'manual')),
    match_confidence real NOT NULL CHECK (match_confidence BETWEEN 0 AND 1),
    PRIMARY KEY (contract_id, road_segment_id)
);

-- ------------------------------------------------------------- crowd data

CREATE TABLE IF NOT EXISTS pothole (
    id                uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
    geom              geometry(Point, 4326) NOT NULL,
    severity          text NOT NULL CHECK (severity IN ('minor', 'moderate', 'severe', 'critical')),
    confidence        real NOT NULL,
    observation_count integer NOT NULL DEFAULT 1,
    -- A pothole only reaches the public map once independent devices agree.
    device_count      integer NOT NULL DEFAULT 1,
    first_seen_at     timestamptz NOT NULL,
    last_seen_at      timestamptz NOT NULL,
    road_segment_id   bigint REFERENCES road_segment(id),
    contract_id       bigint REFERENCES road_contract(id),
    authority         text NOT NULL DEFAULT 'UNKNOWN',
    authority_name    text,
    authority_confidence real NOT NULL DEFAULT 0,
    status            text NOT NULL DEFAULT 'reported'
                        CHECK (status IN ('reported', 'filed', 'acknowledged', 'fixed', 'rejected')),
    created_at        timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS pothole_geom_idx ON pothole USING GIST (geom);
CREATE INDEX IF NOT EXISTS pothole_status_idx ON pothole (status);

CREATE TABLE IF NOT EXISTS observation (
    id             uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
    -- Generated on the handset, so a retried upload cannot duplicate a pothole.
    client_id      text NOT NULL UNIQUE,
    pothole_id     uuid REFERENCES pothole(id) ON DELETE SET NULL,
    trip_id        text NOT NULL,
    device_hash    text,
    model_id       text NOT NULL,
    geom           geometry(Point, 4326) NOT NULL,
    gps_accuracy_m real NOT NULL,
    captured_at    timestamptz NOT NULL,
    speed_kmh      real,
    severity       text NOT NULL,
    label          text NOT NULL,
    confidence     real NOT NULL,
    bbox           jsonb NOT NULL,
    image_key      text,
    created_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS observation_geom_idx ON observation USING GIST (geom);
CREATE INDEX IF NOT EXISTS observation_pothole_idx ON observation (pothole_id);

-- One filed complaint against one pothole, with whatever the channel returned.
CREATE TABLE IF NOT EXISTS complaint (
    id             uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
    pothole_id     uuid NOT NULL REFERENCES pothole(id) ON DELETE CASCADE,
    channel        text NOT NULL CHECK (channel IN ('GRS', '333', 'EMAIL', 'MANUAL')),
    reference_no   text,
    body           text NOT NULL,
    filed_at       timestamptz NOT NULL DEFAULT now(),
    resolved_at    timestamptz,
    outcome        text
);

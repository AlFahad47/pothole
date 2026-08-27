-- Sensor-based pothole detection.
--
-- Vision misses most potholes: a hole 15 m ahead is a handful of pixels at the
-- resolution a phone can run in real time, and measured pothole recall was
-- 0.277. A pothole the vehicle *hits* needs no resolution at all -- the jolt
-- through the suspension is unambiguous, works at night and in rain, and
-- selects precisely the holes deep enough to damage vehicles.
--
-- So an observation may now carry camera evidence, accelerometer evidence, or
-- both, and the columns for each are independently nullable.

ALTER TABLE observation
    ADD COLUMN IF NOT EXISTS source text NOT NULL DEFAULT 'vision'
        CHECK (source IN ('vision', 'motion', 'fused')),
    ADD COLUMN IF NOT EXISTS jolt_peak_to_peak real,
    ADD COLUMN IF NOT EXISTS jolt_roughness real;

-- Camera fields become optional: a felt strike has no bounding box.
ALTER TABLE observation
    ALTER COLUMN label DROP NOT NULL,
    ALTER COLUMN confidence DROP NOT NULL,
    ALTER COLUMN bbox DROP NOT NULL;

-- Every observation must still be evidence of something.
ALTER TABLE observation
    DROP CONSTRAINT IF EXISTS observation_has_evidence;
ALTER TABLE observation
    ADD CONSTRAINT observation_has_evidence
    CHECK (confidence IS NOT NULL OR jolt_peak_to_peak IS NOT NULL);

CREATE INDEX IF NOT EXISTS observation_source_idx ON observation (source);

-- A pothole confirmed by both senses, or by a physical strike, deserves to be
-- distinguishable on the map from one only ever glimpsed by a camera.
ALTER TABLE pothole
    ADD COLUMN IF NOT EXISTS strike_count integer NOT NULL DEFAULT 0;

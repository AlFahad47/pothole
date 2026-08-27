-- Development seed: one national highway through Dhaka North, with the
-- procurement record behind it. Enough to exercise the whole accountability
-- join without loading the national dataset.

INSERT INTO road_segment (source, segment_ref, road_name, road_code, road_class, geom)
VALUES (
    'RHD', 'N5-dev-1', 'Dhaka-Aricha Highway', 'N5', 'national',
    ST_GeomFromText('LINESTRING(90.4100 23.8095, 90.4150 23.8110)', 4326)
)
ON CONFLICT (source, segment_ref) DO NOTHING;

INSERT INTO admin_area (level, name_en, name_bn, geom)
VALUES (
    'city_corporation', 'Dhaka North City Corporation', 'ঢাকা উত্তর সিটি কর্পোরেশন',
    ST_Multi(ST_GeomFromText(
        'POLYGON((90.40 23.80, 90.42 23.80, 90.42 23.82, 90.40 23.82, 90.40 23.80))', 4326))
)
ON CONFLICT DO NOTHING;

INSERT INTO road_contract (
    tender_id, package_no, title, procuring_entity, ministry, contractor_name,
    contract_value_bdt, awarded_on, completion_due_on, defect_liability_until, source_url
)
VALUES (
    'TENDER-DEV-001', 'PKG-01',
    'Periodic maintenance of Dhaka-Aricha Highway (N5), km 12-18',
    'Roads and Highways Department, Dhaka Zone',
    'Ministry of Road Transport and Bridges',
    'Example Construction Ltd.',
    48750000.00, DATE '2025-02-10', DATE '2025-11-30',
    -- Still inside the defect liability window, so repairs are the
    -- contractor's obligation, not a new tender.
    CURRENT_DATE + INTERVAL '180 days',
    'https://www.eprocure.gov.bd/resources/common/SearchNOA.jsp'
)
ON CONFLICT (tender_id, package_no) DO NOTHING;

INSERT INTO contract_road_link (contract_id, road_segment_id, match_method, match_confidence)
SELECT c.id, r.id, 'road_code', 0.95
FROM road_contract c, road_segment r
WHERE c.tender_id = 'TENDER-DEV-001' AND r.segment_ref = 'N5-dev-1'
ON CONFLICT DO NOTHING;

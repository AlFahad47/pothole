"""Parser tests using a synthetic page, so no test run touches the live portal."""

from datetime import date

from gorto_ingest.egp_contracts import (
    defect_liability_from,
    looks_like_road_work,
    parse_date,
    parse_money,
    parse_rows,
)

SAMPLE_PAGE = """
<html><body>
<table>
  <tr>
    <th>Tender ID</th><th>Package No</th><th>Title</th>
    <th>Procuring Entity</th><th>Ministry</th><th>Contractor</th>
    <th>Contract Value</th><th>NOA Date</th><th>Completion Date</th>
  </tr>
  <tr>
    <td>1234567</td><td>PKG-07</td>
    <td>Periodic maintenance of Dhaka-Aricha Highway (N5), km 12-18</td>
    <td>RHD Dhaka Zone</td><td>Ministry of Road Transport and Bridges</td>
    <td>Example Construction Ltd.</td>
    <td>BDT 4,87,50,000.00</td><td>10/02/2025</td><td>30/11/2025</td>
  </tr>
  <tr>
    <td>7654321</td><td>PKG-02</td>
    <td>Supply of desktop computers and printers</td>
    <td>Some Directorate</td><td>Ministry of Education</td>
    <td>Office Supplies Co.</td>
    <td>BDT 12,00,000.00</td><td>05/03/2025</td><td>05/06/2025</td>
  </tr>
</table>
</body></html>
"""


def test_recognises_road_work_titles():
    assert looks_like_road_work("Widening of Zilla Road Z1401")
    assert looks_like_road_work("সড়ক মেরামত কাজ")


def test_rejects_non_road_titles():
    assert not looks_like_road_work("Supply of desktop computers and printers")


def test_parses_bangladeshi_money_grouping():
    # Bangladesh groups in lakh/crore: 4,87,50,000 is 48,750,000.
    assert parse_money("BDT 4,87,50,000.00") == 48750000.00


def test_returns_none_for_unparseable_money():
    assert parse_money("N/A") is None
    assert parse_money(None) is None


def test_parses_day_first_dates():
    assert parse_date("10/02/2025") == date(2025, 2, 10)


def test_returns_none_for_blank_dates():
    assert parse_date("") is None
    assert parse_date(None) is None


def test_defect_liability_runs_a_year_past_completion():
    assert defect_liability_from(date(2025, 11, 30)) == date(2026, 11, 30)


def test_defect_liability_is_unknown_without_a_completion_date():
    assert defect_liability_from(None) is None


def test_keeps_only_road_contracts_from_a_results_page():
    rows = parse_rows(SAMPLE_PAGE)

    assert len(rows) == 1
    assert rows[0].tender_id == "1234567"
    assert rows[0].contractor_name == "Example Construction Ltd."


def test_maps_every_column_by_header_name():
    row = parse_rows(SAMPLE_PAGE)[0]

    assert row.package_no == "PKG-07"
    assert row.procuring_entity == "RHD Dhaka Zone"
    assert row.contract_value_bdt == 48750000.00
    assert row.awarded_on == date(2025, 2, 10)
    assert row.completion_due_on == date(2025, 11, 30)
    assert row.defect_liability_until == date(2026, 11, 30)


def test_ignores_tables_without_a_title_column():
    assert parse_rows("<table><tr><th>Foo</th></tr><tr><td>bar</td></tr></table>") == []

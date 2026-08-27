"""Load awarded road contracts from Bangladesh's e-GP portal.

The Notification of Award (NOA) search at eprocure.gov.bd is public and needs
no login, which is what makes contractor accountability possible at all:

    https://www.eprocure.gov.bd/resources/common/SearchNOA.jsp

Being a good citizen of someone else's server matters here. This module
requests one page at a time, waits between pages, identifies itself honestly,
and caches raw HTML so re-parsing never re-fetches. Run it off-peak, and check
the portal's current terms of use before running it at scale.

The portal's markup changes between releases, so start with::

    python -m gorto_ingest.egp_contracts --inspect

which fetches a single page and prints the table structure, letting you
confirm the column mapping below before loading anything.
"""

import argparse
import hashlib
import re
import time
from dataclasses import dataclass
from datetime import date
from functools import partial
from pathlib import Path

import httpx
from dateutil import parser as date_parser
from selectolax.parser import HTMLParser

from gorto_ingest.db import connection

SEARCH_URL = "https://www.eprocure.gov.bd/resources/common/SearchNOA.jsp"

#: Honest identification, so portal operators can see who is calling and why.
USER_AGENT = (
    "GortoIngest/0.1 (civic road-safety project; "
    "contact: set GORTO_CONTACT_EMAIL before running at scale)"
)

#: Seconds between page requests. Deliberately slow.
REQUEST_DELAY_S = 3.0

REQUEST_TIMEOUT_S = 60.0

#: Only works contracts matter; supply and service tenders are noise here.
ROAD_KEYWORDS = (
    "road",
    "highway",
    "pavement",
    "carriageway",
    "bitumen",
    "carpeting",
    "rcc",
    "hbb",
    "widening",
    "resurfacing",
    "সড়ক",
    "রাস্তা",
)

#: Standard defect liability period in Bangladeshi road works contracts.
#: Confirm against the signed contract before relying on it in a complaint.
DEFAULT_DEFECT_LIABILITY_DAYS = 365

CACHE_DIR = Path("data/raw/egp")


@dataclass(frozen=True, slots=True)
class ContractRow:
    tender_id: str | None
    package_no: str | None
    title: str
    procuring_entity: str | None
    ministry: str | None
    contractor_name: str | None
    contract_value_bdt: float | None
    awarded_on: date | None
    completion_due_on: date | None
    defect_liability_until: date | None
    source_url: str


def looks_like_road_work(title: str) -> bool:
    """True when a contract title suggests road construction or maintenance."""
    lowered = title.lower()
    return any(keyword in lowered for keyword in ROAD_KEYWORDS)


def parse_money(raw: str | None) -> float | None:
    """Read a BDT amount, ignoring separators and currency words."""
    if not raw:
        return None

    digits = re.sub(r"[^\d.]", "", raw)
    try:
        return float(digits) if digits else None
    except ValueError:
        return None


def parse_date(raw: str | None) -> date | None:
    """Parse a portal date. Day-first, matching Bangladeshi convention."""
    if not raw or not raw.strip():
        return None
    try:
        return date_parser.parse(raw.strip(), dayfirst=True).date()
    except (ValueError, OverflowError):
        return None


def defect_liability_from(completion: date | None) -> date | None:
    """Estimate when the repair obligation on a contract ends.

    This is an estimate and the API labels it as one: the authoritative date
    lives in the signed contract, not in the public award listing.
    """
    if completion is None:
        return None
    return date.fromordinal(completion.toordinal() + DEFAULT_DEFECT_LIABILITY_DAYS)


def fetch_page(client: httpx.Client, page: int) -> str:
    """Fetch one results page, reusing a cached copy when one exists."""
    CACHE_DIR.mkdir(parents=True, exist_ok=True)
    key = hashlib.sha256(f"{SEARCH_URL}?page={page}".encode()).hexdigest()[:16]
    cached = CACHE_DIR / f"noa-{page:04d}-{key}.html"

    if cached.exists():
        return cached.read_text(encoding="utf-8", errors="replace")

    response = client.get(SEARCH_URL, params={"pageNo": page}, timeout=REQUEST_TIMEOUT_S)
    response.raise_for_status()
    cached.write_text(response.text, encoding="utf-8")
    time.sleep(REQUEST_DELAY_S)

    return response.text


def describe_tables(html: str) -> None:
    """Print the shape of every table on a page, to confirm column mapping."""
    tree = HTMLParser(html)
    for index, table in enumerate(tree.css("table")):
        rows = table.css("tr")
        if len(rows) < 2:
            continue
        headers = [cell.text(strip=True) for cell in rows[0].css("th, td")]
        print(f"\ntable[{index}] rows={len(rows)}")
        print("  headers:", headers)
        print("  sample :", [c.text(strip=True) for c in rows[1].css("td")][:8])


def _cell(cells: list[str], index_of: dict[str, int | None], key: str) -> str | None:
    """Read one mapped column out of a row, tolerating short rows."""
    position = index_of.get(key)
    if position is None or position >= len(cells):
        return None
    return cells[position]


def _column_finder(headers: list[str]):
    """Locate a column by header text rather than position.

    The portal reorders columns between releases, so matching on position is
    a silent-corruption bug waiting to happen.
    """

    def find(*names: str) -> int | None:
        for name in names:
            for index, header in enumerate(headers):
                if name in header:
                    return index
        return None

    return find


def parse_rows(html: str) -> list[ContractRow]:
    """Extract road-work award rows from a results page."""
    tree = HTMLParser(html)
    contracts: list[ContractRow] = []

    for table in tree.css("table"):
        rows = table.css("tr")
        if len(rows) < 2:
            continue

        headers = [cell.text(strip=True).lower() for cell in rows[0].css("th, td")]
        column = _column_finder(headers)

        index_of = {
            "tender": column("tender id", "tender/proposal id", "reference"),
            "title": column("title", "brief description", "package description"),
            "package": column("package no", "package"),
            "entity": column("procuring entity", "organization"),
            "ministry": column("ministry"),
            "contractor": column("contractor", "supplier", "awarded to"),
            "value": column("contract value", "awarded value", "amount"),
            "awarded": column("noa date", "award date", "issue date"),
            "completion": column("completion", "contract end"),
        }

        if index_of["title"] is None:
            continue

        for row in rows[1:]:
            cells = [cell.text(strip=True) for cell in row.css("td")]
            if not cells:
                continue

            # partial binds this row's cells and column map immediately, so the
            # reader cannot accidentally capture a later iteration's values.
            value = partial(_cell, cells, index_of)

            title = value("title")
            if not title or not looks_like_road_work(title):
                continue

            completion = parse_date(value("completion"))
            contracts.append(
                ContractRow(
                    tender_id=value("tender"),
                    package_no=value("package"),
                    title=title,
                    procuring_entity=value("entity"),
                    ministry=value("ministry"),
                    contractor_name=value("contractor"),
                    contract_value_bdt=parse_money(value("value")),
                    awarded_on=parse_date(value("awarded")),
                    completion_due_on=completion,
                    defect_liability_until=defect_liability_from(completion),
                    source_url=SEARCH_URL,
                )
            )

    return contracts


INSERT_SQL = """
    INSERT INTO road_contract (
        tender_id, package_no, title, procuring_entity, ministry, contractor_name,
        contract_value_bdt, awarded_on, completion_due_on, defect_liability_until,
        source_url
    )
    VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
    ON CONFLICT (tender_id, package_no) DO UPDATE
        SET contractor_name = EXCLUDED.contractor_name,
            contract_value_bdt = EXCLUDED.contract_value_bdt,
            completion_due_on = EXCLUDED.completion_due_on,
            defect_liability_until = EXCLUDED.defect_liability_until,
            fetched_at = now()
"""


def store(contracts: list[ContractRow]) -> None:
    with connection() as conn, conn.cursor() as cursor:
        cursor.executemany(
            INSERT_SQL,
            [
                (
                    c.tender_id,
                    c.package_no,
                    c.title,
                    c.procuring_entity,
                    c.ministry,
                    c.contractor_name,
                    c.contract_value_bdt,
                    c.awarded_on,
                    c.completion_due_on,
                    c.defect_liability_until,
                    c.source_url,
                )
                for c in contracts
            ],
        )
        conn.commit()


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--pages", type=int, default=1, help="Result pages to walk")
    parser.add_argument("--inspect", action="store_true", help="Print table shape and exit")
    parser.add_argument("--dry-run", action="store_true", help="Parse but do not write")
    args = parser.parse_args()

    with httpx.Client(headers={"User-Agent": USER_AGENT}, follow_redirects=True) as client:
        if args.inspect:
            describe_tables(fetch_page(client, 1))
            return

        found: list[ContractRow] = []
        for page in range(1, args.pages + 1):
            rows = parse_rows(fetch_page(client, page))
            print(f"page {page}: {len(rows)} road contracts")
            found.extend(rows)

    print(f"\n{len(found)} road contracts parsed")

    if args.dry_run or not found:
        for contract in found[:5]:
            print("  ", contract.tender_id, "|", contract.contractor_name, "|", contract.title[:60])
        if args.dry_run:
            print("\nDry run: nothing written.")
        return

    store(found)
    print("stored")


if __name__ == "__main__":
    main()

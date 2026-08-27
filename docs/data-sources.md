# Bangladesh data sources

What Gorto needs, where it comes from, and how open each piece actually is.
Every accountability claim the app makes has to trace back to a row from one of
these, or it does not get made.

## Road geometry and road class — **open**

| Source | What it gives | Access |
|---|---|---|
| [LGED roads on HDX](https://data.humdata.org/dataset/bangladesh-roads) | Shapefile of the rural network with condition, length, crest width, LGED code, road type and name | Free download, no login |
| [LGED GIS Portal](https://gis.lged.gov.bd/) | Browsable road and infrastructure maps | Public web |
| [RHD Digital Mapping Tool](https://eservices.rthd.gov.bd/live_rhd_road_distance.php) | National, regional and zilla highway network with chainage | Public web |

Load with `python -m gorto_ingest.load_roads <file.shp> --source LGED`. Always
start with `--dry-run`: it reports how each road type in the file maps onto
Gorto's road classes and lists anything unrecognised. An unmapped type is not a
cosmetic problem — road class decides which department gets the complaint.

## Administrative boundaries — **open**

Division, district, upazila, city corporation and pourashava polygons are
needed to place a report inside a local body. HDX and the Bangladesh Bureau of
Statistics both publish these. They populate `admin_area`.

## Public procurement — **public, but not an API**

| Source | What it gives |
|---|---|
| [e-GP tender search](https://www.eprocure.gov.bd/resources/common/StdTenderSearch.jsp) | Tender ID, procuring entity, ministry, method, dates |
| [e-GP awarded contracts (NOA)](https://www.eprocure.gov.bd/resources/common/SearchNOA.jsp) | **The important one** — who won which contract |
| [BPPA](https://bppa.gov.bd/e-gp.html) / CPTU citizen portal | Procurement data, described as downloadable in OCDS format |

Both searches are reachable without a login. There is no documented REST API,
so `gorto_ingest.egp_contracts` parses the HTML: one page at a time, three
seconds apart, cached to disk, with an honest User-Agent. Confirm the portal's
current terms before running it at scale, and check whether BPPA's OCDS bulk
download can replace the scraper — a documented feed beats parsing markup.

## The lever: defect liability

A Bangladeshi road works contract carries a **defect liability period** after
completion, during which the contractor must repair defects at their own cost.
A pothole inside that window is not a request for a new tender — it is a
contractual obligation someone is already being paid to meet. That is why
`road_contract.defect_liability_until` exists and why the API surfaces
`under_defect_liability` on every pothole.

The award listing does not publish this date directly, so the ingester
estimates it as completion + 365 days. **It is an estimate.** Before it is used
in a formal complaint, it must be confirmed against the signed contract.

## Complaint channels

| Channel | Notes |
|---|---|
| [GRS](https://grs.gov.bd) | National Grievance Redress System — web, Android and iOS |
| **333** | National helpline; also reachable via Facebook and WhatsApp |
| City corporation channels | Dhaka North/South, Chattogram and others run their own |

Gorto generates the complaint packet. Whether it is submitted automatically or
copied by the citizen is a v2 decision that depends on what each channel
permits — see the roadmap in the README.

## What is deliberately not collected

No named officials appear on the public map. The app publishes institutional
facts — road, authority, tender number, contract dates — which are verifiable
from public records. Naming individuals invites defamation exposure under the
Cyber Security Act 2023 and adds nothing a tender number does not already
prove.

Device identifiers are hashed before storage. Distinct-device counting is the
only thing they are used for, and a hash supports that without retaining
anything that could track a rider.

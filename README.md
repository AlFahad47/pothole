# গর্ত · Gorto

**AI pothole detection and road accountability for Bangladesh.**

Point your phone at the road while you ride. Gorto **sees** potholes through
the camera and **feels** the ones you hit through the accelerometer, on-device,
places each one on the map, works out whether **RHD**, **LGED** or the **city
corporation** is responsible for that stretch, and looks up the public works
contract behind it — including whether the contractor is still inside the
defect liability period and therefore obliged to repair it free of charge.

> Inspired by Gaurav Sen's "Govt vs Pothole" dashcam project in India, rebuilt
> around the thing that makes Bangladesh different: road ownership is split
> three ways, so routing a complaint correctly is the hard part.

---

## Status

Working end to end against a local database. Two devices reporting the same
location merge into one pothole, get routed to RHD via the N5 road class, and
resolve to a contract with an active defect-liability window.

**Not yet trained.** The detector ships with `MockPotholeDetector` so the whole
pipeline runs today; real weights are the next milestone (see Roadmap).

| Piece | State |
|---|---|
| Domain logic (`@gorto/core`) | 41 tests, 92% coverage |
| Capacitor app — Android + iOS | Builds; camera, GPS, offline queue, WiFi-first sync |
| API + PostGIS | 4 endpoints, verified end to end |
| Public web map | Renders live data with accountability panel |
| Ingest — roads | Loader written, needs a real shapefile |
| Ingest — e-GP contracts | Parser written and tested; selectors need confirming against the live portal |
| Training pipeline | Built and verified on a synthetic archive; 10 tests |
| Trained model | **Not trained yet** — run `services/ml/notebooks/train_colab.ipynb` |

---

## Quick start

Requires Node 22+, pnpm, Python 3.11+, Docker.

```bash
pnpm install
```

**1. Database**

```bash
cd services/api && docker compose up -d
```

Postgres listens on **5442**, not 5432 — a locally installed PostgreSQL
commonly owns 5432, and silently connecting to the wrong server is a nasty
class of bug. The schema applies automatically on first start.

**2. API**

```bash
cd services/api && python -m venv .venv && ./.venv/Scripts/python.exe -m pip install -e ".[dev]"
```

```bash
cd services/api && ./.venv/Scripts/python.exe -m uvicorn app.main:app --port 8000
```

Optional demo data — one highway in Dhaka with its procurement record:

```bash
cd services/api && docker compose exec -T db psql -U gorto -d gorto -f - < sql/seed_dev.sql
```

**3. Public map** — http://localhost:5174

```bash
pnpm dev:web
```

**4. Phone app** — http://localhost:5173 in a browser, or on a device:

```bash
pnpm --filter @gorto/mobile build && pnpm --filter @gorto/mobile cap:sync
```

```bash
cd apps/mobile && npx cap run android
```

iOS needs macOS and Xcode; the project is scaffolded and its permission strings
are set, so it opens with `npx cap open ios`.

---

## Installing on a real Android phone

**1. Make the phone visible to the PC**

On the phone: Settings → About phone → tap **Build number** seven times to
unlock Developer options. Then Settings → System → **Developer options** →
enable **USB debugging**. Plug in over USB, set the USB mode to **File
transfer (MTP)** rather than "Charging only", and accept the *Allow USB
debugging?* prompt when it appears.

Confirm the PC can see it:

```bash
adb devices
```

A line ending in `device` means ready. `unauthorized` means the on-phone prompt
has not been accepted yet; an empty list means USB debugging or the cable is
the problem — some cables are charge-only.

**2. Point the app at this PC**

The phone cannot reach `localhost` — that is the phone itself. Put the PC's
Wi-Fi IPv4 address in `apps/mobile/.env`:

```bash
ipconfig
```

```
VITE_API_BASE_URL=http://192.168.0.103:8000
```

Both devices must be on the same Wi-Fi network. If your address differs, add it
to `apps/mobile/android/app/src/debug/res/xml/network_security_config.xml` too
— Android 9+ blocks cleartext HTTP to anything not listed there.

**3. Run the API so the phone can reach it**

```powershell
powershell -ExecutionPolicy Bypass -File scripts/dev-api-lan.ps1
```

This binds to `0.0.0.0` instead of localhost and adds the inbound firewall rule
Windows otherwise uses to silently drop the phone's connections.

**4. Build and install**

```bash
pnpm --filter @gorto/mobile build && pnpm --filter @gorto/mobile cap:sync
```

```bash
cd apps/mobile/android && ./gradlew assembleDebug
```

```bash
adb install -r apps/mobile/android/app/build/outputs/apk/debug/app-debug.apk
```

No USB? The APK is a normal file — copy it to the phone and open it, allowing
"install from unknown sources" when prompted.

**What to expect on first run:** the app asks for camera and location
permission, then shows a **Demo mode** banner. Detections are simulated until
trained weights are bundled — but the camera, GPS, severity scoring, offline
queue, distance tracking and upload are all real.

---

## Tests

```bash
pnpm test
```

```bash
cd services/api && ./.venv/Scripts/python.exe -m pytest -q
```

```bash
cd services/ingest && ./.venv/Scripts/python.exe -m pytest -q
```

The Python and TypeScript ownership suites deliberately encode the same cases.
If you change one set of rules without changing the other, they fail — which is
the point.

---

## Loading real data

See [docs/data-sources.md](docs/data-sources.md) for what is open and what is
not. Short version:

```bash
cd services/ingest && ./.venv/Scripts/python.exe -m gorto_ingest.load_roads path/to/roads.shp --source LGED --dry-run
```

Always `--dry-run` first. It reports how each road type maps onto Gorto's road
classes and lists anything unrecognised — an unmapped type sends complaints to
the wrong department.

```bash
cd services/ingest && ./.venv/Scripts/python.exe -m gorto_ingest.egp_contracts --inspect
```

`--inspect` fetches one page and prints the table structure so you can confirm
the column mapping before loading anything.

---

## Roadmap

1. **Train the detector.** The pipeline is built — see
   [services/ml/README.md](services/ml/README.md). Open
   `services/ml/notebooks/train_colab.ipynb` on a free Colab T4 (1.5–3 hours);
   it downloads RDD2022, builds the dataset from the India and China_MotorBike
   subsets, trains YOLO11n at 320px and exports to ONNX. Drop the resulting
   `model.onnx` and `classes.json` into `apps/mobile/public/models/gorto-bd-v1/`
   and the app leaves demo mode by itself. Then collect Bangladeshi footage — CNG, rickshaw and bus camera
   heights, monsoon, night, dust — and fine-tune.
2. **Load the national road network** and admin boundaries.
3. **Link contracts to road segments** — populate `contract_road_link`.
4. **Complaint filing** into GRS and 333, with reference tracking.
5. **Severity calibration.** Current scoring is apparent box area, which
   assumes a fixed mount. Field-calibrate per device class, or estimate depth.
6. **Native inference plugin** if WebView FPS or battery disappoints.

---

## Before any public release

Two settings exist only so a debug build can reach an API on your LAN. Both
weaken transport security and **must be reverted**, with the API served over
HTTPS:

| Setting | Where | Why it exists |
|---|---|---|
| `allowMixedContent: true` | `apps/mobile/capacitor.config.ts` | The app is served from `https://localhost` for camera access, so plain-HTTP API calls are blocked as mixed content. Without this, uploads fail *silently* — reports queue forever. |
| cleartext domains | `apps/mobile/android/app/src/debug/res/xml/network_security_config.xml` | Android 9+ blocks cleartext HTTP. Already debug-only, so release builds never see it. |

## Design decisions worth knowing

- **4 fps sampling.** At 40 km/h that sees every pothole at least twice.
  Video-rate inference would cost battery for nothing.
- **Camera plus accelerometer.** Vision alone missed ~3 potholes in 4 (recall
  0.277) — a hole 15 m ahead is a few pixels at 320px. A strike felt through
  the suspension is unambiguous, works at night and in rain, and picks out
  exactly the holes deep enough to damage a vehicle.
- **The evidence photo predates the strike.** When the jolt lands the hole is
  already under the wheel, so the app reaches ~700 ms back into a frame buffer
  for the shot where it was still ahead.
- **Two devices before publishing.** No single handset can mark a road damaged.
- **WiFi-only uploads by default.** Mobile data here is metered and expensive.
- **No named officials.** The map publishes institutional facts — road,
  authority, tender number, contract dates — all verifiable from public
  records. Naming individuals invites defamation exposure under the Cyber
  Security Act 2023 and proves nothing a tender number does not.
- **Device IDs are hashed.** Counting distinct devices is all they are for.

More in [docs/architecture.md](docs/architecture.md).

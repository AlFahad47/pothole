# Architecture

## The idea in one line

Detection is the easy half. **Routing a pothole to the body contractually
obliged to fix it** is the half that makes a complaint impossible to ignore,
and it is the half that has to be built specifically for Bangladesh.

## Why this is not a port of the Indian projects

The systems this project takes inspiration from — Gaurav Sen's dashcam build
and the open-source [iWatchRoad v2](https://arxiv.org/html/2510.16375v1) — both
assume one road authority per area. Bangladesh splits road ownership three
ways:

| Authority | Owns |
|---|---|
| **RHD** | National, regional and zilla highways |
| **LGED** | Upazila, union and village roads (~370,000 km) |
| **City corporation / pourashava** | Streets inside their boundary |

A complaint sent to the wrong desk is simply closed. So ownership routing is a
first-class component, not a lookup table bolted on at the end.

The precedence rules live in `resolveAuthority` (TypeScript) and
`resolve_authority` (Python):

1. An **RHD-classed road stays with RHD** even where it runs through a city.
2. An **LGED-classed road stays with LGED** wherever it lies.
3. Otherwise the local body governing the ground — city corporation, then
   pourashava.
4. Failing all of that, report `UNKNOWN` rather than guess.

Road class outranks the administrative boundary, because a class states who
built and owns a road while a boundary only states where it happens to run.

## Components

```
apps/mobile   React + Capacitor  -> Android + iOS. Camera, GPS, on-device
                                    detection, offline queue, WiFi-first sync.
apps/web      React + MapLibre   -> Public pothole map + accountability panel.
packages/core TypeScript         -> Domain logic shared by both: clustering,
                                    severity, NMS, ownership rules.
services/api  FastAPI + PostGIS  -> Intake, road matching, contract join.
services/ingest                  -> LGED/RHD shapefiles, e-GP contract scraper.
```

React + Capacitor was chosen over Flutter for one concrete reason: the public
map and the phone app share a codebase. A Flutter app would have needed a
separate web frontend.

## Detection runs on the phone, at 4 fps

A vehicle at 40 km/h covers ~11 m per second. Sampling **4 frames per second**
sees every pothole at least twice, and duplicates collapse during clustering.
Running at video rate would burn battery and stall the WebView for no gain.

That low rate is what makes in-WebView inference viable at all. Detection runs
through **ONNX Runtime Web**, not TensorFlow.js: Ultralytics removed TFJS export
in 8.4.83 and redirects it to LiteRT, which only builds on Linux and macOS, so
the TFJS path is a dead end regardless of the training machine. ONNX exports
everywhere and its JS glue is ~72 kB against TensorFlow.js's ~1.8 MB.

The detector sits behind the `PotholeDetector` interface, so a native
NNAPI/Core ML plugin can replace it later without touching the capture screen.
`MockPotholeDetector` lets the whole pipeline run before weights exist, and the
capture screen says plainly which one is active.

## Two senses, because one is not enough

Measured on 834 validation images, camera-only pothole recall was **0.277** --
it missed roughly three potholes in four. That is not a training bug, it is
physics: a hole 15 m ahead occupies a handful of pixels at the 320x320 the
WebView can run in real time. Cracks are long and linear so they survive
downscaling; potholes are small blobs that do not.

So the app also **feels** potholes, through the accelerometer:

| | Camera | Accelerometer |
|---|---|---|
| Finds | holes ahead, including ones you avoid | holes you actually hit |
| Fails in | night, rain, dust, glare | nothing optical |
| Evidence | a photo | a physical strike |
| Misses | small or distant holes | holes you steered around |

The two are complementary rather than redundant, and each covers the other's
blind spot. Every observation records which found it -- `vision`, `motion`, or
`fused` -- because a strike felt through the suspension is stronger evidence
than a shape resolved at distance.

Three things make the sensor side non-trivial:

**Mounting angle is unknown.** A handlebar clip and a trouser pocket sit at
different angles, so no fixed axis means "down". A slow low-pass filter
recovers the gravity vector, and motion is projected onto it. That works at any
angle and, usefully, discards braking and cornering for free -- both are
perpendicular to gravity.

**A pothole has a shape, not just a size.** The wheel drops, then slams the far
edge. Peak-to-peak within a 250 ms window captures that pair.

**Severity must describe the hole, not the ride.** The same pothole hit at 50
km/h jolts far harder than at 20. The score is normalised against speed so two
riders rate the same hole alike.

### The photo comes from before the strike

By the time the jolt is felt the hole is under the vehicle and the camera is
looking at clean tarmac. The capture screen keeps a ring buffer of recent
frames and, on a strike, reaches back ~700 ms to the frame where the hole was
still ahead. Without this, every sensor-detected pothole would ship a
photograph of the road just past it.

### Known limits

Thresholds are reasoned defaults, not field measurements, and need calibration
against real Bangladeshi roads. And a speed bump also delivers a vertical jolt
-- its profile is smoother and symmetric where a pothole is a sharp
drop-then-slam, so the two are separable, but that discrimination is not yet
implemented. Confidence for a felt strike is therefore capped at 0.95.

## One pothole, many sightings

Three layers of deduplication, each solving a different problem:

| Layer | Where | Problem solved |
|---|---|---|
| `RecentSightings` | Phone, during capture | Stops one hole costing a JPEG per frame in local storage |
| `clusterObservations` | Phone, at review | Honest count before upload |
| `attach_to_pothole` | Server | Merges sightings from *different riders* into one physical pothole |

An **observation** is one sighting from one handset. A **pothole** is the
physical hole several observations agree on. Only potholes reach the public
map, and only once `device_count >= 2`, so no single handset can mark a road as
damaged.

Counts are derived from the observation table rather than incremented in place.
That is deliberate: incrementing broke once already, because clustering runs
before the observation row is inserted, and a retried upload would double-count.

## Offline-first is a requirement, not a nice-to-have

Mobile data in Bangladesh is metered and coverage outside cities is patchy. So:

- Every detection is written to IndexedDB **before** anything else can fail.
- Uploads default to **WiFi only**, opt-in for mobile data.
- The queue uploads one record at a time — on a weak connection a few reports
  getting through beats a parallel burst that times out together.
- Client-generated `client_id` makes retries idempotent server-side.
- TensorFlow.js (~1.8 MB) and MapLibre (~1 MB) load lazily, so opening the app
  does not cost either.

## The accountability join

```
pothole -> road_segment -> contract_road_link -> road_contract
```

Every claim is traceable to a row. The contract query prefers contracts still
inside their **defect liability period**, because that is the difference
between "please fix this" and "you are already paid to fix this".

`contract_road_link.match_method` records *how* a contract was tied to a road
(`road_code`, `name_fuzzy`, `manual`) with a confidence, so a weak match can be
displayed as weak instead of asserted as fact.

## Known duplication

The ownership rules exist in TypeScript and Python. The phone needs them
offline; the server needs them to generate complaints. Both are covered by
test suites encoding the same cases, so a change made to one and not the other
fails. If this drifts, extracting a shared rule table (JSON, loaded by both) is
the fix — not deleting either copy.

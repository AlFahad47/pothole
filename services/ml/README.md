# gorto-ml

Trains the pothole detector the app runs on device.

## The constraint that shapes everything here

The model runs inside a WebView on a mid-range Android phone, sampled at 4 fps.
That rules out anything large. So: **YOLO11n at 320x320**, which is also why
`IMAGE_SIZE` in `train.py` must stay equal to `DEFAULT_DETECTOR_OPTIONS.inputSize`
in the app. Train at 640 and infer at 320 and small potholes -- the ones worth
catching before they swallow a wheel -- simply vanish.

## Data

[RDD2022](https://doi.org/10.6084/m9.figshare.21431547) (Arya et al., **CC BY
4.0**): 47,420 images across six countries, Pascal VOC annotations, damage
codes D00/D10/D20/D40.

We train on two subsets, not all six:

| Subset | Annotated | Why |
|---|---|---|
| **India** | 7,706 | Closest road surfaces, traffic mix and damage patterns to Bangladesh |
| **China_MotorBike** | 1,977 | Filmed from a motorbike -- matches the camera height and vibration of a phone clipped to a bike here |

Japan, Norway, the US, Czechia and the drone footage are excluded: well-kept
roads photographed from car roofs teach the wrong priors for Dhaka.

### Class mapping

| RDD2022 | Gorto | Index |
|---|---|---|
| D40 | `pothole` | 0 |
| D00, D10 | `crack` | 1 |
| D20 | `alligator_crack` | 2 |

D00 (longitudinal) and D10 (transverse) are merged -- the distinction changes
neither who fixes it nor how urgent it is, and merging roughly doubles the
examples. D20 stays separate because alligator cracking means the base layer is
failing: it is what a pothole looks like shortly before it becomes one.

**Class order is load-bearing.** The model emits a score per class *index*, so
`export_tfjs.py` writes `classes.json` beside the weights and the app reads it
at load time. Nothing is hard-coded on both sides.

## Running it

Conversion logic is pure and tested without any download:

```bash
python -m pytest -q
```

Get the archive (resumable -- 13.3 GB rarely completes first try):

```bash
python -m gorto_ml.download_rdd2022
```

Build the YOLO dataset straight from the zip, with no full extraction:

```bash
python -m gorto_ml.prepare_dataset --zip data/raw/RDD2022.zip
```

Smoke-test the whole path on 200 images first:

```bash
python -m gorto_ml.prepare_dataset --zip data/raw/RDD2022.zip --limit 200
```

## Training

**Use `notebooks/train_colab.ipynb` unless you have a CUDA GPU.** On CPU a full
run takes many hours; on a free Colab T4 it is 1.5-3 hours including download.

With a GPU locally:

```bash
python -m gorto_ml.train --data data/processed/gorto-bd/data.yaml --epochs 100
```

```bash
python -m gorto_ml.export_onnx --weights runs/gorto-bd/weights/best.pt
```

The export installs into `apps/mobile/public/models/gorto-bd-v1/`. Rebuild the
app and it leaves demo mode by itself -- the HUD switches from `ডেমো · Demo` to
`AI সক্রিয়`.

## Long runs must be detached

A CPU run takes hours, and anything launched as a child of an editor, agent or
terminal session dies when that session restarts. This happened twice here,
losing epochs 13 and 20 mid-run. Launch it detached instead:

```powershell
Start-Process -FilePath .venv/Scripts/python.exe -ArgumentList "-m","gorto_ml.train","--resume","runs/detect/runs/gorto-bd/weights/last.pt" -WorkingDirectory (Get-Location) -RedirectStandardOutput train.out.log -RedirectStandardError train.err.log -WindowStyle Hidden
uns\gorto-bd\weights\last.pt" -WorkingDirectory (Get-Location) -RedirectStandardOutput train.out.log -RedirectStandardError train.err.log -WindowStyle Hidden
```

Nothing is lost when a run does die: Ultralytics writes `last.pt` and `best.pt`
after every epoch, so `--resume` picks up the optimizer state, epoch counter and
LR schedule exactly where they stopped.

Two other things worth knowing about the run directory: Ultralytics joins a
*relative* `project` onto its own configured `runs_dir`, so `--project runs`
silently becomes `runs/detect/runs` (the code now resolves it to an absolute
path), and heavy work elsewhere on the machine really does matter -- running
Gradle builds during training stretched one epoch from 226 s to 1112 s.

## Judging the result

Read **per-class mAP50, not the overall number.** An overall score can look
respectable while the model never finds a pothole, which is the only class that
really matters. Published baselines on RDD2022 sit around 63-71% overall mAP,
with pothole (D40) markedly lower -- roughly 53% -- because potholes are small,
irregular and easily confused with shadows and patches.

If pothole recall is poor, the fixes in order of value:

1. Collect Bangladeshi footage and fine-tune. Nothing else comes close.
2. Add negatives -- shadows, manhole covers, tar patches, wet patches -- so the
   model learns what is *not* a pothole.
3. Raise `imgsz` to 416 and re-measure on-device FPS before keeping it.

## Why ONNX, not TensorFlow.js

Ultralytics **removed TFJS export in 8.4.83**, redirecting `format='tfjs'` to
the unified LiteRT format -- which only builds on Linux and macOS:

```
AssertionError: LiteRT export only supported on Linux x86 and macOS
```

Worse than a hard failure, asking for `tfjs` now silently hands you a
`.tflite`, which the app cannot load. So the app runs **ONNX Runtime Web**
instead. ONNX exports cleanly on Windows, macOS and Linux, is a stable
interchange format, and the runtime's JS glue is ~72 kB against TensorFlow.js's
~1.8 MB. The WASM binary is 14 MB, lazily loaded and only when real weights are
present.

`export_onnx.py` also quantises to int8 by default, cutting the model roughly
4x for a small accuracy cost -- worth it when the weights ship inside an APK.

## Licence warning

**Ultralytics YOLO is AGPL-3.0.** Shipping an app containing weights trained
with it obliges you to release your source under AGPL, or to buy an Ultralytics
commercial licence. For a civic accountability project open-sourcing is usually
the natural choice -- but decide it deliberately rather than discovering it
after launch. Permissively licensed alternatives exist (YOLOX is Apache-2.0) if
the app must stay closed.

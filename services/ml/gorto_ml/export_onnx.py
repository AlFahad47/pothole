"""Export trained weights to ONNX and install them into the app.

    python -m gorto_ml.export_onnx --weights runs/gorto-bd/weights/best.pt

Writes `model.onnx` and `classes.json` into
`apps/mobile/public/models/gorto-bd-v1/`. The app probes that directory on
startup and switches itself out of demo mode automatically.

Why ONNX rather than TensorFlow.js: Ultralytics removed TFJS export in 8.4.83,
redirecting it to LiteRT, which only builds on Linux and macOS. ONNX exports
cleanly on every platform, runs in the WebView through ONNX Runtime Web, and is
a stable interchange format -- so the training machine no longer dictates what
the app can load.

`classes.json` matters: the model emits a score per class *index*, and the app
needs the index-to-name mapping to label a detection. Shipping it beside the
weights means the two cannot drift apart.
"""

import argparse
import json
import shutil
from pathlib import Path

from gorto_ml.classes import GORTO_CLASSES
from gorto_ml.train import IMAGE_SIZE

#: Where the app looks for bundled weights, relative to this package.
APP_MODEL_DIR = Path("../../../apps/mobile/public/models/gorto-bd-v1")

#: ONNX opset. 13 is broadly supported by ONNX Runtime Web builds.
OPSET = 13


def export(weights: Path, destination: Path, quantize: bool) -> None:
    from ultralytics import YOLO

    model = YOLO(str(weights))
    print(f"Exporting {weights} to ONNX at {IMAGE_SIZE}px (opset {OPSET})...")
    exported = Path(model.export(format="onnx", imgsz=IMAGE_SIZE, opset=OPSET, simplify=True))

    destination.mkdir(parents=True, exist_ok=True)
    target = destination / "model.onnx"
    shutil.copy2(exported, target)

    if quantize:
        target = _quantize(target)

    (destination / "classes.json").write_text(
        json.dumps({"classes": list(GORTO_CLASSES), "inputSize": IMAGE_SIZE}, indent=2),
        encoding="utf-8",
    )

    size_mb = target.stat().st_size / (1024 * 1024)
    print(f"\nInstalled {target.name} ({size_mb:.1f} MB) and classes.json into {destination}")
    print("\nRebuild the app to pick them up:")
    print("  pnpm --filter @gorto/mobile build && pnpm --filter @gorto/mobile cap:sync")


def _quantize(model_path: Path) -> Path:
    """Shrink the model to int8.

    Roughly a 4x size cut for a small accuracy cost. Worth it on a phone: the
    weights ship inside the APK, and a smaller graph also runs faster in WASM.
    """
    try:
        from onnxruntime.quantization import QuantType, quantize_dynamic
    except ImportError:
        print("onnxruntime.quantization unavailable; keeping the float model.")
        return model_path

    before = model_path.stat().st_size / (1024 * 1024)
    quantized = model_path.with_name("model.quant.onnx")
    quantize_dynamic(str(model_path), str(quantized), weight_type=QuantType.QUInt8)

    quantized.replace(model_path)
    after = model_path.stat().st_size / (1024 * 1024)
    print(f"Quantised int8: {before:.1f} MB -> {after:.1f} MB")

    return model_path


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--weights", type=Path, required=True, help="best.pt from training")
    parser.add_argument("--dest", type=Path, default=None, help="Override the app model directory")
    parser.add_argument(
        "--no-quantize", action="store_true", help="Keep float32 weights instead of int8"
    )
    args = parser.parse_args()

    if not args.weights.exists():
        raise SystemExit(f"Weights not found: {args.weights}")

    destination = args.dest or (Path(__file__).resolve().parent / APP_MODEL_DIR).resolve()
    export(args.weights, destination, quantize=not args.no_quantize)


if __name__ == "__main__":
    main()

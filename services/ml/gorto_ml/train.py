"""Train the Gorto pothole detector.

    python -m gorto_ml.train --data data/processed/gorto-bd/data.yaml

LICENCE NOTE: Ultralytics YOLO is AGPL-3.0. Distributing an app that contains
weights trained with it obliges you to release your source under AGPL, or to
buy an Ultralytics commercial licence. For a civic accountability project,
open-sourcing is usually the natural choice -- but it is a decision to make
deliberately, not to discover after launch.
"""

import argparse
import os
from pathlib import Path


def _configure_cpu_threads() -> int:
    """Undo Ultralytics' single-thread default before it is imported.

    Importing ultralytics sets ``OMP_NUM_THREADS=1``. That is right for GPU
    training, where the CPU only feeds the loader, and badly wrong for CPU
    training, where it throttles the maths to one core.

    Measured on a 16-logical/8-physical core machine, one conv-stack
    forward+backward at 320px:

        threads= 1   271.8 ms
        threads= 4    91.8 ms
        threads= 8    72.0 ms   <- physical core count
        threads=16   139.8 ms   <- oversubscribed, slower again

    So we pin to *physical* cores: roughly 3.8x faster than the default, and
    faster than using every logical thread.
    """
    try:
        import psutil

        physical = psutil.cpu_count(logical=False) or 0
    except ImportError:
        physical = 0

    threads = physical or max(1, (os.cpu_count() or 2) // 2)
    os.environ["OMP_NUM_THREADS"] = str(threads)
    os.environ["MKL_NUM_THREADS"] = str(threads)

    return threads


#: Set at import time, before any ultralytics import can pin it to 1.
CPU_THREADS = _configure_cpu_threads()

#: Matches DEFAULT_DETECTOR_OPTIONS.inputSize in the app.
#:
#: Training and inference must agree on input size. Train at 640 and run at
#: 320 and small potholes -- the ones worth catching early -- disappear.
IMAGE_SIZE = 320

#: Nano weights. The model has to run inside a WebView on a mid-range Android
#: phone, so anything larger is a model that never ships.
BASE_MODEL = "yolo11n.pt"


def detect_device() -> str:
    try:
        import torch

        if torch.cuda.is_available():
            return "0"
    except ImportError:
        pass
    return "cpu"


def resume(weights: Path) -> None:
    """Continue an interrupted run from its last checkpoint.

    Ultralytics reads epoch count, optimizer state and every training argument
    back from the checkpoint, so this deliberately passes nothing else -- a
    resumed run must match the original or the LR schedule breaks.
    """
    import torch
    from ultralytics import YOLO

    torch.set_num_threads(CPU_THREADS)
    os.environ["OMP_NUM_THREADS"] = str(CPU_THREADS)

    print(f"Resuming from {weights} with {CPU_THREADS} CPU threads.")
    YOLO(str(weights)).train(resume=True)


def train(
    data: Path,
    epochs: int,
    batch: int,
    device: str,
    model_name: str,
    project: Path,
    workers: int,
) -> None:
    from ultralytics import YOLO

    if device == "cpu":
        print(
            "WARNING: training on CPU. A full RDD2022 subset will take many hours.\n"
            "         Use notebooks/train_colab.ipynb for a free GPU instead.\n"
        )

    # Ultralytics joins a *relative* project path onto its own configured
    # runs_dir, so "runs" quietly becomes "runs/detect/runs". Resolving to an
    # absolute path puts the output exactly where it was asked to go.
    project = project.resolve()

    model = YOLO(model_name)
    model.train(
        data=str(data),
        epochs=epochs,
        imgsz=IMAGE_SIZE,
        batch=batch,
        device=device,
        # Loader workers compete with the compute threads on a CPU run, so
        # this stays well below the core count rather than defaulting to 8.
        workers=workers,
        project=str(project),
        name="gorto-bd",
        exist_ok=True,
        # Road scenes are never upside down and rarely mirrored in a way that
        # matters, so vertical flips would only teach the model nonsense.
        flipud=0.0,
        fliplr=0.5,
        # Dhaka roads vary wildly in light: haze, dust, glare, dusk, monsoon
        # overcast. Wider colour jitter than default buys robustness there.
        hsv_h=0.015,
        hsv_s=0.7,
        hsv_v=0.5,
        degrees=5.0,
        translate=0.1,
        scale=0.5,
        # Mosaic helps small-object recall, but turning it off for the last
        # epochs lets the model settle on realistic full frames.
        mosaic=1.0,
        close_mosaic=10,
        patience=25,
        seed=42,
    )

    print(f"\nBest weights: {project / 'gorto-bd' / 'weights' / 'best.pt'}")
    print("Next: python -m gorto_ml.export_tfjs --weights <that path>")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--data", type=Path, default=Path("data/processed/gorto-bd/data.yaml"))
    parser.add_argument("--epochs", type=int, default=100)
    parser.add_argument("--batch", type=int, default=16)
    parser.add_argument("--device", default=None, help="cuda index or 'cpu'; auto-detected")
    parser.add_argument("--model", default=BASE_MODEL)
    parser.add_argument("--project", type=Path, default=Path("runs"))
    parser.add_argument("--workers", type=int, default=4, help="Dataloader workers")
    parser.add_argument(
        "--resume", type=Path, default=None, help="last.pt of an interrupted run"
    )
    args = parser.parse_args()

    if args.resume is not None:
        if not args.resume.exists():
            raise SystemExit(f"Checkpoint not found: {args.resume}")
        resume(args.resume)
        return

    if not args.data.exists():
        raise SystemExit(f"data.yaml not found: {args.data}\nRun gorto_ml.prepare_dataset first.")

    train(
        args.data,
        args.epochs,
        args.batch,
        args.device or detect_device(),
        args.model,
        args.project,
        args.workers,
    )


if __name__ == "__main__":
    main()

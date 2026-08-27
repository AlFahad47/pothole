"""Download the RDD2022 archive, with resume.

    python -m gorto_ml.download_rdd2022 --out data/raw/RDD2022.zip

13.3 GB over a home connection will not always finish in one attempt, so the
download resumes from wherever it stopped rather than starting again.

Dataset: RDD2022, Arya et al., CC BY 4.0.
https://doi.org/10.6084/m9.figshare.21431547
"""

import argparse
import time
import urllib.request
from pathlib import Path

FIGSHARE_URL = "https://ndownloader.figshare.com/files/38030910"

#: Approximate archive size, used only to render progress.
EXPECTED_BYTES = 13_264_000_000

CHUNK = 4 * 1024 * 1024


def download(url: str, destination: Path) -> None:
    destination.parent.mkdir(parents=True, exist_ok=True)
    already = destination.stat().st_size if destination.exists() else 0

    request = urllib.request.Request(url, headers={"User-Agent": "GortoIngest/0.1"})
    if already:
        # Ask the server to continue from where the last attempt stopped.
        request.add_header("Range", f"bytes={already}-")
        print(f"Resuming from {already / 1e9:.2f} GB", flush=True)

    started = time.time()
    with urllib.request.urlopen(request) as response:
        resuming = already > 0 and response.status == 206
        if already and not resuming:
            print("Server ignored the resume request; starting again.", flush=True)
            already = 0

        with destination.open("ab" if resuming else "wb") as handle:
            downloaded = already
            last_report = 0.0

            while chunk := response.read(CHUNK):
                handle.write(chunk)
                downloaded += len(chunk)

                elapsed = time.time() - started
                if elapsed - last_report >= 15:
                    last_report = elapsed
                    rate = (downloaded - already) / elapsed / 1e6
                    share = downloaded / EXPECTED_BYTES * 100
                    print(
                        f"  {downloaded / 1e9:6.2f} GB ({share:5.1f}%) at {rate:5.1f} MB/s",
                        flush=True,
                    )

    print(f"Done: {destination} ({destination.stat().st_size / 1e9:.2f} GB)", flush=True)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, default=Path("data/raw/RDD2022.zip"))
    parser.add_argument("--url", default=FIGSHARE_URL)
    args = parser.parse_args()

    download(args.url, args.out)


if __name__ == "__main__":
    main()

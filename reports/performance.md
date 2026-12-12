# JPEG to WebP workflow benchmark

The measurements cover the existing JPG to WebP tool with default settings on Chromium 156.0.8078.79. The baseline came from the static export at commit 547b2c0. The comparison used the revised production export. Both were served on loopback in a Linux environment with four CPU cores of quota and 32 GiB memory. The browser used no CPU or network throttling. The cloud machine also ran other validation jobs, so these single observations cannot establish a statistically reliable speedup or slowdown.

## Reproduction

Build each revision separately with Node 24 and serve its static export. Run the revised benchmark script against each server, for example:

```sh
python3 -m http.server 4321 --bind 127.0.0.1 --directory out
# In another terminal at the repository root
BASE_URL=http://127.0.0.1:4321 CHROME_PATH=/usr/bin/chromium node scripts/benchmark-workflow.mjs
```

The script resizes the checked-in meeting-room.jpg fixture with Sharp and re-encodes at JPEG quality 91. The timer starts before assigning files to the picker and ends when all download buttons exist. Cold means a fresh page after network idle, warm means a repeat after reset. Batches use distinct filenames for the same source. The test checks the first downloaded image's format, dimensions and pixel fidelity against the JPEG and rejects external HTTP or non-GET requests.

## Results

Each pair lists baseline then revised. PSS is the sum of proportional memory for browser processes sampled every 150 ms. It includes more than the page and can miss short spikes. Long tasks cover the page's main thread, excluding worker time.

| Source × count | Pass | Time (ms) | Images/s | Peak PSS (MiB) | Long tasks | Output bytes | PSNR (dB) |
|---|---|---:|---:|---:|---:|---:|---:|
| 1200×834 × 1 | cold | 377 / 1206 | 2.65 / 0.83 | 273 / 233 | 0 / 0 | 72084 / 72084 | 40.12 / 40.12 |
| 1200×834 × 1 | warm | 205 / 532 | 4.88 / 1.88 | 304 / 250 | 0 / 0 | 72084 / 72084 | 40.12 / 40.12 |
| 2700×1852 × 1 | cold | 1033 / 2692 | 0.97 / 0.37 | 328 / 285 | 0 / 1 | 194692 / 194692 | 42.28 / 42.28 |
| 2700×1852 × 1 | warm | 756 / 1809 | 1.32 / 0.55 | 434 / 360 | 0 / 0 | 194692 / 194692 | 42.28 / 42.28 |
| 4000×3000 × 1 | cold | 1900 / 3036 | 0.53 / 0.33 | 450 / 388 | 0 / 1 | 353398 / 353398 | 43.93 / 43.93 |
| 4000×3000 × 1 | warm | 1717 / 3253 | 0.58 / 0.31 | 674 / 618 | 0 / 0 | 353398 / 353398 | 43.93 / 43.93 |
| 8000×6000 × 1 | cold | 7714 / 10565 | 0.13 / 0.09 | 1057 / 861 | 0 / 0 | 833338 / 833338 | 45.95 / 45.95 |
| 8000×6000 × 1 | warm | 6328 / 11273 | 0.16 / 0.09 | 1883 / 1846 | 0 / 1 | 833338 / 833338 | 45.95 / 45.95 |
| 1200×834 × 10 | cold | 1309 / 1345 | 7.64 / 7.43 | 423 / 365 | 0 / 0 | 72084 / 72084 | 40.12 / 40.12 |
| 1200×834 × 10 | warm | 974 / 1374 | 10.26 / 7.28 | 468 / 413 | 0 / 2 | 72084 / 72084 | 40.12 / 40.12 |
| 1200×834 × 50 | cold | 4775 / 8348 | 10.47 / 5.99 | 464 / 427 | 0 / 8 | 72084 / 72084 | 40.12 / 40.12 |
| 1200×834 × 50 | warm | 5846 / 6657 | 8.55 / 7.51 | 496 / 487 | 0 / 4 | 72084 / 72084 | 40.12 / 40.12 |

The ten-file cancellation test took 103 ms before and 86 ms after from the click command to a visible cancelled state with no processing or queued labels. This measures UI acknowledgement, not worker teardown. A 48 MP image still requires substantial memory. These numbers do not describe a physical low-memory phone, a different codec or PDF handling.

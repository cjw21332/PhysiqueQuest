#!/usr/bin/env python3
"""Score the app's rep counter (shared/exerciseEngine.ts) against labelled clips.

  python 81_benchmark.py pushup              PushUpBench: development, may be tuned on
  python 81_benchmark.py repval              RepCount validation: report only, never tune
  python 81_benchmark.py repval --model full   same clips, another pose model

"movements" scores every detected cycle (full + partial) against the label,
because the labels count every repetition. "full" scores only cycles the app
would accept as a complete repetition.
"""
from __future__ import annotations

import argparse
import json
import re
import subprocess
import tempfile
from collections import defaultdict
from pathlib import Path

import numpy as np

ML = Path(__file__).resolve().parents[1]


def labels(dataset: str) -> list[dict]:
    if dataset == "repval":
        ids = json.loads((ML / "configs/repcount_class_map.json").read_text())
        rows = json.loads((ML / "reports/repcount/validation_results.json").read_text())
        return [dict(id=f"validation_{r['id']}", group=r["class"], gt=r["gt"],
                     exerciseId=ids[r["class"]]["exerciseId"], name=ids[r["class"]]["name"]) for r in rows]
    patterns = json.loads((ML / "configs/pushupbench_pattern_map.json").read_text())
    out = []
    for video in sorted((ML / "data/raw/real_video/pushupbench").glob("*.mp4")):
        match = re.match(r"([0-9a-f]+)_\d+_(.*)_\[(\d+)", video.stem)
        pattern = patterns.get(match[2].lower()) if match else None
        if pattern:
            pattern, _, mode = pattern.partition("/")
            out.append(dict(id=video.stem, group=pattern, gt=int(match[3]), pattern=pattern, mode=mode or None, name=match[2]))
    return out


def run(dataset: str, keypoints: Path) -> list[dict]:
    clips = []
    for row in labels(dataset):
        file = keypoints / f"{row['id']}.npz"
        if not file.exists():
            continue
        data = np.load(file)
        clips.append(dict(row, times=data["timestamps_ms"].tolist(), aspect=float(data["aspect"]),
                          landmarks=np.round(data["landmarks"].astype(float), 5).tolist()))
    if not clips:
        raise SystemExit(f"no keypoints in {keypoints}; run 80_extract_raw.py first")
    with tempfile.TemporaryDirectory() as folder:
        path = Path(folder) / "clips.json"
        path.write_text(json.dumps(dict(clips=clips)))
        done = subprocess.run(["node", str(ML / "scripts/bench_engine.mjs"), str(path)], capture_output=True, text=True)
    if done.returncode:
        raise SystemExit(done.stderr)
    return [dict(id=c["id"], group=c["group"], gt=c["gt"], **{k: r[k] for k in ("reps", "partials")})
            for c, r in zip(clips, json.loads(done.stdout), strict=True)]


def table(rows: list[dict]) -> None:
    groups = defaultdict(list)
    for row in rows:
        groups[row["group"]].append(row)
    print(f"{'':18}{'n':>4} | {'movements':^26} | {'full':^26}")
    print(f"{'':18}{'':>4} | {'exact':>7}{'within1':>9}{'MAE':>8}   | {'exact':>7}{'within1':>9}{'MAE':>8}")
    for name, items in [*sorted(groups.items()), ("ALL", rows)]:
        line = f"{name:18}{len(items):4} |"
        for value in (lambda r: r["reps"] + r["partials"], lambda r: r["reps"]):
            error = np.array([abs(value(r) - r["gt"]) for r in items])
            line += f"{100 * (error == 0).mean():7.0f}%{100 * (error <= 1).mean():8.0f}%{error.mean():8.2f}   |"
        print(line)


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("dataset", choices=["pushup", "repval"])
    ap.add_argument("--model", default="lite")
    ap.add_argument("--keypoints", type=Path, help="override the keypoint directory (for example a cropped extraction)")
    ap.add_argument("--clips", action="store_true", help="also list every clip")
    args = ap.parse_args()
    result = run(args.dataset, args.keypoints or ML / f"data/kp_raw/{args.dataset}_{args.model}")
    if args.clips:
        for r in result:
            print(f"{r['group']:18} gt={r['gt']:3} full={r['reps']:3} partial={r['partials']:3} {r['id']}")
    table(result)

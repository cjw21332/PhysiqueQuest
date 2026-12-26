#!/usr/bin/env python3
"""Train the small rep-counting network on this PC and say honestly whether it beats the app.

  python 83_train_counter.py              train, test on people it never saw, print a verdict
  python 83_train_counter.py --quick      two-minute check that everything works

Add your own clips to ml/data/own_clips, named {exerciseId}_{person}_{view}_{good|partial|bad}_r{reps}.mp4
(see ml/RECORDING_CHECKLIST.md). They are the most useful data there is. Use one name per person: a person is
only ever in training or in testing, never both. Clips stay on this PC.

The skeleton model is Google's and is not retrained here. The network reads its joints, has about 8,700 numbers
and costs a phone almost nothing next to the skeleton model. It practises on what hurts the app in a gym: slow phones,
hidden joints, shaky readings and moving into position before the first rep.

Trains on PushUpBench (CC-BY-4.0), generated movements and your own clips. RepCount is test-only by licence, and never read here.
Nothing is copied into the app. The verdict only says whether that would be worth doing.
"""
from __future__ import annotations

import argparse
import importlib.util
import json
import re
import subprocess
import sys
import time
from pathlib import Path

import numpy as np
import torch

ML = Path(__file__).resolve().parents[1]


def load(name: str):
    spec = importlib.util.spec_from_file_location("m" + name[:2], ML / "scripts" / name)
    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module
    spec.loader.exec_module(module)
    return module


base, bench = load("82_train_rep_phase.py"), load("81_benchmark.py")
OWN = re.compile(r"(?P<id>[A-Za-z0-9]+)_(?P<person>[^_]+)_(?P<view>[^_]+)_(?P<form>good|partial|bad)_r(?P<reps>\d+)")
SLOW = 3  # every third frame: about 5 a second, what a hot budget phone manages


def slow_down(value: np.ndarray, step: int) -> np.ndarray:
    """A slow phone repeats its last reading until the next one arrives."""
    return value[np.arange(len(value)) // step * step]


def gym(rng, value: np.ndarray, label: np.ndarray):
    """Make a clean sequence look like a set in a gym."""
    if rng.random() < 0.35:  # moving into position first, which is not a rep
        n = int(rng.integers(15, 75))
        rest = np.nan_to_num(value[n], nan=0.0)
        away = rest + rng.choice([-1, 1]) * rng.uniform(30, 110)
        value[:n] = (away + (rest - away) * (0.5 - 0.5 * np.cos(np.linspace(0, np.pi, n)))[:, None]) + rng.normal(0, 2, (n, 2))
        label[:n] = 0
    return slow_down(value, int(rng.choice([1, 1, 2, 3, 4]))), label


def own_clips(patterns: dict) -> list[dict]:
    videos, points = ML / "data/own_clips", ML / "data/kp_raw/own_lite"
    if not videos.exists() or not any(videos.glob("*.mp4")):
        return []
    subprocess.run([sys.executable, str(ML / "scripts/80_extract_raw.py"), "--videos", str(videos), "--out", str(points)], check=False)
    spec, out = base.specs(), []
    for file in sorted(points.glob("*.npz")):
        match = OWN.match(file.stem)
        row = patterns.get(match["id"]) if match else None
        if not row or int(match["reps"]) < 3 or spec[row["pattern"]]["mode"] == "hold" or spec[row["pattern"]].get("wholeBody"):
            print("skipped", file.stem, "(name, exercise or rep count cannot be used)")
            continue
        # load_clip reads the PushUpBench name format, so hand it the same facts in that shape.
        mode = (row.get("override") or {}).get("mode")
        clip = base.load_clip((NamedClip(file, match), spec, {file.stem.lower(): row["pattern"] + (f"/{mode}" if mode else "")}))
        if clip:
            out.append(dict(clip, id=file.stem, subject="own_" + match["person"].lower(), exerciseId=match["id"]))
    return out


class NamedClip:
    def __init__(self, file: Path, match):
        self.file, self.stem = file, f"{0:08x}_0_{file.stem}_[{match['reps']}]"

    def __fspath__(self):
        return str(self.file)


def app_counts(clips: list[dict], step: int) -> list[int]:
    """What the app itself counts on the same clips at the same speed."""
    rows = []
    for clip in clips:
        file = ML / "data/kp_raw" / ("own_lite" if clip["subject"].startswith("own_") else "pushup_lite") / f"{clip['id']}.npz"
        data = np.load(file)
        rows.append(dict(id=clip["id"], pattern=clip["group"], mode="per_side" if clip["per_side"] else "bilateral", name=clip["name"],
                         times=data["timestamps_ms"][::step].tolist(), aspect=float(data["aspect"]),
                         landmarks=np.round(data["landmarks"][::step].astype(float), 5).tolist()))
    jobs = []
    for part in range(4):
        path = ML / f"data/kp_raw/.bench{part}.json"
        path.write_text(json.dumps(dict(clips=rows[part::4])))
        jobs.append((part, path, subprocess.Popen(["node", "--no-warnings", str(ML / "scripts/bench_engine.mjs"), str(path)], stdout=subprocess.PIPE, text=True)))
    counts = [0] * len(rows)
    for part, path, job in jobs:
        output = job.communicate()[0]
        path.unlink()
        if job.returncode:
            raise SystemExit("the app's counter failed on the clips")
        for index, result in enumerate(json.loads(output)):
            counts[part + index * 4] = result["reps"] + result["partials"]
    return counts


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--quick", action="store_true")
    ap.add_argument("--folds", type=int, default=5)
    args = ap.parse_args()
    if not torch.cuda.is_available():
        raise SystemExit("No NVIDIA GPU found. Install the CUDA build of PyTorch, then try again.")
    device, began = torch.device("cuda"), time.time()
    folds, epochs, generated = (2, 4, 2000) if args.quick else (args.folds, 40, 24000)

    records = json.loads((ML.parent / "output/exercisedb-v1-tracking-coverage.json").read_text(encoding="utf8"))["records"]
    own = own_clips({r["id"]: r for r in records})
    files = {re.sub(r"\s+", " ", f.stem): f.stem for f in (ML / "data/kp_raw/pushup_lite").glob("*.npz")}
    public = base.load_real()
    for clip in public:
        clip["id"] = next(s for s in files.values() if s.startswith(clip["subject"]) and f"_{clip['name']}_[" in s and f"[{clip['gt']}" in s)
    clips = public + own
    rng = np.random.default_rng(1)
    xs, ys = [], []
    for _ in range(generated // 2):
        value, label = gym(rng, *base.synthetic(rng))
        xs += base.pair_inputs(value)
        ys += [label[:, 0], label[:, 1]]
    made = torch.tensor(np.stack(xs), device=device), torch.tensor(np.stack(ys), device=device)
    # Real sets are also practised at slow-phone speed.
    practice = clips + [dict(c, value=slow_down(c["value"], SLOW)) for c in clips]
    print(f"{len(public)} public clips, {len(own)} of your own, {len({c['subject'] for c in clips})} people, {len(xs)} generated sets, {time.time() - began:.0f}s", flush=True)

    people = sorted({c["subject"] for c in clips})
    np.random.default_rng(7).shuffle(people)
    tested, network = [], {1: [], SLOW: []}
    for fold in range(folds):
        held = set(people[fold::folds])
        model = base.train([c for c in practice if c["subject"] not in held], made, epochs, device, fold)
        for clip in clips:
            if clip["subject"] in held and clip["mapped"]:
                tested.append(clip)
                for step in network:
                    network[step].append(base.predict(model, dict(clip, value=slow_down(clip["value"], step)), device))
        print(f"round {fold + 1} of {folds} done, {time.time() - began:.0f}s", flush=True)

    better, result = True, {}
    for step, label in ((1, "fast phone, 15 a second"), (SLOW, "slow phone, 5 a second")):
        rows = [dict(gt=c["gt"], app=a, network=n) for c, a, n in zip(tested, app_counts(tested, step), network[step], strict=True)]
        result[label] = {who: base.score(rows, who) for who in ("app", "network")}
        for who, s in result[label].items():
            print(f"{label:26}{who:9} within one rep {s['within1']:5.1f}%   average miss {s['mae']:.2f}   ({s['n']} sets)")
        better &= result[label]["network"]["within1"] > result[label]["app"]["within1"] and result[label]["network"]["mae"] < result[label]["app"]["mae"]
    print("VERDICT:", "the network beats the app at both speeds. Worth building into the app." if better
          else "the app's own counter is still as good or better. Do not ship the network; add more of your own clips and train again.")
    if args.quick:
        return
    out = ML / "models/rep_phase_v2"
    out.mkdir(parents=True, exist_ok=True)
    final = base.train(practice, made, epochs, device, 99)
    (out / "weights.json").write_text(json.dumps({k: np.round(v.cpu().numpy(), 5).tolist() for k, v in final.state_dict().items()}))
    (out / "metrics.json").write_text(json.dumps(dict(protocol=f"{folds} rounds, people never shared between training and testing", own_clips=len(own), beats_app=better, result=result), indent=1))
    print(f"saved to {out}, {(time.time() - began) / 60:.1f} minutes")


if __name__ == "__main__":
    main()

#!/usr/bin/env python3
"""Train a tiny causal rep-phase network and compare it with the app's cycle detector.

The network sees one limb's joint angle (plus the other limb's) and answers
"working or resting" each frame. Cycles come from its transitions, then go
through the same left/right merging as shared/exerciseEngine.ts.

Data: generated joint-angle sequences plus PushUpBench (CC-BY-4.0). RepCount is
never read here. Every reported number is for people outside the training fold.

  python 82_train_rep_phase.py [--folds 5] [--epochs 30]
"""
from __future__ import annotations

import argparse
import json
import re
import subprocess
import time
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np
import torch
from torch import nn

ML = Path(__file__).resolve().parents[1]
HZ = 15  # targetFps for fast exercises; slower ones would be sampled at the same rate if this ships
JOINTS = {"elbow": [(11, 13, 15), (12, 14, 16)], "shoulder": [(23, 11, 13), (24, 12, 14)],
          "hip": [(11, 23, 25), (12, 24, 26)], "knee": [(23, 25, 27), (24, 26, 28)]}


# --- the app's detector, ported so both methods are scored by identical code ---
def cycles(value, t, min_swing, back=0.6, share=0.45, max_ms=9000):
    out, recent, moving, low, low_at, high, high_at = [], [], False, np.inf, 0.0, -np.inf, 0.0
    need = min_swing
    for v, now in zip(value.tolist(), t.tolist()):
        if v != v:
            continue
        if not moving:
            low = min(low, v)
            if v <= low + 3:
                low_at = now
            if v - low >= need:
                moving, high, high_at = True, v, now
        elif v > high:
            high, high_at = v, now
        elif high - v >= (high - low) * back:
            out.append((low_at, high_at, now))
            recent = [*recent[-4:], high - low]
            need = max(min_swing, sorted(recent)[len(recent) // 2] * share)
            moving, low, low_at = False, v, now
        elif now - low_at > max_ms:
            moving, low = False, np.inf
    return out


def merged_count(sides, trust, t, per_side, min_ms, max_ms):
    """Same rules as PatternCounter.update/judge."""
    lead, leads = 0, []
    for row in trust:
        if row[1 - lead] > row[lead] + 0.1:
            lead = 1 - lead
        leads.append(lead)
    events = sorted((end, side, start, peak) for side in (0, 1) for start, peak, end in sides[side])
    count, last = 0, None
    for end, side, start, peak in events:
        if not per_side and leads[int(np.searchsorted(t, end))] != side:
            continue
        duration = end - start
        if not min_ms <= duration <= max_ms:
            continue
        if last and last[0] != side and abs(peak - last[1]) <= max(180, duration * 0.35):
            last = None
            continue
        count, last = count + 1, (side, peak)
    return count


# --- features ---
def angles(points, triplet, aspect):
    a, b, c = (points[:, i, :2] * [aspect, 1] for i in triplet)
    u, v = a - b, c - b
    norm = np.linalg.norm(u, axis=1) * np.linalg.norm(v, axis=1)
    return np.degrees(np.arccos(np.clip((u * v).sum(1) / np.maximum(norm, 1e-9), -1, 1)))


def features(value):
    """(T,) signed angle with NaN where unseen -> (T, 5). Causal; must be mirrored in TypeScript if shipped."""
    out = np.zeros((len(value), 5), np.float32)
    held, low, high, before = 0.0, None, None, 0.0
    for i, v in enumerate(value.tolist()):
        seen = v == v
        if seen:
            if low is None:
                low = high = held = before = v
            held = v
            middle = (low + high) / 2
            low = min(v, low + (middle - low) * 0.007)
            high = max(v, high - (high - middle) * 0.007)
        if low is not None:
            span = high - low
            out[i] = [(held - low) / max(span, 10), span / 90, (held - before) / 13, float(seen), (held - low) / 90]
            before = held
    return out


# --- generated sequences ---
def synthetic(rng, frames=450):
    """Two limbs, (T, 2) signed angles and (T, 2) working labels."""
    kind = rng.choice(["together", "alternate", "single"], p=[0.6, 0.2, 0.2])
    rom, rest = rng.uniform(15, 130), rng.uniform(-170, 40)
    period = np.exp(rng.uniform(np.log(0.4), np.log(5.0)))
    clean, label = np.full((frames, 2), rest), np.zeros((frames, 2), np.float32)
    overlap = kind == "alternate" and rng.random() < 0.6  # running legs: one starts while the other returns
    t, side = rng.uniform(0, 3) * HZ, 0
    while t < frames:
        length = max(3.0, period * rng.uniform(0.8, 1.25) * HZ)
        depth = rom * (rng.uniform(0.45, 0.8) if rng.random() < 0.1 else rng.uniform(0.88, 1.08))
        out_part, hold = rng.uniform(0.3, 0.6), rng.uniform(0, 0.25)
        index = np.arange(int(np.ceil(t)), min(frames, int(t + length) + 1))
        x = (index - t) / length
        rise, fall_from = out_part * (1 - hold), out_part * (1 - hold) + hold
        shape = np.where(x < rise, 0.5 - 0.5 * np.cos(np.pi * x / rise),
                         np.where(x < fall_from, 1.0, 0.5 + 0.5 * np.cos(np.pi * np.clip((x - fall_from) / (1 - fall_from), 0, 1))))
        for limb in ((0, 1) if kind == "together" else (side,)):
            clean[index, limb] = np.maximum(clean[index, limb], rest + depth * shape)
            label[index, limb] = np.maximum(label[index, limb], shape > 0.4)
        side = 1 - side if kind == "alternate" else side
        t += length * (0.5 if overlap else 1)
        if rng.random() < 0.12:
            t += rng.uniform(0.5, 5) * HZ
    value = clean.copy()
    for limb in (0, 1):
        noise = rng.normal(0, rng.uniform(0.5, 6), frames)
        value[:, limb] += np.convolve(noise, np.ones(2) / 2, "same") + np.cumsum(rng.normal(0, 0.25, frames))
        if rng.random() < 0.3:  # projection flattens part of the range
            value[:, limb] = rest + (value[:, limb] - rest) * rng.uniform(0.5, 1)
        for _ in range(rng.integers(0, 4)):  # landmark jumps
            at = rng.integers(0, frames)
            value[at:at + rng.integers(1, 3), limb] += rng.normal(0, 40)
        for _ in range(rng.integers(0, 3)):  # occlusion
            at = rng.integers(0, frames)
            value[at:at + rng.integers(1, 12), limb] = np.nan
    if kind != "alternate" and rng.random() < 0.25:
        value[:, 1 if kind == "single" else rng.integers(0, 2)] = np.nan
    if rng.random() < 0.5:
        value, label = value[:, ::-1].copy(), label[:, ::-1].copy()
    return value, label


# --- real clips ---
def specs():
    url = (ML.parent / "shared/poseConfig.ts").as_uri()
    done = subprocess.run(["node", "--input-type=module", "-e", f"console.log(JSON.stringify((await import('{url}')).SPECS))"],
                          capture_output=True, text=True, check=True)
    return json.loads(done.stdout)


def load_clip(job):
    file, spec, patterns = job
    match = re.match(r"([0-9a-f]{8})[0-9a-f]*_\d+_(.*)_\[(\d+)", file.stem)
    if not match or int(match[3]) < 3:
        return None
    data = np.load(file)
    source, aspect = data["timestamps_ms"], float(data["aspect"])
    t = np.arange(source[0], source[-1], 1000 / HZ)
    points = data["landmarks"][np.clip(np.searchsorted(source, t), 0, len(source) - 1)]
    pattern = patterns.get(match[2].lower())
    if pattern:
        pattern, _, mode = pattern.partition("/")
        s = spec[pattern]
        options = [([s["joints"]["left"], s["joints"]["right"]], -1 if s["peakAngle"] < s["startAngle"] else 1, s["visibility"])]
        limits = dict(min_swing=s["minRom"] * 0.4, per_side=(mode or s["mode"]) == "per_side", min_ms=s["minRepMs"], max_ms=s["maxRepMs"])
    else:
        options = [(pair, sign, 0.5) for pair in JOINTS.values() for sign in (-1, 1)]
        limits = dict(min_swing=12, per_side=True, min_ms=250, max_ms=9000)
    best = None
    for pair, sign, floor in options:
        seen = np.stack([points[:, tri, 3].min(1) for tri in pair], 1)
        value = np.stack([sign * angles(points, tri, aspect) for tri in pair], 1)
        value[seen < floor] = np.nan
        trust, rows = np.zeros(2), []
        for row in np.where(seen < floor, 0, np.stack([points[:, tri, 3].mean(1) for tri in pair], 1)):
            trust = trust + (row - trust) * 0.2
            rows.append(trust)
        clip = dict(value=value, trust=np.array(rows), t=t, gt=int(match[3]), subject=match[1], name=match[2],
                    group=pattern or "other", mapped=bool(pattern), **limits)
        label = pseudo_label(clip)
        if best is None or label[1] < best[1][1]:
            best = (clip, label)
    clip, (label, miss) = best
    # Only a segmentation that reproduces the human count is trusted as a training label.
    clip["label"] = label if miss == 0 else None
    return clip


def load_real():
    files = sorted((ML / "data/kp_raw/pushup_lite").glob("*].npz"))
    spec, patterns = specs(), json.loads((ML / "configs/pushupbench_pattern_map.json").read_text())
    with ProcessPoolExecutor(4) as pool:
        return [c for c in pool.map(load_clip, [(f, spec, patterns) for f in files], chunksize=4) if c]


def pseudo_label(clip):
    """Look-ahead smoothing and a threshold search, using the known count. Training labels only."""
    best = (None, 10 ** 6)
    smooth = np.full_like(clip["value"], np.nan)
    for limb in (0, 1):
        v = clip["value"][:, limb]
        good = ~np.isnan(v)
        if good.mean() > 0.3:
            filled = np.interp(np.arange(len(v)), np.flatnonzero(good), v[good])
            smooth[:, limb] = np.convolve(np.pad(filled, 1, "edge"), [0.25, 0.5, 0.25], "valid")
    for swing in (6, 9, 13, 18, 25, 35, 50):
        for back in (0.4, 0.6, 0.75):
            found = [cycles(smooth[:, k], clip["t"], swing, back) for k in (0, 1)]
            miss = abs(merged_count(found, clip["trust"], clip["t"], clip["per_side"], clip["min_ms"], clip["max_ms"]) - clip["gt"])
            if miss < best[1]:
                label = np.zeros_like(smooth, dtype=np.float32)
                for limb in (0, 1):
                    for start, _, end in found[limb]:
                        label[(clip["t"] >= start) & (clip["t"] <= end), limb] = 1
                best = (label, miss)
    return best


class Phase(nn.Module):
    def __init__(self, hidden=48):
        super().__init__()
        self.rnn = nn.GRU(10, hidden, batch_first=True)
        self.out = nn.Linear(hidden, 1)

    def forward(self, x):
        return self.out(self.rnn(x)[0])[..., 0]


def pair_inputs(value):
    left, right = features(value[:, 0]), features(value[:, 1])
    return np.concatenate([left, right], 1), np.concatenate([right, left], 1)


def phase_cycles(probability, value, t):
    out, active, start, peak, best = [], False, 0.0, 0.0, -np.inf
    for p, v, now in zip(probability, value, t):
        if not active and p > 0.6:
            active, start, peak, best = True, now, now, -np.inf
        if active and not np.isnan(v) and v > best:
            best, peak = v, now
        if active and p < 0.4:
            out.append((start, peak, now))
            active = False
    return out


@torch.no_grad()
def predict(model, clip, device):
    model.eval()
    x = torch.tensor(np.stack(pair_inputs(clip["value"])), device=device)
    p = torch.sigmoid(model(x)).cpu().numpy()
    found = [phase_cycles(p[k], clip["value"][:, k], clip["t"]) for k in (0, 1)]
    # A phase is shorter than the full cycle the engine times, so the lower limit is relaxed.
    return merged_count(found, clip["trust"], clip["t"], clip["per_side"], 100, clip["max_ms"])


def train(real, generated, epochs, device, seed):
    torch.manual_seed(seed)
    rng = np.random.default_rng(seed)
    windows = []
    for clip in real:
        if clip["label"] is None:
            continue
        for side, x in enumerate(pair_inputs(clip["value"])):
            if np.isnan(clip["value"][:, side]).mean() > 0.7:
                continue
            for at in range(0, max(1, len(x) - 225), 150):
                piece, label = x[at:at + 450], clip["label"][at:at + 450, side]
                pad = 450 - len(piece)
                windows.append((np.pad(piece, ((0, pad), (0, 0))), np.pad(label, (0, pad)), np.pad(np.ones(len(piece), np.float32), (0, pad))))
    model = Phase().to(device)
    steps = epochs * (len(generated[0]) // 256)
    optimiser = torch.optim.AdamW(model.parameters(), 4e-3, weight_decay=1e-3)
    schedule = torch.optim.lr_scheduler.OneCycleLR(optimiser, 4e-3, total_steps=steps)
    gx, gy = generated
    rx, ry, rm = (torch.tensor(np.stack(part), device=device) for part in zip(*windows))
    for _ in range(steps):
        model.train()
        g = torch.tensor(rng.integers(0, len(gx), 192), device=device)
        r = torch.tensor(rng.integers(0, len(rx), 64), device=device)
        x, y = torch.cat([gx[g], rx[r]]), torch.cat([gy[g], ry[r]])
        mask = torch.cat([torch.ones_like(gy[g]), rm[r]])
        loss = (nn.functional.binary_cross_entropy_with_logits(model(x), y, reduction="none") * mask).sum() / mask.sum()
        optimiser.zero_grad()
        loss.backward()
        nn.utils.clip_grad_norm_(model.parameters(), 1.0)
        optimiser.step()
        schedule.step()
    return model


def score(rows, key):
    error = np.array([abs(r[key] - r["gt"]) for r in rows])
    return dict(n=len(rows), exact=round(100 * float((error == 0).mean()), 1), within1=round(100 * float((error <= 1).mean()), 1),
                mae=round(float(error.mean()), 2), relative=round(float(np.mean(error / [r["gt"] for r in rows])), 3))


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--folds", type=int, default=5)
    ap.add_argument("--epochs", type=int, default=30)
    ap.add_argument("--generated", type=int, default=12000)
    args = ap.parse_args()
    device = torch.device("cuda")
    began = time.time()
    clips = load_real()
    print(f"{len(clips)} clips, {sum(c['label'] is not None for c in clips)} with a trusted segmentation, "
          f"{len({c['subject'] for c in clips})} people, {time.time() - began:.0f}s", flush=True)
    rng = np.random.default_rng(1)
    xs, ys = [], []
    for _ in range(args.generated // 2):
        value, label = synthetic(rng)
        xs += pair_inputs(value)
        ys += [label[:, 0], label[:, 1]]
    generated = torch.tensor(np.stack(xs), device=device), torch.tensor(np.stack(ys), device=device)
    print(f"generated {len(xs)} sequences, {time.time() - began:.0f}s", flush=True)

    people = sorted({c["subject"] for c in clips})
    np.random.default_rng(7).shuffle(people)
    rows = []
    for fold in range(args.folds):
        held = set(people[fold::args.folds])
        model = train([c for c in clips if c["subject"] not in held], generated, args.epochs, device, fold)
        for clip in clips:
            # Unmapped clips had their joint chosen with the label, so they never count as evidence.
            if clip["subject"] in held and clip["mapped"]:
                found = [cycles(clip["value"][:, k], clip["t"], clip["min_swing"], max_ms=clip["max_ms"]) for k in (0, 1)]
                rows.append(dict(name=clip["name"], subject=clip["subject"], group=clip["group"], gt=clip["gt"], network=predict(model, clip, device),
                                 detector=merged_count(found, clip["trust"], clip["t"], clip["per_side"], clip["min_ms"], clip["max_ms"])))
        print(f"fold {fold} done, {time.time() - began:.0f}s", flush=True)
    result = {key: score(rows, key) for key in ("detector", "network")}
    for group in sorted({r["group"] for r in rows}):
        part = [r for r in rows if r["group"] == group]
        result[group] = {key: score(part, key) for key in ("detector", "network")}
    print(json.dumps(result, indent=1))

    out = ML / "models/rep_phase_v1"
    out.mkdir(parents=True, exist_ok=True)
    final = train(clips, generated, args.epochs, device, 99)
    (out / "weights.json").write_text(json.dumps({k: np.round(v.cpu().numpy(), 5).tolist() for k, v in final.state_dict().items()}))
    (out / "metrics.json").write_text(json.dumps(dict(protocol=f"{args.folds}-fold by person, PushUpBench; people never shared between train and test",
                                                      parameters=sum(p.numel() for p in final.parameters()), result=result, clips=rows), indent=1))


if __name__ == "__main__":
    main()

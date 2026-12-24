#!/usr/bin/env python3
"""Extract raw MediaPipe landmarks the way the phone sees them.

Unlike 71_extract_videos.py this keeps frame coordinates and the true
visibility column (71 rescales visibility together with x/y/z), and can run any
model variant or a cropped view.

  python 80_extract_raw.py --videos DIR --out DIR [--model lite|full|heavy]
                           [--crop none|upper|lower --full DIR] [--prefix validation_]

Resumable: finished outputs are skipped.
"""
from __future__ import annotations

import argparse
import os
from concurrent.futures import ProcessPoolExecutor, as_completed
from pathlib import Path

import numpy as np

ML = Path(__file__).resolve().parents[1]
FPS = 15.0
CONFIDENCE = 0.35  # CAMERA_CONFIDENCE in shared/poseConfig.ts
CROPS = {"none": (0.0, 1.0), "upper": (0.0, 0.55), "lower": (0.45, 1.0)}


def subject_box(full: Path) -> tuple[float, float]:
    """Whole-clip vertical extent of the person, from an uncropped extraction."""
    data = np.load(full)
    ys = data["landmarks"][data["detection_mask"]][:, :, 1]
    if not len(ys):
        raise RuntimeError("no person in the uncropped extraction")
    low, high = np.percentile(ys, [1, 99])
    return float(low), float(high)


def extract(video: str, target: str, model: str, crop: str, full: str | None) -> str:
    import cv2
    import mediapipe as mp

    cv2.setNumThreads(1)
    vision = mp.tasks.vision
    options = vision.PoseLandmarkerOptions(
        base_options=mp.tasks.BaseOptions(model_asset_path=str(ML / f"models/pose_landmarker_{model}.task")),
        running_mode=vision.RunningMode.VIDEO,
        min_pose_detection_confidence=CONFIDENCE,
        min_pose_presence_confidence=CONFIDENCE,
        min_tracking_confidence=CONFIDENCE,
    )
    cap = cv2.VideoCapture(video)
    fps = cap.get(cv2.CAP_PROP_FPS)
    if not fps or fps <= 0:
        raise RuntimeError("invalid fps")
    box = subject_box(Path(full)) if crop != "none" else None
    rows, times, found = [], [], []
    index, due, aspect = 0, 0.0, 1.0
    with vision.PoseLandmarker.create_from_options(options) as detector:
        while cap.grab():
            t = index * 1000 / fps
            index += 1
            if t + 1e-6 < due:
                continue
            due += 1000 / FPS
            ok, frame = cap.retrieve()
            if not ok:
                break
            if box:
                h = frame.shape[0]
                top, bottom = CROPS[crop]
                height = box[1] - box[0]
                y0 = max(0, int((box[0] + top * height) * h)) if crop == "lower" else 0
                y1 = min(h, int((box[0] + bottom * height) * h)) if crop == "upper" else h
                if y1 - y0 < 32:
                    raise RuntimeError("crop too small")
                frame = frame[y0:y1]
            h, w = frame.shape[:2]
            aspect = w / h
            scale = min(1.0, 640 / max(h, w))
            small = cv2.resize(frame, (max(1, round(w * scale)), max(1, round(h * scale))), interpolation=cv2.INTER_AREA)
            image = mp.Image(image_format=mp.ImageFormat.SRGB, data=cv2.cvtColor(small, cv2.COLOR_BGR2RGB))
            result = detector.detect_for_video(image, round(t))
            pose = result.pose_landmarks[0] if result.pose_landmarks else None
            rows.append([[p.x, p.y, p.z, p.visibility] for p in pose] if pose else np.zeros((33, 4)))
            times.append(t)
            found.append(pose is not None)
    cap.release()
    if not rows:
        raise RuntimeError("no decoded frames")
    partial = Path(target).with_suffix(".tmp.npz")
    np.savez_compressed(partial, landmarks=np.asarray(rows, np.float32), timestamps_ms=np.asarray(times),
                        detection_mask=np.asarray(found), aspect=aspect)
    os.replace(partial, target)
    return f"{len(rows)}f det={100 * np.mean(found):.0f}%"


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--videos", type=Path, required=True)
    ap.add_argument("--out", type=Path, required=True)
    ap.add_argument("--model", choices=["lite", "full", "heavy"], default="lite")
    ap.add_argument("--crop", choices=list(CROPS), default="none")
    ap.add_argument("--full", type=Path, help="uncropped extraction directory, required with --crop")
    ap.add_argument("--prefix", default="")
    ap.add_argument("--workers", type=int, default=5)
    args = ap.parse_args()
    if args.crop != "none" and not args.full:
        ap.error("--crop needs --full")
    args.out.mkdir(parents=True, exist_ok=True)
    videos = [v for v in sorted(args.videos.glob(args.prefix + "*")) if v.suffix.lower() in {".mp4", ".mov", ".avi", ".mkv", ".webm"}]
    todo = [v for v in videos if not (args.out / f"{v.stem}.npz").exists()]
    print(f"{len(videos)} videos, {len(todo)} to extract", flush=True)
    failed = 0
    with ProcessPoolExecutor(args.workers) as pool:
        jobs = {pool.submit(extract, str(v), str(args.out / f"{v.stem}.npz"), args.model, args.crop,
                            str(args.full / f"{v.stem}.npz") if args.full else None): v for v in todo}
        for n, job in enumerate(as_completed(jobs), 1):
            try:
                print(n, len(todo), jobs[job].name, job.result(), flush=True)
            except Exception as error:  # one bad clip must not stop the batch; exit code reports it
                failed += 1
                print(n, len(todo), jobs[job].name, "FAILED", error, flush=True)
    print(f"done, failed={failed}")
    return 1 if failed else 0


if __name__ == "__main__":
    raise SystemExit(main())

// Makes the installed pose camera do less work per frame. Runs after npm install; safe to run again.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';

const source = 'expo-mediapipe-pose/android/src/main/java/expo/modules/mediapipepose/ExpoMediaPipePoseView.kt';
const file = [`../node_modules/${source}`, `./node_modules/${source}`].map(path => new URL(path, import.meta.url)).find(path => existsSync(path));

const changes = [
  // CameraX converts every camera frame at this size, 30 a second, even the ones that are skipped. The model only sees 256 px.
  // The resolution selector is used because the old setting swaps width and height for a phone held upright.
  [`                        ImageAnalysis.Builder()
                            .setTargetResolution(Size(1280, 720))
`, `                        ImageAnalysis.Builder()
                            .setResolutionSelector(
                                androidx.camera.core.resolutionselector.ResolutionSelector.Builder()
                                    .setResolutionStrategy(
                                        androidx.camera.core.resolutionselector.ResolutionStrategy(
                                            Size(640, 480),
                                            androidx.camera.core.resolutionselector.ResolutionStrategy
                                                .FALLBACK_RULE_CLOSEST_HIGHER_THEN_LOWER,
                                        )
                                    )
                                    .build()
                            )
`],
  // Report when the picture was taken. The JavaScript side drops fields it does not know, so the existing one is reused.
  [`                val receivedAt = System.currentTimeMillis()
`, `                val receivedAt =
                    System.currentTimeMillis() - pictureAgeMs(cameraImage.imageInfo.timestamp)
`],
  [`    private fun uprightPixels(`, `    // Phones stamp pictures with one of two clocks. An age that makes no sense on either counts as new.
    private fun pictureAgeMs(takenAtNs: Long): Long =
        listOf(SystemClock.elapsedRealtimeNanos(), System.nanoTime())
            .map { (it - takenAtNs) / 1_000_000 }
            .firstOrNull { it in 0..1000 } ?: 0

    private fun uprightPixels(`],
  // Quarter turns and mirroring land exactly on pixels, so blending neighbours only costs time.
  [`                    transform,
                    true,
`, `                    transform,
                    false,
`],
  // One person's points were sent four times over (image and world, each twice). The app reads one set.
  [`                val landmarkPayload = PoseLandmarkPayload.make(inference)
`, `                val fullPayload = PoseLandmarkPayload.make(inference)
                val landmarkPayload =
                    if (requested.maxPoses > 1) fullPayload
                    else
                        mapOf(
                            "landmarks" to fullPayload.getValue("landmarks"),
                            "worldLandmarks" to emptyList<Any>(),
                        )
`],
];

// Website-only installs do not have the package.
if (file) {
  const before = readFileSync(file, 'utf8');
  let text = before;
  for (const [from, to] of changes) {
    if (text.includes(to)) continue;
    if (text.split(from).length !== 2) throw new Error(`patch-pose-camera: expo-mediapipe-pose has changed. Reinstall it, or update this patch. Not found:\n${from}`);
    text = text.replace(from, () => to);
  }
  if (text !== before) writeFileSync(file, text);
}

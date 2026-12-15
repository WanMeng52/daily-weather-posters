# MediaPipe assets — provenance and licenses

All files below are hosted locally under `vendor/mediapipe/`; the particle lab
does not request them from a CDN or from Google at runtime. They are pinned so
an upstream release cannot change what the browser loads.

## Runtime: `@mediapipe/tasks-vision@0.10.14` (fixed version)

Downloaded from jsDelivr on 2026-12-15:

- `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/vision_bundle.mjs`
- `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm/vision_wasm_internal.js`
- `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm/vision_wasm_internal.wasm`
- `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm/vision_wasm_nosimd_internal.js`
- `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm/vision_wasm_nosimd_internal.wasm`

License: Apache License 2.0 (MediaPipe, Google LLC). The full license text is
`vendor/mediapipe/LICENSE`, copied from
`https://raw.githubusercontent.com/google-ai-edge/mediapipe/master/LICENSE`.

Both the SIMD and non-SIMD WASM loaders are vendored because
`FilesetResolver.forVisionTasks()` picks one at runtime based on WebAssembly
SIMD support.

## Model: Hand Landmarker (float16, bundle version 1)

- `https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task`

License: Apache License 2.0, per the bundled Google model card ("Model Card
Hand Tracking (Lite_Full) with Fairness Oct 2021"). The SHA-256 below matches
the official Google artifact (`storage.googleapis.com/mediapipe-models`,
pinned bucket version `/1/`) published by the LiteRT community mirror:
<https://huggingface.co/litert-community/MediaPipe-HandLandmarker-Full>.

## SHA-256

```
8707eef0533987efc5b155d64761eeb6e20793f50b9bd1a68dad1cf4719d0ed8  LICENSE
fbc2a30080c3c557093b5ddfc334698132eb341044ccee322ccf8bcf3607cde1  models/hand_landmarker.task
e77f281f9619150d937023c355bae170e9120e3b9e43f1e23a2a7bee07197669  tasks-vision/vision_bundle.mjs
9440cf0cc0cea21800e31581ec32aeedcc5fbf9df4509796bbc7d3f99e52ab9c  tasks-vision/wasm/vision_wasm_internal.js
f82a8e6c05e08a44cc9f9e7ec5f845935bcbb1b1500ebe8c2f4812fb4e2917dc  tasks-vision/wasm/vision_wasm_internal.wasm
abe9b6fbeaf86fcb53a5edce3926c82ccb0619e18fed4d9d9ce561ee7f55e054  tasks-vision/wasm/vision_wasm_nosimd_internal.js
38b61feab2fd7934e05cbe9f68baa308978a5e3b7f85c1913bb8ae89b8ef8b97  tasks-vision/wasm/vision_wasm_nosimd_internal.wasm
```

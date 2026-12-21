# Local NSFW Moderation

**English** · [简体中文](README.zh-CN.md)

Review NSFW images (real photography, illustrations and AI-generated content) on the server CPU using the bundled `Marqo/nsfw-image-detection-384` ONNX model. No GPU, external service or credentials are needed. Runtime inference neither downloads models nor sends images to third parties. For graded risk levels (`low`, `medium`, `high`), see [Local NSFW Moderation Pro](../nsfw-moderation-pro/README.md).

`picloom.nsfw-moderation` · `processor` · `post_save`

## Get started

[Install the ZIP](https://llleixx.github.io/picloom/guide/plugins.html), add this plugin to a post-save pipeline in **Configuration → Pipelines**, set the threshold and action, then connect the pipeline to an upload profile. Upgrading from `1.x` automatically migrates existing step settings by dropping the legacy `categories` field while retaining `threshold`, `blockAction`, `maxFrames`, `maxContentMiB` and `timeoutMs`.

Upload a test image and check its review result in image details. Matches block access by default; deletion is optional. Place notification plugins after moderation.

Default configuration:

```json
{
  "threshold": 0.8,
  "blockAction": "block",
  "maxFrames": 5,
  "maxContentMiB": 20,
  "timeoutMs": 30000
}
```

## Configuration

| Field           | Meaning                 | Required | Default | Constraints                         |
| --------------- | ----------------------- | -------- | ------- | ----------------------------------- |
| `threshold`     | Match threshold         | Yes      | `0.8`   | Greater than 0 and at most 1        |
| `blockAction`   | On match                | Yes      | `block` | `block` or `delete`                 |
| `maxFrames`     | Maximum sampled frames  | Yes      | `5`     | 1–10; 1 checks only the first frame |
| `maxContentMiB` | Content size limit, MiB | Yes      | `20`    | Advanced, 1–100                     |
| `timeoutMs`     | Timeout, ms             | Yes      | `30000` | Advanced, 1000–120000               |

## Behavior and limitations

Any sampled frame whose `NSFW` probability reaches the threshold is a match. The threshold is not an accuracy guarantee; adjust it based on false positives and missed detections. A passing result from this plugin never reverses an existing block or delete decision. See the [post-save pipeline guide](https://llleixx.github.io/picloom/guide/pipelines.html) for public access timing, cumulative dispositions and when configuration changes take effect.

Static images are reviewed once. Multi-frame images, such as GIF and animated WebP, are sampled evenly by frame index, including the first and last frames. Images with fewer frames than the limit are reviewed in full. For example, 21 frames with a limit of 5 selects frames 1, 6, 11, 16 and 21. Frame duration does not affect selection; unsampled frames are not reviewed. On a modern x86_64 CPU, a warm instance takes roughly 0.25 s per frame (~0.45 s on first run including model load, ~1.2 s for 5 sampled frames); shared VPS cores take longer.

Format support depends on the host's Sharp decoder, with per-frame decoding bounded by the site's `maxPixels` setting. Orientation is corrected, transparency flattened onto white, and frames letterboxed proportionally into 384×384 sRGB images for inference; stored originals remain unchanged. SVG review covers only the static image.

The summary records the model, threshold, peak `NSFW` score, maximum per-class scores (`NSFW`, `SFW`), whether the image matched, total frames and sampled frame count. Maxima may come from different frames; `SFW` is informational and does not trigger decisions.

Oversized files, unsupported formats, decoding or model loading failures, invalid output and timeouts record task errors. They neither pass moderation nor automatically block access or retry. Unexpected worker exits and storage read errors retain the host's retry rules; after resolving the cause, use the task retry action.

Each instance reviews images serially and reuses its Worker session, loading the model on first execution (~150–180 MiB additional RSS per warm instance; package ZIP ~24 MiB). Timeout covers model loading, reading, decoding and inference, excluding queue time. File deletion or instance disposal cancels the associated execution; later executions can load a fresh session.

## Development

Shared commands are in the [repository development guide](../../README.md#development). `scripts/prepare-assets.ts` verifies the SHA-256 checksum of the ONNX weights, stages the ONNX Runtime WebAssembly binary into `assets/`, and writes `THIRD_PARTY_NOTICES`.

After building, run `bun scripts/verify-package.ts` in this directory to verify independent ZIP loading, offline inference and resource release, and report timing, memory and package sizes. Set `PICLOOM_SOURCE_DIR` to also verify installation and post-save pipelines in a temporary host without accessing preview data.

The model is derived from [Marqo/nsfw-image-detection-384](https://huggingface.co/Marqo/nsfw-image-detection-384) (Apache 2.0), with WebAssembly SIMD inference provided by [ONNX Runtime Web](https://github.com/microsoft/onnxruntime) (MIT).

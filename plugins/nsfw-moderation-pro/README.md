# Local NSFW Moderation Pro

**English** · [简体中文](README.zh-CN.md)

Review real photography, illustrations and AI-generated images across four severity tiers (`neutral`, `low`, `medium`, `high`) on the server CPU using the bundled `Freepik/nsfw_image_detector` INT8 ONNX model. No GPU, external service or credentials are needed. Runtime inference neither downloads models nor sends images to third parties. For lower CPU and memory usage on smaller servers, see [Local NSFW Moderation](../nsfw-moderation/README.md).

`picloom.nsfw-moderation-pro` · `processor` · `post_save`

## Get started

[Install the ZIP](https://llleixx.github.io/picloom/guide/plugins.html), add this plugin to a post-save pipeline in **Configuration → Pipelines**, select the minimum risk level, threshold and action, then connect the pipeline to an upload profile. Because the package is around 70 MiB, ensure reverse proxies allow request bodies above that size when uploading the ZIP.

Upload a test image and check its review result in image details. Matches block access by default; deletion is optional. Place notification plugins after moderation.

Default configuration:

```json
{
  "minLevel": "high",
  "threshold": 0.5,
  "blockAction": "block",
  "maxFrames": 5,
  "maxContentMiB": 20,
  "timeoutMs": 60000
}
```

## Configuration

| Field           | Meaning                 | Required | Default | Constraints                                                                                  |
| --------------- | ----------------------- | -------- | ------- | -------------------------------------------------------------------------------------------- |
| `minLevel`      | Minimum risk level      | Yes      | `high`  | `high` (explicit only), `medium` (moderate & explicit), or `low` (mild, moderate & explicit) |
| `threshold`     | Match threshold         | Yes      | `0.5`   | Greater than 0 and at most 1                                                                 |
| `blockAction`   | On match                | Yes      | `block` | `block` or `delete`                                                                          |
| `maxFrames`     | Maximum sampled frames  | Yes      | `5`     | 1–10; 1 checks only the first frame                                                          |
| `maxContentMiB` | Content size limit, MiB | Yes      | `20`    | Advanced, 1–100                                                                              |
| `timeoutMs`     | Timeout, ms             | Yes      | `60000` | Advanced, 1000–180000                                                                        |

## Behavior and limitations

Each sampled frame sums probabilities at or above `minLevel` (`high` uses `high`; `medium` sums `medium + high`; `low` sums `low + medium + high`). Any sampled frame reaching `threshold` is a match. Lowering `minLevel` to `medium` or `low` catches suggestive or swimwear imagery in addition to explicit content. The threshold is not an accuracy guarantee; adjust `minLevel` and `threshold` based on false positives and missed detections. A passing result from this plugin never reverses an existing block or delete decision. See the [post-save pipeline guide](https://llleixx.github.io/picloom/guide/pipelines.html) for public access timing, cumulative dispositions and when configuration changes take effect.

Static images are reviewed once. Multi-frame images, such as GIF and animated WebP, are sampled evenly by frame index, including the first and last frames. Images with fewer frames than the limit are reviewed in full. For example, 21 frames with a limit of 5 selects frames 1, 6, 11, 16 and 21. Frame duration does not affect selection; unsampled frames are not reviewed. On a modern x86_64 CPU, the 448×448 EVA-02 model takes roughly 2.8 s per warm frame (~3.2 s on first run including model load, ~14 s for 5 sampled frames); lower `maxFrames` or raise `timeoutMs` on slower VPS cores.

Format support depends on the host's Sharp decoder, with per-frame decoding bounded by the site's `maxPixels` setting. Orientation is corrected, transparency flattened onto white, and frames letterboxed proportionally into 448×448 sRGB images for inference; stored originals remain unchanged. SVG review covers only the static image.

The summary records the model, `minLevel`, `threshold`, peak cumulative risk score, maximum per-class scores (`neutral`, `low`, `medium`, `high`), whether the image matched, total frames and sampled frame count. Maxima may come from different frames; `neutral` is informational and does not trigger decisions.

Oversized files, unsupported formats, decoding or model loading failures, invalid output and timeouts record task errors. They neither pass moderation nor automatically block access or retry. Unexpected worker exits and storage read errors retain the host's retry rules; after resolving the cause, use the task retry action.

Each instance reviews images serially and reuses its Worker session, loading the model on first execution (~280–370 MiB additional RSS per warm instance; package ZIP ~70 MiB). Timeout covers model loading, reading, decoding and inference, excluding queue time. File deletion or instance disposal cancels the associated execution; later executions can load a fresh session.

## Development

Shared commands are in the [repository development guide](../../README.md#development). `scripts/prepare-assets.ts` verifies the SHA-256 checksum of the INT8 ONNX weights, stages the ONNX Runtime WebAssembly binary into `assets/`, and writes `THIRD_PARTY_NOTICES`.

After building, run `bun scripts/verify-package.ts` in this directory to verify independent ZIP loading, offline inference and resource release, and report timing, memory and package sizes. Set `PICLOOM_SOURCE_DIR` to also verify installation and post-save pipelines in a temporary host without accessing preview data.

The model is derived from [Freepik/nsfw_image_detector](https://huggingface.co/Freepik/nsfw_image_detector) (MIT), with WebAssembly SIMD inference provided by [ONNX Runtime Web](https://github.com/microsoft/onnxruntime) (MIT).

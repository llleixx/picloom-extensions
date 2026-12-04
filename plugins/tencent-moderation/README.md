# Tencent Cloud Moderation

**English** · [简体中文](README.zh-CN.md)

Run Tencent Cloud moderation after saving and return a pass, block or delete decision.

`picloom.tencent-moderation` · `processor` · `post_save`

## Get started

[Install the ZIP (中文)](https://llleixx.github.io/picloom/guide/plugins.html), add a step with this plugin to a post-save pipeline in **Configuration → Pipelines**, fill in your Tencent Cloud credentials and policy ID (`BizType`), and connect the pipeline to an upload profile.

Content submission is the default. Upload a test image and inspect the moderation result in background tasks.

```json
{
  "region": "ap-guangzhou",
  "submissionMode": "content",
  "maxContentMiB": 5,
  "blockAction": "block",
  "timeoutMs": 30000,
  "interval": 5,
  "maxFrames": 5,
  "secretId": "YOUR_SECRET_ID",
  "secretKey": "YOUR_SECRET_KEY",
  "bizType": "YOUR_BIZ_TYPE"
}
```

## Configuration

| Field            | Meaning                  | Required | Default          | Constraints               |
| ---------------- | ------------------------ | -------- | ---------------- | ------------------------- |
| `secretId`       | Secret ID                | Yes      | —                | secret                    |
| `secretKey`      | Secret key               | Yes      | —                | secret                    |
| `region`         | Region                   | Yes      | `"ap-guangzhou"` | advanced                  |
| `bizType`        | BizType                  | Yes      | —                | —                         |
| `submissionMode` | Submission method        | Yes      | `"content"`      | `content`, `url`          |
| `maxContentMiB`  | Content size limit (MiB) | Yes      | `5`              | ≥ 1; ≤ 20                 |
| `blockAction`    | On violation             | Yes      | `"block"`        | `block`, `delete`         |
| `timeoutMs`      | Timeout (ms)             | Yes      | `30000`          | advanced; ≥ 100; ≤ 120000 |
| `interval`       | GIF frame interval       | Yes      | `5`              | advanced; ≥ 1; ≤ 1000     |
| `maxFrames`      | Maximum GIF frames       | Yes      | `5`              | advanced; ≥ 1; ≤ 400      |

## Behavior and limitations

`Pass` proposes pass, `Review` proposes block, and `Block` follows `blockAction`. Image details retain suggestions, labels, scores and the request ID. See the [post-save pipeline guide (中文)](https://llleixx.github.io/picloom/guide/pipelines.html) for public access timing and cumulative dispositions.

Content exceeding the configured size limit fails moderation without automatic retry; this setting does not change Tencent limits. URL mode requires a public image domain reachable by Tencent and reviews the currently published content. Use content mode after steps that replace the image to review the new pipeline content. GIF moderation examines sampled frames only.

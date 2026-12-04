# NodeImage Storage

**English** · [简体中文](README.zh-CN.md)

Host images through the NodeImage API.

`picloom.nodeimage` · `storage`

## Get started

[Install the ZIP (中文)](https://llleixx.github.io/picloom/guide/plugins.html), then select this plugin in **Configuration → Storage sources**.

Enter a NodeImage API key and connect the source through a storage group to an upload profile. Upload an image and verify the public link.

```json
{
  "redirect": true,
  "timeoutMs": 30000,
  "apiKey": "YOUR_API_KEY"
}
```

## Configuration

| Field       | Meaning              | Required | Default | Constraints                |
| ----------- | -------------------- | -------- | ------- | -------------------------- |
| `apiKey`    | API key              | Yes      | —       | secret                     |
| `redirect`  | Redirect reads (302) | Yes      | `true`  | —                          |
| `timeoutMs` | Timeout (ms)         | Yes      | `30000` | advanced; ≥ 100; ≤ 120000  |

## Behavior and limitations

Uses `https://api.nodeimage.com`. Reads redirect to the remote image by default; disable `redirect` to serve content through Picloom. Existing images cannot be imported. An interrupted or timed-out upload may already have saved the image; retrying transient failures can create duplicates.

Remote deletion is unsupported. Deletion fails in Picloom; use [image management (中文)](https://llleixx.github.io/picloom/guide/files.html) to manually mark the replica as deleted. The remote image remains.

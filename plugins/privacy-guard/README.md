# Privacy Guard

**English** · [简体中文](README.zh-CN.md)

Remove EXIF metadata or reject images that contain GPS metadata or a disallowed QR code during upload.

`picloom.privacy-guard` · `processor` · `upload`

## Get started

[Install the plugin ZIP](https://llleixx.github.io/picloom/guide/plugins.html). In **Configuration → Pipelines**, add Privacy Guard to an upload pipeline and connect that pipeline to an upload profile.

```json
{
  "exifAction": "strip",
  "blockQrCode": true,
  "allowedQrDomains": ["example.com"]
}
```

Upload a photo with GPS EXIF through that profile and download the result. A metadata viewer should show the photo in its original display orientation with the EXIF removed. Upload a QR code containing plain text to verify that the profile rejects it.

## Configuration

| Field              | Meaning                                             | Required | Default   | Constraints                                                                                                                                      |
| ------------------ | --------------------------------------------------- | -------- | --------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `exifAction`       | How to handle EXIF metadata                         | Yes      | `"strip"` | `strip`, `reject`, or `off`                                                                                                                      |
| `blockQrCode`      | Reject decoded QR codes unless their URL is allowed | Yes      | `true`    | Boolean                                                                                                                                          |
| `allowedQrDomains` | Hostnames allowed in QR links                       | Yes      | `[]`      | Unique hostnames with an optional leading `*.`. Omit schemes, credentials, ports, paths, queries, and spaces. Shown when QR blocking is enabled. |

## Behavior and limitations

- **Strip** passes EXIF-free images unchanged. When EXIF is present, it re-encodes the image in its original format, applies the EXIF orientation to the pixels, preserves the ICC profile, and removes EXIF. Lossy re-encoding can affect image quality. Supported outputs are JPEG, PNG, WebP, TIFF, GIF, and AV1-compressed HEIF (AVIF). Stripping preserves all frames of multi-page images. If the EXIF orientation is greater than 1, stripping a multi-page image returns `unsupported`.
- **Reject** rejects an image when its EXIF directory contains a GPS pointer (tag `0x8825`). Other EXIF passes unchanged. **Off** disables EXIF checks. QR blocking works independently in both modes.
- **QR scanning** runs before re-encoding. It examines the first frame, composites transparency onto white, and fits the scan within 1600 × 1600 pixels. Small or unreadable codes can pass. The decision uses the first code that jsQR decodes.
- An empty domain list blocks every decoded QR payload with nonempty content. A listed domain allows HTTP and HTTPS URLs without credentials for that hostname and its subdomains, ignoring case. Both `example.com` and `*.example.com` allow `img.example.com` and the domain itself. A URL for `example.com.evil.com`, a non-HTTP(S) scheme, or plain text is rejected.
- Unreadable image metadata and formats without a supported stripping encoder return `unsupported`. If pixel decoding or re-encoding fails after the metadata is read, the upload step fails with `INVALID_DATA`. The plugin performs no retries. See the [pipeline guide](https://llleixx.github.io/picloom/guide/pipelines.html) for pipeline handling.

QR decoding uses jsQR 1.4.0, distributed under the Apache License 2.0. [Third-party notices](THIRD_PARTY_NOTICES)

## Development

From the repository root, run `bun test plugins/privacy-guard` for the EXIF, QR, and animation fixtures, and `bun run build plugins/privacy-guard` to build the ZIP. [Repository development guide](../../README.md#development)

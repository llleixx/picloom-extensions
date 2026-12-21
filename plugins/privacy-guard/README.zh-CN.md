# 隐私守护

[English](README.md) · **简体中文**

上传时移除图片的 EXIF 元数据，或拒绝含有 GPS 元数据或未获准二维码的图片。

`picloom.privacy-guard` · `processor` · `upload`

## 开始使用

按[插件安装说明](https://llleixx.github.io/picloom/zh/guide/plugins.html)安装 ZIP。在 **配置 → 处理链** 的上传处理链中添加「隐私守护」，再将处理链关联到上传配置。

```json
{
  "exifAction": "strip",
  "blockQrCode": true,
  "allowedQrDomains": ["example.com"]
}
```

通过该配置上传一张含有 GPS EXIF 的照片，下载处理后的图片，用元数据查看器确认照片显示方向正确，且 EXIF 已移除。再上传一张内容为纯文本的二维码图片，确认上传被拒绝。

## 配置

| 字段               | 含义                             | 必填 | 默认值    | 约束                                                                                                       |
| ------------------ | -------------------------------- | ---- | --------- | ---------------------------------------------------------------------------------------------------------- |
| `exifAction`       | EXIF 元数据的处理方式            | 是   | `"strip"` | `strip`、`reject` 或 `off`                                                                                 |
| `blockQrCode`      | 拒绝解码后不属于允许链接的二维码 | 是   | `true`    | 布尔值                                                                                                     |
| `allowedQrDomains` | 二维码链接允许使用的主机名       | 是   | `[]`      | 主机名不能重复，可带 `*.` 前缀。不得包含协议、凭据、端口、路径、查询参数或空格。仅在启用二维码拦截时显示。 |

## 行为与限制

- **移除（strip）**：不含 EXIF 的图片原样放行。含有 EXIF 时，插件按原格式重新编码，将 EXIF 方向应用到像素，保留 ICC 色彩配置并移除 EXIF。有损编码可能影响画质。支持输出 JPEG、PNG、WebP、TIFF、GIF 及采用 AV1 压缩的 HEIF（AVIF）。移除多页图片的 EXIF 时会保留所有帧。若多页图片的 EXIF 方向值大于 1，移除操作返回 `unsupported`。
- **拒绝（reject）**：若 EXIF 目录中包含 GPS 指针（标签 `0x8825`），则拒绝上传。仅含其他 EXIF 的图片原样放行。**关闭（off）** 会跳过 EXIF 检查。两种模式下均可独立启用二维码拦截。
- **二维码扫描**在重新编码前执行，仅检查首帧。扫描时将透明区域合成到白色背景上，图像按比例缩放至 1600 × 1600 像素以内。过小或无法解码的二维码可能被放行。插件按 jsQR 解码出的第一个二维码作出判断。
- 允许列表为空时，所有解码后内容非空的二维码都会被拦截。列表中的域名及其子域名允许使用不含凭据的 HTTP 或 HTTPS 链接，匹配时忽略大小写。`example.com` 和 `*.example.com` 均允许 `img.example.com` 和域名本身。指向 `example.com.evil.com` 的链接、非 HTTP(S) 协议和纯文本均会被拒绝。
- 无法读取图片元数据，或需要移除 EXIF 但缺少相应格式的编码器时，插件返回 `unsupported`。若读取元数据后像素解码或重新编码失败，上传步骤会报 `INVALID_DATA` 错误。插件不自动重试。处理链如何处理结果见[处理链说明](https://llleixx.github.io/picloom/zh/guide/pipelines.html)。

二维码解码使用 jsQR 1.4.0，按 Apache License 2.0 分发。[第三方声明](THIRD_PARTY_NOTICES)

## 开发

在仓库根目录运行 `bun test plugins/privacy-guard` 验证 EXIF、二维码和动图场景，运行 `bun run build plugins/privacy-guard` 构建 ZIP。[仓库开发说明](../../README.zh-CN.md#开发与验证)

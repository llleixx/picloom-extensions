# 本地 NSFW 审核（增强版）

[English](README.md) · **简体中文**

使用随插件打包的 `Freepik/nsfw_image_detector` INT8 ONNX 模型，在服务器 CPU 上对写真、插画／动漫及 AI 生成图片按四级风险尺度（`neutral`、`low`、`medium`、`high`）审核。无需 GPU、外部服务或凭据，运行时不下载模型、不将图片发送到第三方。低配服务器或追求更快推理速度时，可使用[本地 NSFW 审核](../nsfw-moderation/README.zh-CN.md)。

`picloom.nsfw-moderation-pro` · `processor` · `post_save`

## 开始使用

按[安装插件](https://llleixx.github.io/picloom/zh/guide/plugins.html)安装 ZIP，在 **配置 → 处理链** 的保存后处理链中添加本插件，选择最低拦截等级、阈值和处置，并将处理链关联到上传配置。安装包约 70 MiB，通过反向代理上传时需确保代理允许该大小的请求体。

上传测试图片，在图片详情查看审核结果。命中后默认屏蔽，也可选择删除；需要通知时，将通知插件放在审核步骤之后。

默认配置：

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

## 配置

| 字段            | 含义              | 必填 | 默认值  | 约束                                                         |
| --------------- | ----------------- | ---- | ------- | ------------------------------------------------------------ |
| `minLevel`      | 最低拦截等级      | 是   | `high`  | 仅露骨色情 `high`、中度及露骨 `medium`、轻度性感及以上 `low` |
| `threshold`     | 命中阈值          | 是   | `0.5`   | 大于 0、至多 1                                               |
| `blockAction`   | 命中处置          | 是   | `block` | 屏蔽 `block` 或删除 `delete`                                 |
| `maxFrames`     | 最大抽帧数        | 是   | `5`     | 1–10；1 表示只审首帧                                         |
| `maxContentMiB` | 文件读取上限，MiB | 是   | `20`    | 高级设置，1–100                                              |
| `timeoutMs`     | 执行超时，毫秒    | 是   | `60000` | 高级设置，1000–180000                                        |

## 行为与限制

每个抽样帧按达到或高于 `minLevel` 的累计概率计分（选 `high` 取 `high`；选 `medium` 累加 `medium + high`；选 `low` 累加 `low + medium + high`），任一抽样帧达到 `threshold` 即命中。将 `minLevel` 调为 `medium` 或 `low` 时，擦边、写真或泳装等内容也可能命中。阈值不代表准确率，应结合误判和漏检调整 `minLevel` 与 `threshold`。本插件的通过结果不会撤销已有屏蔽或删除决定。公开访问时机、累计处置和配置生效范围见[保存后处理链](https://llleixx.github.io/picloom/zh/guide/pipelines.html)。

静态图审核一帧；GIF、动态 WebP 等多帧图片按帧序号均匀取样，包含首尾帧，不足上限时全部审核。例如 21 帧取 5 帧时，审核第 1、6、11、16、21 帧。帧时长不影响选择，未抽中的画面不在审核范围内；448×448 EVA-02 模型在现代 x86_64 CPU 上热态单帧约 2.8 秒（首次含加载约 3.2 秒，5 帧动图约 14 秒），弱 CPU 上可减少 `maxFrames` 或调高 `timeoutMs`。

格式支持取决于宿主 Sharp 的解码能力，单帧像素上限遵循站点 `maxPixels` 设置。识别前校正方向、将透明区域合成白色并按比例补白缩放为 448×448 sRGB 图片；原图不变。SVG 仅审核静态画面。

摘要记录模型、`minLevel`、`threshold`、最高累计风险分、各类别最高分（`neutral`、`low`、`medium`、`high`）、是否命中、总帧数和实际审核帧数。最高分可能来自不同帧；`neutral` 仅展示，不参与判定。

超限、不支持的格式、解码或模型加载失败、无效输出和超时会记录任务错误，不算审核通过，也不会自动屏蔽或重试。Worker 意外退出和文件读取错误沿用宿主重试规则；修复原因后可在后台任务中重试。

每个实例串行审核并复用模型会话，首次执行加载模型（安装包约 70 MiB，单个热态实例内存增量约 280–370 MiB RSS）。超时覆盖模型加载、读取、解码和推理，不含排队等待。删除文件或销毁实例会取消相关执行，后续执行可重新加载模型。

## 开发

通用命令见[仓库开发说明](../../README.zh-CN.md#开发与验证)。`scripts/prepare-assets.ts` 校验 INT8 ONNX 权重的 SHA-256 摘要，将 ONNX Runtime WebAssembly 二进制与模型整理到 `assets/`, 并生成 `THIRD_PARTY_NOTICES`。

构建后在本目录运行 `bun scripts/verify-package.ts`，验证 ZIP 独立加载、离线推理及资源释放，并输出耗时、内存与包大小。设置 `PICLOOM_SOURCE_DIR` 可同时验证临时宿主中的安装及保存后处理链，不接触预览数据。

模型源自 [Freepik/nsfw_image_detector](https://huggingface.co/Freepik/nsfw_image_detector)（MIT），推理使用 [ONNX Runtime Web](https://github.com/microsoft/onnxruntime)（MIT）。

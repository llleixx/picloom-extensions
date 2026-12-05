# 腾讯云内容审核

[English](README.md) · **简体中文**

保存后调用腾讯云审核，返回放行、屏蔽或删除处置。

`picloom.tencent-moderation` · `processor` · `post_save`

## 开始使用

先按[安装插件](https://llleixx.github.io/picloom/zh/guide/plugins.html)安装 ZIP，在 **配置 → 处理链** 的保存后处理链中添加本插件步骤，填写腾讯云审核凭据与策略 ID（`BizType`），并将处理链关联到上传配置。

默认上传文件内容送审。上传测试图片后，在后台任务中检查审核结果。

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

## 配置

| 字段             | 含义                  | 必填 | 默认值           | 约束                   |
| ---------------- | --------------------- | ---- | ---------------- | ---------------------- |
| `secretId`       | 腾讯云密钥 ID         | 是   | —                | 敏感                   |
| `secretKey`      | 腾讯云密钥            | 是   | —                | 敏感                   |
| `region`         | 地域                  | 是   | `"ap-guangzhou"` | 高级                   |
| `bizType`        | 审核策略 ID           | 是   | —                | —                      |
| `submissionMode` | 提交内容或公开 URL    | 是   | `"content"`      | `content`, `url`       |
| `maxContentMiB`  | 内容模式输入上限，MiB | 是   | `5`              | ≥ 1；≤ 20              |
| `blockAction`    | 违规时屏蔽或删除      | 是   | `"block"`        | `block`, `delete`      |
| `timeoutMs`      | 请求超时，毫秒        | 是   | `30000`          | 高级；≥ 100；≤ 120000  |
| `interval`       | GIF 抽帧间隔          | 是   | `5`              | 高级；≥ 1；≤ 1000      |
| `maxFrames`      | GIF 最大抽帧数        | 是   | `5`              | 高级；≥ 1；≤ 400       |

## 行为与限制

`Pass` 提出放行意见，`Review` 提出屏蔽意见，`Block` 按 `blockAction` 提出屏蔽或删除意见。图片详情保留建议、标签、评分和请求 ID 摘要。公开访问时机与累计处置见[保存后处理链](https://llleixx.github.io/picloom/zh/guide/pipelines.html)。

内容模式超出大小上限会审核失败，不自动重试；配置上限不改变腾讯云限制。URL 模式需配置公开图片域名，且腾讯云能访问该链接；它审核当前已发布的内容。前序步骤替换图片时应使用内容模式，以审核处理链中的新内容。GIF 仅审核抽样帧。

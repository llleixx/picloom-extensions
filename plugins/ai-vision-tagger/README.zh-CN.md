# AI 视觉标签

[English](README.md) · **简体中文**

使用兼容 OpenAI 接口的视觉模型为已保存的图片添加标签，也可将图片归入已有集合。

`picloom.ai-vision-tagger` · `processor` · `post_save`

## 开始使用

按[插件安装指南](https://llleixx.github.io/picloom/zh/guide/plugins.html)安装 ZIP。在 **配置 → 处理链** 的保存后处理链中添加 **AI 视觉标签** 步骤。填写完整的聊天补全接口地址，以及支持图片输入和 JSON 输出的模型 ID，再将处理链关联到上传配置。

```json
{
  "endpoint": "https://api.openai.com/v1/chat/completions",
  "apiKey": "YOUR_API_KEY",
  "model": "gpt-4o-mini",
  "language": "zh-CN",
  "maxTags": 5,
  "assignCollection": true,
  "prompt": "用{language}给出最多 {maxTags} 个标签，优先使用 {existingTags} 中的相关名称。返回 JSON 对象，\"tags\" 为标签数组，\"collection\" 从 {existingCollections} 中选择一个匹配的名称，无匹配时填 null。",
  "timeoutMs": 30000
}
```

使用本地免密服务（如 Ollama）时，可省略 `apiKey`，接口地址须能从 Picloom 访问。若要验证集合匹配，登录后先创建一个集合（如“风景”），再通过该上传配置上传一张相关图片，上传时不指定集合。随后在图片详情中查看标签和所属集合。

## 配置

| 字段               | 含义                                   | 必填 | 默认值                                       | 约束                                          |
| ------------------ | -------------------------------------- | ---- | -------------------------------------------- | --------------------------------------------- |
| `endpoint`         | 完整的聊天补全接口地址                 | 是   | `https://api.openai.com/v1/chat/completions` | HTTP 或 HTTPS，地址不能包含凭据，不支持重定向 |
| `apiKey`           | 接口的 Bearer 令牌                     | 否   | —                                            | 敏感，免密接口可留空                          |
| `model`            | 接口提供的视觉模型 ID                  | 是   | —                                            | 非空字符串                                    |
| `language`         | 推荐标签的语言                         | 是   | `"en-US"`                                    | 非空字符串                                    |
| `maxTags`          | 每张图片最多推荐的标签数               | 是   | `5`                                          | 整数，1–15                                    |
| `assignCollection` | 为尚未归入集合的图片匹配已有集合       | 是   | `false`                                      | 布尔值                                        |
| `prompt`           | 发送给视觉模型的完整提示词             | 是   | 内置标签提示词模板                           | 高级，1–8000 个字符                           |
| `timeoutMs`        | 生成预览和请求接口的总时限，单位为毫秒 | 是   | `30000`                                      | 高级，整数，1000–120000                       |

替换占位符后的模板就是发送给模型的全部提示词。四个占位符均可省略。`{language}` 表示标签语言，`{maxTags}` 表示标签数量上限。`{existingTags}` 和 `{existingCollections}` 分别替换为所有者已有标签名和候选集合名的 JSON 数组。空列表写作 `[]`，数组中的名称按原文插入。

## 行为与限制

插件将自动校正方向的 JPEG 预览图发送给接口，最长边不超过 1024 像素。透明区域以白色填充，动图只取首帧。遇到访客上传、已判定屏蔽或删除的图片、无法解码的文件时，插件直接放行并跳过接口调用。详见[保存后处理链说明](https://llleixx.github.io/picloom/zh/guide/pipelines.html)。

仅当模板包含 `{existingTags}` 时，插件才会查询图片所有者的已有标签名，最多 100 个。默认提示词要求模型优先复用相关标签。插件移除控制字符、首尾空白和开头的 `#`，保留长度为 1–24 个 Unicode 码点的标签，并按名称去重，不区分大小写。需要时会创建新标签，再与图片原有标签合并。原有标签优先，每张图片最多保留 100 个标签。

开启 `assignCollection` 后，插件会为尚未归入集合的图片匹配所有者的已有集合。自定义提示词应保留 `{existingCollections}`，向模型展示最多 100 个候选集合名，并要求模型在 `"collection"` 字段中返回所选名称。如果模型选中的名称与候选名称匹配（不区分大小写），插件会用该集合的 ID 将图片归入其中。模型未选中集合或给出候选列表以外的名称时，图片仍不归入任何集合。已有归属的图片会跳过匹配。

请模型返回 JSON 对象，其中 `"tags"` 为字符串数组。仅当替换占位符后的提示词含有 `json`（不区分大小写）时，请求才包含 `"response_format": {"type": "json_object"}`。插件可读取纯 JSON，也可从 Markdown 代码围栏或附有说明文字的回复中自动提取 JSON，并支持将多个文本块拼接后解析。

遇到限流、服务端错误、网络故障或超时时，Picloom 可重试。鉴权失败、其他请求被拒或响应格式无效时，该步骤失败且不重试。

## 开发

在仓库根目录运行 `bun test plugins/ai-vision-tagger`，通过模拟的视觉接口验证预览图生成和标签分配。通用命令见[开发与验证](../../README.zh-CN.md#开发与验证)。

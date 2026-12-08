# 贡献指南

[English](CONTRIBUTING.md) · **简体中文**

构建与测试命令见[仓库 README](README.zh-CN.md#开发与验证)。

## 插件 README 结构

每个插件维护英文 `README.md` 和中文 `README.zh-CN.md`，两份文档的结构、配置和行为说明须与代码同步。

开头依次写插件名称、语言切换、简短用途，以及 ID、类型（处理器注明阶段）。正文按以下顺序组织：

| 章节 | 内容 |
| --- | --- |
| 开始使用 | 链接主站安装说明，说明配置入口、如何接入上传配置及验证结果。 |
| 配置 | 统一表头为 **字段、含义、必填、默认值、约束**；注明单位及适用的范围、敏感、固定或高级设置。 |
| 行为与限制 | 说明支持的操作、结果、失败与重试行为，以及影响用户选择的限制。 |
| 开发（可选） | 仅保留插件特有的构建或验证步骤；通用命令链接根 README。 |

“开始使用”须提供一份可用的示例配置 JSON，凭据使用占位符；无配置项的插件可省略。文案保持简洁，不写 SDK 内部实现、发布流程或临时发布状态。主题文档不强制采用此结构。

## 文档归属

单个插件的详细说明只维护在插件 README。主站维护插件目录、安装流程和处理链场景，直接链接中文 README。内置插件文档在主仓库维护。

通用执行时机和累计处置规则链接主站[处理链说明](https://llleixx.github.io/picloom/zh/guide/pipelines.html)，不重复展开；插件特有的例外留在各自 README。

新增插件时，同步根目录中英文 README 的扩展列表及主站插件列表、侧栏。修改行为或配置时，同步插件的两种语言。

## 第三方扩展收录

第三方插件与主题在各自 GitHub 仓库维护源码与发版，首次上架向 [`community.json`](community.json) 提交一次登记 PR：

```json
{
  "id": "author.my-extension",
  "type": "plugin",
  "repo": "author/my-extension"
}
```

- `id` 全局唯一，不得使用保留前缀 `picloom.` 或 `builtin.`。
- `type` 为 `"plugin"` 或 `"theme"`，须与安装包内的 `plugin.json` 或 `theme.json` 一致。
- `repo` 为发布正式 GitHub Release（附件含 `<id>-<version>.zip`）的 `owner/name` 仓库名。

登记合并后，市场索引工作流会自动同步 `repo` 最新正式 Release。同一版本号一经收录即锁定 `sha256`，发布更新须递增 SemVer 版本号。

# Picloom 官方扩展

[English](README.md) · **简体中文**

面向 [Picloom](https://github.com/llleixx/picloom) 的可选官方插件与主题。

| 扩展                     | ID                            | 说明                                                                                                       |
| ------------------------ | ----------------------------- | ---------------------------------------------------------------------------------------------------------- |
| OpenList 存储            | `picloom.openlist`            | [简体中文](plugins/openlist/README.zh-CN.md) · [English](plugins/openlist/README.md)                       |
| NodeImage 存储           | `picloom.nodeimage`           | [简体中文](plugins/nodeimage/README.zh-CN.md) · [English](plugins/nodeimage/README.md)                     |
| Telegram 存储            | `picloom.telegram-storage`    | [简体中文](plugins/telegram-storage/README.zh-CN.md) · [English](plugins/telegram-storage/README.md)       |
| 腾讯云内容审核           | `picloom.tencent-moderation`  | [简体中文](plugins/tencent-moderation/README.zh-CN.md) · [English](plugins/tencent-moderation/README.md)   |
| 本地 NSFW 审核           | `picloom.nsfw-moderation`     | [简体中文](plugins/nsfw-moderation/README.zh-CN.md) · [English](plugins/nsfw-moderation/README.md)         |
| 本地 NSFW 审核（增强版） | `picloom.nsfw-moderation-pro` | [简体中文](plugins/nsfw-moderation-pro/README.zh-CN.md) · [English](plugins/nsfw-moderation-pro/README.md) |
| AI 视觉标签              | `picloom.ai-vision-tagger`    | [简体中文](plugins/ai-vision-tagger/README.zh-CN.md) · [English](plugins/ai-vision-tagger/README.md)       |
| 隐私守护                 | `picloom.privacy-guard`       | [简体中文](plugins/privacy-guard/README.zh-CN.md) · [English](plugins/privacy-guard/README.md)             |
| Horizon 主题             | `picloom.horizon`             | [使用与开发](themes/horizon/README.md)                                                                     |
| Studio 主题              | `picloom.studio`              | [使用与开发](themes/studio/README.md)                                                                      |
| Terminal 主题            | `picloom.terminal`            | [使用与开发](themes/terminal/README.md)                                                                    |

## 获取与安装

由 Owner 在 Picloom 插件或主题管理的「市场」中直接安装，或手动上传扩展 ZIP。插件需创建配置并接入上传配置；主题需配置后应用到网站。完整步骤见[安装插件](https://llleixx.github.io/picloom/zh/guide/plugins.html)和[使用主题](https://llleixx.github.io/picloom/zh/guide/themes.html)。可按下方命令从源码构建 ZIP。

## 开发与验证

新增插件或修改插件文档时，遵循[贡献指南](CONTRIBUTING.zh-CN.md)。如需将第三方插件或主题上架到市场，向 [`community.json`](community.json) 提交仓库登记 PR，详见[第三方扩展收录](CONTRIBUTING.zh-CN.md#第三方扩展收录)和[发布到扩展市场](https://llleixx.github.io/picloom/zh/development/marketplace.html)。

使用 Bun 1.5.0+。SDK 和工具使用 npm 精确版本，无需相邻工具链仓库。在仓库根目录运行：

```sh
bun install --frozen-lockfile
bun run typecheck
bun run build
bun run test
```

类型检查和构建分别执行，构建不再重复检查类型。插件统一调用 `@picloom/plugin-tools`，根命令从 workspace 目录发现扩展。

单独构建：`bun run build plugins/openlist` 或 `bun run build themes/horizon`。根构建会清理汇总 `dist/`，生成 ZIP、`SHA256SUMS` 和包元数据。也可进入扩展目录运行 `bun run build`；主题支持 `bun run dev` 和 `bun run preview`。

真实服务测试默认跳过。OpenList、Telegram、腾讯审核分别使用 `OPENLIST_LIVE=1`、`TELEGRAM_LIVE=1`、`TENCENT_LIVE=1` 开启；NodeImage 使用 `NODEIMAGE_TEST_KEY` 开启，其他变量见对应测试。测试会访问真实服务，可能产生留存对象或费用。

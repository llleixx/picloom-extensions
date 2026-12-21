# Picloom official extensions

**English** · [简体中文](README.zh-CN.md)

Optional official plugins and themes for [Picloom](https://github.com/llleixx/picloom).

| Extension                 | ID                            | Documentation                                                                                              |
| ------------------------- | ----------------------------- | ---------------------------------------------------------------------------------------------------------- |
| OpenList Storage          | `picloom.openlist`            | [English](plugins/openlist/README.md) · [简体中文](plugins/openlist/README.zh-CN.md)                       |
| NodeImage Storage         | `picloom.nodeimage`           | [English](plugins/nodeimage/README.md) · [简体中文](plugins/nodeimage/README.zh-CN.md)                     |
| Telegram Storage          | `picloom.telegram-storage`    | [English](plugins/telegram-storage/README.md) · [简体中文](plugins/telegram-storage/README.zh-CN.md)       |
| Tencent Cloud Moderation  | `picloom.tencent-moderation`  | [English](plugins/tencent-moderation/README.md) · [简体中文](plugins/tencent-moderation/README.zh-CN.md)   |
| Local NSFW Moderation     | `picloom.nsfw-moderation`     | [English](plugins/nsfw-moderation/README.md) · [简体中文](plugins/nsfw-moderation/README.zh-CN.md)         |
| Local NSFW Moderation Pro | `picloom.nsfw-moderation-pro` | [English](plugins/nsfw-moderation-pro/README.md) · [简体中文](plugins/nsfw-moderation-pro/README.zh-CN.md) |
| AI Vision Tagger          | `picloom.ai-vision-tagger`    | [English](plugins/ai-vision-tagger/README.md) · [简体中文](plugins/ai-vision-tagger/README.zh-CN.md)       |
| Privacy Guard             | `picloom.privacy-guard`       | [English](plugins/privacy-guard/README.md) · [简体中文](plugins/privacy-guard/README.zh-CN.md)             |
| Horizon theme             | `picloom.horizon`             | [Usage and development](themes/horizon/README.md)                                                          |
| Studio theme              | `picloom.studio`              | [Usage and development](themes/studio/README.md)                                                           |
| Terminal theme            | `picloom.terminal`            | [Usage and development](themes/terminal/README.md)                                                         |

## Get and install

Install directly from the Marketplace tab in Picloom plugin or theme management as Owner, or upload an extension ZIP manually. Configure plugins and connect them to upload profiles; configure and apply themes to activate them. See [plugin installation](https://llleixx.github.io/picloom/guide/plugins.html) and [theme installation](https://llleixx.github.io/picloom/guide/themes.html). To build ZIPs from source, use the commands below.

## Development

Follow the [contribution guide](CONTRIBUTING.md) when adding plugins or updating their documentation. To list a third-party plugin or theme in the Marketplace, register your repository in [`community.json`](community.json) — see [Community extensions](CONTRIBUTING.md#community-extensions) and [Publishing to the Marketplace](https://llleixx.github.io/picloom/development/marketplace.html).

Use Bun 1.5.0+. SDKs and tools use exact npm versions; no sibling tooling checkout is required. From the repository root:

```sh
bun install --frozen-lockfile
bun run typecheck
bun run build
bun run test
```

Type checking and building are separate commands; builds do not repeat type checks. Plugin packages use the shared `@picloom/plugin-tools` CLI, and the root commands discover extensions from the workspace directories.

Build one extension with `bun run build plugins/openlist` or `bun run build themes/horizon`. Root builds clean the aggregate `dist/` directory and write ZIPs, `SHA256SUMS`, and `packages.json`. Each extension also supports `bun run build` in its own directory. Themes support `bun run dev` and `bun run preview`.

Provider live tests are skipped by default. Enable OpenList with `OPENLIST_LIVE=1`, Telegram with `TELEGRAM_LIVE=1`, Tencent with `TENCENT_LIVE=1`, or NodeImage with `NODEIMAGE_TEST_KEY`, and provide the variables documented in each test. These tests contact real services and may create billable or retained objects.

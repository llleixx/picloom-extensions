# Horizon · 远空

A Vue 3 theme for Picloom home and login pages, with four bundled anime landscape illustrations and a background slideshow.

以云海、星湖等二次元风景插画、背景轮换和半透明操作面板替换首页与登录页。管理后台继续使用 Picloom 默认界面。

## Install / 安装

Install `picloom.horizon-<version>.zip` as Owner in **Configuration → Themes**, configure, preview and apply. Each version starts with its own defaults. Build the ZIP with the commands below.

以 Owner 在 **配置 → 主题** 安装 ZIP，配置、预览并应用。每个版本从自己的默认配置开始。ZIP 可按下方命令构建。

Site name, description, Logo, favicon and language are configured in **Administration → Settings** (**Website**). See [using themes](https://llleixx.github.io/picloom/guide/themes.html) for full instructions.

网站名称、简介、Logo、favicon 和语言在 **管理 → 设置** 的 **「网站」** 分区配置。详细步骤见[使用主题](https://llleixx.github.io/picloom/zh/guide/themes.html)。

Upload from the translucent card on the right by clicking, pasting, or dropping images anywhere on the page; choose the upload profile, tags, collections, and copy format in the card’s bottom toolbar. After brief inactivity without open menus or active uploads, surrounding chrome softens and fades out to keep the scenery clear.

通过右侧半透明轻卡片点击上传，或在页面任意位置拖放、粘贴图片；上传方案、标签与集合及复制格式均集成在卡片底部轻工具条中。无操作且无打开菜单或进行中上传时，周边文字与面板自动柔化退隐以留出完整画面。

## Configuration / 配置

| Field / 字段                                   | Behavior / 行为                                                                                                                                            |
| ---------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Home heading / 首页标题                        | Independent Chinese and English text / 独立的中英文宣传标题                                                                                                |
| Home description / 首页说明                    | Reads the current language’s site description from site settings / 使用站点设置中当前语言的站点简介                                                        |
| Login heading and description / 登录标题与说明 | Independent localized theme fields / 独立的多语言主题配置                                                                                                  |
| Rotation / 自动轮换                            | On by default, every 6 seconds; configurable from 5–60 seconds / 默认开启，每 6 秒轮换，可设为 5–60 秒                                                     |
| Shade / 遮罩浓度                               | Additional dark overlay for readability; `0.08` by default, configurable from `0–0.6` / 调整背景上的深色遮罩；默认 `0.08`，范围 `0–0.6`                    |
| Backgrounds / 背景列表                         | Add, remove and reorder scenes; each has an image address, optional localized name and accent palette / 可增删、排序；每项包含图片地址、可选双语名称和配色 |

The default list contains four local illustrations and needs no image service. Background addresses accept package asset paths or HTTP(S) URLs. Empty names use numbered labels. Failed images are skipped; an empty list or all failed images shows a gradient. Slideshow controls appear only with at least two loaded images. Rotation pauses when the document is hidden, and reduced-motion preference disables initial autoplay and transitions.

默认包含四张本地插画，无需图片服务。背景可填包内资源路径或 HTTP(S) 地址。名称留空显示编号；加载失败会跳过，列表为空或全部失败时显示渐变背景。至少两张图片加载成功才显示轮播控件。页面隐藏时暂停播放；减少动态效果偏好会关闭初始自动播放和过渡。

The four bundled illustrations (`cloud-sea.webp`, `star-lake.webp`, `dawn-valley.webp`, and `aurora-fjord.webp` in `public/assets/`) were generated with the built-in `imagegen` tool and packaged at 1672 × 941 as lossy WebP (quality 100). Custom backgrounds work best as wide landscape images with a quieter right side behind the panel.

内置四张插画（`public/assets/` 下的 `cloud-sea.webp`、`star-lake.webp`、`dawn-valley.webp`、`aurora-fjord.webp`）由内置 `imagegen` 工具生成，以 1672 × 941 分辨率、WebP 有损质量 100 随包提供。自定义背景建议使用右侧相对留白的横幅图片，便于衬托操作面板。

Missing translations fall back to the theme’s default language (`en-US`) or another non-empty translation; clearing all languages leaves the text empty. The theme does not change the site name, browser title or host light/dark preference. All theme configuration and assets may be public; do not store credentials in them.

未填写的语言按主题默认语言（`en-US`）或其他非空译文回退，全部语言均清空时保持为空。主题不会修改站点名称、浏览器标题或宿主明暗偏好。主题配置和资源可能公开，不要保存凭据。

## Develop / 开发

Use Bun 1.5.0+. From the extensions repository root / 使用 Bun 1.5.0+，在扩展仓库根目录执行：

```sh
bun install --frozen-lockfile
bun run typecheck
bun run build themes/horizon
```

The root `dist/` contains the ZIP, `SHA256SUMS` and `packages.json`. For local UI work / 根目录 `dist/` 包含 ZIP、校验和和包元数据；本地界面开发：

```sh
cd themes/horizon
bun run dev
# Stop dev or use another terminal / 停止 dev 或另开终端
bun run typecheck
bun run build
bun run preview
```

`dev` listens on `http://127.0.0.1:5173`; use `bun run dev --port 5174` when occupied. Both local `dev` and `preview` use the simulated host from `@picloom/theme-tools`: uploads and login do not contact Picloom. `preview` loads the existing `dist/package/` output; rebuild after source changes. Type checking runs separately from builds.

本地 `dev` 与 `preview` 均由 `@picloom/theme-tools` 提供模拟宿主，上传和登录不连接 Picloom。默认端口 `5173`，占用时可用 `bun run dev --port 5174`。`preview` 读取已有 `dist/package/`，修改源码后须重新构建；类型检查独立执行。

Edit `src/index.ts`, `src/Page.vue`, and `src/style.css`. `dev/config.json` is initialized from the theme’s Schema only when absent; later edits do not restore deleted values. Keep existing preview configuration in sync when adding fields.

修改 `src/index.ts`、`src/Page.vue` 和 `src/style.css`。只有缺少 `dev/config.json` 时才按 Schema 默认值初始化；已有文件不补回被清空的值，新增字段后需自行调整本地配置。

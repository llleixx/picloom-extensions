# Studio · 图像工作室

`picloom.studio@1.0.0` turns the Picloom homepage into a full-screen, multi-layer workbench. A same-origin iframe runs miniPaint v4.15.0 locally. Use **Import Layer** to open images or miniPaint JSON projects.

Studio 将 Picloom 首页变为全屏多图层工作台，通过同源 iframe 在浏览器本地运行 miniPaint v4.15.0。使用**导入图层**打开图片或 miniPaint JSON 项目。

## Editing and publishing / 编辑与发布

- **All Layers** exports the visible composite. **Active Layer** exports the selection. Choose PNG, WebP or JPEG, then download or upload to Picloom. The upload profile determines the available formats. To save an editable project, use miniPaint’s **File → Save as** and select JSON.
- **所有图层**导出可见图层的合成图，**当前图层**只导出选中的图层。可按上传方案支持的格式选择 PNG、WebP 或 JPEG，然后下载或上传到 Picloom。若需保留可编辑的项目，请在 miniPaint **文件 → 另存为**中选择 JSON。
- **URL** imports one image when its server allows browser access. **Direct Remote Upload** sends one or more links to Picloom. **Batch Raw Upload** queues original files. Upload settings include profile limits, link format, automatic copying and, after sign-in, tags and collections.
- **链接**可在来源站允许浏览器读取时导入一张图片；**直接远程上传**可将一个或多个链接交给 Picloom。**批量上传原图**将原始文件加入队列。上传设置提供方案限制、链接格式、自动复制，登录后还可设置标签与集合。
- **Sign in** opens a dialog over the editor. On return to Studio, layers, text, shapes and canvas dimensions are restored from the project held in tab memory. A failed attempt leaves the dialog open for retry. Signed-in users can also sign out in place from the top bar without reloading the editor. Direct visits to `/login` use Picloom’s built-in login page.
- **登录**会在画布上方打开对话框。登录后返回工作室时，会从当前标签页的内存中恢复图层、文字、形状和画布尺寸。登录失败时可在对话框内重试。已登录用户也可直接点击顶栏退出按钮原地退出登录，无需刷新画布。直接访问 `/login` 将使用 Picloom 内置登录页。

## Configuration / 配置

| Setting / 设置        | Default / 默认值 | Behavior / 行为                                                                                                                                                                                                                                  |
| --------------------- | ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `defaultTransparency` | `true`           | Show the transparency checkerboard on a new canvas. / 新建画布时显示透明棋盘格。                                                                                                                                                                 |
| `editOnPaste`         | `true`           | Paste a single image into the outer toolbar as a layer. Disable to upload the original. Inside miniPaint, paste always uses the native editor. / 在外层工具栏粘贴单张图片时将其插入为图层，关闭后直接上传原图。编辑器内的粘贴由 miniPaint 处理。 |

## Development / 开发

From the repository root / 从仓库根目录执行：

```sh
bun install
cd themes/studio
bun run typecheck
bun run build
bun run preview
```

Dev, build and preview run `scripts/prepare-assets.ts`. It verifies the pinned archive’s byte count and SHA-256, downloads a replacement if needed, and extracts the HTML, bundle, images and GIF worker into the ignored `public/assets/minipaint/` directory. Set `PICLOOM_MINIPAINT_CACHE_DIR` to relocate the cache or `PICLOOM_MINIPAINT_URL` to use a mirror of the same archive. The build produces `dist/picloom.studio-1.0.0.zip` with upstream license notices. [Bundled licenses](LICENSE)

开发、构建和预览都会运行 `scripts/prepare-assets.ts`。脚本校验固定版本归档的字节数和 SHA-256，缺失或损坏时重新下载，再将 HTML、脚本包、图片与 GIF 工作线程解压到 Git 忽略的 `public/assets/minipaint/`。可通过 `PICLOOM_MINIPAINT_CACHE_DIR` 更改缓存目录，通过 `PICLOOM_MINIPAINT_URL` 指定相同归档的镜像。构建产物为 `dist/picloom.studio-1.0.0.zip`，内含上游许可声明。[许可原文](LICENSE)

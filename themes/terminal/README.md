# Terminal · 终端

[English](#english) · [简体中文](#简体中文)

![Picloom Terminal — interactive upload shell / 交互式上传终端](public/assets/preview.svg)

## English

**Terminal** (`picloom.terminal`, version `1.0.0`) turns the Picloom home page into a full-screen upload shell. Run commands at the prompt or click them in the boot output, titlebar and status bar. The theme declares `pages: ["home"]`. Visiting the `/login` URL directly opens Picloom’s built-in login page.

### Install

As Owner, install `picloom.terminal-1.0.0.zip` under **Configuration → Themes**. Preview the home page, apply the theme, then upload an image using an available profile. [Using themes](https://llleixx.github.io/picloom/guide/themes.html)

### Use the shell

Commands work with or without a leading `/`. Typing `/` on an empty prompt lists all commands immediately; once you start typing any command, alias, or argument (with or without `/`), matching completions appear automatically. Move through completions with ↑ and ↓, complete with Tab, execute with Enter, or close with Esc. With the menu closed, ↑ and ↓ recall previous commands. Ctrl+C interrupts the input or picker. Ctrl+L clears the scrollback while keeping active transfers visible.

| Command                                                                                          | What it does                                                                                               |
| ------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------- |
| `/upload` (`u`), `/url [urls…]` (`fetch`, `curl`)                                                | Choose files, fetch HTTP(S) image URLs, or open a multiline URL editor. Ctrl+Enter submits the editor.     |
| `/profile [name or ID]`                                                                          | Select an upload profile, or open the picker to inspect size limits, accepted MIME types and availability. |
| `/tags [+                                                                                        | - name… \| ls \| clear]` (`tag`, `org`), `/collections […]` (`collection`, `col`)                          | Open the interactive picker when run without arguments, or batch `+ hills lakes` (quote names with spaces like `"misty hills"`), `- hills lakes`, `ls`, and `clear` directly from the CLI. |
| `/format [format]`, `/autocopy [on\|off]`                                                        | Choose a host-supported link format or toggle automatic copying.                                           |
| `/ls` (`jobs`, `queue`), `/cp [#n\|all]` (`copy`)                                                | List the current queue, copy job `#n`’s link, or copy every completed link.                                |
| `/cancel <#n\|all>` (`stop`, `kill`), `/resume <#n\|all>` (`retry`), `/dismiss <#n\|all>` (`rm`) | Cancel queued/uploading jobs, resume failed resumable jobs, or remove failed/cancelled jobs.               |
| `/theme [palette]` (`palette`), `/mode [auto\|light\|dark]`, `/lang [locale]`                    | Open a picker or apply a value directly. Highlight a palette to preview it live.                           |
| `/login [user]` (`ssh`, `su`), `/logout` (`exit`)                                                | Sign in at the prompt (passing `user` or `user@host` skips straight to password) or sign out in place.     |
| `/app` (`admin`), `/cd [/app\|~]`, `/refresh`                                                    | Open the dashboard, check/change directory, or refresh the session.                                        |
| `/clear` (`cls`), `/help` (`?`)                                                                  | Clear the transcript or print the clickable command reference.                                             |
| `neofetch` (`status`), `whoami`, `pwd`, `date`                                                   | Print dynamic site banner and diagnostics, identity, working directory or local time.                      |

At `login as:`, enter your username (or pass it directly via `login <user>` / `ssh <user>`), then enter your password at the masked prompt. Esc or Ctrl+C cancels either step. A failed sign-in prints the error and a clickable `[/login]` retry. By default, success returns you to the same terminal with your transcript, history and palette. An existing `return` URL takes precedence.

Drop or paste files anywhere on the home page. Pasting text into the prompt or URL editor edits the field. Press Enter on a prompt containing only HTTP(S) URLs to queue them. Outside a field, pasted URLs enter the queue immediately.

Each job shows its profile, size, status and progress. Use the inline **cancel** / **resume** / **dismiss** / **copy** buttons or the corresponding CLI commands (`/cancel`, `/resume`, `/dismiss`, `/cp`).

### Configuration

| Field        | Default | Behavior                                                                                                                          |
| ------------ | ------- | --------------------------------------------------------------------------------------------------------------------------------- |
| `palette`    | `mono`  | Initial colors. Choices are `phosphor`, `amber`, `cyber`, `nord` and `mono`, each with a light and dark variant.                  |
| `scanlines`  | `true`  | Enables scanlines, vignette and text glow in dark mode. Reduced-motion preferences disable the animated spinner and cursor blink. |
| `bootBanner` | `true`  | Prints the dynamic site banner, diagnostics and quick commands on startup. Run `neofetch` to print them again.                    |

### Build

With the repository dependencies installed, run the following in `themes/terminal`. The resulting package is `dist/picloom.terminal-1.0.0.zip`. Use `bun run preview` to try it with simulated uploads and login.

```sh
bun run typecheck
bun run build
```

## 简体中文

**终端**（`picloom.terminal`，版本 `1.0.0`）将 Picloom 首页变为全屏上传终端。可在提示符中键入命令，也可点击启动信息、标题栏或状态栏中的命令。主题仅声明 `pages: ["home"]`。直接访问 `/login` 地址会打开 Picloom 内置登录页。

### 安装

以 Owner 身份在 **配置 → 主题** 中安装 `picloom.terminal-1.0.0.zip`。预览首页，应用主题，再使用可用的上传方案上传一张图片。[使用主题](https://llleixx.github.io/picloom/zh/guide/themes.html)

### 使用终端

命令开头带 `/` 或不带 `/` 均可：空输入时敲 `/` 可直接展开全部命令列表；开始输入任意命令、别名或参数后（无论是否带 `/`），都会自动显示匹配的补全项与说明。补全菜单可用 ↑/↓ 移动、Tab 补全、Enter 执行、Esc 关闭；菜单关闭时按 ↑/↓ 可翻阅历史命令。Ctrl+C 中断当前输入或选择器，Ctrl+L 清空输出并保留进行中的任务。

| 命令                                                                                                | 操作                                                                                    |
| --------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| `/upload`（`u`）、`/url [链接…]`（`fetch`、`curl`）                                                 | 选择文件、抓取 HTTP(S) 图片链接，或打开多行链接编辑框（Ctrl+Enter 提交）。              |
| `/profile [名称或 ID]`                                                                              | 直接切换上传方案，或打开选择器查看大小上限、允许的 MIME 类型与可用状态。                |
| `/tags [+                                                                                           | - 名称… \| ls \| clear]`（`tag`、`org`）、`/collections […]`（`collection`、`col`）     | 不带参数时打开交互选择器；也可批量执行 `+ hills lakes`（含空格名称加引号如 `"misty hills"`，不存在时自动新建）、`- hills lakes`、`ls`、`clear`。 |
| `/format [格式]`、`/autocopy [on\|off]`                                                             | 选择宿主支持的链接格式，或切换自动复制。                                                |
| `/ls`（`jobs`、`queue`）、`/cp [#n\|all]`（`copy`）                                                 | 列出当前队列、复制指定编号任务的链接，或复制全部已完成链接。                            |
| `/cancel <#n\|all>`（`stop`、`kill`）、`/resume <#n\|all>`（`retry`）、`/dismiss <#n\|all>`（`rm`） | 取消排队／上传中的任务、继续可续传的失败任务，或移除失败／已取消任务。                  |
| `/theme [配色]`（`palette`）、`/mode [auto\|light\|dark]`、`/lang [locale]`                         | 打开选择器或直接应用参数；高亮配色即可实时预览。                                        |
| `/login [用户名]`（`ssh`、`su`）、`/logout`（`exit`）                                               | 在提示符中登录（传入用户名或 `user@host` 可直接进入密码输入），或在当前页原地退出登录。 |
| `/app`（`admin`）、`/cd [/app\|~]`、`/refresh`                                                      | 打开管理后台、查看／切换目录，或刷新会话。                                              |
| `/clear`（`cls`）、`/help`（`?`）                                                                   | 清空终端输出，或显示可点击的命令参考。                                                  |
| `neofetch`（`status`）、`whoami`、`pwd`、`date`                                                     | 打印动态站点横幅与诊断信息、当前用户、工作目录或本地时间。                              |

在 `login as:` 后输入用户名（或通过 `login <用户名>` / `ssh <用户名>` 直接指定），再按提示输入掩码密码。两个步骤均可按 Esc 或 Ctrl+C 取消。登录失败时显示原因并提供 `[/login]` 重试按钮；登录成功后默认回到原终端并保留输出、历史与配色（若地址带 `return` 参数则优先跳转）。

在首页任意位置拖放或粘贴文件即可上传。在命令行或链接编辑框中粘贴文本会插入原文；命令行中只有 HTTP(S) 链接时按 Enter 即可加入队列，在输入框以外粘贴链接则会立即加入队列。

每个任务都会显示上传方案、文件大小、状态与进度，既可点击行内 **cancel** / **resume** / **dismiss** / **copy** 按钮，也可执行对应命令（`/cancel`、`/resume`、`/dismiss`、`/cp`）。

### 配置

| 字段         | 默认值 | 行为                                                                                               |
| ------------ | ------ | -------------------------------------------------------------------------------------------------- |
| `palette`    | `mono` | 初始配色。可选 `phosphor`、`amber`、`cyber`、`nord` 或 `mono`，每种配色均支持明暗模式。            |
| `scanlines`  | `true` | 在深色模式启用扫描线、暗角和文字辉光。开启「减少动态效果」时，进度指示器和光标停止闪动。           |
| `bootBanner` | `true` | 启动时按站点名称动态显示像素大字（或终端大标题）、诊断信息和快捷命令。执行 `neofetch` 可再次显示。 |

### 构建

安装仓库依赖后，在 `themes/terminal` 中执行下列命令。主题包位于 `dist/picloom.terminal-1.0.0.zip`。执行 `bun run preview` 可在模拟上传与登录环境中试用构建产物。

```sh
bun run typecheck
bun run build
```

# 开发与扩展指南

[返回 Vidora 首页](../README.md) · [文档目录](./README.md) · [贡献指南](./CONTRIBUTING.md) · [开发规范](../AGENTS.md)

本文是当前版本的开发指南，收录插件开发、源码运行、Tauri 打包和更新发布说明。

## 🧩 插件与模型扩展

通过“设置 → 插件管理”安装和管理本地节点、工具、技能与 Agent 团队，同时可配置 MCP 与 FFmpeg。

首次开发 Tool、Skill 或 Agent 团队，从[插件开发指南](./pluginDevelopment.md)开始，包含最小示例、打包、安装与本地调试步骤。

| 扩展类型 | 用途 | 开发入口 |
| --- | --- | --- |
| 节点 | 为画布增加交互组件、输入输出端口与节点操作。 | [节点脚手架](../packages/scaffolds/nodeScaffold/readme.md) · [内置节点](../packages/plugins/nodes/) |
| 工具 | 为 Agent 增加工作区操作、搜索、媒体生成等能力，可附带交互 UI。 | [工具脚手架](../packages/scaffolds/toolScaffold/readme.md) · [内置工具](../packages/plugins/tools/) |
| 技能 | 用 `SKILL.md` 和附属资料描述创作流程、方法与操作约定。 | [内置技能](../packages/plugins/skills/) |
| Agent 团队 | 将多个成员、私有技能、知识和可选私有工具组织成可委派的团队包（`.agent.zip`）。 | [插件开发指南](./pluginDevelopment.md) · [团队脚手架](../packages/scaffolds/teamScaffold/readme.md) · [内置团队](../packages/plugins/teams/) |
| 提供方 | 在设置中手动配置或导入；子包提供模型、请求参数和媒体返回结果的类型契约。 | [提供方类型](../packages/core/providers/types.d.ts) |

节点与工具的配置表单统一使用 `@form-create/element-ui` 的规则；有必填项未填写时，配置按钮会显示红点。工具只接收自身配置，宿主不向工具直接传递完整应用设置。

媒体接口包含图片、视频和音频的扩展类型，实际能力由各提供方实现。技能既可以全局安装，也可以放在当前工作区的 `skill/` 目录，同名时优先使用工作区版本。

需要从外部 Coding 工具操作 vidora 时，在“设置 → MCP”开启服务并复制客户端配置，支持 HTTP 与 stdio 连接。画布和节点等界面操作需要保持 vidora 窗口或网页打开，详见 [MCP 接入说明](../packages/core/mcp/README.md)。

<details>
<summary><strong>通过网页唤起桌面安装插件</strong></summary>

安装桌面客户端后，网页可通过 `vidora://install` 请求安装插件。应用会先展示类型、文件名和下载地址，用户确认后再下载与安装。

```ts
const link = new URL("vidora://install");
link.searchParams.set("type", "tool");
link.searchParams.set("url", "https://example.com/plugins/exampleTool.tool.js");
window.location.href = link.href;
```

| `type` | 文件格式 | 安装位置 |
| --- | --- | --- |
| `tool` | `.tool.js` | `vidoraData/tools/` |
| `skill` | `SKILL.md`、`.zip`、`.tar`、`.tar.gz`、`.tgz` | `vidoraData/skills/<name>/` |
| `provider` | 媒体提供方 `.ts` | `vidoraData/providers/` |

下载地址须为 HTTP/HTTPS，文件名来自 URL 路径。同名工具、技能和团队同版本重装会覆盖；降级需在开发者选项中使用强制安装。团队存在本地修改或缺少安装记录时仍需强制安装；提供方不覆盖同名项。

普通插件与技能包最多 20 MB，技能解压后也受此限制；提供方最多 2 MB。技能包支持 ZIP 和 TAR，须包含带有 `name`、`description` frontmatter 的 `SKILL.md`，附属资源放在其所在目录内。TAR 包使用普通 USTAR 格式，不包含链接及 PAX/GNU 扩展条目。

Windows 安装器负责注册协议；macOS 需要将应用放入 `/Applications` 或 `~/Applications`。普通浏览器开发模式不注册桌面协议。

</details>

---

## 🛠️ 开发与构建

前端、业务服务和桌面端在同一个 Bun Workspaces 仓库中维护。

| 层级 | 技术 |
| --- | --- |
| 运行时与包管理 | Bun 1.4.5、Bun Workspaces（以根 `package.json` 为准） |
| 前端 | Vue 3、Vite、TypeScript、Pinia、Element Plus、Vue Flow |
| 服务端 | Bun、Hono 4、Zod |
| Agent | Pi Agent SDK、工具插件、Markdown 技能与记忆 |
| 桌面 | Tauri 2、Rust；Bun sidecar 运行 Hono |
| 3D 与媒体 | Three.js、FFmpeg、可扩展的媒体提供方 |

### 本地开发

先安装 Git 和项目指定版本的 [Bun](https://bun.sh/)，然后执行：

```sh
cd /path/to/vidora
bun install

# 首次开发或修改插件后，构建工具、节点和文件扩展；工具同步到 vidoraData/
bun run dev:plugins

# 同时启动 Web 与业务 Server
bun run dev
```

打开 `http://localhost:5173`。独立 Server 默认监听 `3000`，Web 开发服务会代理 API 请求。`dev` 不会自动构建或同步插件，因此首次启动需要上面的 `dev:plugins` 步骤。

开发桌面端时，用 `bun run dev:desktop` 替代 `bun run dev`。Tauri 会启动 Vite，并以 `bun --watch` 拉起本机 sidecar；不需要另开独立 Server。它也不会自动同步插件，首次运行或修改插件后仍应显式执行 `bun run dev:plugins`。

macOS 桌面语音输入的用途声明在 [Info.plist](../apps/desktop/src-tauri/Info.plist)，录音签名授权在 [macosEntitlements.plist](../apps/desktop/src-tauri/macosEntitlements.plist)。修改后需重新打包桌面应用；麦克风和语音识别仍须由用户授权。

### 常用命令

以下命令在仓库根目录执行：

| 命令 | 用途 |
| --- | --- |
| `bun run dev:web` | 单独启动 Web 开发服务。 |
| `bun run dev:server` | 单独启动业务 Server。 |
| `bun run dev:plugins` | 构建节点和文件扩展的 MF2 资源，构建并同步 Agent 工具到开发数据目录。 |
| `bun run dev:desktop` | 启动 Tauri、Vite 和开发 sidecar，不构建插件。 |
| `bun run build` | 完整构建工具、节点、文件扩展、Web、Server、MCP、技能和团队，供独立运行及桌面打包复用。 |
| `bun run build:server` | 与 `build` 相同，构建全部产物。 |
| `bun run build:nodes` | 构建节点到 `build/mfPlugins/nodes/` 与 `build/pluginMetadata/nodes/`，不写入 `vidoraData/`。 |
| `bun run build:tools` | 构建工具到 `build/tools/`，不写入 `vidoraData/tools/`。 |
| `bun run build:teams` | 构建团队到 `build/agents/` 并生成 `.agent.zip`。 |
| `bun run start:server` | 运行 `build/server/` 中已构建的服务。 |
| `bun run build:desktop` / `bun run package:desktop` | 执行 Tauri 构建并生成当前平台的安装包和随包资源。 |
| `bun run typecheck` | 单独执行各工作区的类型检查。 |
| `bun run --cwd packages/core/i18n extract` | 手动抽取中文源文案和来源索引，不生成其他语言的译文。 |

构建与类型检查分别执行。新增业务接口时直接修改 `apps/server/src/routes/` 下对应的业务域文件。

桌面启动和 sidecar 日志位于数据目录的 `logs/desktop.log`。桌面模式优先使用 `VIDORA_DATA_DIR` 指定的目录；开发默认使用仓库根目录的 `vidoraData/`，正式版使用系统应用数据目录下的 `vidoraData/`：

- macOS：`~/Library/Application Support/local.vidora.desktop/vidoraData/`
- Windows：`%APPDATA%\local.vidora.desktop\vidoraData\`
- Linux：`~/.local/share/local.vidora.desktop/vidoraData/`

`vidoraData` 是目录，不是单个文件；首次启动时创建。macOS 的 `~/Library` 在 Finder 中默认隐藏，可用 `Command+Shift+G` 粘贴上面的路径。

桌面窗口未出现或提示服务未就绪时，先查看该日志中 sidecar 的启动、握手和退出记录。

插件开发工具位于 `packages/plugins/tools/pluginDeveloper`，作为工作区子包随默认工具构建和内置，产物为 `build/tools/pluginDeveloper.tool.js`，开发构建同步到 `vidoraData/tools/`。SDK 下载、缓存和插件构建由工具负责，主程序只提供本机权限校验及安装、刷新桥接。工具私有资源在卸载时一并清理。

### 供应商预设与部署边界

创作页面直接读取本地设置与工作区，不依赖产品账号。模型凭据由用户在文本或媒体供应商配置中填写。供应商由用户手动配置或导入，不连接在线预设目录，也不会从目录升级。插件开发 SDK 冷启动下载通过 `VIDORA_PLUGIN_SDK_URL` 指定 HTTPS 发布目录。

独立 Server 默认监听 `127.0.0.1:3000`。无登录服务不得直接暴露到公网；需远程使用时通过 SSH 隧道或认证反代，并保持请求的 Host 与浏览器来源一致。

### 多语言维护

语言字典与翻译运行时集中在 [`packages/core/i18n`](../packages/core/i18n/readme.md)。Web 的明确展示位置由 Vite 插件在编译时转换，业务源码可继续使用中文；动态文案使用 `t` / `msg` 标签模板。服务端使用请求语言上下文，避免并发请求之间串语言。

修改中文文案后，手动执行上面的 `extract` 命令，再补齐 `packages/core/i18n/src/locales/` 中各语言的同名键，保留占位符。开发启动和构建不会自动抽取，也不会自动生成译文。翻译仅用于显示，不改变用户数据、模型正文或业务判断值；供应商、tools、nodes、节点脚手架子包及安装器不在翻译范围内。具体用法、语言回退规则和验证记录见[多语言维护说明](../packages/core/i18n/readme.md)。

<details>
<summary><strong>在本机运行构建后的 Web 与 Server</strong></summary>

首次从源码运行，完成依赖安装后执行：

```sh
bun run build:server
bun run start:server
```

然后打开 `http://localhost:3000`。这套命令使用仓库根目录的默认 `vidoraData/`；服务首次启动会登记内置节点/扩展元数据，并同步工具、技能和团队到数据目录，保留已有插件文件。迁移到其他目录或机器时，需一并处理运行依赖、配置和工作区，不能只复制 `build/` 就视作完整安装。

独立 Server 采用单进程运行。桌面端由 Tauri 启动同一服务的 Bun sidecar，默认监听系统分配的回环端口。目录选择、原生保存与桌面更新等能力仅由桌面宿主提供。

</details>

<details>
<summary><strong>桌面构建：Windows、macOS 与 Linux</strong></summary>

使用与目标系统和架构一致的 Bun 和 Rust 工具链（Rust 1.94 或更新版本）。Tauri 的构建钩子会先执行独立服务构建，再将当前 Bun 可执行文件作为 `vidora-server` sidecar 随包分发，安装时无需另外下载 Bun。

| 平台 | 构建环境 | 安装包 |
| --- | --- | --- |
| Windows x64 / ARM64 | Rust MSVC 工具链、Visual Studio C++ 构建工具和 NSIS；安装包使用 WebView2 下载引导。 | NSIS `.exe` |
| macOS x64 / ARM64 | Xcode Command Line Tools；应用最低支持 macOS 14。 | `.dmg` 和 `.app` |
| Linux x64 / ARM64 | WebKitGTK 4.1、AppIndicator、librsvg 等开发依赖；包清单见[发布工作流](../.github/workflows/desktop-release.yml)。 | `.deb` 和 `.AppImage` |

在仓库根目录执行 `bun run package:desktop`（与 `bun run build:desktop` 等价）。按发布配置生成更新产物时，构建环境须提供与 Tauri 配置公钥配对的 `TAURI_SIGNING_PRIVATE_KEY`。安装包位于 `apps/desktop/src-tauri/target/` 下的 `release/bundle/`；传入目标三元组构建时，路径包含对应的目标子目录。

Linux 发布使用 Ubuntu 22.04 原生 runner；ARM64 AppImage 在 CI 中使用固定版本的 `patchelf`，避免打包时损坏 Bun sidecar。

</details>

<details>
<summary><strong>发布与桌面更新</strong></summary>

[Desktop release](../.github/workflows/desktop-release.yml) 在 Windows、macOS、Linux 的六个原生目标上构建。应用版本来自根 `package.json`；版本提交准备好后，推送对应的 `vX.Y.Z` 标签触发发布。也可手动运行工作流，指定与所选提交版本一致的 `tag`；启用 `buildOnly` 只构建并校验发布资产，不创建 GitHub Release。

发布任务收齐六个目标的产物后生成 `latest.json` 和 `SHA256SUMS`，核对标签与构建提交，不覆盖已有 Release。按系统和处理器选择安装包，具体文件名见[发布下载说明模板](../apps/desktop/scripts/releaseNotes.md)。`.sig` 和 macOS 的 `.app.tar.gz` 用于应用更新，不是手动安装包。

更新签名由 CI 注入 `TAURI_SIGNING_PRIVATE_KEY`，与 Windows 代码签名或 Apple Developer ID 签名、公证是不同机制。当前 Windows 安装包不做 Windows 代码签名；macOS 使用 ad-hoc 签名，未经过 Apple 公证。

桌面客户端从 GitHub Release 的 `latest.json` 检查更新，Tauri updater 使用应用内置公钥验证更新包。Linux 发布清单为 DEB 和 AppImage 提供各自的更新资产。用户可在「设置 → 关于」查看更新；浏览器模式不支持桌面更新。

CI 的构建和产物校验不等同于实际安装、GUI 启动或跨版本更新验证。

</details>

### 项目结构

```text
apps/
  web/                 Vue 页面、设置、工作区与画布
  server/              Hono API 与 Agent 运行时，桌面 sidecar 复用此服务
  desktop/             Tauri 宿主、sidecar 构建和发布脚本
packages/
  core/                基础运行时库：file、i18n、ffmpeg、asr、mcp、pluginServer、providers
  shared/              跨端共享资源与组件：assets、modelIcons、nodeShared、providerWeb
  scaffolds/           插件 SDK 与脚手架：extScaffold、nodeScaffold、teamScaffold、toolScaffold
  plugins/             内置插件与内容：nodes、tools、ext、skills、teams
docs/                  项目介绍译版、开发文档与图片
build/                 构建产物
vidoraData/            开发和独立 Server 默认数据目录，不提交到仓库
```

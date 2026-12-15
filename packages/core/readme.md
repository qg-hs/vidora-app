# packages/core

基础运行时库。这里放置与具体业务场景无关、被 Web、Server、Desktop 和插件共同复用的核心能力。

这些包通常不直接提供页面；跨插件复用的 UI 与业务组件放在 [`packages/shared/`](../shared/readme.md)，插件构建 SDK 放在 [`packages/scaffolds/`](../scaffolds/readme.md)，内置插件与内容放在 [`packages/plugins/`](../plugins/readme.md)。

| 目录 | 包名 | 功能 |
| --- | --- | --- |
| `asr/` | `@vidora/asr` | 浏览器语音识别：Web Speech API 检测、麦克风实时识别、音频文件转写；不依赖 Vue。 |
| `ffmpeg/` | `@vidora/ffmpeg` | FFmpeg / ffprobe 平台构建清单、下载校验安装、系统版本检测，以及服务端、浏览器和 Worker 执行封装。 |
| `file/` | `@vidora/file` | Node/Bun 统一文件能力：原子写入、排他重命名、按路径协调队列，以及 `@vidora/file/bun` 文件原语。 |
| `i18n/` | `@vidora/i18n` | 多语言运行时、消息格式化、Vue 响应式语言切换、Element Plus 语言包、Vite 编译插件和文案抽取；当前应用保留简体中文、繁体中文和 English。 |
| `mcp/` | `@vidora/mcp` | MCP 服务端、客户端和 stdio 入口，处理工具、资源、鉴权和调用取消。 |
| `pluginServer/` | `@vidora/plugin-server` | 插件 HTTP/WebSocket 服务基础能力、宿主桥接、协议限制与 Vue 注入。 |
| `providers/` | `@vidora/providers` | 媒体与文本供应商类型契约：模型能力、请求输入、媒体资产、任务数据、工具、价格和余额等。 |

公共约定：

- 通用基础能力放 `packages/core/`；不要在这里放某个插件专属的业务逻辑。
- 跨插件共享组件放 `packages/shared/`；插件构建配置与 SDK 放 `packages/scaffolds/`。
- 详细说明见 [核心基础包文档](../../docs/05-核心基础包-packages.md)。

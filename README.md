<p align="center">
  <img src="./packages/shared/assets/logo.svg" width="104" height="104" alt="Vidora（维景）标志" />
</p>

<h1 align="center">Vidora（维景）</h1>

<p align="center"><strong>本地优先的 AI 影视创作工作区</strong></p>
<p align="center">从小说、剧本与分镜，到媒体生成和三维预演，都在同一个项目里完成。</p>

<p align="center">
  <a href="#开发">快速开始</a> ·
  <a href="./docs/README.md">文档目录</a> ·
  <a href="./docs/pluginDevelopment.md">插件开发</a>
</p>

## 创作工作流

- **剧本与分镜**：把小说、剧本、分镜和 Agent 对话组织到同一个工作区。
- **媒体与素材**：创作图片、视频和音频，并在项目素材库中管理。
- **三维白模预演**：在三维场景中布景、安排走位、预演运镜。

## 开发

在仓库根目录安装依赖并准备内置插件：

```bash
bun install
bun run dev:plugins  # 首次运行或修改插件后执行
```

按需选择一种启动方式：

| 模式 | 命令 | 说明 |
| --- | --- | --- |
| 浏览器 | `bun run dev` | 在本机启动 Web 与 Hono 服务。 |
| 桌面 | `bun run dev:desktop` | 启动 Tauri，由桌面宿主拉起 Bun sidecar。 |

平台依赖、打包和发布步骤见[开发与扩展指南](./docs/development.md)。

## 技术栈

| 层 | 技术 |
| --- | --- |
| 运行时 / 包管理 | Bun、Bun Workspaces |
| 前端 | Vue 3.5、Vite 8、TypeScript、Pinia、Vue Router、Element Plus、Vue Flow、TipTap、Three.js |
| 服务端 | Bun、Hono、Zod 4、FFmpeg |
| Agent | `@earendil-works/pi-coding-agent` |
| 桌面 | Tauri 2、Rust、Bun sidecar |
| 插件 | 节点、工具、技能、文件扩展 |
| 数据 | 工作区文件、JSON/JSONL、`vidoraData/settings.json` |

## 文档

- [文档目录](./docs/README.md)
- [开发与扩展指南](./docs/development.md)
- [贡献指南](./docs/CONTRIBUTING.md) · [社区行为准则](./docs/CODE_OF_CONDUCT.md)

## 命名约定

| 项 | 值 |
| --- | --- |
| 中文名 | 维景 |
| 产品名 | Vidora |
| 工程/仓库名 | vidora-app |
| npm scope | `@vidora/*` |
| 数据目录 | `vidoraData` |
| 自定义协议 | `vidora://` |
| 环境变量前缀 | `VIDORA_` |
| 桌面应用标识 | `local.vidora.desktop` |

## 许可证

MIT，见 [LICENSE](./LICENSE)。

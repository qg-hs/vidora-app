# packages/scaffolds

插件 SDK 与构建脚手架。为节点、工具、文件扩展和团队插件提供统一的构建配置、运行时接口和协议封装。

脚手架本身不是业务插件；具体插件实现放在 [`packages/plugins/`](../plugins/readme.md)。

| 目录 | 包名 | 功能 | 对应插件目录 |
| --- | --- | --- | --- |
| `extScaffold/` | `@vidora/ext-scaffold` | 文档扩展 SDK 与 Vite/MF2 构建器（`createExtConfig`、`ExtContext`），以及创建脚本 `create.ts`（`bun run create:ext`）。 | `packages/plugins/ext/*` |
| `nodeScaffold/` | `@vidora/nodes-scaffold` | 节点 SDK、Vite/MF2 构建器（`createNodeConfig`、`createFederationConfig`），以及节点运行时、模型选择、节点事件和文档接口。 | `packages/plugins/nodes/*` |
| `toolScaffold/` | `@vidora/tools-scaffold` | Agent 工具 SDK 与 Bun 构建器（`createToolConfig`），把服务端逻辑和可选 Vue 组件打包为单个 `.tool.js`，并提供浏览器加载器。 | `packages/plugins/tools/*` |
| `teamScaffold/` | `@vidora/teams-scaffold` | 团队清单校验、目录打包、标准 A2A 接入与团队运行时接口。 | `packages/plugins/teams/*` |

构建入口：

- 节点：`bun run build:nodes`，输出 `build/mfPlugins/nodes/` 与 `build/pluginMetadata/nodes/`。
- 工具：`bun run build:tools`，输出 `build/tools/<name>.tool.js`。
- 扩展：`bun run build:ext`，输出 `build/mfPlugins/ext/` 与 `build/pluginMetadata/ext/`。
- 团队：`bun run build:teams`，输出 `build/agents/`。
- 开发监听：`bun run dev:plugins`；创建新扩展：`bun run create:ext <name>`。

相关说明见 [脚手架与共享包文档](../../docs/06-脚手架与共享包.md)。

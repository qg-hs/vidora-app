<p align="center">
  <img src="../packages/shared/assets/logo.svg" width="72" height="72" alt="Vidora（维景）标志" />
</p>

<h1 align="center">Vidora（维景）开发文档</h1>

<p align="center"><a href="../README.md">项目首页</a> · 本地开发、插件扩展与功能指南</p>

## 当前指南

| 指南 | 内容 |
| --- | --- |
| [开发与扩展指南](./development.md) | 本地运行、Tauri 打包与发布更新。 |
| [插件开发指南](./pluginDevelopment.md) | 开发和安装工具、技能与 Agent 团队；也是桌面应用内的插件指南。 |
| [视频片段重拍](./videoRetake.md) | 功能使用和供应商接入。 |

## 社区协作

- [贡献指南](./CONTRIBUTING.md)：问题反馈、改动验证和 Pull Request。
- [社区行为准则](./CODE_OF_CONDUCT.md)：交流规范和违规反馈。

## 编号参考文档

编号文档可能落后于当前实现；构建、发布和实际行为以现行指南与源码为准。

### 总览

- [01 项目总览与架构](./01-项目总览与架构.md)
  - 产品定位、核心概念、技术栈、Monorepo 结构、启动链路、请求链路、数据流、命名与代码规范。

### 应用层

- [02 后端服务 apps/server](./02-后端服务-apps-server.md)
  - Hono 入口、业务路由、MCP/A2A 传输、Agent 运行时、媒体任务、插件管理、工作区与文件安全、设置与网络、工具函数。
- [03 前端应用 apps/web](./03-前端应用-apps-web.md)
  - 启动引导、路由、Pinia Store、`lib/` 工具、Agent 对话组件、设置面板、首页、工作区、画布面板、文档面板、各文件的方法说明。

### 核心包

- [05 核心基础包](./05-核心基础包-packages.md)
  - `@vidora/file`、`@vidora/i18n`、`@vidora/ffmpeg`、`@vidora/asr`、`@vidora/mcp`、`@vidora/plugin-server`、`@vidora/model-icons`、`@vidora/providers`、`@vidora/provider-web`、`@vidora/assets`，以及内置文件扩展 `packages/plugins/ext/*`。
- [06 脚手架与共享包](./06-脚手架与共享包.md)
  - `@vidora/nodes-scaffold`、`@vidora/node-shared`、`@vidora/tools-scaffold`、`@vidora/ext-scaffold`、`@vidora/teams-scaffold` 的构建入口、运行时 API 与逐文件方法。
- [packages/core/readme.md](../packages/core/readme.md) — 核心基础包目录与各包职责。
- [packages/shared/readme.md](../packages/shared/readme.md) — 跨端共享组件、图标与资源目录。
- [packages/scaffolds/readme.md](../packages/scaffolds/readme.md) — 节点、工具、扩展和团队脚手架目录。

### 插件与内容

- [packages/plugins/readme.md](../packages/plugins/readme.md) — 内置节点、工具、扩展、技能与团队目录。
- [07 节点插件 packages/plugins/nodes](./07-节点插件-packages-nodes.md)
  - 文本、图片、视频、音频、图片生成、视频生成、音频生成、帧分析、3D 导演台节点的逐文件说明。
- [08 白模预演 TrumanMap](./08-白模预演TrumanMap.md)
  - 场景文档、视口、相机与分镜、地形与画笔、演绎时间轴、光照天气、导出、内置 Agent、工具桥接，以及 125 个核心文件说明。
- [09a 建筑与工程素材目录](./09a-TrumanMap建筑素材.md)
- [09b 自然生态素材目录](./09b-TrumanMap自然素材.md)
- [09c 器物与生活素材目录](./09c-TrumanMap器物素材.md)
- [09d 交通与载具素材目录](./09d-TrumanMap交通素材.md)
  - 四个目录逐文件列出 TrumanMap 的 1070 个素材文件、约 8600 条中文素材条目。
- [10 工具插件 packages/plugins/tools](./10-工具插件-packages-tools.md)
  - 内置工具包实现参考：askUser、assetOperator、browser、canvas、ffmpeg、pluginDeveloper、sandbox、skillOperator、trumanMap、webFetch、webSearch、workspace 的逐文件方法；插件制作请看《[插件开发指南](./pluginDevelopment.md)》。
- [11 技能与团队](./11-技能与团队.md)
  - `packages/plugins/skills` 下的 21 套技能、`packages/plugins/teams/storyboardTeam` 团队包、团队脚手架与 A2A 协议。

### 规范与运维

- [12 数据格式与接口约定](./12-数据格式与接口约定.md)
  - 工作区目录、画布 JSON、Agent 事件与 NDJSON、设置文件、插件元数据、媒体任务、`scene.json`、MCP/A2A 协议。

## 阅读约定

- **“方法”** 指文件对外导出或组件内定义的函数、组合式函数、Store action、路由处理器、构建钩子；文档按文件列出其签名与职责。
- **“组件方法”** 指 `<script setup>` 内声明的函数；模板事件绑定与生命周期钩子只在与行为强相关时单独说明。
- 文档中的 `@/` 表示 `apps/web/src/` 或 `apps/server/src/`（按所在应用决定），与服务端 `tsconfig` 的路径别名一致。
- **ACT 注释** 是源码中的决策说明，表示“此处有非显然约束”；文档会保留其关键语义，避免后续修改踩坑。
- 实际行为和函数签名以当前源码为准；不要从过期章节复制构建或发布命令。

## 维护这份文档

1. 修改公共约定（工作区布局、事件类型、插件元数据、路由）时，同步修改《12 数据格式与接口约定》。
2. 新增 TrumanMap 素材文件后，按 09a–09d 的表格格式从源码提取中文条目并追加，保持目录与实际文件一致。
3. 文档中的命令、端口、目录名以源码或 `package.json` 为准。

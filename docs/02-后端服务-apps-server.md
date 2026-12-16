# 02 后端服务 apps/server

> 路径：`apps/server/`
> 技术：Bun + Hono 4 + Zod 4 + `@earendil-works/pi-coding-agent`
> 入口：`src/index.ts`（独立服务）/ `src/app.ts`（被桌面端复用）

## 1. 职责与启动生命周期

服务端负责：

- 托管构建后的 Web 静态资源；
- 提供 146 个 `/api/*` 业务接口；
- 加载并运行 vidora Agent、子 Agent、团队和 A2A；
- 管理工作区文件、画布结果、素材库与文档解析；
- 管理插件（节点/工具/文件扩展/技能/团队）的安装、启用、配置与导出；
- 管理媒体提供方、媒体任务、价格、余额与视频重拍；
- 提供 MCP 服务端、MCP 客户端工具与插件服务桥；
- 处理设置、系统代理、网络传输与个性化记忆。

启动顺序（`src/index.ts`）：

1. 读取 `VIDORA_SERVER_PORT`（默认 `3000`）与 `VIDORA_SERVER_HOST`（仅允许 `127.0.0.1` / `0.0.0.0`）。
2. 根据源码/构建产物定位仓库根目录、`build/web`、`build/tools`、`build/pluginMetadata`、`build/mcp`、`build/skills`、`build/agents`、`vidoraData/`。
3. `initializeServer()`：
   - 确定 `VIDORA_DATA_DIR`，初始化 `conf`；
   - 初始化网络（系统代理）；
   - 设置语言回退，同步内置工具/技能/团队并登记内置节点与扩展元数据；
   - 由 Hono 提供全部 `/api` 业务接口、MCP/A2A 传输和静态资源。
4. Hono 监听成功后初始化 MCP 运行时（固定回环地址 + 独立端口）。
5. MCP stdio 入口在源码模式使用 `packages/core/mcp/src/stdio.ts`，构建后使用 `build/mcp/stdio.js`。

## 2. 入口与基础文件

| 文件 | 行数 | 主要导出/方法 | 说明 |
| --- | ---: | --- | --- |
| `src/index.ts` | 39 | 顶层启动逻辑 | 独立服务入口：解析端口/主机、确定目录、`initializeServer`、监听、初始化 MCP。校验端口 0–65535、主机仅回环或 `0.0.0.0`。 |
| `src/app.ts` | 90 | `initializeServer(options)` | 初始化数据目录、插件/技能、网络、语言回退和内置插件注册表。 |
| `src/http/app.ts` | 90 | `app` | Hono 公共入口：CORS、桌面 token、`/api` 路由汇总、统一错误处理，未知 API 返回 404。 |
| `src/routes/*.ts` | — | 各业务域 Hono 子应用 | settings、workspaces、nodes、tools、ext、plugins、providers、ai、assets、skills、agents、ffmpeg、singleAgent、media、mcp、agent、browser 等业务路由。 |
| `src/utils.ts` | 79 | 默认导出聚合对象 | 把 `utils/*`、`agent/*` 等模块聚合成 `u`，路由通过 `import u from "@/utils"` 使用，避免到处深引用。 |

### 2.1 `initializeServer` 的参数

```ts
type Options = {
  webRoot: string;              // Web 构建产物
  dataDirectory?: string;       // 数据目录；会写入 VIDORA_DATA_DIR
  toolsRoot?: string;           // 内置工具目录
  pluginMetadataRoot: string;   // 内置节点/扩展元数据
  skillsRoot?: string;          // 内置技能目录
  agentsRoot?: string;          // 内置团队目录
  pluginRevision?: string;      // 插件构建修订，用于同步
};
```

### 2.2 中间件顺序（安全相关）

1. 语言回退、内置插件/技能/团队同步（在监听前完成）。
2. Hono logger 记录请求。
3. `/api/*` CORS：只允许 Tauri 与本地开发来源。
4. Host 校验：只接受 `localhost` / `127.0.0.1` / `[::1]`；桌面模式额外校验 `VIDORA_DESKTOP_TOKEN`。
5. 业务路由、MCP、A2A、静态资源。
6. 错误处理：统一 `{ code, data, message }`。

敏感管理接口通过 `assertAppRequest` 校验来源，并要求桌面 token 或 `x-vidora-workspace: 1`；上传接口分别限制请求体大小。

### 2.3 `lib/` 文件

| 文件 | 主要方法 | 说明 |
| --- | --- | --- |
| `lib/documentFormats.ts` | `documentFormats`、`documentAccept`、`getDocumentExtension`、`getDocumentMimeType`、`textFormats`、`getTextMimeType`、`getReadableFileMimeType`、`getReadableFileExtension`、`readableFileAccept`、`decodeTextFile` | 前后端共用的文档类型表与文本解码：根据扩展名/MIME 判断文档类型，`decodeTextFile` 处理 UTF-8/BOM/UTF-16LE/BE。 |
| `lib/i18n.ts` | `setLocaleFallback`、`getLocale`、`runWithLocale`、`resolveRequestLocale`、`languageRequest`、`translateMessage`、`translateError`、`t`、`validationOptions` | 请求级语言上下文；Zod 校验错误本地化；`translateError` 优先读取错误对象上的 `i18nMessage`。 |
| `lib/middleware.ts` | `validateFields(shape, source)` | 用 Zod 校验 body/query/params；失败返回 400 与逐字段中文错误。 |
| `lib/modelReasoning.ts` | `thinkingLevels`、`defaultThinkingLevels` | 推理等级枚举（如 off/low/medium/high），供设置、模型配置和节点使用。 |
| `lib/nodeMenu.ts` | `normalizeNodeMenu`、`resolveNodeMenu`、`filterNodeMenu`、`serializeNodeMenu` | 节点菜单的规范化、合并默认项、按已安装节点过滤、序列化存储。 |
| `lib/platform.ts` | `setRuntimeHost`、`getRuntimePlatform` | 运行时宿主标识（desktop/server/local）与能力判断（开发模式、是否需要本机 Host、桌面）。 |
| `lib/pluginDevelopment.ts` | `pluginDevelopmentSchema` | 插件开发请求的 Zod 契约（源码、类型、入口、构建选项）。 |
| `lib/responseFormat.ts` | `success`、`error`、`errorFromCause` | 统一响应；`errorFromCause` 把带 `status` 的错误转换为 `{ code, message }`，默认 400。 |

### 2.4 `types/`

| 文件 | 导出 | 说明 |
| --- | --- | --- |
| `types/desktop.ts` | `desktopReleaseRepository`、`desktopReleasePage`、`DesktopRuntime`、`updateSnapshot` 等类型 | 桌面桥契约与更新快照类型；Web/Server/Desktop 共享。 |
| `types/desktopMenu.ts` | `desktopMenuShortcuts`、`recentProjectIndex`、`buildDesktopMenu` | 桌面原生菜单结构、最近项目索引与菜单构建（含语言与启用状态）。 |

## 3. Agent 运行时

### 3.1 模块关系

```mermaid
graph TD
  Route[POST /api/agent] --> Runtime[agent/runtime/index.ts run]
  Runtime --> Model[runtime/model.ts]
  Runtime --> Prompt[runtime/prompt.ts]
  Runtime --> Sessions[runtime/sessions.ts]
  Runtime --> Requests[runtime/requests.ts]
  Runtime --> Delivery[runtime/delivery.ts]
  Runtime --> Resources[runtime/resources.ts]
  Runtime --> Tools[agent/tools/index.ts]
  Runtime --> Skills[agent/skills/index.ts]
  Runtime --> Mentions[runtime/mentions.ts]
  Runtime --> Images[runtime/imageAttachments.ts]
  Runtime --> Team[agent/teams/index.ts]
  Runtime --> Sub[agent/runtime/subAgent.ts]
  Runtime --> Delegate[agent/runtime/delegation.ts]
  Tools --> CanvasBridge[agent/bridge/canvas.ts]
  Tools --> QuestionBridge[agent/bridge/question.ts]
  Tools --> Media[utils/media]
  Tools --> Workspace[utils/workspace]
  Tools --> MCP[utils/mcp]
```

### 3.2 文件说明

| 文件 | 行数 | 主要导出/方法 | 说明 |
| --- | ---: | --- | --- |
| `agent/index.ts` | 3 | 再导出 | 聚合 Agent 入口。 |
| `agent/runtime/index.ts` | 540 | `run(options, send, peerMessage?, onFinish?)` | 主 Agent 执行器：校验附件/提及、恢复/创建会话、处理排队与引导、构建模型/工具/技能/记忆、运行 SDK、发送事件、收尾落盘。 |
| `agent/runtime/types.ts` | 73 | `AgentEvent`、`AgentMessage`、`AgentRun`、`AgentMention` 等 | 前后端共享的事件与消息类型。 |
| `agent/runtime/model.ts` | 53 | `getAgentModelConfiguration`、`createAgentModel` | 从设置读取供应商/模型，校验 API Key 与协议，创建 Pi 模型实例；思考等级映射到 SDK。 |
| `agent/runtime/prompt.ts` | 95 | `defaultSystemPrompt`、`maxSystemPromptLength`、`buildSystemPrompt` | 组合系统提示词：用户自定义、工具说明、技能列表、平台信息、当前时间；限制长度。 |
| `agent/runtime/sessions.ts` | 683 | `registerAgentRun`、`stopAgentRuns`、`getActiveAgentSession`、`getAgentQueue`、`takeAgentQueuedMessage`、`steerAgentQueuedMessage`、`hasPendingAgentQuestion`、`trackAgentEvent`、`registerAgentSession`、`getSubAgentInfo`、`getParentSessionFile`、`updateSubAgent`、`reportToParent`、`deleteAgentMessage`、`branchAgentConversation`、`createAgentConversation`、`renameAgentSession`、`listAgentSessions`、`getAgentSession`、`getToolResultText`、`getAgentStats`、`getAgentContext` | 会话与运行态中心：活跃 run 注册/停止、排队（steer/followUp）、提问阻塞检测、事件追踪、子 Agent 关系、消息删除/分支、历史列表、统计与上下文。 |
| `agent/runtime/requests.ts` | 367 | `configureAgentRequests(session, limits?, runSignal?, onRetry?)` | 包装模型请求：图片总量/张数限制、超限卸载为文件引用、请求体大小、重试退避、取消信号、插话唤醒。 |
| `agent/runtime/delivery.ts` | 93 | `configureAgentDelivery(session, initial?, initialTaskId?)` | 处理用户消息投递：原文、附件、语义与任务 ID 元数据；区分 steer/followUp 排队顺序。 |
| `agent/runtime/resources.ts` | 49 | `createAgentResources(cwd, tools, settings?)` | 创建 Pi SDK 的 SettingsManager/资源集合。 |
| `agent/runtime/mentions.ts` | 122 | `agentMentionsSchema`、`validateMentionTokens`、`mentionPrompt`、`snapshotMentions` | 校验 `@` 引用 token、把引用展开成模型可读文本、把引用文件快照到会话附件。 |
| `agent/runtime/imageAttachments.ts` | 118 | `getOffloadedImageText`、`getAgentImageReference`、`readAgentImage`、`saveAgentImage` | 图片附件哈希、落盘、引用格式、读取与去重；超限图片转文本引用。 |
| `agent/runtime/subAgent.ts` | 117 | `emptyUsage`、`addUsage`、`runSubAgent` | 子 Agent 执行：独立会话、用量汇总、提问通道、轮次重试。 |
| `agent/runtime/delegation.ts` | 73 | `runDelegatedAgent` | 把任务委派给另一个 Agent（团队/远程），转发事件。 |
| `agent/runtime/agentTeam.ts` | 129 | `getAgentTeam(cwd, file)` | 读取团队会话文件、成员与当前会话信息。 |
| `agent/runtime/mentions.ts` 等 | — | — | 见上。 |
| `agent/skills/index.ts` | 81 | `loadAgentSkills`、`createSkillContext` | 加载工作区/全局技能；提供 list/read/create/update 上下文，限制路径。 |
| `agent/teams/index.ts` | 131 | `createTeamRunner` | 团队成员执行器：按成员技能与任务运行子 Agent，限制深度与路径。 |
| `agent/teams/remote.ts` | 151 | `runRemoteTeam` | 远程 A2A 团队：提交消息、跟踪任务、断流后核对任务而不重发。 |
| `agent/a2a/index.ts` | 80 | `createA2aRouter` | A2A 路由：接收 `message/send`，执行团队，查询/取消任务；禁用或卸载时拒绝新任务。 |
| `agent/a2a/settings.ts` | 77 | `getA2aSettings`、`getA2aUrl`、`resolveA2aWorkspace`、`authenticateA2a`、`getA2aSignal` | A2A 开关、URL、工作区解析、Bearer 鉴权、运行取消信号。 |
| `agent/assets.ts` | 82 | `createAssetContext(cwd)` | 给 Agent 的素材库上下文：列出/读取工作区素材，限制快照范围。 |
| `agent/mentionFiles.ts` | 105 | `listMentionCanvases`、`queryStoredMentionNodes`、`storedMentionOutput`、`selectMentionAsset` | 为 `@` 菜单读取画布、节点、输出与素材；只读取已保存 JSON。 |
| `agent/mentionSources.ts` | 144 | `mentionRecord`、`mentionNodeName`、`mentionOutputValue`、`mentionNodeOutputs`、`queryMentionNodes`、`createCanvasMention`、`mentionAssetType` | 把画布节点/素材转换为提及记录，生成前端展示与模型文本。 |
| `agent/bridge/canvas.ts` | 73 | `createCanvasContext`、`finishCanvasCall` | 把 Agent 的画布调用排队发给前端，等待结果；超时/取消幂等结束。 |
| `agent/bridge/question.ts` | 89 | `createQuestionContext`、`answerQuestion` | 把 Agent 提问发给前端，等待回答；支持取消、跳过、表单值。 |
| `agent/tools/index.ts` | 189 | `createAgentToolContext`、`createAgentTools` | 构建 Agent 工具：文件读写、编辑、列目录、图片、媒体生成、ASR、FFmpeg、浏览器、沙盒、画布、提问、技能、素材、MCP、子 Agent、团队、记忆、报告。 |
| `agent/tools/memory.ts` | 38 | `createMemoryTool` | 读写工作区记忆文件（`agents.md`/`memory.md`），受个性化开关控制。 |
| `agent/tools/report.ts` | 22 | `createReportTool` | 子 Agent 向父会话报告进度/结果。 |
| `agent/tools/subAgent.ts` | 68 | `createSubAgentTool` | 派生受控子 Agent，转发进度与结果。 |
| `agent/tools/agentTeam.ts` | 91 | `agentMessageContent`、`createAgentTeamTools` | 团队协作工具：成员消息、任务交接、等待就绪。 |

### 3.3 事件流

`AgentEvent` 由 `runtime/index.ts` 通过 `send` 写出，前端按 NDJSON 解析：

| 事件 | 含义 |
| --- | --- |
| `session` | 当前会话文件（`.agent/sessions/*.jsonl`），前端据此续接。 |
| `text` | 模型正文增量。 |
| `thinking` | 思考增量（部分模型支持）。 |
| `tool` | 工具调用开始/结束、参数、结果、状态。 |
| `question` | Agent 请求用户确认或填表。 |
| `canvasCall` | Agent 请求前端执行画布操作（增删节点、取画布上下文等）。 |
| `queue` | 排队消息快照（steer/followUp）。 |
| `done` / `error` | 本轮结束或失败。 |
| 子 Agent 事件 | 带父子会话标识转发，前端归并到子会话。 |

### 3.4 并发与停止

- `registerAgentRun` 为每个 run 保存 `AbortController`、请求、工作区和结束 Promise。
- `stopAgentRuns` 可按 runId 停止；`stop` 路由同时关闭画布桥、提问桥与 HTTP 流。
- 新消息遇到活跃会话：
  - `steer`：插入当前轮次；
  - `followUp`：排到当前轮次之后；
  - 有未回答提问：先结束旧提问并等待文件锁释放。
- 会话文件写入使用锁，避免同一会话并发写坏 JSONL。

### 3.5 MCP 工具按需发现

- 主会话和本地团队会话保留现有 MCP 配置、连接与执行检查。本地画布、文件等工具仍按原规则常驻；团队只在成员原有工具清单内发现。
- 可用 MCP 工具不超过 8 个且声明合计不超过 16 KiB 时直接提供；超过任一阈值时，初始请求只提供 `findMcpTools`，不把这批工具的参数和描述拼进系统提示。搜索匹配工具名、服务名和说明，每次最多开放 3 个，当前运行最多保留最近的 6 个。
- 搜索只更新本次运行的工具集合，不连接新服务、不执行远端操作。服务被禁用或配置已修改时，搜索不会再次开放旧定义，已开放的工具仍由执行层检查。不会更改 MCP 对外接口、会话存储格式或客户端选项。

## 4. `utils/` 工具层

### 4.1 AI 与模型

| 文件 | 主要方法 | 说明 |
| --- | --- | --- |
| `utils/ai/index.ts` | `getConfiguredModel`、`listAiModels`、`aiReferenceSchema`、`readAiReferences`、`referenceContent`、`portableTools`、`streamAi` | 文本模型解析、引用读取、把工具 JSON Schema 转为便携格式、流式生成（供 `/api/ai/generate` 使用）。 |
| `utils/ai/provider.ts` | `providerHeadersSchema`、`getProviderBaseUrl`、`reasoningEffortsSchema`、`providerSchema`、`getConfiguredProviders`、`getModelReasoning`、`getModelLimits` | 供应商配置校验、Base URL 归一化（Anthropic 的 `/v1` 兼容）、推理等级与上下文限制。 |
| `utils/ai/models.ts` | `fetchProviderModels` | 调用供应商 `/models` 拉取模型列表，支持自定义头与取消。 |
| `utils/ai/files.ts` | `FileRequestLimitError`、`getUnsupportedFileText`、`createFileTransport` | 文件上传/缓存/引用替换；处理供应商对图片字节与数量的限制。 |
| `utils/ai/requestFiles.ts` | `getRequestFileReferences`、`getRequestFiles` | 遍历请求体，提取 file id 与文件引用。 |
| `utils/ai/modelContextLimits.ts` | `findModelContextLimits` | 模型上下文窗口表（token），按模型 ID 归一化匹配。 |

### 4.2 媒体

| 文件 | 主要方法 | 说明 |
| --- | --- | --- |
| `utils/media/provider.ts` | `mediaProviderFileSchema`、`mediaModelsSchema`、`validateMediaProviderSource`、`replaceMediaProviderModels`、`getMediaProvider`、`getMediaProviderSource`、`listMediaProviders`、`addMediaProvider`、`saveMediaProvider`、`refreshMediaProviderModels`、`deleteMediaProvider`、`loadMediaProviderSource` | 媒体提供方源码解析、校验、安装、保存、模型刷新；在独立 VM 中执行，限制 `terminal` 等能力。 |
| `utils/media/generation.ts` | `listMediaModels`、`readReference`、`getMediaPrice`、`generateMedia` | 媒体生成编排：参考文件解析、价格、任务提交/恢复、结果下载、重拍。 |
| `utils/media/tasks.ts` | `start`、`status`、`cancel` | 媒体任务持久化与恢复：私有任务目录、阶段复用、哈希校验、取消落盘。 |
| `utils/media/schemas.ts` | `imageGenerationSchema`、`videoGenerationSchema`、`audioGenerationSchema` | 媒体请求 Zod 契约（图片/视频/音频）。 |
| `utils/media/billing.ts` | `getProviderBalance`、`getProviderPrice`、`beginGeneration`、`connectBalanceEvents` | 供应商余额查询、价格预估、生成前校验、余额 SSE 订阅。 |
| `utils/media/debug.ts` | `providerDebugSchema`、`inspectProviderSource`、`runProviderSource` | 开发者面板：检查/运行未安装的提供方源码，输出脱敏日志。 |
| `utils/media/preview.ts` | `createPreview` | 用 FFmpeg 生成图片/视频/音频预览，限制大小与临时目录。 |
| `utils/media/priceReference.ts` | `detectMimeType`、`readPriceReference` | 价格预估用的参考文件探测（图片/视频/音频），带超时与共享结果。 |
| `utils/media/audioProcessor.ts` | `convertAudio` | 音频格式转换（PCM/WAV/MP3 等），处理跨 VM 的 TypedArray。 |
| `utils/media/retake.ts` | `inspectRetake`、`readRetakeClip` | 视频重拍片段检查与读取。 |

### 4.3 插件与扩展

| 文件 | 主要方法 | 说明 |
| --- | --- | --- |
| `utils/plugins/install.ts` | `recordInstalledAt`、`parsePluginVersion`、`requireNewerVersion`、`decodeText`、`installNode`、`installExt`、`installTool`、`skillPath`、`skillZip`、`installSkill`、`installRemotePlugin` | 插件安装：版本比较、大小限制、下载、ZIP/TAR 解包、路径安全、安装记录。 |
| `utils/plugins/initialize.ts` | `initializePlugins` | 启动时把内置插件同步到数据目录；同一构建只同步一次，支持升级/降级。 |
| `utils/plugins/initializeExt.ts` | `initializeExt` | 文件扩展同步：同版本只更新未被手动修改的文件。 |
| `utils/plugins/nodes.ts` | `nodeNameSchema`、`nodesDirectory`、`configRulesSchema`、`readNode`、`parseNodeServerTool`、`listNodeServerTools`、`loadNodeServerTool`、`configFields`、`declaredConfig`、`getNodeConfig`、`validateNodeConfig` | 节点元数据解析、配套服务工具加载、配置表单字段与校验。 |
| `utils/plugins/tools.ts` | `toolsDirectory`、`parseTool`、`readTool`、`getToolConfig`、`listTools`、`loadTool`、`loadToolModule`、`validateToolConfig` | 工具元数据/客户端组件/配置读取与加载。 |
| `utils/plugins/ext.ts` | `extNameSchema`、`extDirectory`、`extFileName`、`extNameFromFile`、`extPaths`、`resolveExtPath`、`parseExt`、`validateExtSource`、`readExt`、`getExtConfig`、`validateExtConfig` | 文件扩展命名、路径、元数据解析、配置校验。 |
| `utils/plugins/development.ts` | `runPluginDevelopment` | 插件开发工具桥：构建、安装节点/工具，限制安装权限。 |
| `utils/skills/files.ts` | `directory`、`isEnabled`、`setEnabled`、`isSafeSegment`、`uninstall`、`locate`、`resolveNewFile`、`move`、`list`、`saveOrder` | 技能文件管理：根目录约束、附属文件浏览/排序、安装/卸载。 |
| `utils/skills/initialize.ts` | `initializeSkills` | 内置技能同步到数据目录。 |
| `utils/teams/files.ts` | `agentsDirectory`、`maxBytes`、`installRecord`、`teamNamePattern`、`withTeamFiles`、`checkName`、`editablePath`、`fingerprint`、`validateFiles`、`readFiles` | 团队包文件读取、名称/路径/大小校验、指纹。 |
| `utils/teams/index.ts` | `getRemoteTeam`、`readTeam`、`listTeams`、`saveRemoteTeam`、`setEnabled`、`uninstall`、`readEditableTeam`、`saveTeamFile` | 团队列表、读取、保存、启用、卸载与在线团队记录。 |
| `utils/teams/install.ts` | `installTeam` | 团队 ZIP 安装。 |

### 4.4 MCP 与插件服务

| 文件 | 主要方法 | 说明 |
| --- | --- | --- |
| `utils/mcp/runtime.ts` | `initializeMcpRuntime`、`getAppRequestHeaders`、`stopMcpRuntime`、`reloadMcpRuntime`、`getMcpRuntime` | 在独立端口启动 MCP stdio/HTTP 服务，复用宿主协议与鉴权；端口冲突时向后探测。 |
| `utils/mcp/control.ts` | `controlStateSchema`、`getMcpSettings`、`getAppOrigin`、`authorizeMcp`、`assertAppRequest`、`assertControlRequest`、`listConnections`、`getConnection`、`connectControl`、`updateControlState`、`finishControlCall`、`callControl` | MCP 与前端控制通道：连接、状态同步、调用转发、鉴权。 |
| `utils/mcp/servers.ts` | `listMcpServers`、`closeMcpServers`、`saveMcpServer`、`saveImportedMcpServers`、`importMcpServers`、`setMcpServerEnabled`、`removeMcpServer`、`testMcpServer`、`createMcpAgentTools` | 外部 MCP 服务器配置、导入、测试、启用、Agent 工具生成。 |
| `utils/mcp/tools.ts` | `runInMcpRequest`、`redactSecrets`、`getMcpTools` | 暴露给 MCP 客户端的工具集合：工作区、插件、安装、文件、画布等；包含 `getNodeContext`、`getOperationStatus` 和 `controlHealth`；隐藏密钥。 |
| `utils/mcp/jobs.ts` | `startOperation`、`getOperation` | 进程内后台任务：`developPlugin` / `transcribeAudio` 返回 jobId，完成后保留 30 分钟。 |
| `utils/mcp/dxt.ts` | `maxDxtBytes`、`dxtUserConfigSchema`、`inspectDxt`、`importDxt`、`removeMcpBundle` | DXT 包检查/导入/卸载与用户变量。 |
| `utils/mcp/operations.ts` | `appOperations`、`runAppOperation` | MCP 应用操作（插件安装等）与终端确认。 |
| `utils/mcp/resources.ts` | `skillResources` | 把技能作为 MCP resource 暴露。 |
| `utils/pluginServer/index.ts` | `messageSchema`、`initializePluginServerRuntime`、`createConnection`、`connectEvents`、`handleMessage`、`stopPluginServerRuntime` | 插件服务桥：连接、事件、消息、权限。 |
| `utils/pluginServer/gateway.ts` | `openGateway`、`serviceUrl`、`closeService`、`scheduleGatewayStop` | 插件 HTTP/WS 网关：按服务路由、隔离响应头、并发/超时限制。 |
| `utils/pluginServer/types.ts` | 类型 | 插件服务消息与连接类型。 |

`getAppState` 返回连接状态和 `nodeToolsHint`；节点函数不在 `connections[].state.tools` 中，Agent 必须先调用 `getNodeTools({ nodeIds })` 查询 schema，再通过 `nodeTools` 调用。图片导入可使用图片素材节点的 `node:setImage`，或图片生成节点的 `node:setImage` / `node:setReference` / `node:setReferences`。

控制通道允许只读画布查询并行，写调用仍要求独占。`getNodeContext` 一次读取同一批节点的详情和函数 schema，减少回填时的控制往返。

长任务使用进程内后台任务：`developPlugin` 和 `transcribeAudio` 立即返回 `jobId`，由 `getOperationStatus` 查询状态和结果，任务完成后保留 30 分钟。`getAppState` 的 `controlHealth` 返回各页面 pending 调用及最近一次调用的耗时、状态；`callControl` 向 stderr 记录开始/结束日志，包含连接、工具名、callId、耗时、状态和 pending 数。

页面控制请求的 `Authorization` 使用桌面令牌，MCP 令牌放在 `x-vidora-mcp-token`；外部 `/mcp` 仍使用 `Authorization: Bearer <MCP token>`。这样桌面 `/api` 鉴权与 MCP 鉴权不会争用同一个请求头。

### 4.5 工作区、文件与网络

| 文件 | 主要方法 | 说明 |
| --- | --- | --- |
| `utils/workspace/index.ts` | `isLocalHostRequest`、`getWorkspaceRoot`、`isLocalWorkspaceRequest`、`resolveWorkspace` | 工作区根目录与请求来源判断；`resolveWorkspace` 校验目录并返回规范绝对路径。 |
| `utils/workspace/files.ts` | `writeWorkspaceFile`、`copyWorkspaceFile`、`renameWorkspaceFile`、`removeWorkspaceFile`、`isWithin`、`resolveWorkspaceFile`、`resolveWorkspacePath`、`lockWorkspaceFiles`、`protectWorkspaceRoot` | 工作区文件原语：边界校验、符号链接解析、根目录保护、按路径锁、原子写入。 |
| `utils/workspace/download.ts` | `remoteAddress`、`downloadPublicFile` | 受限下载：仅 HTTPS/公网地址、DNS 校验、大小上限、取消。 |
| `utils/workspace/chatImages.ts` | `importImage` | 从 URL/剪贴板导入图片到工作区，校验 MIME 与大小。 |
| `utils/assets/index.ts` | `getAssetsDirectory`、`readAssetFile`、`writeAssetFile`、`createAssetDirectory`、`moveAsset`、`removeAsset`、`importAssetFile`、`queryAssets` | 全局素材库操作与检索（分页、搜索、缓存）。 |
| `utils/documents.ts` | `readDocument` | 文档转文本：按 MIME 选择 anydoc/mammoth 等解析器，限制大小。 |
| `utils/fileHttp.ts` | `sendFile` | 带 Range/取消/错误回调的文件响应。 |
| `utils/network/index.ts` | `networkSchema`、`prepareNetwork`、`initializeNetwork`、`testNetwork` | 系统代理配置校验、初始化、连通性测试。 |
| `utils/network/system.ts` | `readSystemProxy` | 读取系统代理（macOS/Windows/Linux）。 |
| `utils/network/transport.ts` | `requestNetwork`、`configureNetwork` | 统一 fetch/undici 传输：代理池、DNS 校验、失败隔离、IP SNI 处理。 |
| `utils/ffmpeg/index.ts` | `onRequired`、`prepareWorkspaceFfmpeg`、`createWorkspaceFfmpeg`、`executeWorkspaceFfmpeg`、`getProgress`、`getStatus`、`startDownload`、`cancelDownload` | 工作区 FFmpeg 实例、下载、进度、执行桥。 |
| `utils/personalization.ts` | `maxDocumentLength`、`isMemoryEnabled`、`readDocument`、`saveDocument` | 个性化文档（agents.md / memory.md）读写与 revision 冲突检测。 |
| `utils/conf/index.ts` | 默认 `conf`、`cleanNodeMenuSettings` | 全局配置（settings.json，0600），清理失效节点菜单。 |
| `utils/desktop/index.ts` | `getDesktopRuntime`、`selectProviderFile`、`readProviderFile`、`getDesktopUpdate`、`checkDesktopUpdate`、`downloadDesktopUpdate`、`applyDesktopUpdate`、`saveDesktopUpdateCredential` | 桌面桥业务封装：目录/文件选择、更新检查/下载/安装、凭据。 |
| `utils/browser/index.ts` | `browserRuntime`、`createBrowserContext`、`closeBrowsers` | 浏览器工具运行时注册与关闭。 |
| `utils/channel/types.ts` | 类型 | 渠道（供应商）接口类型。 |
| `utils/singleAgent/index.ts` | `create`、`run`、`control`、`toolResult`、`answer`、`getBrowserScope`、`assertWorkspaceBrowserAccess`、`close` | 单 Agent（设置页/媒体提供方生成器）会话：创建、运行、暂停/恢复/停止、客户端工具回传、提问回答。 |
| `utils/singleAgent/types.ts` | 类型 | 单 Agent 事件与状态。 |

## 5. 路由（146 个文件 / 147 个端点）

路由文件路径即 URL，方法由 `router.get/post/put/delete` 决定；`desktop/notification.ts` 额外注册了 `/permission` 子路由，因此端点数比文件数多 1。下表按模块分组，列出端点、方法与用途。

### 5.1 Agent 会话 `/api/agent`

| 端点 | 方法 | 用途 |
| --- | --- | --- |
| `/api/agent` | POST | 主对话入口：创建/继续会话，流式返回 NDJSON 事件；支持排队、引导、画布上下文、附件与提及。 |
| `/api/agent/answer` | POST | 回答 Agent 提问（`directory`、`callId` 和下述回答字段）。 |
| `/api/agent/branch` | POST | 从指定消息分支出新会话。 |
| `/api/agent/canvasClaim` | POST | 在原画布按 `callId` 与客户端 `owner` 认领。首次认领才开始执行计时，返回 `remainingMs`；普通调用重复认领不延长，转写执行端可用 `renew: true` 续期。 |
| `/api/agent/canvasResult` | POST | 回传画布结果；可重连调用带原 `owner`。回执状态为 `accepted`、`duplicate`、`expired` 或 `closed`，过期或已关闭的调用不重跑。 |
| `/api/agent/create` | POST | 创建新会话文件。 |
| `/api/agent/get` | GET | 读取指定会话详情（消息、状态、上下文）。 |
| `/api/agent/status` | GET | 按工作区和会话读取运行状态、待确认卡、可接管的画布调用及近期错误。其他页面已认领时仅返回 `waitingCanvasReceipt`，不下发调用参数。重连可传 `filesRunId` 和 `filesRevision` 补工作区变更。不读取历史、不做 HTTP 缓存。 |
| `/api/agent/list` | GET | 列出工作区会话历史。 |
| `/api/agent/mentionSource` | GET | 读取 `@` 提及来源（画布/节点/素材），支持取消。 |
| `/api/agent/message` | DELETE | 删除会话中的消息。 |
| `/api/agent/queue/clear` | POST | 按当前 `runId` 清空用户的待处理引导和跟进，不中断任务。有待投递的团队协作消息时拒绝清空（`409`）。 |
| `/api/agent/rename` | PATCH | 重命名会话。 |
| `/api/agent/skills` | GET | 列出可用于 Agent 的技能。 |
| `/api/agent/stop` | POST | 停止指定 run（或工作区全部 run）。 |

画布主对话先保存会话文件，再带 `sessionFile` 和 `recoverable: true` 发起运行。流断开只结束当前订阅，不停止服务端运行，也不取消待确认卡。客户端恢复连接后通过 `/status` 定位运行，并在版本变化或结束时通过 `/get` 恢复会话快照；不重发原请求。父子会话共用画布派发队列，轮到的调用才开始 120 秒认领计时，首次认领后按操作重新计时。客户端从 `remainingMs` 保守扣减请求往返时间，超时按结果未知处理，不自动重跑。可重连转写由原执行端每 20 秒续期，120 秒未续期则安全结束，这不是音频总时长限制。近期回执、终态错误和文件变更在进程内最多保留 5 分钟，终态按会话及 run ID 隔离。重连跳过轮次、终态记录已淘汰（`workspaceFilesStale`），或单个 run 超过路径预算时，客户端做一次完整文件树刷新。服务端进程重启不恢复运行；未启用 `recoverable` 的调用保持原断流行为。

### 5.2 团队 / 远程 Agent `/api/agents`

| 端点 | 方法 | 用途 |
| --- | --- | --- |
| `/api/agents/a2a/get` | GET | 读取团队的 A2A 设置。 |
| `/api/agents/a2a/save` | PUT | 保存 A2A 设置（开关、令牌、端口等）。 |
| `/api/agents/connect` | POST | 连接远程团队并获取 Agent Card。 |
| `/api/agents/get` | GET | 读取已安装团队详情。 |
| `/api/agents/install` | POST | 安装团队包（ZIP）。 |
| `/api/agents/read` | GET | 读取团队文件内容。 |
| `/api/agents/save` | PUT | 保存团队文件。 |
| `/api/agents/setEnabled` | PUT | 启用/停用团队。 |
| `/api/agents/uninstall` | DELETE | 卸载团队。 |

### 5.3 AI 与媒体 `/api/ai`

| 端点 | 方法 | 用途 |
| --- | --- | --- |
| `/api/ai/generate` | POST | 文本模型流式生成；通过 `context.messages` 发送 Pi transcript，系统提示和工具声明随 `system` 消息传递。 |
| `/api/ai/models` | GET | 列出已配置的文本模型。 |
| `/api/ai/media/models` | GET | 列出已配置的媒体模型（按类型）。 |
| `/api/ai/media/generate` | POST | 提交媒体生成；带 `taskId` 时恢复任务，否则同步/异步执行。 |
| `/api/ai/media/price` | POST | 预估媒体生成价格。 |
| `/api/ai/media/balance` | POST | 查询供应商余额。 |
| `/api/ai/media/balanceEvents` | GET | 余额变更 SSE 订阅。 |
| `/api/ai/media/tasks/status` | POST | 查询媒体任务状态（可批量、可恢复）。 |
| `/api/ai/media/tasks/cancel` | POST | 取消媒体任务（先落盘，防止乱序提交；有 `cancelTask` 时返回远端取消状态）。 |

### 5.4 素材库 `/api/assets`

| 端点 | 方法 | 用途 |
| --- | --- | --- |
| `/api/assets/list` | GET | 列出素材目录（按路径、分页/搜索）。 |
| `/api/assets/mkdir` | POST | 新建素材文件夹。 |
| `/api/assets/read` | GET | 读取素材文件（支持 Range）。 |
| `/api/assets/remove` | DELETE | 删除素材文件/目录（受保护）。 |
| `/api/assets/rename` | POST | 重命名/移动素材。 |
| `/api/assets/save` | PUT | 保存素材（原始字节，100MB）。 |

### 5.5 浏览器工具 `/api/browser`

| 端点 | 方法 | 用途 |
| --- | --- | --- |
| `/api/browser/input` | POST | 向浏览器会话发送鼠标/键盘/导航输入。 |
| `/api/browser/stream` | GET | 浏览器画面与状态事件流（WebSocket/SSE 由宿主实现）。 |

### 5.6 桌面能力（已迁移到 Tauri）

旧版 `/api/desktop/*` 桥已移除。目录选择、原生保存、剪贴板、通知、深链和更新现在由 Tauri 命令与插件提供，前端通过 `invoke` 调用；启动完成由 `app_ready` 通知 Rust 关闭 splash。

### 5.7 文件扩展 `/api/ext`

| 端点 | 方法 | 用途 |
| --- | --- | --- |
| `/api/ext/list` | GET | 读取内置文件扩展的元数据与启用状态。 |
| `/api/ext/save` | PUT | 保存扩展配置。 |
| `/api/ext/setEnabled` | PUT | 启用/停用扩展。 |

### 5.8 FFmpeg `/api/ffmpeg`

| 端点 | 方法 | 用途 |
| --- | --- | --- |
| `/api/ffmpeg/status` | GET | 查询 FFmpeg 安装状态与版本。 |
| `/api/ffmpeg/progress` | GET | 查询下载进度。 |
| `/api/ffmpeg/download` | POST | 从指定源下载 FFmpeg。 |
| `/api/ffmpeg/cancel` | POST | 取消下载。 |
| `/api/ffmpeg/execute` | POST | 执行 FFmpeg 命令（流式事件）。 |
| `/api/ffmpeg/events` | GET | 订阅 FFmpeg 事件（进度/日志）。 |

### 5.9 MCP `/api/mcp`

| 端点 | 方法 | 用途 |
| --- | --- | --- |
| `/api/mcp/status` | GET | MCP 服务状态、端口、连接信息。 |
| `/api/mcp/skill` | GET | 下载/查看 MCP 使用技能说明。 |
| `/api/mcp/servers/list` | GET | 列出外部 MCP 服务器。 |
| `/api/mcp/servers/save` | PUT | 保存服务器配置。 |
| `/api/mcp/servers/remove` | DELETE | 删除服务器。 |
| `/api/mcp/servers/setEnabled` | POST | 启用/停用服务器。 |
| `/api/mcp/servers/test` | POST | 测试连接并列出工具。 |
| `/api/mcp/servers/importJson` | POST | 从客户端 JSON 导入服务器。 |
| `/api/mcp/servers/inspectDxt` | POST | 检查 DXT 包。 |
| `/api/mcp/servers/importDxt` | POST | 导入 DXT 包。 |
| `/api/mcp/control/state` | POST | 前端上报控制状态（画布/工具可用性）。 |
| `/api/mcp/control/result` | POST | 前端回传控制调用结果。 |
| `/api/mcp/control/events` | GET | 前端订阅控制调用事件。 |

### 5.10 媒体预览 `/api/media`

| 端点 | 方法 | 用途 |
| --- | --- | --- |
| `/api/media/preview` | GET | 为素材/文档生成缩略预览（图片、视频帧、音频波形）。 |

### 5.11 节点插件 `/api/nodes`

| 端点 | 方法 | 用途 |
| --- | --- | --- |
| `/api/nodes/get` | GET | 读取内置节点的元数据、配置与启用状态。MF2 脚本和样式由前端同源提供。 |
| `/api/nodes/save` | PUT | 保存节点配置。 |
| `/api/nodes/setEnabled` | PUT | 启用/停用节点。 |

### 5.12 插件开发 / 导出 `/api/plugins`

| 端点 | 方法 | 用途 |
| --- | --- | --- |
| `/api/plugins/develop` | POST | 构建开发中的 Agent 工具，返回产物与安装确认。 |
| `/api/plugins/export` | GET | 导出工具、技能或团队，限制 20 MB。 |

### 5.13 插件服务 `/api/pluginServer`

| 端点 | 方法 | 用途 |
| --- | --- | --- |
| `/api/pluginServer/connect` | POST | 建立插件服务连接。 |
| `/api/pluginServer/events` | GET | 订阅插件服务事件。 |
| `/api/pluginServer/message` | POST | 插件服务消息入口（12MB）。 |

### 5.14 供应商 `/api/providers`

| 端点 | 方法 | 用途 |
| --- | --- | --- |
| `/api/providers/models` | GET | 列出文本模型（按供应商）。 |
| `/api/providers/media/list` | GET | 列出媒体提供方。 |
| `/api/providers/media/add` | POST | 添加媒体提供方源码。 |
| `/api/providers/media/save` | PUT | 保存媒体提供方配置。 |
| `/api/providers/media/delete` | DELETE | 删除媒体提供方。 |
| `/api/providers/media/models` | GET | 读取提供方模型列表。 |
| `/api/providers/media/source` | GET | 读取提供方源码。 |
| `/api/providers/media/validate` | POST | 校验提供方源码。 |
| `/api/providers/debug/inspect` | POST | 检查未安装源码（脱敏）。 |
| `/api/providers/debug/run` | POST | 运行未安装源码的测试调用。 |

### 5.15 设置 `/api/settings`

| 端点 | 方法 | 用途 |
| --- | --- | --- |
| `/api/settings/get` | GET | 读取全局设置，清理失效节点菜单。 |
| `/api/settings/save` | PUT | 保存设置（串行队列、网络代理应用、MCP 重载、返回模型/节点菜单）。 |
| `/api/settings/systemPrompt` | GET | 读取系统提示词。 |
| `/api/settings/network/test` | POST | 测试网络/代理配置。 |
| `/api/settings/personalization/get` | GET | 读取个性化文档（agents/memory）。 |
| `/api/settings/personalization/save` | PUT | 保存个性化文档（revision 冲突检测）。 |

### 5.16 单 Agent `/api/singleAgent`

| 端点 | 方法 | 用途 |
| --- | --- | --- |
| `/api/singleAgent/create` | POST | 创建单 Agent 会话（用于设置页生成器/提供方调试）。 |
| `/api/singleAgent/run` | POST | 运行单 Agent，流式返回事件。 |
| `/api/singleAgent/control` | POST | 暂停/恢复/停止/关闭会话。 |
| `/api/singleAgent/toolResult` | POST | 回传客户端工具结果。 |
| `/api/singleAgent/answer` | POST | 回答临时对话提问（`sessionId`、`callId` 和下述回答字段）。 |

两个回答端点使用同一协议：选中项提交 `selectedOption`，另传可选 `note`；后端与该提问的选项列表核对，备注不能单独提交。自由回答用 `answer`，表单用 `values`，跳过或取消分别用 `skipped: true` 或 `cancelled: true`。单选响应分别返回 `selectedOption` 和 `note`（有备注时），`answer` 仅是展示文本，不作为选中项凭据。

### 5.17 技能 `/api/skills`

| 端点 | 方法 | 用途 |
| --- | --- | --- |
| `/api/skills/list` | GET | 列出工作区/全局技能及启用状态。 |
| `/api/skills/get` | GET | 读取技能详情。 |
| `/api/skills/read` | GET | 读取技能文件内容。 |
| `/api/skills/create` | POST | 创建技能/文件。 |
| `/api/skills/save` | PUT | 保存技能文件（保留原文格式）。 |
| `/api/skills/move` | POST | 移动/重命名技能文件。 |
| `/api/skills/order` | PUT | 保存附属文件排序。 |
| `/api/skills/setEnabled` | PUT | 启用/停用技能。 |
| `/api/skills/install` | POST | 安装技能包（ZIP/TAR）。 |
| `/api/skills/uninstall` | DELETE | 卸载技能。 |

### 5.18 工具插件 `/api/tools`

| 端点 | 方法 | 用途 |
| --- | --- | --- |
| `/api/tools/get` | GET | 读取工具元数据与配置。 |
| `/api/tools/client` | GET | 读取工具的客户端组件包（带版本校验）。 |
| `/api/tools/renderers` | GET | 读取工具的自定义渲染器映射。 |
| `/api/tools/install` | POST | 安装 `.tool.js`。 |
| `/api/tools/save` | PUT | 保存工具配置。 |
| `/api/tools/setEnabled` | PUT | 启用/停用工具。 |
| `/api/tools/uninstall` | DELETE | 卸载工具。 |

### 5.19 工作区 `/api/workspaces`

| 端点 | 方法 | 用途 |
| --- | --- | --- |
| `/api/workspaces/check` | GET | 校验目录、规范化路径、返回可用性。 |
| `/api/workspaces/list` | GET | 列出最近工作区/目录内容。 |
| `/api/workspaces/clone` | POST | 从 Git/远程地址克隆项目。 |
| `/api/workspaces/selectDirectory` | POST | 桌面端选择工作目录。 |
| `/api/workspaces/files/list` | GET | 列出工作区一层目录（含 directory/empty/entries）。 |
| `/api/workspaces/files/read` | GET | 读取文件（支持 Range、文本快照 revision）。 |
| `/api/workspaces/files/write` | PUT | 写入文件（100MB 原始 body、exclusive、expectedRevision、编码转换）。 |
| `/api/workspaces/files/mkdir` | POST | 新建目录（父目录须存在）。 |
| `/api/workspaces/files/rename` | POST | 重命名/移动（不覆盖）。 |
| `/api/workspaces/files/copy` | POST | 复制文件/目录。 |
| `/api/workspaces/files/remove` | DELETE | 删除文件/目录（递归需显式）。 |
| `/api/workspaces/files/reveal` | POST | 在系统文件管理器中显示。 |
| `/api/workspaces/files/importImage` | POST | 从 URL 导入图片。 |
| `/api/workspaces/files/export` | GET | 把工作区打包为 ZIP 下载。 |

## 6. 脚本

| 文件 | 方法 | 说明 |
| --- | --- | --- |
| `scripts/build.ts` | 顶层脚本 | 构建独立服务：MCP、Server（Bun build）、FFmpeg Worker、沙盒进程、Photon/anydoc/沙盒依赖、技能与提供方目录。 |
| `scripts/buildStandalone.ts` | 顶层脚本 | 构建 Linux/独立部署所需全部产物（节点、工具、Web、Server、MCP、技能）。 |
| `scripts/copyDocumentPackages.ts` | 顶层函数 | 复制文档解析依赖到 `build/server/node_modules`。 |
| `scripts/copySandboxPackages.ts` | 顶层函数 | 复制沙盒依赖到构建产物。 |

## 7. 安全与错误处理要点

1. **无登录不等于无防护**：服务默认只监听 `127.0.0.1`，不得直接暴露到公网。
2. **Host/Origin 校验**：拒绝跨站 `Sec-Fetch-Site` 与 Host 不匹配的 Origin/Referer；桌面端禁用缓存。
3. **工作区边界**：所有路径 canonicalize 后校验 `isWithin`；禁止删除工作区根目录；符号链接逃逸会被拒绝。
4. **写入原子性**：完整快照用 `writeAtomic`；`exclusive` 新建；revision 不匹配返回 409 `ESTALE`。
5. **插件权限**：插件安装限制大小（普通 20MB、提供方 2MB）、版本、文件名和路径；技能归档限制条目数与解压后大小。
6. **命令执行确认**：媒体提供方源码中直接调用终端会被识别，运行前需用户确认；未安装源码只允许调试面板运行。
7. **错误响应**：`errorFromCause` 保留 `status`，其余按 400；错误信息经请求语言翻译；更新凭据错误不回显请求体。
8. **长连接清理**：Agent、媒体生成、FFmpeg、浏览器流都监听 `req.close`/`aborted`/`socket.close`，及时取消上游任务并释放锁。

## 8. 修改服务端的检查清单

- 新增路由：在 `src/routes/` 对应业务域文件注册 → 在本文路由表补一行。
- 新增工作区文件操作：必须走 `utils/workspace/files.ts`，不要直接使用 `node:fs`。
- 新增媒体能力：先扩展 `MediaGenerationRequest`/提供方契约，再补路由与任务持久化。
- 修改 Agent 事件：同步 `agent/runtime/types.ts`、前端 `components/agent/types.ts`、`replyStream.ts` 和《12 数据格式》。
- 修改设置结构：同步 `src/routes/settings.ts` 的 Zod、Web `stores/settings.ts`、桌面端读取逻辑。
- 提交前执行：`bun run typecheck`；只改服务端时可 `cd apps/server && bun run typecheck`。

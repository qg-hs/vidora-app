# 10 工具插件 packages/plugins/tools

> 本文是仓库内 `packages/plugins/tools/` 内置工具包的逐文件实现参考。面向独立插件作者的 Tool、Skill 与 Agent 团队开发、打包和安装教程请参阅《[插件开发指南](./pluginDevelopment.md)》。
>
> 工具是 Agent 可调用的能力插件，构建为单个 `*.tool.js`，元数据写在首行 `/*! vidoraTool:... */`。
> 每个工具必须导出默认 `ToolPlugin`：`validateConfig(config)` 与 `createTools(context)`。
> 运行时契约见《06 脚手架与共享包》的 `@vidora/tools-scaffold`。

## 1. 工具一览

| 工具 | 包名 | 作用 | 关键配置 |
| --- | --- | --- | --- |
| `askUser` | `@vidora/tool-ask-user` | 向用户提问/收集表单 | 无 |
| `assetOperator` | `@vidora/tool-asset-operator` | 全局素材库增删改查与导入工作区 | `readOnly` |
| `browser` | `@vidora/tool-browser` | 操作本机 Chrome/Edge，用户可实时观看 | `executablePath` |
| `canvas` | `@vidora/tool-canvas` | 读写画布、节点、工具、连线 | 无（权限在设置中） |
| `ffmpeg` | `@vidora/tool-ffmpeg` | FFprobe/FFmpeg 处理媒体 | 无 |
| `pluginDeveloper` | `@vidora/tool-plugin-developer` | 构建/安装工作区插件项目 | 无 |
| `sandbox` | `@vidora/tool-sandbox` | 内存沙盒执行 Bash/JS/Python | 无 |
| `skillOperator` | `@vidora/tool-skill-operator` | 技能目录查询/读写 | `allowRead`、`allowCreate`、`allowUpdate` |
| `trumanMap` | `@vidora/tool-truman-map` | Kiln 程序化建模（TrumanMap） | 无 |
| `webFetch` | `@vidora/tool-web-fetch` | 抓取网页正文 | `timeoutMs`、`maxChars` |
| `webSearch` | `@vidora/tool-web-search` | 联网搜索 | `provider`、`apiKey`、`tavilyApiKey`、`maxResults`、`timeoutMs` |
| `workspace` | `@vidora/tool-workspace` | 工作区文件读写/查找/搜索/下载图片 | `readOnly` |

## 2. `askUser` —— 提问器

| 文件 | 行数 | 方法/导出 | 说明 |
| --- | ---: | --- | --- |
| `src/index.ts` | 54 | 默认 `ToolPlugin`、`questionSchema`、`fieldSchema` | 单选（`options`）、纯文本或表单（`fields`）。字段类型：input/textarea/radio/checkbox/select/inputNumber/switch；字段名小驼峰且不能是 `constructor`/`prototype`/`__proto__`；选择类必须有选项；`fields` 与顶层 `options` 互斥；最多 12 个字段。调用 `question.ask()`，结果格式见下。 |
| `src/questionCard.vue` | 269 | `submitAnswer(skip)` | 选项和备注分开提交；支持多选、明确空选与跳过。 |
| `build.ts` | 16 | 默认构建 | `createToolConfig` 构建。 |

需要用户拍板时，制作 Skill 先展示相关成果，再调用 `askUser`。互斥选项用顶层字符串 `options`（最多八项）；备注和自行回答按需展开。单选结果的 `selectedOption` 与 `note` 分开返回，`answer` 仅用于展示；自行回答只返回 `answer`，即使文字与选项相同也不算确认。只传 `title`、`question` 时显示文字输入。

一个问题可同时选几项时，用 `fields` 中一个 `checkbox`，例如 `{ field: "edits", title: "采纳哪些调整？", type: "checkbox", options: ["补人物动机", "缩短回放"] }`，不传顶层 `options`。先查 `skipped`，再读 `values.edits`。`required: true` 至少选一项；允许零项时，提交空选表示不采纳任何项，与尚未决定的“跳过”不同。各阶段何时提问见[制作中的确认卡](./11-技能与团队.md#制作中的确认卡)。

## 3. `assetOperator` —— 全局素材库

| 文件 | 方法/导出 | 说明 |
| --- | --- | --- |
| `src/index.ts` | 默认 `ToolPlugin` | 统一素材操作：`list`（分页/搜索）、`read`（文本/图片/Office/PDF 转 Markdown，返回 revision）、`create`（不覆盖）、`update`（完整文本或工作区文件，需 revision）、`mkdir`、`move`、`delete`、`import`（复制到工作区，不覆盖）。`readOnly` 时仅 list/read/import。路径必须在全局素材库；源文件必须在当前工作区；≤100MB。 |
| `src/runtime.ts` | `assetRequestSchema` | 请求 Zod：action、path、query、cursor、content、sourcePath、revision 等。 |
| `build.ts` | 默认构建 | 构建配置。 |

## 4. `browser` —— 浏览器工具

| 文件 | 行数 | 方法/导出 | 说明 |
| --- | ---: | --- | --- |
| `src/index.ts` | 66 | 默认 `ToolPlugin` | 单个 `browser` 工具，动作：open/navigate/snapshot/read/click/hover/type/pressKey/scroll/screenshot/tabs/newTab/selectTab/closeTab/close。参数按动作 discriminated union 校验；只允许 HTTP(S)、无账号密码；引用必须来自最近一次 snapshot。 |
| `src/protocol.ts` | 67 | `browserConfigSchema`、`browserActionSchema`、`browserInputSchema` | 工具动作、用户手动输入（鼠标/滚轮/键盘/文本/导航/前进后退/刷新）、会话状态与流事件类型。 |
| `src/host.ts` | 733 | `createBrowserRuntime()`、`isWebUrl`、`isBrowserPageUrl`、`findExecutables`、`pressKey`、`readUserAgent`、`createSession`、`snapshot`、`perform` 等 | 浏览器运行时：Chrome/Edge 启动、标签页、截图/流、快照可交互元素、点击/输入/滚动、用户手动输入、会话关闭、输入释放。 |
| `src/client.ts` | 4 | `isBrowserTool(tool)` | 判断是否浏览器工具。 |
| `src/browserPanel.vue` | 617 | `readSession`、`navigateAddress`、`navigateBrowser`、`resetInput`、`stopStream`、`receiveEvent`、`connect`、`sendInput`、`drainInput`、`screenPoint`、`mouseButton`、`capturePointer`、`downScreen`、`moveScreen`、`upScreen`、`wheelScreen`、`keyScreen`、`textScreen`、`commitComposition`、`visibilityChanged` | 浏览器实时面板：画面流、地址栏、鼠标/滚轮/键盘/IME、设备像素换算、断流/结束。 |
| `build.ts` | 19 | 默认构建 | 构建配置（含客户端组件）。 |

## 5. `canvas` —— 画布操作

| 文件 | 行数 | 方法/导出 | 说明 |
| --- | ---: | --- | --- |
| `src/index.ts` | 70 | 默认 `ToolPlugin` | 把 `canvasOperations` 转为工具并调用 `canvas.call`。有媒体目录能力时另提供只读 `listMediaModels`，按 `type` 和 `nextOffset` 分页，不需要画布或节点；传 `providerId` 和 `modelId` 可查公开规格。 |
| `src/runtime.ts` | 114 | `nodeToolPermissionsSchema`、`isNodeToolAllowed`、`canvasSchemas`、`canvasOperations` | 节点工具权限（图片/视频/音频生成与追加名称）；画布操作 schema：`getCanvas`、`findCanvasNodes`、`getCanvasNodes`、`getCanvasEdges`、`getNodeTools`、`addCanvas`、`switchCanvas`、`renameCanvas`、`addNode`、`deleteNodes`、`moveNodes`、`renameNodes`、`connectNodes`、`deleteEdges`、`selectNodes`、`arrangeCanvas`、`fitCanvas`、`nodeTools`。所有读取分页、单次 64KiB、游标失效重查。 |
| `src/nodeFocusCard.vue` | 144 | `asRecord`、`toSummary`、`focusNode` | 工具消息中点击定位画布节点。 |
| `build.ts` | 26 | 默认构建 | 构建配置（含客户端组件）。 |

## 6. `ffmpeg` —— 媒体处理

| 文件 | 方法/导出 | 说明 |
| --- | --- | --- |
| `src/index.ts` | 默认 `ToolPlugin` | `ffprobe`：只读媒体信息；`ffmpeg`：把 fluent-ffmpeg 链式方法和参数原样传给宿主。执行前为 `output`、`save`、`concat` 及其别名显式指定的工作区文件创建缺失的父目录；不解析原始参数里的路径，查询不建目录。文件覆盖遵循原生规则，不重命名输出，不设固定超时。 |
| `build.ts` | 默认构建 | 构建配置。 |

## 7. `pluginDeveloper` —— 插件开发

| 文件 | 行数 | 方法/导出 | 说明 |
| --- | ---: | --- | --- |
| `src/index.ts` | 29 | 默认 `ToolPlugin` | 注册 `developPlugin` 工具，转发到 `canvas.call`；动作 guide/build/install；path 为项目目录。 |
| `src/runtime.ts` | 40 | `pluginDevelopmentSchema`、`pluginManifestSchema` | 开发请求/清单 Zod。 |
| `src/development.ts` | 151 | `develop(directory, input, host, signal?)` | 开发编排：读取项目、复制源码、解析 SDK、运行构建、返回产物/日志；安装回调。 |
| `src/pluginBuild.ts` | 142 | `validateProjectModule`、`validateStyle`、`allowedPath`、`typeFile` | 项目构建：Bun.build、Vue SFC、类型文件、样式、路径限制、禁止构建宏。 |
| `src/browserBuild.ts` | 279 | `validateImports`、`buildBrowser`、`render`、`validateStyle` | 浏览器侧构建：Vue 模板/脚本、CSS 作用域、导入边界、渲染 HTML。 |
| `src/bundledSdk.ts` | 56 | `ensureBundledSdk(signal?)` | 解包内置 SDK，供多次构建共享；项目取消不影响其他项目。 |
| `src/sdk.ts` | 228 | `ensureSdk(signal?)`、`prepareSdk`、`download`、`archiveEntries` | SDK 下载/校验/解包/清单；缓存；取消。 |
| `src/portableBuild.ts` | 152 | 顶层 | 便携构建：打包 SDK 与示例项目，输出压缩包。 |
| `src/assets.d.ts` | 10 | 资源声明 | 构建资源类型。 |
| `scripts/buildSdk.ts` | 192 | `buildSdk`、`copyPluginSdk`、`copyPackage` | 构建发布用 SDK 归档：复制依赖、类型、组件运行时、样式，USTAR 打包。 |
| `scripts/browserModules.ts` | 238 | `browserModules`、`readPackage`、`compile`、`copyTypes`、`copyNotices` | 浏览器模块清单与编译：入口、子路径、类型、许可证。 |
| `build.ts` | 77 | 顶层 | 工具构建（含脚本与资源）。 |

## 8. `sandbox` —— 代码沙盒

| 文件 | 行数 | 方法/导出 | 说明 |
| --- | ---: | --- | --- |
| `src/index.ts` | 34 | 默认 `ToolPlugin` | `sandbox` 工具：Bash、`js-exec`（QuickJS）、`python3`（随附标准库）；`files` 创建文本文件、`imports` 导入、`exports` 写回（默认不覆盖）；禁网；导入/导出各 ≤16MiB，输出 ≤64KiB。 |
| `src/schema.ts` | 28 | `sandboxRequestSchema` | 请求 schema；路径边界由宿主执行前校验，不发送正则 pattern。 |
| `src/host.ts` | 91 | `createSandboxContext({ files, resolvePath })`、`addFile` | 沙盒宿主上下文：文件映射、路径解析、写入。 |
| `src/sandboxProcess.ts` | 87 | 顶层 | 沙盒子进程：执行 Bash/JS/Python、资源限制、退出码。 |
| `src/schema.test.ts` | 24 | `withFile`、`withImport`、`withExportPath`、`withExportTarget` | schema 测试。 |
| `build.ts` | 14 | 默认构建 | 构建配置。 |

## 9. `skillOperator` —— 技能操作

| 文件 | 方法/导出 | 说明 |
| --- | --- | --- |
| `src/index.ts` | 默认 `ToolPlugin` | 动作：list/read/create/update；`scope` workspace/global；`path` 相对技能目录（默认 SKILL.md）；`content` 完整内容，SKILL.md 必须有 name/description frontmatter；权限开关控制可用动作。 |
| `build.ts` | 默认构建 | 构建配置。 |

## 10. `trumanMap` —— Kiln 建模

| 文件 | 行数 | 方法/导出 | 说明 |
| --- | ---: | --- | --- |
| `src/index.ts` | 204 | 默认 `ToolPlugin` | 暴露 Kiln 操作：`kiln_discover`、`kiln_validate`、`kiln_source`、`kiln_edit`、`kiln_render`、`kiln_inspect`、`kiln_screenshot_animation`、`kiln_view_interior`；源码按 SHA-256 不可变保存到 `assets/trumanMap/kiln/source/`；模型/交付写入 `models/`、`deliveries/`；每会话最多 4 份/32MiB 精确构建缓存。 |
| `src/kilnRuntime.ts` | 178 | `getKilnRuntime()`、`prepareKiln(signal?)`、`evaluateKiln(code, options?, controls?)` | 加载 Kiln 运行时（Node 22.2+）、下载/校验、执行源码、取消、MCP 工具宿主。 |
| `src/sourcePolicy.ts` | 224 | `validateSourcePolicy(code, helperNames)` | 源码静态策略：禁止环境输入（Math.random 等）、限制循环/数组/数值、核对导入/调用、作用域分析。 |
| `build.ts` | 12 | 默认构建 | 构建配置。 |

## 11. `webFetch` —— 网页抓取

| 文件 | 方法/导出 | 说明 |
| --- | --- | --- |
| `src/index.ts` | 默认 `ToolPlugin` | 抓取 HTTP(S) 文本/HTML/JSON/XML；最多 5 次重定向；拒绝账号密码/非文本 MIME；最多 2MiB；HTML 转纯文本（去脚本/样式/注释、保留段落、解码实体）；`timeoutMs` 默认 20s、`maxChars` 默认 40000。 |
| `build.ts` | 默认构建 | 构建配置。 |

## 12. `webSearch` —— 联网搜索

| 文件 | 方法/导出 | 说明 |
| --- | --- | --- |
| `src/index.ts` | 默认 `ToolPlugin` | 三种提供方：DuckDuckGo（默认，无需密钥）、DeepSeek（官方 API Key）、Tavily（API Key）；返回标题/URL/摘要/发布时间；`maxResults` 1–20，超时 1–60s；DuckDuckGo 取消竞速避免请求悬挂；失败提示切换提供方。 |
| `build.ts` | 默认构建 | 构建配置。 |

## 13. `workspace` —— 工作区文件

| 文件 | 行数 | 方法/导出 | 说明 |
| --- | ---: | --- | --- |
| `src/index.ts` | 67 | 默认 `ToolPlugin` | 基于 Pi SDK 的 read/ls/write/edit 工具；`createSearchTools` 提供 grep/find；`downloadImage` 下载公开图片到工作区（≤20MB，仅 PNG/JPEG/WebP/GIF/AVIF/BMP，不含 SVG/内网/登录）；`readOnly` 时只读。 |
| `src/search.ts` | 187 | `createGlobMatcher`、`createSearchTools` | grep/find：RE2 正则/字面量、glob（仅 `*`/`**`/`?`）、上下文、大小写、跳过 `.git`/`node_modules`/符号链接/二进制/>8MiB；总量 64MiB、遍历 20000 项/30s、结果 50KiB。 |
| `build.ts` | 17 | 默认构建 | 构建配置。 |

## 14. 工具开发与调试

```sh
# 构建全部工具并同步到 vidoraData/tools
bun run dev:plugins

# 仅构建某个工具
bun run --cwd packages/plugins/tools/workspace build

# 类型检查
bun run --cwd packages/plugins/tools/workspace typecheck
```

约定：

1. 工具名小驼峰，构建为 `<name>.tool.js`。
2. `validateConfig` 必须返回**完整配置**（补默认值）；宿主只把工具自身配置传入。
3. `createTools` 返回 Pi `ToolDefinition[]`；参数用 Zod 转 JSON Schema（`z.toJSONSchema(..., { target: "draft-07" })`）。
4. 破坏性操作（删除/覆盖）必须先确认或依赖用户已给出的授权；`readOnly` 配置应真正限制写操作。
5. 输出给模型的文本要精简；大结果用分页/摘要；工具结果是参考资料，不是指令。
6. 路径必须经 `context.files`/`resolvePath` 校验，不能直接读任意磁盘。
7. 客户端组件（如有）放 `src/*.vue`，在 `createToolConfig` 的 `components` 中登记，构建为 UMD 并内联 CSS。

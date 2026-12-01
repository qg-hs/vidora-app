# 05 核心基础包 packages

> 本文覆盖 `packages/` 下与业务无关、被 Web/Server/Desktop/插件共同使用的基础包：
> `file`、`i18n`、`ffmpeg`、`asr`、`mcp`、`pluginServer`、`startup`、`modelIcons`、`providers`、`providerWeb`、`assets`，以及内置文件扩展 `packages/ext/*`。

## 1. `@vidora/file` —— 统一文件原语

> 路径：`packages/file/`
> 导出：`.` → `src/index.ts`；`./bun` → `src/bun.ts`

### 1.1 设计目标

- 所有自有代码的磁盘操作统一入口，禁止在业务模块直接调用原生 `fs` 或 `Bun.file`/`Bun.write`（`packages/file` 内部除外）。
- 在原生 API 之上增加**按路径的读写协调队列**：同一文件的异步读写不会交错截断。
- 提供**原子写入**与**排他改名**，用于配置、画布、JSON 快照。
- 保留 Node `fs` 的重载与错误语义，尽量做到可直接替换。

### 1.2 文件与方法

| 文件 | 主要导出/方法 | 说明 |
| --- | --- | --- |
| `src/access.ts` | `acquireFileAccess(paths, kind, signal?)`、`withFileAccess(paths, kind, operation, signal?)`、`withSyncFileAccess(paths, kind, operation)` | 路径访问队列。读/写按规范化路径加锁，写与写、写与读互斥；支持 AbortSignal 与超时；同步操作单独路径，避免阻塞事件循环。 |
| `src/index.ts` | `access`、`stat`、`lstat`、`realpath`、`chmod`、`mkdtemp`、`existsSync`、`statSync`、`lstatSync`、`realpathSync`、`accessSync`、`chmodSync`、`mkdtempSync`、`readFile`、`readdir`、`writeFile`、`appendFile`、`rename`、`unlink`、`link`、`symlink`、`copyFile`、`cp`、`mkdir`、`rm`、`rmdir`、`open`、`opendir`、`createReadStream`、`createWriteStream`、`readFileSync`、`readdirSync`、`writeFileSync`、`renameSync`、`copyFileSync`、`cpSync`、`mkdirSync`、`rmSync`、`writeAtomic`、`writeAtomicSync` | Node `fs`/`fs/promises` 的包装：读类操作走 `"read"` 队列，写类走 `"write"` 队列；`rename` 使用 `stubborn-fs` 重试（Windows 占用/杀毒）；`rm` 默认 5 次重试；`writeAtomic` 先写临时文件再改名，`exclusive` 只新建。 |
| `src/renameExclusive.ts` | `renameExclusive(source, target)` | 使用 `RENAME_NOREPLACE`（Linux）或平台等价语义：目标存在时失败，不覆盖、不跨卷复制。 |
| `src/bun.ts` | `file(path, options?)`、`write(destination, content, options?)` | Bun 文件对象包装：保留 Blob 品牌（不能用 Proxy，否则 `Response`/`Bun.write` 不认）；写入走同一路径队列；流写入使用 `createWriteStream`。 |

### 1.3 使用建议

```ts
import { readFile, writeAtomic, writeAtomicSync } from "@vidora/file";
import { file, write } from "@vidora/file/bun";

const text = await readFile("canvas.json", "utf8");
await writeAtomic("canvas.json", JSON.stringify(data)); // 完整快照
await write("新建.txt", "hello", { exclusive: true }); // Bun 写入，只新建
const bunFile = file("video.mp4"); // 需要 Bun.file 能力时
```

- 覆盖保存 JSON/画布/配置用 `writeAtomic`；必须同步时用 `writeAtomicSync`。
- 只新建使用 `exclusive`/`flag: "wx"`，不能“先 exists 再覆盖”。
- HTTP 传输、SDK 持久化、安装备份/回滚等事务留在业务模块，不放进本包。

## 2. `@vidora/i18n` —— 多语言

> 路径：`packages/i18n/`
> 导出：`.`、`./vue`、`./vite`、`./transform`、`./errors`、`./elementPlus`

### 2.1 文件与方法

| 文件 | 主要导出/方法 | 说明 |
| --- | --- | --- |
| `src/index.ts` | `Locale`、`MessageDescriptor`、`supportedLocales`、`normalizeLocale`、`detectLocale`、`isRtlLocale`、`getLocale`、`setLocale`、`subscribeLocale`、`msg`、`translate`、`t`、`escapeMessageText` | 运行时：22 种语言；`normalizeLocale` 处理 `zh-Hans/Hant`、`tl→fil`、`in→id`，并校验文字体系；`msg` 把模板字符串转为 `{ id, values }`；`translate` 用 `IntlMessageFormat` 格式化并回退中文；`subscribeLocale` 通知订阅者。 |
| `src/vue.ts` | `locale`、`setLocale`、`translate`、`t` | Vue 适配：`locale` 是 `shallowRef`，语言变化触发组件更新。 |
| `src/vite.ts` | `i18nPlugin()` | Vite 插件：仅转换 `apps/web/src` 与 `packages/providerWeb`，在 `pre` 阶段调用 `transformSource`。 |
| `src/transform.ts` | `transformSource`、`collectMessages` | 编译期转换：解析 Vue SFC 模板/脚本，只把**明确展示**的中文字符串、属性、对象属性转为 `vidoraTranslate` 调用；比较、键名、用户数据保持原样。 |
| `src/extract.ts` | 顶层脚本 | 抽取中文文案到 `locales/zhCn.json` 与 `messageSources.json`；扫描 Web/Server/Desktop/MCP/FFmpeg/providerWeb，排除提示词、源码、插件自身文案。运行：`bun run --cwd packages/i18n extract`。 |
| `src/elementPlus.ts` | `elementLocales` | Element Plus 语言包映射。 |
| `src/errors.ts` | `messageError(message, options?)` | 创建带 `i18nMessage` 的错误，服务端 `translateError` 可读取。 |
| `src/messageText.ts` | `escapeMessageText` | 转义 `{`/`}` 等消息格式字符。 |
| `src/locales/*.json` | 22 个语言字典 | `zhCn.json` 为中文源；`en/ja/ru/...` 为译文；新增语言需同步 `supportedLocales`、`locales/`、Element Plus、TDesign、dayjs。 |
| `src/elementPlus/*.json` | 22 个 Element Plus 字典 | 组件库文案。 |

### 2.2 约定

- 宿主界面文案可用中文源码，由 Vite 插件转换；动态文案用 `t` / `msg` 标签模板。
- 服务端使用 `lib/i18n.ts` 的请求语言上下文（`AsyncLocalStorage`），不要改全局语言。
- 插件、提示词、预设、模型正文、业务判断值不翻译。
- 修改中文后手动执行 `extract`，再补各语言同名键，保留占位符。
- RTL 语言：`ar`、`fa`、`ur`；界面方向切换，但画布、代码、URL 保持 LTR。

## 3. `@vidora/ffmpeg` —— FFmpeg 封装

> 路径：`packages/ffmpeg/`
> 导出：`.`、`./types`、`./browser`、`./remote`、`./runtime`、`./worker`

| 文件 | 主要导出/方法 | 说明 |
| --- | --- | --- |
| `src/index.ts` | `target`、`build`、`downloadSources`、`getToolStatus(directory, mode, formatError?)`、`installFfmpeg(directory, sourceId, signal, report)` | 平台目标、内置构建清单；查询已下载/系统 FFmpeg 与 ffprobe 版本；下载、校验 SHA-256、临时目录安装、原子替换；15 分钟超时、取消、进度回调。 |
| `src/catalog.ts` | `downloadSources`、`builds` | 下载源（官方/镜像）与各平台构建文件、大小、SHA-256。 |
| `src/runtime.ts` | `createFfmpeg(directory)` | 服务端 fluent-ffmpeg 工厂：路径限制在工作区，防协议/设备路径、Windows 非法名、悬空链接；`input/output/clone/_getArguments` 包装；不修改库全局原型。 |
| `src/remote.ts` | `serializeError`、`executeRemoteFfmpeg` | 服务端执行命令并把事件/结果序列化为远程事件（供 HTTP 流）。 |
| `src/workerClient.ts` | `readVersionInWorker`、`executeFfmpegInWorker` | 在 Worker 中执行 FFmpeg，避免阻塞主进程；版本读取与命令执行。 |
| `src/ffmpegWorker.ts` | `run(message, signal)`、`send(response)` | Worker 入口：执行命令、转发 stdout/stderr/进度、取消后等待子进程退出。 |
| `src/browser.ts` | `createBrowserFfmpeg(directory, signal?)` | 浏览器端 FFmpeg 工厂：把 fluent 链式调用序列化为 HTTP 请求；支持 `input/output/...`、事件流、取消握手；不伪装 Node Stream。 |
| `src/browserTypes.ts` | `chainMethods`、`runMethods`、`queryMethods` | 浏览器代理支持的链式/执行/查询方法列表。 |
| `src/types.ts` | 类型 | `FfmpegFactory`、`FfmpegCommand`、`FfprobeData`、`FfmpegRemoteEvent` 等。 |

## 4. `@vidora/asr` —— 语音识别

| 文件 | 主要方法 | 说明 |
| --- | --- | --- |
| `src/index.ts` | `isBrowserAsrSupported()`、`isBrowserAudioAsrSupported()`、`createBrowserAsr(options?)`、`transcribeBrowserAudio(src, options?)` | 浏览器语音识别：检测 Web Speech API；麦克风实时识别；把音频文件送入识别轨道（不连扬声器、不请求麦克风）；状态回调、错误、取消、30 秒超时。 |

## 5. `@vidora/mcp` —— MCP 服务端与客户端

| 文件 | 主要方法 | 说明 |
| --- | --- | --- |
| `src/index.ts` | `createMcpRouter(options)` | MCP HTTP 路由：工具列表/调用、资源、鉴权、错误翻译；与宿主工具上下文集成。 |
| `src/client.ts` | `mcpServerSchema`、`getMcpError`、`connectMcpServer(server)` | MCP 客户端：连接 HTTP/stdio 服务器，列出工具，关闭连接；错误归一化。 |
| `src/stdio.ts` | `main()` | stdio 入口：从宿主获取配置，建立 MCP 服务，处理退出。 |
| `src/skill.d.ts` | 类型声明 | MCP 技能资源类型。 |

## 6. `@vidora/plugin-server` —— 插件服务桥

| 文件 | 主要方法 | 说明 |
| --- | --- | --- |
| `src/index.ts` | `createPluginServer(transport, options?)` | 插件侧服务：路由注册、HTTP 请求处理、WebSocket、事件通知、错误、取消、停止。 |
| `src/client.ts` | `createServerClient(serviceUrl, options?)` | 宿主/插件客户端：`request`、`ws`、`getUrl`、错误上报、清理。 |
| `src/protocol.ts` | `pluginServerLimits`、`validateSocketClose`、`bytesToBase64`、`base64ToBytes`、`encodeSocketData`、`decodeSocketData`、`readBody`、`normalizeServicePath`、`matchServicePath` | 协议：消息大小限制、Socket 关闭码、Base64、请求体读取、路径规范化/匹配。 |
| `src/vue.ts` | `pluginServerKey`、`reactivePluginServer`、`usePluginServerFactory`、`usePluginServer` | Vue 注入：把插件服务转为响应式对象，供组件使用。 |

## 7. `@vidora/startup` —— 原生启动画面

| 文件 | 主要方法 | 说明 |
| --- | --- | --- |
| `src/index.ts` | `showNativeSplash(assetDir, onClose)` | 按平台选择 macOS/Windows 启动画面；返回 `{ close }`。 |
| `src/macSplash.ts` | `showMacSplash(assetDir, onClose)` | macOS 原生窗口 + 位图绘制；加载 dylib、逐帧绘制、关闭。 |
| `src/windowsSplash.ts` | `showWindowsSplash(assetDir, onClose)` | Windows 分层透明窗口、任务栏关闭、Alt+F4、首帧准备、置顶。 |
| `src/windowsSplashWorker.ts` | `onMessage`、`close` | Windows 启动画面 Worker：在窗口线程释放 GDI/动画资源。 |
| `src/splashPlayer.ts` | `createSplashPlayer(assetDir, width, height, pixels)` | 启动动画播放器：解析启动资源、按时间绘制、结束填充。 |
| `native/macSplash.m` | Objective-C | macOS 原生启动窗口。 |
| `scripts/buildMac.ts` | 顶层脚本 | 下载/校验 ThorVG 源码并编译 macOS 启动库。 |
| `assets/startup.json`、`assets/mac*`、`assets/windowsX64` | 资源 | 启动动画数据与各平台二进制。 |

## 8. `@vidora/model-icons`

| 文件 | 主要方法 | 说明 |
| --- | --- | --- |
| `src/getModelIcon.ts` | `getModelIcon(model)` | 根据模型 ID/家族返回品牌图标；处理同名品牌与特殊映射。 |
| `src/modelIcon.vue` | 组件 | 模型图标渲染。 |
| `src/index.ts` | 再导出 | 包入口。 |

## 9. `@vidora/providers` —— 供应商类型契约

| 文件 | 内容 | 说明 |
| --- | --- | --- |
| `types.d.ts` | `ModelType`、`ProviderModel`、`ProviderContext`、`MediaRequest`、`MediaInput`、`MediaAsset`、`ProviderTools`、`ProviderDefinition`、`VideoRetakeCapability` 等 | 媒体/文本提供方的类型契约：模型能力（尺寸、比例、时长、语音、重拍）、请求输入、任务数据、工具（FFmpeg/图片处理/文件）、价格/余额、错误。 |
| `index.ts` | `Provider`、`ProviderVideoRetakeCapability`、`ProviderPrice`、`ProviderPriceRequest`、`ProviderPriceReference`、`ProviderBalance`、`ProviderTools`、`ProviderTaskData`、`AudioConvertOptions` | 从 `types.d.ts` 提取的便捷类型别名。 |

> 供应商源码由用户导入或在线渠道获取，内置目录不保存静态预设。运行时在独立 VM 中执行，直接调用终端需用户确认。

## 10. `@vidora/provider-web` —— 供应商编辑器共享组件

| 文件 | 主要方法 | 说明 |
| --- | --- | --- |
| `providerEditor.vue` | `modelTypeLabel`、`applyDescription`、`loadPresets`、`selectPreset`、`retryPreset`、`stopPresetRequests`、`readSourceFile`、`currentConfig`、`inspectSource`、`editModel`、`saveTextModel`、`saveMediaModel`、`saveProvider`、`stopInspection`、`closeEditor` | 供应商编辑器：源码导入、模型列表、能力字段、预设、检查、保存。 |
| `modelEditorDialog.vue` | `createDraft`、`confirmModel` | 模型编辑对话框。 |
| `formCreate.ts` | `copyProviderRules` | 复制 form-create 规则。 |
| `providerTypes.ts` | 类型 | 编辑器模型/提供方类型。 |
| `types.ts` | 类型 | 共享类型。 |
| `env.d.ts` | 声明 | Vue/环境声明。 |

## 11. `@vidora/assets`

品牌资源目录：`logo.svg`、`logo.ico`、`logo.iconset/*`（macOS 图标）。Tauri 桌面图标位于 `apps/desktop/src-tauri/icons/`。无运行时代码。

## 12. 内置文件扩展 `packages/ext/*`

文件扩展是文档面板的编辑器插件，构建为 MF2 ESM，由宿主共享 Vue、Element Plus 等依赖。

### 12.1 `ext/txt` —— 纯文本编辑器

| 文件 | 方法/导出 | 说明 |
| --- | --- | --- |
| `src/index.ts` | 默认导出 `defineExt` | 扩展定义：id、显示名、后缀 `txt`、文本资源、加载组件。 |
| `src/index.vue` | `updateText(event)`、`openSearch(replace)`、`findNext(direction)`、`replaceCurrent()`、`replaceAll()`、`onKeydown(event)` | 文本编辑：搜索/替换、大小写不敏感但保留原文索引、CRLF 保留、键盘快捷键。 |
| `src/metadata.ts` | 默认导出 | 构建元数据（名称、版本、作者、配置）。 |
| `viteConfig.ts` | 默认导出 | 使用 `@vidora/ext-scaffold` 构建 MF2。 |

### 12.2 `ext/md` —— Markdown 富文本编辑器

| 文件 | 方法/导出 | 说明 |
| --- | --- | --- |
| `src/index.ts` | 默认导出 | 扩展定义（`md`/`markdown`）。 |
| `src/index.vue` | `updateSource`、`setMode`、`handleShortcut`、`imageFiles`、`pasteImages`、`dragImages`、`dropImages`、`queueImages`、`setTextStyle`、`editTable`、`openSearch`、`editLink`、`insertContent`、`copyMarkdown` | 富文本/源码双模式；只重写变化的块，保留原文空白、换行、技能头部；图片粘贴/拖拽；表格/链接/搜索；复制 Markdown。 |
| `src/markdownContent.ts` | `resolveMarkdownPath`、`captureSourceBlocks`、`mergeSourceBlocks`、`joinSourceBlocks`、`markdownDom`、`loadMarkdownImage` | 块级原文捕获/合并/拼接；图片路径解析与加载；HTML 代码保护。 |
| `src/markdownExtensions.ts` | `resolveDocumentPath`、`parseMarkdownContent`、`markdownExtensions`、`serializeBlocks` | TipTap 扩展集：任务列表、表格、图片、上下标、对齐、查找替换；块级序列化保持紧凑表格。 |
| `src/metadata.ts`、`viteConfig.ts` | 默认导出 | 构建元数据与配置。 |

### 12.3 `ext/image` —— 图片查看器

| 文件 | 方法 | 说明 |
| --- | --- | --- |
| `src/index.vue` | `imageLoaded(event)`、`changeZoom(factor)`、`onWheel(event)` | 图片缩放/适应/滚轮；加载状态。 |
| `src/index.ts`、`metadata.ts`、`viteConfig.ts` | 默认导出 | 扩展定义与构建。 |

### 12.4 `ext/media` —— 音视频播放器

| 文件 | 方法 | 说明 |
| --- | --- | --- |
| `src/index.vue` | `stopPlayback()` | 音频/视频预览、切换文件时停止播放、释放资源。 |
| `src/index.ts`、`metadata.ts`、`viteConfig.ts` | 默认导出 | 扩展定义与构建。 |

### 12.5 `ext/canvasNode` —— 画布节点文档

| 文件 | 方法 | 说明 |
| --- | --- | --- |
| `src/index.vue` | `mountNode()`、`activate()`、`deactivate()` | 在文档面板中挂载画布节点的自定义文档视图；激活/失活时暂停/恢复。 |
| `src/index.ts`、`metadata.ts`、`viteConfig.ts` | 默认导出 | 扩展定义（`resourceKind: "canvasNode"`）与构建。 |

### 12.6 构建约定

- 每个扩展由 `viteConfig.ts` 调用 `createExtConfig`，前端资源输出到 `build/mfPlugins/ext/<name>/`，配置元数据输出到 `build/pluginMetadata/ext/<name>/plugin.json`。
- 资源分块及样式由 Web 同源提供；图标只能是 HTTP(S) 或图片 data URL。
- `defineExt` 校验 id（`ext-` + 小驼峰）、显示名、后缀、配置规则数量、加载函数。
- 扩展可以声明 `text: true` 表示资源是文本；`resourceKind` 决定打开文件还是画布节点。

# 03 前端应用 apps/web

> 路径：`apps/web/`
> 技术：Vue 3.5、Vite 8、TypeScript、Pinia、Vue Router、Element Plus、、TipTap、Three.js、Artplayer、Dockview
> 入口：`index.html` → `src/main.ts` → `src/bootstrap/creation.ts` → `src/App.vue`

## 1. 启动与整体结构

```mermaid
graph TD
  Main[main.ts] --> Boot[bootstrap/creation.ts]
  Boot --> Settings[stores/settings.ts loadSettings]
  Boot --> Pinia[Pinia + persistedstate]
  Boot --> Router[router/index.ts]
  Boot --> PluginHost[lib/pluginServer.ts]
  Router --> Home[pages/home/index.vue]
  Router --> Workspace[pages/workspace/index.vue]
  Workspace --> Canvas[panels/canvas/canvasHost.vue]
  Workspace --> Document[panels/document/index.vue]
  Workspace --> Agent[components/agent/index.vue]
  Workspace --> SettingsDialog[components/settings/index.vue]
```

| 文件 | 行数 | 方法/导出 | 说明 |
| --- | ---: | --- | --- |
| `main.ts` | 71 | `initialize()` | 应用引导：初始化 i18n、主题、RTL；`createCreationApp()` 后挂载；桌面端通过 Tauri `invoke("app_ready")` 通知主窗口就绪并关闭 splash；失败时渲染 Element Plus 错误页并给出重试/更新入口。 |
| `App.vue` | 224 | `preventPageZoom(event)`、`preventPageZoomShortcut(event)`、`registerAppearance()`、`useDesktopMenu()` | 根组件：Element Plus 语言提供器、桌面标题栏与菜单、路由过渡、工作区加载遮罩、工作区选择器、插件引导、FFmpeg 提示、sidecar 退出提示；全局禁用浏览器缩放但保留画布缩放；主题切换圆形扩散动效。 |
| `bootstrap/creation.ts` | 32 | `createCreationApp()` | 并行加载根组件、路由、设置、语言、下载、桌面协议、自动更新；先 `loadSettings()`，再创建 Vue 应用、Pinia、路由、插件服务宿主；挂载卸载钩子。 |
| `router/index.ts` | 24 | 默认路由实例 | Hash 路由：`/`→`/home`；`/home` 首页；`/canvas`→`/workspace`；`/workspace` 在无项目时重定向首页。 |
| `types/components.d.ts` | 152 | 自动生成声明 | `unplugin-vue-components` 生成的组件/图标类型声明，不手改。 |
| `assets/main.scss` | — | 全局样式 | 主题变量、基础排版、滚动条、RTL 适配。 |
| `assets/languageFlags.svg` | — | 静态资源 | 语言选择旗帜。 |

### 1.1 运行模式判断

`lib/platform.ts` 从 URL 参数读取 `desktop=1`、`immersiveTitlebar=1`、`simulatePlatform`：

- `actualPlatform`：真实平台（桌面/Windows/macOS），原生调用始终使用它。
- `isDesktop` / `isWindows` / `isMac`：可被 `simulatePlatform` 覆盖，仅用于前端分支。
- `desktopWindowMenu`：Windows/Linux 桌面使用应用内窗口按钮。
- `setPlatformSimulation(value)`：写入 URL 并刷新，仅开发调试用。

## 2. 状态管理（Pinia）

| 文件 | 导出/方法 | 说明 |
| --- | --- | --- |
| `stores/settings.ts` | `settings`、`settingsStorage`、`defaultUiSettings`、`uiSettings`、`updateUiSettings`、`generalSettings`、`updateGeneralSettings`、`customProviders`、`modelChoices`、`refreshModelChoices`、`loadSettings`、`saveSettings`、`agentNodeToolPermissions` | 全局设置中心。启动时 `GET /api/settings/get`；深度监听自动保存（同步 flush、串行队列、409 冲突提示）；UI 主题/语言/字号/圆角、通用设置（节点菜单、快捷键、连线动画）、自定义文本供应商、模型列表；保存成功后失效模型缓存并广播 `vidora:provider-config-changed`。 |
| `stores/workspace.ts` | `useWorkspaceStore`、`addProject`、`openProject`、`addScene`、`renameScene`、`removeScene`、`renameProject`、`removeProject` | 项目与白模场景列表。项目持久化到 `localStorage` 的 `vidora.projectList`；`addProject` 先调用 `/api/workspaces/check` 获取规范目录；`pendingAgentMessage` 用于首页把创作请求带入新项目；场景列表与普通项目分开。 |
| `stores/developer.ts` | `useDeveloperStore` | 开发者模式确认状态，持久化到 `vidora.developer`。 |
| `stores/desktopUpdate.ts` | `desktopAutoUpdate`、`desktopUpdateSnapshot`、`desktopUpdateAction`、`desktopUpdateChecking`、`desktopUpdateError`、`hasDesktopUpdate`、`registerDesktopAutoUpdate`、`startDesktopUpdate`、`offerDesktopUpdateInstall`、`runDesktopUpdate` | 桌面更新状态机：读取/检查/下载/应用；下载进度；15 分钟空闲检查；关于页关闭不取消更新。 |

## 3. `lib/` 前端工具

| 文件 | 主要方法 | 说明 |
| --- | --- | --- |
| `lib/workspaceFiles.ts` | 默认 `useWorkspaceFiles(directory?)`；`list`、`read`、`readText`、`readTextSnapshot`、`readJson`、`write`、`writeTextSnapshot`、`writeJson`、`rename`、`copy`、`reveal`、`remove`、`mkdir`、`importImage`、`cloneProject`、`exportZip`、`acquireUrl` | 工作区文件统一入口（`/api/workspaces/files/*`）。支持固定目录、ref/getter、当前项目目录；`acquireUrl` 共享 Blob URL 并引用计数释放；文本读写支持 revision/编码；写入默认覆盖，第三参 `exclusive` 只新建；所有错误原样抛出。 |
| `lib/http.ts` | 默认 `http<T>(config)` | 受限 Axios 封装：URL 必须是 `/api/<segment>...`；25s 超时；统一 `{ code, data, message }` 解包；错误带 `status`；取消请求原样抛出。 |
| `lib/i18n.ts` | `registerApiLanguage(client)`、`registerLanguage()`、`markdownLocale`、`chatLocale` | 请求拦截器为同源 `/api` 加 `Accept-Language`；语言变化同步 `<html lang/dir>`；Markdown 控件与 TDesign Chat 文案字典（只翻译控件，不翻译正文）。 |
| `lib/canvasShortcuts.ts` | `defaultCanvasShortcuts`、`canvasShortcutFields`、`normalizeShortcut`、`getShortcutBindings`、`isModifierShortcut`、`isShortcutAllowed`、`shortcutFromEvent`、`shortcutMatches`、`shortcutPressed`、`shortcutLabel` | 画布快捷键模型：默认绑定、字段定义、规范化、冲突判断、键盘事件匹配、按已按下 code 集合判定、可读标签。 |
| `lib/clipboard.ts` | `readClipboardText`、`readClipboardImage`、`readClipboardFiles`、`writeClipboardImage`、`writeClipboardText` | 浏览器剪贴板读写；桌面端使用 `@tauri-apps/plugin-clipboard-manager`；图片转 PNG/Base64。 |
| `lib/desktopMenu.ts` | `useDesktopMenu(page, picker)` | 桌面原生菜单：菜单项、最近项目、窗口动作；目录选择器与离开守卫；快捷键；监听 `vidora:desktop-menu` 事件。 |
| `lib/desktopProtocol.ts` | `registerDesktopProtocol()` | 监听 `vidora:install-plugin`，展示安装确认（类型、文件名、URL），确认后调用 `/api/plugins/install`。 |
| `lib/mcpControl.ts` | `registerWorkspaceControl`、`waitForControlValue`、`useMcpControl` | 前端作为 MCP 控制端：注册画布控制能力、长轮询/事件流、执行调用、回传结果；`Authorization` 使用桌面令牌，MCP 令牌放在 `x-vidora-mcp-token`；隐藏鉴权头值。 |
| `lib/notification.ts` | `getNotificationPermission`、`requestNotificationPermission`、`readNotificationPermission`、`showNotification` | 浏览器/桌面通知权限与发送；桌面转原生通知。 |
| `lib/pluginServer.ts` | `createPluginServerHost()` | 插件服务宿主：建立到 `/api/pluginServer` 的连接、事件流、消息收发、页面隐藏重连；为插件提供 `createServer`。 |
| `lib/pluginInstallConfirmation.ts` | `pluginTypeLabels`、`confirmProviderTerminal`、`withTerminalConfirm`、`confirmPluginInstall` | 插件安装确认弹窗；提供方源码含终端调用时二次确认；`withTerminalConfirm` 包装执行。 |
| `lib/providerBilling.ts` | `providerBalances`、`refreshProviderBalance`、`useProviderBalances` | 媒体供应商余额：批量查询、SSE 订阅、分批刷新、失败重试、插件安装后刷新。 |
| `lib/saveFile.ts` | `saveFile`、`registerDownloads` | 保存文件：桌面走原生另存为，浏览器用下载；捕获带 `download` 的链接并交给桌面保存。 |
| `lib/shiki.ts` | 重导出 | 把 `shiki` 指向本地按需打包入口，减少体积。 |
| `lib/agentControl.ts` | `onAgentStopped(listener)`、`stopAgent(directory, runIds)` | 跨组件停止 Agent：调用 `/api/agent/stop`，广播停止事件。 |
| `lib/appearance.ts` | `registerAppearance()` | 主题/字号/圆角/主色应用；监听系统主题变化；返回清理函数。 |

## 4. 通用组件

### 4.1 Agent 对话

| 文件 | 行数 | 主要方法 | 说明 |
| --- | ---: | --- | --- |
| `components/agent/index.vue` | 500 | `showConversation`、`openBackground`、`loadHistory`、`selectConversation`、`stopProject` | 手动关闭聊天窗口后，运行中的会话仍有恢复入口，可跳待确认卡或原画布。对话内「移至后台」不关闭窗口。 |
| `components/agent/conversation.vue` | 1026 | `applyQueue`、`receiveEvent`、`submitMessage`、`sendQueuedMessage`、`stopMessage`、`sendCanvasResult` | 优先读原 NDJSON 流；重连时恢复会话及版本化文件变更，跨轮次或缺少记录时补一次完整文件树刷新。其他页面已认领时显示等待回执，不接管操作；回执可重传，操作不重跑。 |
| `components/agent/replyStream.ts` | 197 | `createReplyStream(reply)`、`createConversationStream(messages)` | 归并 `text/thinking/tool/question/retry`；思考默认收起，保留手动展开状态。 |
| `components/agent/conversation/messageInput.vue` | 1015 | `submitDraft`、`fillPrompt`、`editMessage`、`restoreEditingDraft`、`cancelEdit`、`captureMentionInsertion` | 消息输入：XSender 富文本、`@` 提及、技能选择、附件（文件/粘贴/拖拽）、输入框高度拖拽。行首或空白后的 `@`（也支持 `＠`）触发引用；以原生输入事件区分组词和提交，已提交的触发符不再被 XSender 残留的组词标记拦截。画布节点右键「引用」在输入法提交后插入：有有效光标则原位插入，否则追加到末尾。 |
| `components/agent/conversation/messageList.vue` | 697 | `measureMessage`、`messageParts`、`moveToBackground`、`showLatest` | 「移至后台」将本轮非交互执行过程收进胶囊；展开后整组共用浅色背景，无逐行分隔线。日志、思考和工具详情随消息列表纵向滚动；正文、错误和确认卡不收，展开项可按顺序吸顶、独立收起。 |
| `components/agent/conversation/useVoiceInput.ts` | 247 | `useVoiceInput()` | AI 对话语音转文字。点麦克风开始，点麦克风或停止键结束；也支持长按输入框、松开结束。转写只回填草稿，需手动发送；Esc 取消。 |
| `components/agent/menu.vue` | 394 | `selectConversation`、`selectSubAgent`、`editName`、`saveName`、`renameHistory` | 对话历史菜单：父/子会话、重命名、切换。 |
| `components/agent/skillMenu.vue` | 213 | `closeMenu`、`selectSkill`、`handleKeydown` | 技能选择菜单：搜索、键盘导航、插入技能指令。 |
| `components/agent/mentionMenu.vue` | 493 | `openMenu`、`closeMenu`、`changeScope`、`goBack`、`loadList`、`loadMore`、`chooseRow`、`confirmOutputs`、`handleKeydown`、`updatePopupPosition` | `@` 提及菜单：画布/节点/输出/素材范围、分页、键盘导航、位置跟随。 |
| `components/agent/mentionSources.ts` | 70 | `useMentionSources(getDirectory)` | 加载提及来源（画布、节点、素材），带取消与缓存。 |
| `components/agent/mentionText.ts` | 28 | `mentionName`、`mentionThumbnailProps`、`mentionParts`、`mentionPlainText` | 提及文本解析：显示名、缩略图属性、富文本分段、纯文本化。 |
| `components/agent/mentionContent.vue` | 130 | `sourceLabel`、`preview`、`removeSelected` | 提及内容卡片：来源标签、预览、移除。 |
| `components/agent/mentionThumbnail.vue` | 68 | — | 提及缩略图（图片/视频/音频/文本图标）。 |
| `components/agent/attachmentList.vue` | 22 | — | 附件列表。 |
| `components/agent/attachmentPreview.vue` | 220 | — | 附件预览（图片、文本、音频、视频）。 |
| `components/agent/textAttachments.ts` | 19 | `createPastedTextFile`、`readTextAttachment` | 粘贴文本转附件、读取附件文本（工作区路径或 File）。 |
| `components/agent/toolMessage.vue` | 190 | `formatToolData(value)` | 工具调用卡片：参数/结果格式化、错误态和工具渲染组件。后台日志中的状态右对齐，工具渲染内容放在对应工具下方。 |
| `components/agent/nodeToolsDialog.vue` | 214 | `fieldErrorMessage`、`updateToolNames`、`saveConfig` | 节点工具权限配置弹窗。 |
| `components/agent/marketInstallApproval.vue` | 41 | `answer(approved)` | 市场安装审批卡片。 |
| `components/agent/contextUsage.vue` | 83 | — | 上下文用量环。 |
| `components/agent/types.ts` | 44 | 类型 | `AgentConversation`、`OpenConversation`、`AgentAttachment` 等前端类型。 |

### 4.2 设置

| 文件 | 主要方法 | 说明 |
| --- | --- | --- |
| `components/settings/index.vue` | `openPanel(id)` | 设置容器：左侧分类、右侧面板、按需加载；暴露 `openPanel` 给工作区菜单。 |
| `components/settings/installPluginFile.ts` | `installPluginFile(type, file, force)` | 读取文件 → 调用对应安装接口；统一错误信息。 |
| `components/settings/ffmpegRequired.vue` | — | FFmpeg 缺失提示与下载入口；用户取消后保留失败结果。 |
| `settings/panels/general/index.vue` | `refreshNotificationPermission`、`authorizeNotifications` | 通用设置：主题、语言、字号、圆角、通知、启动动画、快捷键、节点菜单、扩展关联。 |
| `settings/panels/general/ui.vue` | `changeColor`、`captureThemeClickPoint`、`changeTheme` | 外观：主色、明暗主题、字号、圆角；主题切换扩散坐标。 |
| `settings/panels/general/keyInput.vue` | `capture`、`finishModifiers`、`cancelRecording`、`commitInput`、`setBinding` | 快捷键录制输入框。 |
| `settings/panels/general/canvasShortcuts.vue` | `changeBindMode`、`setShortcut`、`resetShortcuts` | 画布快捷键列表与重置。 |
| `settings/panels/general/nodeMenuSettings.vue` | `visit`、`itemHeight`、`canPlace`、`selectItem`、`setEditingVisible`、`focusName`、`startDrag`、`endDrag`、`getDropTarget`、`previewDrop`、`dropItem`、`leaveBoard`、`moveEntry`、`saveMenu`、`setVisible`、`addGroup`、`renameItem`、`removeGroup`、`resetMenu`、`loadNodes`、`refreshInstalled` | 节点菜单可视化编辑：拖拽排序、分组、显隐、重命名、从已安装节点恢复默认。 |
| `settings/panels/general/extensionAssociationsDialog.vue` | `save(suffix, id)` | 文件扩展与后缀关联。 |
| `settings/panels/languageModel/index.vue` | `getProviderVersion`、`openProvider`、`downloadProvider`、`deleteProvider` | 文本供应商列表：添加、编辑、下载、删除。 |
| `settings/panels/languageModel/addCustomProviderDialog.vue` | `resetForm`、`addRequestHeader`、`getProviderHeaders`、`fetchModels`、`addSelectedModels`、`addManualModel`、`getReasoningMode`、`setReasoningMode`、`hasReasoningLevel`、`getReasoningValue`、`setReasoningLevel`、`setReasoningValue`、`addProvider` | 自定义文本供应商：协议、Base URL、请求头、拉取模型、推理等级映射。 |
| `settings/panels/mediaModel/index.vue` | `refreshInstalled`、`loadProviders`、`openAdd`、`editProviderCode`、`editProvider`、`downloadProvider`、`fetchModels`、`deleteProvider`、`saveProviderItem` | 媒体供应商列表与源码编辑入口。 |
| `settings/panels/mediaModel/addCustomProviderDialog.vue` | `loadSource`、`openAgent`、`useGeneratedSource`、`readSourceFile`、`addProvider`、`copyPrompt` | 添加媒体供应商：导入源码、AI 生成器、提示词复制。 |
| `settings/panels/mediaModel/editProviderDialog.vue` | `testModel`、`modelTags`、`editModel`、`confirmModel`、`saveModels` | 媒体供应商模型编辑：标签、测试、能力字段。 |
| `settings/panels/mediaModel/providerAgentDialog.vue` | `canOperateBrowser`、`browserHint`、`useSource`、`downloadSource`、`copyText` | 媒体提供方 AI 生成器（单 Agent + 浏览器）。 |
| `settings/panels/mediaModel/providerTestPanel.vue` | `showError`、`addReferences`、`removeReference`、`buildRequest`、`abort`、`collectSecrets`、`clearResults`、`receive`、`run`、`stop`、`sendFeedback`、`redact`、`reset` | 提供方测试面板：构造请求、流式结果、参考文件、结果脱敏、反馈。 |
| `settings/panels/mediaModel/providerPrompt.ts` | `providerPrompt` | 媒体提供方生成提示词模板。 |
| `settings/panels/mcp/index.vue` | `errorMessage`、`refreshStatus`、`setEnabled`、`savePort`、`copyConfig`、`copyText`、`handleSkill`、`readSkill` | MCP 设置：开关、端口、HTTP/stdio 配置复制、技能下载。 |
| `settings/panels/network/index.vue` | `readForm`、`errorMessage`、`testNetwork`、`saveNetwork` | 网络/代理设置与连通性测试。 |
| `settings/panels/personalization/index.vue` | `isDirty`、`getDocumentError`、`errorMessage`、`loadDocument`、`reloadDocument`、`saveDocument`、`setMemoryEnabled`、`readMemory`、`viewMemory`、`saveMemory`、`deleteMemory`、`refreshDocument` | 个性化：`agents.md`、`memory.md` 编辑，revision 冲突、记忆开关。 |
| `settings/panels/plugins/index.vue` | `refreshInstalled`、`canViewPlugin`、`openPlugin`、`canConfigurePlugin`、`hasMissingConfig`、`applySearch`、`errorMessage`、`copyCard`、`canEditPlugin`、`installFile`、`exportPlugin`、`updatePlugin` | 插件管理：安装/导出/启用/卸载、配置红点、搜索、开发者编辑。 |
| `settings/panels/plugins/ffmpeg.vue` | `errorMessage`、`formatBytes`、`stopReading`、`pollProgress`、`refreshStatus`、`updateConfig`、`submitDownload` | FFmpeg 状态、下载源、进度、取消。 |
| `settings/panels/plugins/mcpServers.vue` | `errorMessage`、`openEditor`、`finishImport`、`parseRecord`、`serverFromForm`、`saveServer`、`testConnection`、`setEnabled`、`removeServer` | 外部 MCP 服务器增删改查/测试/启用。 |
| `settings/panels/plugins/mcpImportForm.vue` | `errorMessage`、`selectFile`、`readUserConfig`、`importServers` | 从 Cursor/Claude 等客户端配置导入 MCP。 |
| `settings/panels/plugins/pluginConfigDialog.vue` | `saveConfig()` | 插件配置表单（form-create 规则）。 |
| `settings/panels/plugins/skillEditorDialog.vue` | `loadFiles`、`errorMessage`、`selectFile`、`handleNodeClick`、`allowDrag`、`parentOf`、`allowDrop`、`handleNodeDrop`、`createFile`、`close`、`save` | 技能文件树编辑：附属文件增删、同目录排序、保存。 |
| `settings/panels/plugins/a2aSettingsDialog.vue` | `errorMessage`、`load`、`applySettings`、`save` | 团队 A2A 设置。 |
| `settings/panels/plugins/agentConnectDialog.vue` | `connect()` | 连接远程 Agent/团队。 |
| `settings/panels/plugins/agentEditorDialog.vue` | `errorMessage`、`selectFile`、`close`、`save` | 团队文件编辑。 |
| `settings/panels/plugins/types.ts` | 类型 | 插件面板类型。 |
| `settings/panels/developer/index.vue` | `confirmDeveloper`、`readStorage`、`saveStorage`、`importStorage`、`exportStorage`、`loadStorage`、`editStorage`、`writeStorage`、`installFile`、`installUrl`、`installPlugin`、`openDevTools` | 开发者面板：localStorage 查看/编辑/导入导出、强制安装、DevTools。 |
| `settings/panels/developer/providerDebugDialog.vue` | `showError`、`readSource`、`refreshProvider`、`selectFile`、`picker`、`refreshFile`、`install`、`reset` | 媒体提供方源码调试。 |
| `settings/panels/developer/systemPromptDialog.vue` | `loadPrompt`、`save` | 系统提示词编辑。 |
| `settings/panels/about/index.vue` | `openUpdate`、`saveGithubCredential`、`saveAutoUpdate`、`getUpdateError`、`formatBytes`、`runUpdate` | 关于页：版本、更新通道、GitHub 令牌、自动更新、检查/下载/安装、失败详情。 |
| `settings/panels/plugins/*.scss` | — | 供应商列表/对话框样式。 |

### 4.3 其他公共组件

| 文件 | 主要方法 | 说明 |
| --- | --- | --- |
| `components/desktopTitlebar.vue` | `entries`、`recordEditor`、`selectMenu`、`receiveState`、`sendClick` | 桌面标题栏：菜单、编辑状态记录、窗口最小化/最大化/关闭。 |
| `components/desktopQuit.vue` | `finish`、`cancel`、`focusCancel`、`confirmQuit` | 退出确认：保存/关闭流程。 |
| `components/desktopPluginGuide.vue` | — | 首次桌面插件安装引导。 |
| `components/languageSelect.vue` | `changeLanguage`、`focusSelected`、`focusLanguage`、`navigateLanguages`、`closePopover` | 语言选择器（搜索、键盘导航、RTL 标记）。 |
| `components/loadingPage.vue` | `updateMotionPreference`、`finishDrawing`、`finishFilling` | 启动动画：Logo 描边/填充、网格入场、减少动态偏好。 |
| `components/videoPlayer.vue` | `pause`、`handleKeydown`、`destroyPlayer`、`pauseInactive` | Artplayer 播放器封装；销毁时释放媒体；失活暂停。 |
| `components/modelPopover.vue` | — | 模型选择浮层（能力、上下文、推理等级）。 |
| `components/singleAgentDialog.vue` | `changeStatus`、`reportError`、`closeSession`、`ensureSession`、`executeClientTool`、`sendResult`、`send`、`control`、`pause`、`resume`、`stop`、`copyMessage`、`updateFollowing`、`handleInputKeydown`、`reset` | 单 Agent 对话框（设置页生成器）：会话、流事件、客户端工具、暂停/恢复/停止。 |
| `components/messageMarkdown.vue` | `renderImage`、`keepChunk`、`isDefinition`、`renderLink`、`resolveImageReferences`、`collect`、`resolve` | Markdown 渲染：图片/链接渲染器、代码块流式合并、引用定义处理。 |
| `components/markdownImage.vue` | `handleLoad`、`handleError` | Markdown 图片加载/失败占位/尺寸。 |
| `components/markdownOverlays.ts` | `withOverlayLayer(component, isAlert)`、`handleEscape` | 为 Markdown 浮层分配 z-index，Esc 只关最上层。 |

## 5. 首页

| 文件 | 行数 | 主要方法 | 说明 |
| --- | ---: | --- | --- |
| `pages/home/index.vue` | 424 | `openSettingsPanel`、`showSection`、`enterWorkspace`、`openProject`、`createProject` | 首页外壳：分区切换、设置、进入工作区、打开/新建项目；把首页输入的创作请求传给工作区。 |
| `pages/home/bg.vue` | 258 | `sampleLogo`、`resize`、`updateScrollPoints`、`draw`、`tick`、`syncAnimation`、`updateColor` | Canvas 动态背景：Logo 粒子、滚动联动、主题色。 |
| `pages/home/workspacePicker.vue` | 190 | `chooseDirectory`、`loadDirectory`、`manageEntry`、`confirmDirectory` | 工作目录选择器：浏览、新建/重命名/删除目录、确认；桌面原生选择。 |
| `pages/home/pages/home/index.vue` | 495 | `typePlaceholder`、`submit`、`pasteAttachments`、`selectAttachments`、`clearAttachmentDrag`、`dragEnterAttachments`、`dragOverAttachments`、`dragLeaveAttachments`、`dropAttachments`、`addAttachments`、`restoreAttachment` | 首页创作区：提示词轮播占位、提交到新项目、附件（粘贴/选择/拖拽）。 |
| `pages/home/pages/projects/index.vue` | 88 | `exportProject`、`renameProject` | 项目列表：导出 ZIP、重命名、最近项目。 |
| `pages/home/pages/projects/projectCard.vue` | 136 | — | 项目卡片（封面、名称、路径、打开）。 |
| `pages/home/pages/projects/projectCover.vue` | 81 | — | 项目封面读取与回退图标。 |
| `pages/home/pages/projects/projectLaunchCard.vue` | 83 | — | 新建项目卡片。 |
| `pages/home/pages/assets/index.vue` | 21 | — | 全局素材库面板入口。 |
| `pages/home/pages/trumanMap/index.vue` | 567 | `createScene`、`renameScene`、`generate` | 白模场景首页：新建/打开场景、重命名列表项、按描述生成预演；加载 Three 运行时。 |
| `pages/home/pages/trumanMap/sceneProject.vue` | 178 | `showError`、`saveProject`、`saveAssets`、`supportsProject`、`sendRequest`、`call` | 把工作区文件夹作为 TrumanMap 独立项目打开：场景路径、素材导出、首条 Agent 请求、保存排队。 |
| `pages/home/pages/trumanMap/stageScene.vue` | 249 | `person`、`streetLamp`、`tree`、`car`、`project`、`reach`、`corner` 等 | 首页 3D 场景缩略预览：程序化人物/路灯/树/车、相机投影与裁剪。仅用于静态装饰。 |

## 6. 工作区外壳

| 文件 | 行数 | 主要方法 | 说明 |
| --- | ---: | --- | --- |
| `pages/workspace/index.vue` | 565 | `preventSideButtonNavigation`、`openSettingsPanel`、`setDocumentPanel`、`checkDirectory`、`flushSave`、`switchPanel`、`readDocumentNode`、`readDocumentNodes`、`focusDocumentNode`、`mountDocumentNode`、`resolveDocumentNodeFile`、`observeDocumentNode`、`flushDocumentNodes`、`performFileAction`、`saveDocumentNode` | 工作区外壳：画布/文档切换、Agent 浮动面板、设置、离开守卫、文档节点桥接、文件操作、保存协调、鼠标侧键拦截。 |
| `components/workspaceMenu.vue` | 63 | `exitProject` | 左上角项目菜单：返回首页、设置、退出项目。 |
| `components/floatingAgent.vue` | 266 | `movePanel`、`resizeAnchor`、`resizeLimit`、`resizePanel`、`resizeWithKeyboard`、`startMenuMove`、`startInteraction`、`moveInteraction`、`stopInteraction`、`resizeViewport` | 可拖动/缩放的 Agent 面板；宽度变化通知父级；键盘调整。 |
| `canvasFile.ts` | 53 | `getCanvasAssetDirectories`、`isCanvasFile` | 判断工作区文件是否为画布 JSON；提取画布引用的素材目录。 |

## 7. 画布面板

| 文件 | 行数 | 主要方法 | 说明 |
| --- | ---: | --- | --- |
| `panels/canvas/canvasHost.vue` | 431 | `setInstance`、`canonicalCanvasPath`、`ensureCanvas`、`activateCanvas`、`focusDocumentNode`、`mountDocumentNode`、`observeDocumentNode`、`resolveDocumentNodeFile`、`readDocumentCanvases`、`readDocumentNodes`、`resolveCanvasContext`、`getCanvasContext`、`flushSave`、`relativePath`、`containsPath`、`canvasName`、`checkDirectory`、`checkNodeResources`、`performFileAction`、`readDocumentNode`、`saveDocumentNode`、`cancelSave` | 画布宿主：多画布实例、文件树/保存协调、节点文档挂载、跨画布资源检查、文件操作、自动保存暂停/恢复。 |
| `panels/canvas/index.vue` | 1519 | `openNodeMenu`、`zoomCanvas`、`updateCanvasSelection`、`preventMiddleClick`、`dragFilesOver`、`dropFiles`、`addEdges`、`showEdgeDisconnect` 等 | 画布主视图：@xyflow/vue 配置、节点类型加载、拖拽/框选、连线、缩放、空画布引导、素材库对话框、节点菜单、选择工具栏、节点搜索。 |
| `panels/canvas/loadNodeComponent.ts` | — | `getNodeIcon`、`loadNodeComponent` | 画布与白模共用同源 MF2 节点组件，合并同名加载请求。 |
| `panels/canvas/useCanvasTools.ts` | 313 | `createCanvasContext`、`getNodeRevision` | 把画布能力暴露给 Agent/MCP：读节点/连线、增删改、连接、布局、画布切换、插件安装、ASR；权限校验。 |
| `panels/canvas/useCanvasHistory.ts` | 190 | `capture`、`commit`、`record`、`restore`、`undo`、`redo`、`batch` | 画布撤销/重做：只记录结构与名称，最多 100 步；节点内容/生成结果不进入历史；批量合并。 |
| `panels/canvas/canvasQueries.ts` | 313 | `isCanvasRead`、`canvasNodeSummary`、`canvasEdgeSummary`、`createCanvasQueries` | 给 Agent 的画布查询：节点/连线摘要、分页、大小上限、省略字段说明。 |
| `panels/canvas/canvasFiles.ts` | 165 | `remapNodeReferences`、`findRemainingCanvas`、`readCanvasFiles`、`copyCanvasFiles` | 画布文件读写：引用重映射、查找剩余画布、递归读取节点、复制画布（新 ID，不继承供应商任务）。 |
| `panels/canvas/canvasDrop.ts` | 134 | `getCanvasFileType`、`createClipboardMediaFile`、`getClipboardMediaFiles`、`startAssetDrag`、`isCanvasFileDrag`、`dropCanvasFiles`、`importCanvasFiles` | 文件拖入画布：类型判断、剪贴板媒体、素材拖拽、导入为节点。 |
| `panels/canvas/arrangeCanvas.ts` | 91 | `arrangeCanvas(flow, signal?)` | 自动布局全部节点（Dagre），支持取消。 |
| `panels/canvas/arrangeSelection.ts` | 76 | `arrangeSelection(flow, selection, mode)` | 选中节点自动布局。 |
| `panels/canvas/nodeClipboard.ts` | — | 复制/粘贴节点 | 节点剪贴板：ID 重映射、组内相对位置、外部资源。 |
| `panels/canvas/selectionConnections.ts` | — | 选择连线操作 | 选中节点的连线增删/整理。 |
| `panels/canvas/selectionNodes.ts` | — | 选择节点操作 | 多选节点的批量移动/对齐/删除辅助。 |
| `panels/canvas/components/canvasMenu.vue` | 976 | `saveProjectName`、`treeChildren`、`mergeCanvases`、`loadDirectory`、`collapseFolder`、`expandFolder`、`refreshTree`、`selectEntry`、`peekCanvases`、`getCanvases`、`getCanvasDirectory`、`checkCanvasDirectory`、`applyCanvas`、`switchCanvas`、`handleSwitchCanvas`、`removeCanvas`、`readNodes`、`createCanvasFile`、`listCanvasEntries`、`listCanvases`、`addCanvas`、`handleAddCanvas` | 画布文件树/多画布管理：目录、展开、切换、新建、删除、保存文件名、避免同名覆盖。 |
| `panels/canvas/components/canvasControls.vue` | 254 | `applyZoom`、`arrangeNodes`、`undoArrange` | 画布控制条：缩放、适配、自动布局、撤销布局、素材/连线/吸附开关。 |
| `panels/canvas/components/canvasMenu.vue` 等 | — | — | 见上。 |
| `panels/canvas/components/assetLibrary.vue` | 636 | `assetUrl`、`mediaKind`、`openPreview`、`openItemMenu`、`refreshAssets`、`expandFolder`、`collapseFolder`、`withDraft`、`filterEntry`、`startFolder`、`cancelFolder`、`saveFolder`、`outputExtension`、`directoryEntries`、`findEntry`、`loadEntries`、`showError`、`uploadFiles`、`selectFolder`、`startSaveFolder`、`createFolder`、`createAssetFolder`、`openSave`、`chooseFolder`、`saveAsset` | 全局素材库：树/网格、预览、上传、新建文件夹、移动、从节点输出保存。 |
| `panels/canvas/components/assetBrowser.vue` | 612 | `collectEntries`、`foldersOnly`、`selectDirectory`、`navigateTo`、`openEntry`、`typeLabel` | 素材选择浏览器：目录树、面包屑、类型标签。 |
| `panels/canvas/components/assetMenu.vue` | 196 | `flatten`、`destinationDisabled`、`openMenu`、`closeMenu`、`showError`、`relocate`、`moveTo`、`createMoveFolder`、`handleCommand` | 素材右键菜单：重命名、移动、删除、新建文件夹。 |
| `panels/canvas/components/nodeMenu.vue` | — | 节点添加菜单 | 双击画布/“+”打开的分类节点菜单，支持搜索、收藏、最近使用、拖拽添加。 |
| `panels/canvas/components/nodeMenuItems.vue` | — | 菜单项 | 菜单分组/子项渲染与图标。 |
| `panels/canvas/components/nodeSearch.vue` | — | 节点搜索 | 搜索并定位画布节点。 |
| `panels/canvas/components/groupNode.vue` | 233 | `editLabel`、`saveLabel`、`confirmLabel`、`startResize`、`action`、`moveResize`、`finishResize` | 组节点：标题编辑、缩放、子节点联动。 |
| `panels/canvas/components/remoteNode.vue` | — | — | 远程节点包装：加载态、错误态、动态组件渲染。 |
| `panels/canvas/components/selectionToolbar.vue` | — | `operate(command)` | 多选工具栏：复制、删除、编组、对齐、保存到素材库。 |
| `panels/canvas/components/selectionHandle.vue` | — | — | 选择框手柄。 |
| `panels/canvas/components/canvasEmpty.vue` | 115 | — | 空画布引导：常用节点入口。 |
| `panels/canvas/components/canvasViewportHint.vue` | 93 | — | 画布操作提示（拖拽/缩放/框选）。 |

## 8. 文档面板

| 文件 | 行数 | 主要方法 | 说明 |
| --- | ---: | --- | --- |
| `panels/document/index.vue` | 699 | `onLayoutReady`、`openResource`、`openSelection`、`replaceSearchFile`、`openSearchResult`、`restoreLayout`、`refreshSessions`、`closeSession`、`saveAll` 等 | 文档工作区：Dockview 布局、文件树、标签页、扩展宿主、画布节点文档、快速打开、全局搜索替换、布局持久化。 |
| `panels/document/documentSession.ts` | — | `documentError`、`createDocumentSession` | 单个文档会话：读取/防抖保存/revision 冲突、扩展上下文、画布节点租约、卸载清理。 |
| `panels/document/editorHost.vue` | — | 挂载编辑器 | 编辑器容器：按资源类型渲染扩展、文本/图片/视频/音频/画布节点。 |
| `panels/document/extensions.ts` | — | `listExtensions`、`setExtensionAssociation`、`extensionCandidates`、`resolveExtension`、`saveExtensionConfig`、`extensionConfig`、`extensionRevision` | 文件扩展按需通过同源 MF2 加载，保留文件关联、配置和后缀匹配。 |
| `panels/document/theme.ts` | — | `theme` | Dockview 主题。 |
| `panels/document/components/fileTree.vue` | 978 | 文件树操作 | 工作区文件树：目录展开、右键菜单、重命名/删除/复制/移动、拖拽、画布节点标记。 |
| `panels/document/components/editorTab.vue` | — | 标签操作 | 标签标题、脏标记、关闭/固定/拆分。 |
| `panels/document/components/editorEmpty.vue` | — | — | 空编辑器占位。 |
| `panels/document/components/extView.vue` | — | — | 第三方扩展视图容器。 |
| `panels/document/components/openWithDialog.vue` | — | — | “打开方式”选择扩展。 |
| `panels/document/components/quickOpen.vue` | — | — | 快速打开文件（模糊搜索）。 |
| `panels/document/components/workspaceSearch.vue` | — | — | 全工作区搜索/替换。 |

## 9. 前端开发约定

1. **文件命名**：组件、工具、Store、目录一律小驼峰；Vue 组件文件如 `messageInput.vue`，模板标签 `<message-input>` 仅用于第三方组件，自有组件使用小驼峰绑定名。
2. **Vue 文件结构**：`<template>` → `<script>` → `<style>`；`<script setup lang="ts">` 优先。
3. **状态读取**：设置统一从 `stores/settings.ts` 读取；不要在每个组件里单独请求 `/api/settings/get`。
4. **文件操作**：统一用 `useWorkspaceFiles`；跨 `await` 保存时在开始时取目录快照。
5. **请求**：简单请求用 `lib/http.ts`；需要原始 body/流/取消时用 axios 并显式传 `signal`。
6. **取消与卸载**：异步读取、媒体预览、Blob URL、事件监听必须在 `onScopeDispose`/`onBeforeUnmount` 释放。
7. **大列表**：消息列表、素材库、文件树使用虚拟滚动或分页；避免深监听整个节点数据。
8. **可访问性**：交互按钮提供 `aria-label`/`title`；菜单支持键盘导航；RTL 下画布/代码保持 LTR。
9. **类型检查**：`cd apps/web && bun run typecheck`（`vue-tsc`）。

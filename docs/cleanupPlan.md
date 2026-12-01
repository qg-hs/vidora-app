# 项目清理与补全计划

> 依据：2026-12-01 对 `apps/web`、`apps/server`、`packages/**`、`apps/desktop`、根配置与文档的只读扫描。
> 状态：待确认，尚未改动任何代码。当前工作区有 2 个未提交文件（`apps/desktop/src-tauri/src/main.rs`、`apps/web/public/splash.html`），属于启动页实验，与本计划分开处理。

## 1. 结论摘要

- 项目内几乎没有 `TODO` / `FIXME` / `HACK` 标记，遗留问题以**半成品入口、未接线设置、迁移残留、过期文档**为主。
- 不存在完全没人引用的 Vue 页面组件；真正未挂载的主要是 trumanMap 的旧演绎面板和 providerWeb 的旧供应商编辑器。
- 静态检查确认 `apps/web` 类型检查通过，但存在无效设置、不可达 UI 分支、死导出和重复实现。
- 服务端存在需要优先确认的本机校验缺口和 Host 策略冲突。
- 文档 01/02/03/05/06/11、`AGENTS.md`、`.agent/apiRouterMap.md` 仍描述已删除的架构或与实现冲突。

本计划只做清理、补全和文档同步，不新增业务功能，不新增测试模块。

## 2. 目标与非目标

### 目标

1. 消除安全边界缺口，统一本机请求校验和 Host 策略。
2. 让保留的设置项真正生效；不再保留无法生效的开关和不可达 UI。
3. 决定并处理团队 / A2A / 远程 Agent 的半成品链路。
4. 注册或移除 trumanMap 未接入的素材，保证目录与文档一致。
5. 清理已确认的死代码、重复实现、无用依赖和迁移残留。
6. 把文档、规范与当前 Tauri + Hono + MF2 架构对齐。

### 非目标

- 不实现团队 / A2A 的新功能；先做保留或下线决策。
- 不新增测试框架、测试目录或 CI 测试入口。
- 不删除任何线上 OSS、数据库或记录。
- 不在同一批改动里同时做大规模重构和删除。
- 不改动用户当前未提交的启动页实验，除非用户明确要求。

## 3. 阶段划分

| 阶段 | 内容 | 进入条件 |
| --- | --- | --- |
| 0 | 决策与范围确认 | 现在 |
| 1 | 安全与边界（P0） | 决策 D1、D5 完成 |
| 2 | 功能闭环与无效 UI（P1） | 决策 D2–D4、D6 完成 |
| 3 | 旧代码、重复实现与依赖（P2） | 阶段 1、2 完成 |
| 4 | 文档与配置同步（P1） | 可与阶段 2、3 并行 |
| 5 | 本地产物与收尾（P3） | 其他阶段完成，用户确认 |

## 4. 阶段 0：待决策事项

以下问题会决定后续动作是“补全”还是“删除”，未确认前不执行对应改动。

| ID | 决策 | 选项 | 影响范围 |
| --- | --- | --- | --- |
| D1 | 团队 / A2A / 远程 Agent 是否恢复 | A. 补齐 `build/agents`、`agentsRoot`、Tauri 资源、UI；B. 整条下线 | `apps/server/src/hono/routes/agents.ts`、`utils/teams`、`agent/a2a`、`apps/web` 插件设置、`docs/11` |
| D2 | 启动动画开关是否保留 | A. 让 Tauri splash 读取该设置；B. 删除开关及默认值 | `apps/web/src/stores/settings.ts`、`general/index.vue`、`apps/desktop/src-tauri/src/main.rs` |
| D3 | 节点连线动画 / 高亮颜色设置是否保留 | A. 补回边 class 计算和动画；B. 删除设置与残留 CSS | `apps/web/src/pages/workspace/panels/canvas/`、`settings/panels/general/index.vue` |
| D4 | trumanMap 未注册素材 | A. 接入 `catalog.ts`；B. 删除文件并修正文档 | `packages/nodes/trumanMap/src/masterArchitecture/`、`masterTransport/`、`docs/09a`、`docs/09d` |
| D5 | 生产数据目录以哪边为准 | A. 维持 `app_data_dir()` 并改文档；B. 改为安装目录并改 Rust + 文档 | `AGENTS.md`、`docs/development.md`、`apps/desktop/src-tauri/src/sidecar.rs` |
| D6 | 桌面更新 UI 的失败路径 | A. 恢复可产生 `installFailure` 的流程；B. 删除死分支和旧字段 | `apps/web/src/stores/desktopUpdate.ts`、`App.vue`、关于页 |
| D7 | 3 个遗留测试文件如何处置 | A. 移交软测 / 外部仓库；B. 删除 | `apps/web/.../canvasQueries.test.ts`、`packages/tools/askUser/src/question.test.ts`、`packages/tools/sandbox/src/schema.test.ts` |
| D8 | 旧文档策略 | A. 重写为现状；B. 顶部加“历史文档”横幅并停止维护 | `docs/01`、`02`、`03`、`05`、`06`、`11` |

## 5. 阶段 1：安全与边界（P0）

| ID | 任务 | 主要位置 | 验收 |
| --- | --- | --- | --- |
| S1 | 统一本机校验中间件，覆盖插件安装、供应商写/调试、设置保存、AI 生成与任务变更；`allowTerminal` 改由服务端确认 | `apps/server/src/hono/app.ts`、`routes/plugins.ts`、`routes/providers.ts`、`routes/settings.ts`、`routes/aiGeneration.ts`、`routes/ai.ts` | 桌面 token 模式行为不变；独立 Server 非本机请求返回 403；不依赖请求体自报权限 |
| S2 | 统一 `VIDORA_SERVER_HOST` 与 Host 白名单；若只支持回环则同步删除 `0.0.0.0` 文档说明 | `apps/server/src/index.ts`、`hono/app.ts`、`docs/02` | 配置 `0.0.0.0` 时行为与文档一致；局域网访问返回明确错误或可用 |
| S3 | 为文件写入、素材保存、快照读取增加大小边界或流式处理 | `routes/workspaces.ts`、`routes/assets.ts` | 超限返回明确错误，不先整块读入内存；原有限制行为保持 |

## 6. 阶段 2：功能闭环与无效 UI（P1）

### 6.1 团队 / A2A（按 D1）

- 若保留：补齐 `apps/server/scripts/build.ts` 的 `build:teams`、`index.ts` 的 `agentsRoot`、`buildStandalone.ts` 的 agents 组、`tauri.conf.json` 的 `build/agents` 资源，并移除前端 `agentSupportEnabled = false`。
- 若下线：删除 `routes/agents.ts`、`utils/teams`、`agent/a2a` 及前端不可达对话框，更新 `docs/11`。

### 6.2 设置项

| ID | 任务 | 主要位置 | 验收 |
| --- | --- | --- | --- |
| F1 | 启动动画开关（按 D2） | `apps/web/src/stores/settings.ts`、`settings/panels/general/index.vue`、`src-tauri/src/main.rs` | 开启/关闭能真实影响 splash；或开关被删除且不再展示 |
| F2 | 画布连线动画 / 高亮颜色（按 D3） | `apps/web/src/pages/workspace/panels/canvas/index.vue` | 三个设置项均有运行时效果；或删除设置、`edgeActive` 等残留 CSS |
| F3 | 桌面更新死分支（按 D6） | `desktopUpdate.ts`、`App.vue`、`about/index.vue`、`lib/desktopMenu.ts` | 不再保留永不触发的弹窗/分支；`hash` 字段语义正确；空观察函数移除 |

### 6.3 trumanMap 素材（按 D4）

- 未注册的 4 个建筑批量文件、3 个交通批量文件加入对应 `catalog.ts`。
- 修正 `catalog.ts` 只取数组首项导致漏掉的 6 个定义。
- 同步 `docs/09a`、`docs/09d` 中的数量；若删除文件，先确认没有运行时依赖。

### 6.4 旧 UI 与测试文件

| ID | 任务 | 主要位置 | 验收 |
| --- | --- | --- | --- |
| F4 | 旧演绎面板 `lifePanel.vue`：删除或补回入口 | `packages/nodes/trumanMap/src/` | 全仓无未挂载面板；`docs/08` 同步 |
| F5 | 旧供应商编辑器 `providerEditor.vue` / `providerTypes.ts`：删除或接入 | `packages/providerWeb/` | 导出与文档不再声称活跃 |
| F6 | 遗留测试文件（按 D7） | 见 D7 | `src` 内不再有测试模块；不新增测试入口 |

### 6.5 桌面事件与关闭清理

- `desktop-ready`、`desktop-server-error`、`desktop-server-exit` 三个事件目前无前端监听；保留一个有意义的事件（建议 `desktop-server-exit`）并补 UI 提示，其余删除。
- `closeBrowsers`、`stopMcpRuntime`、`stopPluginServerRuntime` 要么接入 `SIGINT` / `SIGTERM` / 退出流程，要么删除声明，避免误以为已有清理。

## 7. 阶段 3：旧代码、重复实现与依赖（P2）

| ID | 任务 | 主要位置 | 说明 |
| --- | --- | --- | --- |
| C1 | `dev:hono` 旧入口 | `apps/server/src/hono/index.ts`、两处 `package.json` | 删除，或改为调用 `initializeServer` |
| C2 | TDesign 残留 | `chatItem.vue`、`chatReasoning.vue`、`messageList.vue`、`assets/main.scss` | 删除无效 props、`.t-collapse-panel__*`、`--td-*` 变量；流式加载态若要保留则补真实样式 |
| C3 | 画布拖线空预览 | `canvas/components/nodeMenu.vue`、`nodeScaffold/src/flowCompat.ts` | 恢复预览调用，或删除空 `if`、`bounds` 和空 `startConnection` |
| C4 | 旧 updater 生成器 | `apps/desktop/scripts/latestJson.ts`、`package.json` 的 `release:latest` | 删除，或改为复用 `collectBundles.ts` + `releaseManifest.ts` |
| C5 | trumanMap 死代码 | `loadOnlineAssets`、`createAiScenePrompt`、`createAssetStateVariants`、约 23 个死导出 | 逐项确认后删除；同步 `docs/08` |
| C6 | Markdown 逻辑双份 | `packages/ext/md/src/`、`packages/nodes/textNode/src/` | 抽到 `packages/nodeShared`，或明确保留一份并让另一方依赖 |
| C7 | 重复比较/比例 UI | `sceneMerge.ts`/`sameJson.ts`、两处 `ratioStyle` | 统一语义或抽到 `nodeShared`；差异写进注释 |
| C8 | 旧兼容入口 | `router/index.ts` 的 `/hello`、`/canvas`；`nodeScaffold` 的 `useNodeTools` | 确认外部旧链接需求后删除；deprecated 别名保留则标注用途 |
| C9 | 无用依赖/导入 | server `fast-glob`；web `fflate`、`semver`、`@vidora/node-text/video`；未使用 import | 先确认构建、peer 与 MF2 运行时需要，再移除 |
| C10 | 残留 CSS / 图片 / 重复 import | `workspace/index.vue`、`App.vue`、`home/index.vue`、`assets/image.png`、`main.ts`/`App.vue` 的暗色主题 | 删除无对应模板元素的样式和未引用图片；重复 import 保留一处 |
| C11 | i18n 旧键 | `packages/i18n/src/locales/*`、`messageSources.json` | 重新抽取，清理节点/扩展安装、已删除文件的来源索引 |

## 8. 阶段 4：文档与配置同步（P1）

| ID | 任务 | 位置 |
| --- | --- | --- |
| D1 | 按现状重写或标注历史：删除 `/api/desktop/*`、`morgan`、`createApp`、`tiptapHost.ts`、Electrobun、`@vidora/startup`、`vidoraData/nodes` 等旧描述 | `docs/01`、`02`、`03`、`05`、`06`、`11`、`docs/README.md` |
| D2 | 修正构建命令与实际输出：`build`、`build:server`、`build:nodes`、`dev:desktop` 是否同步插件、MF2 输出目录 | `docs/development.md`、`packages/toolScaffold/readme.md` |
| D3 | 规范与实现对齐：`initializeServer`、生产数据目录、桌面 token 说明 | `AGENTS.md`、`docs/01`、`docs/02` |
| D4 | 删除或更新已失效的 agent 上下文 | `.agent/apiRouterMap.md` |
| D5 | 版本、发布说明、`latest.json` 的 notes 来源对齐；确认是否使用 `releaseNotes.md` | `apps/desktop/scripts/releaseManifest.ts`、`.github/workflows/desktop-release.yml` |

## 9. 阶段 5：本地产物与收尾（P3）

以下均在 `.gitignore` 内，未入库，只在本地清理，删除前需用户确认：

- `apps/desktop/release-assets/`：仍是 1.0.0 产物。
- `apps/desktop/src-tauri/target/release/bundle/release/latest.json`：旧 1.0.8 清单。
- `build/nodes/*.umd.js`、`build/ext/*.ext.js`：旧 UMD 构建残留。
- `vidoraData/nodes/`、`vidoraData/ext/`：节点/扩展安装能力已移除后的残留。

其他收尾：

- 根与桌面 `package.json` 的同义脚本别名（`build`/`build:server`、`dev:desktop`/`dev:tauri` 等）收敛为每组一套。
- `app.config.ts` 中未被读取的 `name`、`identifier`、`urlSchemes` 与 Tauri 配置的来源统一。
- `cspell.config.yaml`、`.prettierrc.json` 若没有对应依赖/脚本，删除或补上入口。
- `src-tauri/icons/android`、`ios`、`Square*Logo.png`、`StoreLogo.png`、`icon.png`：确认桌面目标后清理。

## 10. 已核实非问题（不要误清理）

- `apps/desktop/src-tauri/Cargo.toml` 的 `0.0.0` 是有意设计，应用版本由根 `package.json` 提供。
- Rust 注册的 9 个 invoke 命令都有前端调用；Tauri 插件与 capability 未发现未使用项。
- `workspace` 与 `bun.lock` 的包名集合一致。
- v1.0.3 发布资产、`releaseManifest.ts` 的平台键与 `releaseNotes.md` 下载表一致。
- `packages/toolScaffold` 的 SDK 子路径与 `docs/pluginDevelopment.md` 基本一致。

## 11. 验证方式

每个阶段完成后执行：

1. `bun run typecheck`。
2. 涉及构建链路的改动执行 `bun run build`，桌面改动执行 `bun run package:desktop`。
3. 手动验证受影响的关键路径：
   - 启动页开关 / splash 显示。
   - 画布连线颜色与动画。
   - 插件、供应商、设置保存。
   - 更新检查与失败提示（若保留）。
   - trumanMap 素材目录数量与选择。
4. 全仓引用检查：确认被删符号/路由/资源没有残留调用和文档引用。
5. 文档本地链接检查。

不新增测试文件、不新增测试脚本；现有 3 个遗留测试文件按 D7 处理。

## 12. 风险与约束

- **删除前先证明无引用**：组件、导出、路由、资源都要做全仓搜索；动态 import 与 MF2 远程加载要单独确认。
- **API 下线保留兼容期**：外部旧客户端可能仍调用 `/api/agents/*`、`/api/plugins/install`，删除前先决定是否需要过渡。
- **线上保护**：本计划不涉及线上 OSS 或数据库删除；任何此类操作必须单独确认。
- **分批提交**：安全边界、功能决策、死代码清理、文档同步分开提交，便于回滚。
- **不把清理与重构混在一起**：先删除确定无用的代码，再考虑抽取 `nodeShared` 等结构调整。
- **启动页未提交改动**：执行本计划前先处理或保留这两个文件，避免和清理改动混在同一批。

## 13. 建议执行顺序

1. **第一批（决策）**：确认 D1–D8，尤其是团队/A2A、启动动画、trumanMap 素材、文档策略。
2. **第二批（安全）**：S1–S3，先建立统一边界，再继续改功能。
3. **第三批（闭环）**：按决策完成 F1–F6、桌面事件、trumanMap 素材。
4. **第四批（清理）**：C1–C11，逐项小批量提交。
5. **第五批（文档与收尾）**：D1–D5，最后处理本地产物和脚本别名。

每批完成后停下来确认，不跨阶段连续执行。

## 14. 执行进度

- 已完成 S1、S3：统一来源校验和上传大小边界，并通过临时服务 HTTP 验证。
- 已完成 D1：恢复团队构建（`build:teams`、`build/agents`）、内置团队加载、Tauri 资源和前端 Agent 入口；临时服务确认 `storyboardTeam` 以 `builtin: true` 返回。
- 已完成 D2：启动页读取 `settings.ui.startupAnimation`，关闭后不再创建 splash。
- 已完成 D3：节点选中/拖动时恢复相连边高亮与流动动画，颜色模式和动画开关生效，运行时 class 不写入画布文件。
- 已完成 D6：删除更新失败弹窗、`installFailure`、`channel`、`hash`、`latestHash`、`canUpdate`、`canInstallUpdate` 等死字段和分支。
- 已完成 D7：删除 3 个遗留测试文件。
- 已完成 D5：`AGENTS.md`、`docs/development.md`、`docs/01` 等改为以 `app_data_dir()/vidoraData` 为准。
- 已开始 D8：修正 `docs/01`、`02`、`03`、`05`、`06`、`11`、`development`、`README` 中 Tauri、Hono、桌面能力、团队、构建命令和数据目录等主要过期描述；其余编号文档仍需逐篇核对。
- 待处理：S2（`0.0.0.0` 与 Host 白名单）需要产品决策；阶段 3 的 C1–C11 清理尚未开始。


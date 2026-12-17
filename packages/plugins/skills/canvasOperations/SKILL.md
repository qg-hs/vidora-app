---
name: canvas-operations
description: 通过 Vidora 画布工具读取和管理画布、编辑节点与连线、整理布局、调整视口和调用节点函数。用于直接操作画布，或落实已选制作流程的当前任务，不用于决定创作、资产设计、分镜或视频提示词方案。
metadata:
  version: "1.1.1"
  displayName: 画布操作
  author: qg-hs
  defaultPrompt: |-
    请按下面的要求操作当前画布。先核对目标，只修改我指定的画布、节点或连线；完成后回读确认。不要顺手重排整张画布；需要删除已有内容或触发生成时，先说明影响并等我确认。

    操作要求：
---

# 画布操作

## 技能边界

纯画布操作不启动制作流程。制作任务沿用用户指定或宿主已选择的主制作 Skill；只在实际落画布、核对媒体引用或执行生成时读取 [媒体画布执行](references/videoProduction.md)。阶段、分镜图、素材样式与节点粒度由主制作 Skill 决定，不另选默认路线或叠加阶段表。

缺少画布上下文或工具时，请用户打开目标项目的画布并确认工具已启用，不通过编辑画布 JSON 绕过工具。

确需用户决定目标、改动范围、模型、删除影响或本批生成授权时，用 `askUser` 的顶层字符串 `options` 提供真实选项。参数错误先修正重试；无法弹卡时暂停相关操作，不让用户手输选项。已明确的目标和授权直接沿用；只读、回读、普通改动和内部核对不加确认。

## 调用入口

- **内置 Agent**：下文示例直接传业务参数，不包 `{ name, args }`；`nodeTools` 自身的参数才包含 `nodeId/name/args`。
- **只查模型**：优先调用已暴露的 `listMediaModels({type:"video"})`，用 `nextOffset` 翻页。它不需要画布或节点；待选只记在对话或制作记录里，不调用 `addNode` 或 `renameNodes` 做测试占位。
- **外部 MCP**：先调用 `getAppState({})` 查实际页面；画布操作按公布 schema 传 `{ target, args }`。写入时用 `target.connectionId` 指定页面、`target.canvasId` 校验当前画布（尚无画布时省略），这不是并发写入锁。创建、切换或改名后按实际回执更新目标；用户手动切换时停止并重新核对。节点函数仍用 `getNodeTools` 查询。

## 操作流程

1. 已知节点 ID 时直接读取目标；否则用 `getCanvas({})` 确认激活画布概览，用 `findCanvasNodes` 按名称、类型或选择状态查找。仅在需要添加节点时用 `getCanvas({ include: ["nodeTypes"] })` 查询类型。
2. 根据用户要求选择下面的操作，逐次等待返回。后续调用使用前一步返回的 ID，不猜测 ID、节点类型、端口或节点函数。
3. 用 `getCanvasNodes` 按需读取目标字段，`getCanvasEdges` 查询局部连接；需要调整节点内容时，用 `getNodeTools` 读取该节点函数的描述和完整 `parameters`，通过 `nodeTools` 调用。
4. 完成结构调整后，按需调用 `fitCanvas` 展示结果，再用 `getCanvasNodes` / `getCanvasEdges` 只核对受影响节点、名称与连接。`arrangeCanvas` 已自动适配视口，不必重复调用 `fitCanvas`。只报告工具实际完成的操作。

## 读取画布

五个读取工具都支持可选 `canvasId`，用于确认当前激活画布，不能用它读取未激活的画布。每次响应最多 64 KiB，不提供全图快照：

| 工具 | 参数与返回 |
| --- | --- |
| `getCanvas` | 默认返回 `id`、计数和 `viewport`；按需用 `include` 查询 `canvases` 或 `availableNodeTypes`（传 `nodeTypes`），共用分页。 |
| `findCanvasNodes` | `query` 按 ID、名称做不区分大小写的子串匹配；还可用 `types`、`selectedOnly`。例如 `G51` 也可能命中 `G510`，写入前核对完整名称和 ID，歧义未解不操作。 |
| `getCanvasNodes` | 传不重复的 `nodeIds`；`fields` 默认 `label/type/position`，可选 `ports/data/outputs`。`dataKeys` 只筛选 `data` 自身属性；未请求的字段不代表没有值。 |
| `getCanvasEdges` | 用 `nodeIds` 和 `direction: "incoming"/"outgoing"/"both"` 查询局部边；省略 `nodeIds` 才查全部边。局部结果同样要分页。 |
| `getNodeTools` | 传不重复的 `nodeIds`，可用 `names` 筛选。返回 `nodeId/name/description/parameters`；schema 不截断，单项超限会报错。 |

**分页**：即使返回空页，`hasMore: true` 也要继续，保留原查询参数，仅替换为返回的 `nextCursor`；总数不是命中数。分页不是冻结快照。游标失效时从头查询，按已处理 ID 核对，不重复写入；全图任务只保留当前批次和累计摘要。

**节点值截断时**：`truncated` 与顶层分页无关。用单个节点 ID 和标记中的 `path` 发起新查询，不带旧 `cursor`。`text` / `entries` 分别将 `nextOffset` 用作 `textOffset` / `valueOffset`，无偏移则该路径已到末尾；`depth` / `budget` 按路径缩小范围；`pathDepthLimit` / `pathBytesLimit` / `keyTooLong` / `circular` 不视为已读完整（`keyTooLong` 可按回执偏移跳过该键）。长文本可直接读 `path: ["data", "prompt"]` 或实际正文路径，核对时合并所有片段；已知工作区文件路径则用实际文件读取工具。

## 画布管理

| 工具 | 参数 | 行为与返回 |
| --- | --- | --- |
| `addCanvas` | `{ name? }` | 创建空白画布并切换到它；省略名称时自动使用未占用的“画布N”。返回新激活画布的概览。 |
| `switchCanvas` | `{ canvasId }` | 等待当前修改保存后切换到指定画布，返回新激活画布的概览。 |
| `renameCanvas` | `{ canvasId?, name }` | 省略 ID 时重命名激活画布，同时修改 JSON 文件名。返回操作后的激活画布概览。 |

名称去除首尾空白后为 1–120 个字符，不带 `.json` 扩展名，须为合法文件名；不能包含路径分隔符、文件名非法字符、控制字符，不能以点结尾或使用系统保留名。同名文件不会被覆盖。

画布 ID 与文件路径关联。重命名非激活画布不会切换过去，回执仍是激活画布概览；用 `getCanvas({ include: ["canvases"] })` 重新查目标的新 ID。创建或切换后，本轮后续调用作用于新的激活画布。`addCanvas` 只在工作区根目录创建；`renameCanvas` 不能跨目录移动。需归档时请用户用画布菜单移动，再查询新 ID，不用通用文件改名绕过画布保存。

## 节点与连线

| 工具 | 参数 | 行为与返回 |
| --- | --- | --- |
| `addNode` | `{ type, position: { x, y }, label? }` | 新增节点，返回节点信息；函数用 `getNodeTools` 查询。未指定名称时使用类型的 `label`。 |
| `moveNodes` | `{ moves: [{ nodeId, position: { x, y } }] }` | 批量移动，返回 `nodes` 节点信息。不可拖动的节点会拒绝操作。 |
| `renameNodes` | `{ renames: [{ nodeId, label }] }` | 批量更新显示名称，返回 `nodes` 节点信息。不改变节点 ID。 |
| `deleteNodes` | `{ nodeIds: [...] }` | 删除节点及其连接边，返回 `nodeIds`、`removedEdgeCount`、最多 100 项 `removedEdgeIds` 和 `truncated`；截断仅影响回执。 |
| `connectNodes` | `{ connections: [{ source, sourceHandle, target, targetHandle }] }` | 批量连接输出与输入端口，返回 `{ edges }`。完全相同的连接已存在时返回已有边。 |
| `deleteEdges` | `{ edgeIds: [...] }` | 删除指定连线，返回 `edgeIds` 及关联节点信息 `nodes`。 |
| `selectNodes` | `{ nodeIds: [...] }` | 替换当前选择，返回 `selectedCount`、最多 100 项 `selectedNodeIds` 和 `truncated`；空数组取消节点选择。 |
| `arrangeCanvas` | `{}` | 整理整个当前画布：按真实节点尺寸与连线将顶层节点从左到右排列，子节点随父节点移动，并自动适配视口。返回 `arrangedCount`、最多 100 项 `arrangedNodeIds`、`truncated` 和 `viewport`；不改内容、连线或选择，不触发生成。 |
| `fitCanvas` | `{ nodeIds?: [...] }` | 调整视口，返回 `fitted`、`viewport`、`nodeCount` 和 `truncated`；传入 `nodeIds` 时另返回最多 100 项 `nodeIds`，省略时展示全部节点。 |

上述操作回执的 `truncated` 只表示 ID 列表缩略，不表示操作只完成了预览部分。不要为了取全回执重复执行操作；按需用读取工具核对受影响范围。

### 参数约束

- `position` 不是屏幕像素坐标：顶层节点用画布坐标，分组子节点用父组局部坐标。`getCanvasNodes` 不返回 `parentId`；无法确认分组或所需局部坐标时，不用全局坐标移动子节点。网格吸附时以回执位置为准。
- 节点 `label` 去除首尾空白后为 1–200 个字符。
- `addNode` 只接受当前 `availableNodeTypes` 中的类型，不接受任意 `data` 或自定义节点 ID。需要填写内容或设置节点参数时使用已注册的节点函数。
- 移动、重命名、删除、连接每批 1–64 项。任一项前置校验失败则不执行；执行期间报错不保证回滚。
- 工具顶层参数采用严格对象校验，不传未声明字段。`nodeTools.args` 还要满足具体节点函数的参数定义。
- 节点 ID、画布 ID、边 ID 是不同的标识，不用显示名称代替它们。

### 连接规则

先通过 `getCanvasNodes({ nodeIds: [...], fields: ["ports"] })` 读取两端端口，每个端口含 `id`、`type`、`dataType`，可能还有 `label`。`source`、`target` 是节点 ID；`sourceHandle`、`targetHandle` 是各自节点内的端口 ID。

- 只能从 `type: "source"` 的输出端口连接到 `type: "target"` 的输入端口。
- 使用实际端口 ID，不根据“图片输入”等提示文字猜测。不同节点可有同名端口，必须同时确认所属节点。
- 工具沿用画布和目标节点的连接校验；类型匹配不保证一定可连，目标节点可能有额外规则。连接被拒绝时检查最新端口和函数说明，不修改 JSON 强行接线。
- 连线只承载下游真实使用的内容，不表达制作顺序。内置生成节点正文指向已接素材时，用实际 `{{ref N}}`（与输入框用 @ 选择素材等价），不用“图一”“参考图 2”等文字冒充。先按[媒体画布执行](references/videoProduction.md#核对引用与配置)核对真实顺序和模型能否承载该引用。

### 删除前后

删除前核对目标、关联边、子节点与运行任务，记录可用的任务 ID。删除有子节点的节点，必须先删子节点或将其纳入同一批；无法确认成员时不猜。删除前会执行节点删除钩子，生成节点可能停止本地等待或请求上游取消，不保证撤单或退费。涉及未授权的子节点或任务取消时，先说明影响并取得确认。

执行中报错或超时，前面节点的钩子可能已生效，即使节点仍在也不代表任务未被取消。分别核对画布结构和任务状态；节点已不在或仅有本地取消状态时，按任务 ID 查可用的任务记录，查不到就标为未知，不当作供应商已取消。

## 调用节点函数

使用 `nodeTools({ nodeId, name, args })`：

- 对实际节点查询 `getNodeTools`，新增节点后本轮即可查询。使用同一清单项的 `nodeId` 和完整 `node:` 函数名，按 `parameters` 构造 `args`。只传业务字段，不复制外层字段；无参可省略或传 `{}`。
- 函数未出现时，先核对分页、节点是否已就绪及节点工具权限。权限不足时说明限制，不自动改权限或换入口绕过。操作结果由节点函数决定；五个只读工具的 64 KiB 上限不适用于 `nodeTools`。

### 触发媒体生成

1. 沿用用户已确认且仍适用的模型；未选则先查只读模型目录，用 `askUser` 出候选卡，不建查询节点，不用界面默认值代选。已有正式节点时用已发现的 `node:getConfig` 查实配；通过实际的 `node:setConfig` 修改后回读，不把改配置或改提示词视为授权生成。
2. 展示实际节点、模型和规格、完整提示词、真实参考及顺序、对象数量与执行次数、预计算力消耗（不明则说明）；授权未覆盖时，用 `askUser` 逐批确认。未覆盖的追加、重生成或可能收费的重试重新确认。长方案先完整展示或提供可审阅的版本，确认卡只放批次摘要；跳过、取消或提问失败均不算批准。
3. **用户回复后、提交前重新比对**目标画布与节点、提示词、当前模型/模式/规格（含声音）、参考路径与顺序、数量和次数。生成函数按调用时状态执行；有变化只重新确认受影响部分。记录原输出和提交生成的节点 ID，按授权提交一次。回执 `generating` 只表示本地启动或恢复，不证明供应商接单。查任务与输出按[生成状态与交付](references/videoProduction.md#生成状态与交付)，不要重复调用生成函数来等待。

## 常见任务

### 新建画布并添加节点

调用 `addCanvas({ "name": "分镜草稿" })`，再用 `getCanvas({ "include": ["nodeTypes"] })` 查询 `availableNodeTypes`，选取符合用户要求的类型传入 `addNode` 的 `type`。例如位置可用 `{ "x": 120, "y": 160 }`；名称由用户意图决定。记录返回的 `node.id`，用 `getNodeTools` 查询并调用函数填写节点内容，最后调用 `fitCanvas({})`。

### 连接两个已有节点

调用 `findCanvasNodes`，按用户指定的名称或选择状态定位两个节点；已知 ID 时跳过查找，若同名节点无法区分则先明确目标。用 `getCanvasNodes` 读取输出与输入端口后，将实际 ID 填入 `connectNodes` 的 `connections` 数组。检查返回 `edges` 的两端，再按需聚焦这两个节点。

### 导入已有图片作为参考

普通连线优先复用源节点。只有路径时，单张用 `node:setReference({ path, mimeType, label? })`，1–20 张用 `node:setReferences({ references: [{ path, mimeType, label? }] })`。同路径复用现有输出和边，只追加缺项，不启动生成。短剧分镜及视频按主流程用 `node:bindShot`，规则宫格按需调用 `node:splitStoryboard`。只需展示图片或明确设置节点输出时，使用实际提供的 `node:setImage`。操作后按媒体参考规则回读顺序。

### 批量整理节点

仅当用户明确要求整理整幅当前画布时，在确认目标后调用一次 `arrangeCanvas({})`，不自行计算所有节点坐标再逐个移动。此工具复用画布现有整理功能，不接受 `nodeIds` 或其他局部范围参数。

待整理节点尚未测量或不可移动时，工具明确返回错误；不要猜测尺寸或绕过移动限制。空画布正常返回空的 `arrangedNodeIds`，不执行布局或视口调整。

只整理指定镜头或局部节点时，读取实际位置与目标范围，用 `moveNodes` 的 `moves` 数组调整这些节点，按需用 `fitCanvas({ "nodeIds": [...] })` 展示。只要求看清内容时直接用 `fitCanvas`，不重排节点。不得为了局部整理调用 `arrangeCanvas` 移动用户其他节点，也不删除或重建节点来代替移动。

## 失败后的处理

- 节点类型未启用或端口变化时回读最新状态；函数缺失先查分页、初始化和权限，不猜测替代函数。
- 画布已关闭、用户手动切换项目或画布、本轮上下文失效：停止沿用旧 ID，请用户在目标画布重新发送请求。
- 超时、取消或保存失败不等于操作已回滚。上下文仍有效时先读取最新画布状态，确认是否已创建节点、连线或画布，再决定是否重试，避免重复创建或重复触发生成。
- 工具会等待需要保存的操作完成保存；不要另外直接写画布 JSON。当前工具不提供删除画布、任意写入节点数据或任意设置视口参数的通用接口。

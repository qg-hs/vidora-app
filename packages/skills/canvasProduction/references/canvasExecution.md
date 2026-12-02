# 画布执行

> 本文件负责查询画布和真实模型能力、执行参数与引用，不负责重写提示词。允许定稿前只读查询可用能力；正式视频提示词由主 `SKILL.md` 的 PART A 按所选模型规划，执行层不另套分段、格式或连续性规则。

只用本轮实际提供的工具操作当前 vidora 画布。下面是当前合约；实时 `parameters` 是调用依据，宿主文档中的旧例不覆盖它。制作流程见入口，版本和结果记录见[状态与交付](stateAndDelivery.md)。

## 发现与绑定

`getCanvas({})` 只返回激活画布概览；需要类型或画布列表时传 `include: ["nodeTypes"]` 或 `["canvases"]`。用 `findCanvasNodes` 按名称、类型或选择状态定位目标；已知节点 ID 时直接用 `getCanvasNodes` 读取必要字段，`getCanvasEdges` 读取局部连接，`getNodeTools` 发现函数与完整 schema。节点类型可能带运行时前缀，不硬编码。

五个画布读取工具受条数和 64 KiB 体积限制，按 `hasMore` / `nextCursor` 继续分页；节点和连线每页最多扫描 2000 项，空结果但 `hasMore: true` 仍需继续。`totalNodes/totalEdges` 是画布总量而非命中数；`selectedOnly` 现场筛选，不是冻结快照。保持原查询参数，仅替换游标；游标失效重新查询。全图任务分批处理，上下文仅保留当前批次、摘要和游标。`getCanvasNodes` 默认只读 `label/type/position`，端口、正文和输出须显式选择 `ports/data/outputs`；`dataKeys` 仅在选择 `data` 时筛选字段。详情和函数查询的 `nodeIds` 每批最多 20 个，须先去重；移动、重命名、删除和连接每批最多 64 项。

顶层 `nextCursor` 仅用于保持原参数继续节点分页。处理节点任一 `truncated` 时，仅查询所属节点，使用该项路径及偏移，不携带原 `cursor`：`text` 用该项 `path` 和 `nextOffset` 作为 `textOffset` 续读；`entries` 改用 `valueOffset`，没有 `nextOffset` 表示该路径已到末尾。`depth/budget` 沿该项 `path` 缩小范围重新查询，不携带旧 `cursor`；对象/数组的 `valueLimit` 最多 100，字符串的 `textLimit` 最多 4000，正偏移必须指定 `path`。路径最多 64 层和 2048 JSON UTF-8 字节，每段最多 256 字符；`pathDepthLimit/pathBytesLimit/circular` 不可靠重复请求补齐，`keyTooLong` 可用返回的 `nextOffset` 作为 `valueOffset` 跳过该键继续，但被跳过的值仍未读取。不把截断内容当完整证据。

默认复用当前项目和目标画布。有既有台账时核对绑定；用户已明确切换目标则按其授权操作，含糊的“继续”遇到不同绑定先澄清。新建、切换、重命名成功后使用返回的绑定，不沿用旧 ID。

| 工具 | 当前参数形状 |
|---|---|
| `getCanvas` | `{include?:["canvases","nodeTypes"],cursor?,limit?,canvasId?}` |
| `findCanvasNodes` | `{query?,types?,selectedOnly?,cursor?,limit?,canvasId?}` |
| `getCanvasNodes` | `{nodeIds:[...],fields?:["label","type","position","ports","data","outputs"],dataKeys?,path?,valueOffset?,valueLimit?,textOffset?,textLimit?,cursor?,canvasId?}` |
| `getCanvasEdges` | `{nodeIds?:[...],direction?:"incoming"/"outgoing"/"both",cursor?,limit?,canvasId?}` |
| `getNodeTools` | `{nodeIds:[...],names?,cursor?,limit?,canvasId?}` |
| `addNode` | `{type, position:{x,y}, label?}` |
| `nodeTools` | `{nodeId, name:"node:函数名", args:{...}}` |
| `connectNodes` | `{connections:[{source,sourceHandle,target,targetHandle}]}` |
| `moveNodes` | `{moves:[{nodeId,position:{x,y}}]}` |
| `renameNodes` | `{renames:[{nodeId,label}]}` |
| `deleteNodes` / `deleteEdges` | `{nodeIds:[...]}` / `{edgeIds:[...]}` |
| `addCanvas` / `switchCanvas` | `{name?}` / `{canvasId}` |
| `renameCanvas` | `{canvasId?,name}` |
| `fitCanvas` / `arrangeCanvas` | `{nodeIds?}` / `{}` |

批量修改按实际数量限制拆批。`addNode` 不接受任意 `data`、指定 ID 或正文；用返回的 `node.id` 查询 `getNodeTools`，再按完整 schema 用 `nodeTools` 填内容，新增回执不包含函数清单。不要调用旧版单数移动/重命名工具，不直接写画布 JSON。

结构操作的 ID 回执可能缩略为最多 100 项：`arrangeCanvas` 另给 `arrangedCount`，`fitCanvas` 给 `nodeCount`，`deleteNodes` 给 `removedEdgeCount`。`truncated` 只影响返回 ID 列表，不表示只完成预览部分，不为获取完整回执重复操作；改用只读工具核对。`nodeTools` 返回具体业务函数的结果，不受上述五个读取工具的 64 KiB 上限约束。

按现有布局从左到右放内容、资产、片段，同阶段纵向排列，避免覆盖用户节点。用 `fitCanvas` 展示本轮成果；`arrangeCanvas` 会整理全部顶层节点，只在整幅整理属于用户范围时调用。当前没有分组工具，不伪造分组接口。

## 内容与素材节点

- 文本使用该节点实际注册的 `node:setText({text})`。成功后用 `getCanvasNodes({ nodeIds: [目标ID], fields: ["data"], dataKeys: ["textPath"] })` 回读路径，读取对应正文核对并登记；`setText` 当前只返回正文，不返回路径。需要查看当前内存正文时用 `getCanvasNodes` 的 `path: ["outputs", "text", "value"]` 分段读取；持久化画布 JSON 不保存这份内联正文，不能据此判断文本为空。
- 正文由节点编辑与保存，不直接写其 `textPath` 绕过界面。状态文件和版本快照用实际文本文件工具保存；快照不作为第二份可编辑正文。
- 素材通过发现的 `node:setImage`、`node:setVideo`、`node:setAudio` 挂载，当前通常为 `{path,mimeType}`。`path` 使用工作区相对路径，指向本工作区实际存在、可读取的文件，不能填写预期输出或外部尚未导入的路径。
- 新图以图片生成节点制作，已采用的图优先用图片素材节点固定。下一版使用新候选生成节点，保留已采用节点和连接；不为重生成替换仍被下游引用的源节点。
- 当前文本节点只注册写入正文的 `node:setText`，文字由助手完成后写入。工作区 `read` 不等于视频理解，媒体核验见[交付](stateAndDelivery.md)。

## 真实引用与提示词

先用 `getCanvasNodes` 的 `ports` 检查源/目标端口的 ID、方向、类型，用 `getCanvasEdges` 检查已有连接。只把本段采用的媒体接给生成节点，不用连线表示阶段、批准或依赖索引。上游还在生成或未采用的候选不能成为正式参考。

生成节点 `prompt` 是本次唯一执行提示词入口，通过 `node:setPrompt({prompt})` 写入。完整剧本和分镜文本节点保留内容依据，不再用 STRING 连线重复挂到生成节点；当前实现会把相连文本全文追加到 prompt。现有无关 STRING 引用在已授权编辑范围内移除，否则说明影响后暂停该生成。

当供应商/画布接口实际使用 `{{ref N}}` 作为传输引用时，`{{ref N}}` 只能对应本次真实连接顺序与类型，不能把计划清单顺序当作真实顺序。**这属于执行层映射，不授权把 PART A 已定稿 `Reference binding` 的原始节点/资产句柄改写成另一套用户可见提示词格式。** 用现有的连线和节点查询还原顺序：

1. 用 `getCanvasEdges({ nodeIds: [目标ID], direction: "incoming" })` 分页读取全部入边，保持返回顺序，筛选实际输入端口的边。用 `getCanvasNodes` 显式指定 `fields: ["ports", "outputs"]` 分批核对源节点，确认源端口存在且类型兼容，从 `outputs[sourceHandle]` 取实际内容，按截断信息补齐必要字段。
2. 用 `getCanvasNodes` 的 `fields: ["data"], dataKeys: ["referenceOrder"]` 读取目标排序。以 `encodeURIComponent(JSON.stringify([source,sourceHandle]))` 为键，按 `data.referenceOrder[目标端口]` 中的位置稳定排序；没有列入的排最后并保留原入边顺序。仅在字段完整且确实不存在排序记录时按有效入边顺序。
3. 排序后第 N 项对应 `{{ref N}}`，不同类型共用编号。输出未就绪的输入仍占位并阻止生成，不能把空项删掉后继续套编号。节点/端口类型兼容性以运行时返回为准。

无法取得完整输入或证明顺序时保留提示词草稿并说明待核实项，不猜编号。

当前画布统一给引用编号，而部分供应商适配按图片、视频、音频重新组织请求。默认采用真实图片资产加已确认的原生声音方案；确需混合媒体时，必须核实画布顺序与实际模型/适配的对应关系。不能证明一致时停在“待引用映射确认”，说明具体冲突；不得静默丢掉指定音频、改模式或假称编号正确。

首帧、尾帧有明确语义，顺序变化可能交换作用。只有用户选择该路线且真实能力支持时使用，核对具体输入槽位；不强制所有片段抽尾帧。连接或参考来源变化后重新核对引用和提示词，原授权不自动覆盖变化后的执行方案。

## 模型与配置确认

- 沿用已确认且适用的模型；未选模型时先按主 `SKILL.md` 的规则询问用户，不因窗口里的自动默认值、供应商或返回顺序代选。
- 画幅、分辨率、模式和音频等回答是当前任务参数；影响已定稿提示词时回 PART A 修订受影响项。用户明确改模型时，按新模型重新适配并确认方案，不仅替换节点配置。
- 实时能力不支持用户的选择时，报告具体冲突并请用户确认替代方案，不静默切换。

## 生成前准备

1. 通过 `getNodeTools` 确认后，经 `nodeTools` 调用当前节点的 `node:getConfig`。按媒体类型核对 `config`、`models` 与可用的模式、参考和参数，不沿用不相关的默认值。
2. 先接好实际素材，再读取当前匹配模式。经 `nodeTools` 调用 `node:setConfig`：图片使用 `size/ratio`，视频使用 `duration/resolution/ratio/mode/generateAudio`，音频使用 `language/sampleRate/format`。换模型时成对提供 `providerId/modelId`；供应商额外字段通过 `other` 按所选模型 `rules` 填写。视频 `mode` 使用实际返回的字符串或数组；只传当前 schema 支持且本次要改的字段。
3. 写入完整提示词，再读配置与画布，核对实际 prompt、引用、规格和调用前 output。缺必要参考就停该生成并继续文稿；不能静默将图生图或多参改成无参考模式。
4. 固定本次方案：对象、数量、完整提示词、参数、参考文件与用途/顺序、执行次数；展示并沿用或取得具体消耗算力授权。算力无法查询时明确未知，不把对话 Token 当媒体消耗。
5. **临执行复核。** 用户回复后再次读取当前画布与配置，比对授权方案，包含节点、提示词、模式、声音、引用与数量。若发生变化，沿用仍匹配的对象；受影响对象重新展示差异并核对授权。不要以“已确认”执行界面后来被修改的配置。
6. 前置和授权满足时，经 `nodeTools` 调用该节点实际提供的 `node:generateImage`、`node:generateVideo` 或 `node:generateAudio`，内置节点的 `args` 为 `{}`。不绕过画布改走直接媒体工具。

读回与执行不是宿主提供的原子操作。复核后仍发生并发编辑时，本次输出不能仅凭当前 prompt 归因；保留尝试快照，标注依据待核实，不能承诺完全消除并发竞态。

## 生成中与结果回读

内置节点返回 `{ status: "generating" }` 表示启动或恢复，不代表产出。先记录旧输出；通过 `getNodeTools` 确认函数后，调用 `nodeTools({ nodeId, name: "node:getGenerationStatus", args: {} })`。状态为 `idle/running/succeeded/failed`，同时返回 `outputs`，可能带 `error` 或 `task: { taskId, state, resumable }`；`node:getConfig` 只查配置，不查任务。

同批已授权且互不依赖的节点可继续执行；依赖基础图、变体或前段采用结果的节点须等实际结果。仍在执行且无法继续等待时，汇总生成中节点和待办，不伪造自动唤醒或无限轮询。

状态成功后用 `getCanvasNodes` 回读 `outputs` 与必要 `data`，比对旧输出和任务记录，核对结果文件。仅有新路径不能证明结果属于本次方案；归属不清时先不下游采用。节点无状态函数时才根据现有输出、其他实际提供的状态能力或用户预览核验。

失败、超时或恢复后先核对节点状态与任务 ID，不盲重试。节点卸载可能中断等待，已保存任务可以在重新打开时复查；不要把 `idle` 或旧输出当作终态。仅用户确认放弃本任务时调用已发现的 `node:cancelGeneration`；`cancellationRequested` 不保证供应商撤单或费用变化。

结果能读取时按实际能力检查；视频采用和下一片段接戏见[状态与交付](stateAndDelivery.md)。只有实际确认采用的文件才固定为素材节点，引用能力不足或用户选择外部制作时，给最少必要导入要求，不强制外部平台。

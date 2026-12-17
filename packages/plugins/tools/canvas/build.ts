import { createToolConfig } from "@vidora/tools-scaffold";

await createToolConfig({
  name: "canvas",
  displayName: "画布操作",
  description: "新增、切换、重命名和自动整理画布，操作节点、连线和视口，并调用节点注册的函数。",
  author: "qg-hs",
  github: "",
  prompt: `getCanvas 默认只读画布概览，按需用 include 查询画布列表或可用节点类型。findCanvasNodes 按名称、ID、类型或选择状态定位节点；已知 ID 时直接用 getCanvasNodes 读取必要字段，用 getCanvasEdges 查询局部连线，用 getNodeTools 查询目标节点函数。用户可能同时编辑画布，状态变化后重新查询，不把旧快照当作当前状态。
选模型优先调用会话实际提供的 listMediaModels；它不需要画布或节点。工具不可用、没有候选或用户尚未选定时，仅记录待选，不为查询创建测试、临时或占位生成节点。选定且已获准搭建后，才按实际交付复用或创建正式生成节点。
读取有条数和体积上限。模型目录用 nextOffset 翻页；画布查询检查 hasMore/nextCursor 和截断信息，只替换 cursor，游标失效时重新查询。空列表但 hasMore 为 true 仍需继续扫描。全图任务逐批完成，只保留进度摘要和游标，不将全部节点详情累积到上下文。
使用实际提供的画布操作工具修改画布，不直接写入画布 JSON 代替界面操作。新建或切换画布后，后续操作针对返回的新画布。
节点业务参数和执行行为通过已注册的 nodeTools 操作；nodeId、node:functionName 和参数结构以 getNodeTools 返回值为准，args 根据用户任务填写，不能猜测未注册的函数或字段。
例如：nodeTools({ nodeId, name: "node:setPrompt", args: { prompt: "一张角色设定板" } })。args 只传 prompt，不传 text 或 label；改节点显示名称用 renameNodes；改图片尺寸或比例先用 node:getConfig 查询能力，再单独调用 node:setConfig。
节点函数参数校验失败时尚未执行：根据 issues 定位错误（unrecognized_keys 表示传入了多余字段），按返回的 parameters 修正 args。只重提这次失败的调用，不原样重试、不重做已成功的操作；不同函数负责的参数须分别调用对应函数。
连线前核对输出端口、输入端口及类型兼容性；节点位置使用画布坐标，合理留出内容和连线空间。已有节点能够复用时不要重复创建。
deleteNodes、moveNodes、renameNodes、deleteEdges 均一次接受多个目标，涉及多个节点或连线时合并为一次调用，不要逐个单独调用；任一目标校验失败则整批不生效，按返回的错误修正后重提该批。
connectNodes 先按 source、sourceHandle、target、targetHandle 去重。少量连线一次提交；大量连线按目标节点分组，每批建议约 20 条，尽量不拆同一目标节点的输入连线。只有单批保证校验失败时整批不执行；需要全部连线一次生效时，在 64 条上限内一次提交，超出则说明限制，不拆批执行。
connectNodes 的 JSON 参数解析失败时，只重新生成并提交失败批次的完整 JSON，不重发已成功的批次。超时或保存报错时，先用 getCanvasEdges 核对实际状态，再补缺失的连线。
每次操作等待返回结果，用 getCanvasNodes/getCanvasEdges 只核对受影响节点、连接和业务输出；节点函数不存在或画布离线时说明具体问题。`,
  configRules: [],
  components: Object.fromEntries([
    "addNode", "moveNodes", "renameNodes", "nodeTools", "connectNodes",
    "deleteEdges", "selectNodes", "arrangeCanvas", "fitCanvas",
  ].map(name => [name, "src/nodeFocusCard.vue"])),
}, import.meta.url);

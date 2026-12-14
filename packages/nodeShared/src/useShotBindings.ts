import { inject, nextTick } from "vue";
import { nodeTools, useFlowNode, useNodeInputs, useVueFlow, z } from "@vidora/nodes-scaffold/runtime";
import { validateConnection, type NodeData } from "@vidora/nodes-scaffold/connection";
import { referenceKey } from "./useNodeReferences";

export type BoardTile = { source: string; sourcePath: string; rows: number; columns: number; cell: number; path: string };
const ids = z.array(z.string().trim().min(1).max(256)).max(64);
const shotSchema = z.strictObject({
  shotId: z.string().trim().min(1).max(128),
  scenes: ids.min(1), characters: ids, props: ids,
  frames: ids.optional(),
  mode: z.union([z.string().min(1), z.array(z.string().min(1)).min(1).max(3)]).optional(),
});
type Shot = z.infer<typeof shotSchema>;
type Binding = Shot & { model: string; paths: string[]; order: string[] };
type ShotData = NodeData & { shotBinding?: Binding; boardTile?: BoardTile; model: string; mode?: string; referenceOrder?: Record<string, string[]> };
type Input = { prompt: string; mode?: string | string[]; images?: { path: string }[]; firstFrame?: { path: string }; lastFrame?: { path: string } };

type ShotOptions = {
  busy: () => boolean;
  imageModes?: () => (string | string[])[] | undefined;
  videoModes?: (images: number) => (string | string[])[];
};

export function useShotBindings({ busy, imageModes, videoModes }: ShotOptions) {
  const { node, id } = useFlowNode<ShotData>();
  const flow = useVueFlow();
  const { getSourceValue, getTargetValues } = useNodeInputs(flow);
  const batch = inject<(action: () => Promise<void>) => Promise<void>>("batchCanvasHistory", action => action());
  let bindingShot = false;

  function imagePath(source: string) {
    const image = getSourceValue(source, "image");
    if (source === id || image?.dataType !== "IMAGE") throw new Error(`镜头需要有效的图片源节点：${source}`);
    return image.value.url;
  }

  function resolveShot(shot: Shot) {
    const { frames = [], mode } = shot;
    if (videoModes ? !frames.length || !mode || mode === "text" : frames.length || mode) {
      throw new Error(videoModes ? "视频必须绑定采用分镜和非文字模式" : "分镜生图只绑定场景、人物和道具");
    }
    const assets = [...shot.scenes, ...shot.characters, ...shot.props];
    const all = [...frames, ...assets];
    const paths = all.map(imagePath);
    if (new Set(paths).size !== paths.length) throw new Error("镜头资产重复，请使用同一源节点一次");
    const modes = imageModes?.();
    if (modes?.length && !modes.includes("multiReference") && !(assets.length === 1 && modes.includes("singleImage"))) {
      throw new Error("当前生图模型无法同时接收本板所需资产，请选择兼容的参考模式");
    }
    const carried = new Set<string>();
    for (const frame of frames) {
      const tile = flow.findNode<ShotData>(frame)?.data.boardTile;
      if (tile && (imagePath(frame) !== tile.path || imagePath(tile.source) !== tile.sourcePath)) {
        throw new Error("分镜板或裁格已换版，请重新选取分镜");
      }
      const board = tile?.source ?? frame;
      const plan = flow.findNode<ShotData>(board)?.data.shotBinding;
      for (const input of getTargetValues(board, "in")) {
        if (input.dataType !== "IMAGE" || input.sourceHandle !== "image" || !input.value) continue;
        if (plan && assets.includes(input.source) && !plan.paths.includes(input.value.url)) {
          throw new Error("分镜使用的资产已换版，请重新核对采用图");
        }
        carried.add(input.source);
      }
    }
    // 单图和固定端点无法再放资产图，须能沿实际分镜来源追溯到所需资产。
    const direct = videoModes && !Array.isArray(mode) ? frames : all;
    if (direct === frames && assets.some(source => !carried.has(source))) {
      throw new Error("分镜上游缺少指定场景、人物或道具，请补齐分镜或使用多参考模式");
    }
    if (videoModes && !videoModes(direct.length).some(item => JSON.stringify(item) === JSON.stringify(mode))) {
      throw new Error("当前模型、模式与所需分镜和资产数量不匹配，不能降级为纯文字");
    }
    return { direct, paths };
  }

  function validateShot(input: Input, shotId?: string) {
    if (bindingShot) throw new Error("镜头正在绑定，请稍后重试");
    const binding = node.data.shotBinding;
    if (!binding && !shotId) {
      if (videoModes && getTargetValues(id, "in").some(item => {
        const data = flow.findNode<ShotData>(item.source)?.data;
        return data?.shotBinding || (data?.boardTile && flow.findNode<ShotData>(data.boardTile.source)?.data.shotBinding);
      })) throw new Error("视频使用了短剧分镜，请先用 bindShot 绑定镜头");
      return;
    }
    if (!binding || (shotId && binding.shotId !== shotId)) throw new Error("请先用 bindShot 绑定当前镜头");
    const { direct, paths } = resolveShot(binding);
    const values = getTargetValues(id, "in");
    const order = node.data.referenceOrder?.in ?? [];
    const submitted = input.images ?? [input.firstFrame, input.lastFrame].filter(item => item !== undefined);
    if (binding.model !== node.data.model || (videoModes && (JSON.stringify(binding.mode) !== node.data.mode || JSON.stringify(input.mode) !== node.data.mode))
      || JSON.stringify(paths) !== JSON.stringify(binding.paths) || JSON.stringify(order) !== JSON.stringify(binding.order)
      || values.length !== order.length || values.some(value => value.value === undefined || !order.includes(referenceKey(value)))
      || submitted.length !== direct.length || submitted.some((item, index) => item.path !== paths[index])) {
      throw new Error("镜头模型、资产版本、连线顺序或实际请求已变化，请重新 bindShot");
    }
    const markers = new Set([...input.prompt.matchAll(/\{\{ref (\d+)\}\}/g)].map(match => Number(match[1])));
    if ([...markers].some(index => index < 1 || index > order.length)) throw new Error("提示词引用超出当前镜头输入范围");
    if (!videoModes || Array.isArray(binding.mode)) {
      for (let i = 1; i <= direct.length; i++) {
        if (!markers.has(i)) throw new Error(`镜头提示词缺少图片引用 {{ref ${i}}}`);
      }
    }
  }

  nodeTools.register({
    name: "bindShot",
    description: "短剧生成前绑定镜头，自动连接已有图片源并锁定版本，不生成。shotId 为镜号；scenes、characters、props 分别为场景、人物、关键道具的源节点 ID 数组，无人物或道具传 []。" +
      (videoModes ? "视频另传 frames（单幅分镜或 splitStoryboard 返回节点 ID，按首尾顺序）与模型的实际 mode。多参直连全部，单图/首尾核对分镜上游。" : "分镜图不传 frames、mode。") +
      "先选模型，再绑定，最后按返回顺序写提示词；不自动删除无关入边。",
    parameters: shotSchema,
    async execute(shot, { signal }) {
      if (bindingShot || busy() || !node.data.model || !flow.nodesConnectable.value || node.connectable === false) throw new Error("请先选好模型并确认节点空闲可连接");
      const { direct, paths } = resolveShot(shot);
      const current = getTargetValues(id, "in");
      if (current.some(item => item.value === undefined || (item.dataType === "IMAGE" && (!direct.includes(item.source) || item.sourceHandle !== "image")))) {
        throw new Error("目标存在空引用或计划外图片，请先核对入边");
      }
      const connections = direct.map(source => ({ source, sourceHandle: "image", target: id, targetHandle: "in" }));
      const order = [...connections.map(referenceKey), ...current.filter(item => item.dataType !== "IMAGE").map(referenceKey)];
      const edges = connections.filter(edge => !current.some(item => referenceKey(item) === referenceKey(edge)))
        .map(edge => ({ ...edge, id: crypto.randomUUID() }));
      for (const edge of edges) {
        const sourceNode = flow.findNode(edge.source);
        if (!sourceNode || sourceNode.connectable === false || !validateConnection(edge, {
          sourceNode, targetNode: node, nodes: flow.getNodes.value, edges: flow.getEdges.value,
        })) throw new Error(`镜头资产不可连接：${edge.source}`);
      }
      const binding = { ...shot, paths, order, model: node.data.model };
      const { mode, referenceOrder, shotBinding } = node.data;
      await batch(async () => {
        bindingShot = true;
        try {
          if (edges.length) flow.addEdges(edges);
          node.data.referenceOrder = { ...referenceOrder, in: [...order] };
          // 入边会触发视频节点自动选模式。等输入同步完成再锁定申请的模式，避免被旧的空输入重置。
          await nextTick();
          signal?.throwIfAborted();
          if (flow.findNode(id) !== node || node.data.model !== binding.model || busy()
            || getTargetValues(id, "in").length !== order.length || edges.some(edge => !flow.findEdge(edge.id))
            || JSON.stringify(resolveShot(shot).paths) !== JSON.stringify(paths)) {
            throw new Error("镜头引用连接未生效，请重新读取画布");
          }
          if (videoModes) node.data.mode = JSON.stringify(shot.mode);
          node.data.shotBinding = binding;
        } catch (error) {
          if (edges.length) flow.removeEdges(edges.map(edge => edge.id));
          await nextTick();
          Object.assign(node.data, { mode, referenceOrder, shotBinding });
          throw error;
        } finally {
          bindingShot = false;
        }
      });
      return { shotId: shot.shotId, images: direct.map((nodeId, index) => ({ nodeId, path: paths[index], ref: index + 1 })) };
    },
  });
  return validateShot;
}

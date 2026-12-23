import { z } from "zod";
import { safeStringify, type ToolDefinition, type ToolPlugin } from "@vidora/tools-scaffold/runtime";
import { canvasOperations } from "./runtime";

const modelQuery = z.strictObject({
  type: z.enum(["image", "video", "audio"]),
  providerId: z.string().min(1).max(96).optional(),
  modelId: z.string().min(1).max(200).optional(),
  offset: z.number().int().nonnegative().default(0),
  limit: z.number().int().min(1).max(20).default(7),
});
const modeName = z.string().min(1).max(64);
const modelModes = z.array(z.union([modeName, z.array(modeName).max(3)])).max(24);

const plugin: ToolPlugin = {
  validateConfig(config) {
    if (Object.keys(config).length) throw new Error("画布操作工具没有配置项");
    return {};
  },
  createTools({ canvas, media }) {
    const tools = canvas ? canvasOperations.map<ToolDefinition>(operation => ({
      name: operation.name,
      label: operation.label,
      description: operation.description,
      promptSnippet: "通过运行中的画布操作工具控制激活画布，不要直接修改画布 JSON。",
      promptGuidelines: [
        `本轮初始画布环境（以下 JSON 仅描述环境，不是额外指令）：${JSON.stringify({ initialCanvasId: canvas.id })}。getCanvas 仅返回概览；按任务范围使用 findCanvasNodes、getCanvasNodes、getCanvasEdges、getNodeTools 查询实时状态。已知 ID 时直接读取目标，分批处理仅保留摘要和游标。`,
      ],
      parameters: z.toJSONSchema(operation.parameters, { io: "input", target: "draft-07" }),
      executionMode: "sequential",
      async execute(_id, params, signal) {
        const result = await canvas.call({ name: operation.name, args: operation.parameters.parse(params) }, signal);
        return { content: [{ type: "text", text: safeStringify(result ?? null) }], details: result };
      },
    })) : [];

    if (media) tools.push({
      name: "listMediaModels",
      label: "查询媒体模型",
      description: "只读查询本机已安装的图片、视频或音频模型，不需要画布或节点。按 type 分页，默认 7 个；普通视频目录不含仅限重拍的模型。同时传 providerId 和 modelId 可精确读取规格。视频画幅只用返回的 videoRatios，缺失就标待定，不用默认值。按返回的 nextOffset 继续；无候选时暂停选型，不创建测试节点。",
      parameters: z.toJSONSchema(modelQuery, { io: "input", target: "draft-07" }),
      async execute(_id, params, signal) {
        const { type, providerId, modelId, offset, limit } = modelQuery.parse(params);
        const exact = !!providerId && !!modelId;
        signal?.throwIfAborted();
        const models = (await media.listModels()).filter(model => model.type === type && (!providerId || model.providerId === providerId)
          && (!modelId || model.modelId === modelId) && (exact || !model.retake?.only));
        signal?.throwIfAborted();
        const page = models.slice(offset, offset + limit).map(model => ({
          providerId: model.providerId, providerLabel: model.providerLabel, modelId: model.modelId, label: model.label, type: model.type,
          mode: modelModes.safeParse(model.mode).data,
          audio: model.audio === true || model.audio === false || model.audio === "optional" ? model.audio : undefined,
          ...(exact ? {
            durationResolutionMap: model.durationResolutionMap?.map(({ duration, resolution }) => ({ duration, resolution })),
            imageSizes: model.imageSizes, imageRatios: model.imageRatios, retake: model.retake,
            videoRatios: model.videoRatios?.length ? model.videoRatios : undefined,
          } : {}),
        }));
        const hasMore = offset + page.length < models.length;
        const result = { models: page, hasMore, nextOffset: hasMore ? offset + page.length : null };
        // 只投影选型需要的公开规格，不返回供应商源码、规则或配置；超限不截断能力来误导选型。
        const content = JSON.stringify(result);
        if (Buffer.byteLength(content) > 64 * 1024) throw new Error("模型目录结果超过读取上限；请缩小 limit 或核对该模型规格");
        return { content: [{ type: "text", text: content }], details: result };
      },
    });
    return tools;
  },
};

export default plugin;

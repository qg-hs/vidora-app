import { Hono } from "hono";
import { stream, streamSSE } from "hono/streaming";
import { z } from "zod";
import type { Message } from "@earendil-works/pi-ai";
import u from "@/utils";
import { error, errorFromCause, success } from "@/lib/responseFormat";
import { translateError, translateMessage, validationOptions } from "@/lib/i18n";
import type { BalanceSink } from "@/utils/media/billing";
import { toHttpRequest } from "@/http/request";

export const aiGeneration = new Hono();

const textPart = z.object({ type: z.literal("text"), text: z.string(), textSignature: z.string().optional() });
const imagePart = z.object({ type: z.literal("image"), data: z.string(), mimeType: z.string().startsWith("image/") });
const toolName = z.string().regex(/^[a-z][a-zA-Z0-9]{0,63}$/);
const toolDeclaration = z.object({
  name: toolName,
  description: z.string().min(1).max(10000),
  parameters: z.record(z.string(), z.json()).refine(value => value.type === "object" && JSON.stringify(value).length <= 100000, "工具参数必须是 JSON 对象结构，且不超过 100 KB"),
  constrainedSampling: z.union([
    z.literal(false),
    z.object({ type: z.literal("json_schema"), strict: z.enum(["prefer", "require"]) }),
    z.object({ type: z.literal("grammar"), variants: z.object({ openai_lark: z.string().optional(), openai_regex: z.string().optional() }) }),
  ]).optional(),
});
const messageSchema: z.ZodType<Message> = z.discriminatedUnion("role", [
  z.object({
    role: z.literal("system"),
    content: z.union([z.string().max(100000), z.array(textPart).max(1000)]),
    sections: z.record(z.string().min(1).max(128), z.string().max(100000).nullable()).optional(),
    toolsAdded: z.array(toolDeclaration).max(32).refine(tools => new Set(tools.map(tool => tool.name)).size === tools.length, "工具名称不能重复").optional(),
    toolsRemoved: z.array(z.object({ name: toolName })).max(32).optional(),
    timestamp: z.number().nonnegative(),
  }),
  z.object({
    role: z.literal("user"), content: z.union([z.string(), z.array(z.union([textPart, imagePart])).max(1000)]),
    timestamp: z.number().nonnegative(),
  }),
  z.looseObject({
    role: z.literal("assistant"),
    content: z.array(z.discriminatedUnion("type", [
      textPart,
      z.object({ type: z.literal("thinking"), thinking: z.string(), thinkingSignature: z.string().optional(), redacted: z.boolean().optional() }),
      z.object({
        type: z.literal("toolCall"), id: z.string().min(1), name: z.string().min(1), arguments: z.record(z.string(), z.json()),
        thoughtSignature: z.string().optional(), namespace: z.string().optional(), argumentsError: z.string().optional(),
      }),
    ])).max(1000),
    api: z.string().min(1), provider: z.string().min(1), model: z.string().min(1), timestamp: z.number().nonnegative(),
    stopReason: z.enum(["pending", "stop", "length", "toolUse", "error", "aborted", "deferred"]),
    usage: z.looseObject({
      input: z.number().nonnegative(), output: z.number().nonnegative(), cacheRead: z.number().nonnegative(), cacheWrite: z.number().nonnegative(),
      totalTokens: z.number().nonnegative(),
      cost: z.object({ input: z.number(), output: z.number(), cacheRead: z.number(), cacheWrite: z.number(), total: z.number() }),
    }),
  }),
  z.looseObject({
    role: z.literal("toolResult"), toolCallId: z.string().min(1), toolName: z.string().min(1),
    content: z.array(z.union([textPart, imagePart])).max(1000), isError: z.boolean(), timestamp: z.number().nonnegative(),
  }),
]);

const contextSchema = z.strictObject({
  messages: z.array(messageSchema).min(1).max(2000),
}).refine(context => Buffer.byteLength(JSON.stringify(context)) <= 8000000, "模型上下文不能超过 8 MB")
  .refine(({ messages }) => {
    const tools = new Set<string>();
    for (const message of messages) {
      if (message.role !== "system") continue;
      for (const tool of message.toolsRemoved ?? []) tools.delete(tool.name);
      for (const tool of message.toolsAdded ?? []) tools.add(tool.name);
      if (tools.size > 32) return false;
    }
    return true;
  }, "同时启用的工具不能超过 32 个");

const generateSchema = z.object({
  providerId: z.string().min(1), modelId: z.string().min(1),
  requestId: z.uuid().optional(),
  context: contextSchema,
  directory: z.string().min(1).max(4096).optional(),
  references: z.array(u.ai.aiReferenceSchema).max(32).optional(),
});

aiGeneration.post("/generate", async c => {
  u.mcpControl.assertAppRequest(toHttpRequest(c));
  const parsed = generateSchema.safeParse(await c.req.json().catch(() => null), validationOptions());
  if (!parsed.success) return c.json(error("参数错误", null, 400), 400);
  const input = parsed.data;
  const configured = await u.ai.getConfiguredModel(input.providerId, input.modelId);
  const controller = new AbortController();
  try {
    const directory = input.references?.some(item => item.dataType !== "STRING")
      ? await u.workspace.resolveWorkspace(toHttpRequest(c), input.directory ?? "") : undefined;
    const references = await u.ai.readAiReferences(directory, input.references ?? [], controller.signal, configured.provider);
    controller.signal.throwIfAborted();
    c.header("Cache-Control", "no-cache, no-transform");
    c.header("X-Accel-Buffering", "no");
    return streamSSE(c, async s => {
      let heartbeat: ReturnType<typeof setInterval> | undefined;
      const close = () => {
        clearInterval(heartbeat);
        controller.abort();
      };
      s.onAbort(close);
      heartbeat = setInterval(() => {
        void s.write(": keepalive\n\n").catch(close);
      }, 20000);
      try {
        const modelStream = u.ai.streamAi(configured, input.context, controller.signal, references);
        for await (const event of modelStream) {
          if (event.type === "text_delta" || event.type === "thinking_delta") {
            await s.writeSSE({ data: JSON.stringify({ type: event.type === "text_delta" ? "text" : "reasoning", delta: event.delta }) });
          }
        }
        const message = await modelStream.result();
        if (message.stopReason === "error" || message.stopReason === "aborted") throw new Error(message.errorMessage || "模型请求失败");
        await s.writeSSE({ data: JSON.stringify({ type: "done", message }) });
      } catch (cause) {
        await s.writeSSE({ data: JSON.stringify({ type: "error", message: cause instanceof Error ? translateError(cause) : translateMessage("模型请求失败") }) }).catch(() => {});
      } finally {
        clearInterval(heartbeat);
        controller.abort();
      }
    });
  } catch (cause) {
    controller.abort();
    throw cause;
  }
});

aiGeneration.post("/media/generate", async c => {
  u.mcpControl.assertAppRequest(toHttpRequest(c));
  const body = await c.req.json().catch(() => null);
  const base = z.object({
    directory: z.string().min(1).max(4096), mediaType: z.enum(["image", "video", "audio"]), taskId: z.uuid().optional(),
    nodeId: z.string().min(1).max(256).optional(), canvasPath: z.string().min(1).max(4096).optional(),
  }).passthrough().safeParse(body);
  if (!base.success) return c.json(error("参数错误", null, 400), 400);
  const { directory, mediaType, taskId, nodeId, canvasPath, ...request } = base.data;
  const schema = mediaType === "image" ? u.mediaSchemas.imageGenerationSchema
    : mediaType === "video" ? u.mediaSchemas.videoGenerationSchema : u.mediaSchemas.audioGenerationSchema;
  const parsed = schema.safeParse(request, validationOptions());
  if (!parsed.success) {
    return c.json(error("参数错误", parsed.error.issues.map(issue => ({ ...issue, message: translateMessage(issue.message) })), 400), 400);
  }
  const cwd = await u.workspace.resolveWorkspace(toHttpRequest(c), directory);
  if (taskId) {
    if (c.req.raw.signal.aborted) return c.json(error("请求已取消", null, 400), 400);
    await u.mediaTasks.start(cwd, taskId, mediaType, parsed.data, { nodeId, canvasPath });
    c.header("Cache-Control", "no-store");
    return c.json(success({ taskId }));
  }
  if (c.req.raw.signal.aborted) return c.json(error("请求已取消", null, 400), 400);
  c.header("Content-Type", "application/json; charset=utf-8");
  c.header("Cache-Control", "no-cache, no-transform");
  c.header("X-Accel-Buffering", "no");
  return stream(c, async s => {
    const controller = new AbortController();
    s.onAbort(() => controller.abort());
    const heartbeat = setInterval(() => {
      void s.write("\n").catch(() => controller.abort());
    }, 20000);
    try {
      // ACT: JSON 允许前导空白，保活时保留现有 response.json() 契约。
      const files = await u.mediaGeneration.generateMedia(cwd, mediaType, parsed.data, controller.signal);
      await s.write(JSON.stringify(success(files)));
    } catch (cause) {
      await s.write(JSON.stringify(errorFromCause(cause))).catch(() => {});
    } finally {
      clearInterval(heartbeat);
      controller.abort();
    }
  });
});

aiGeneration.get("/media/balanceEvents", async c => {
  const parsed = z.object({
    accountIds: z.string().max(6499).regex(/^[a-f0-9]{64}(,[a-f0-9]{64}){0,99}$/),
  }).safeParse(c.req.query());
  if (!parsed.success) return c.json(error("参数错误", null, 400), 400);
  // ACT: 原生 EventSource 无自定义请求头；沿用 FFmpeg 通知流的同源校验。
  u.mcpControl.getAppOrigin(toHttpRequest(c));
  u.mediaBilling.assertBalanceEvents(parsed.data.accountIds.split(","));
  c.header("Cache-Control", "no-cache, no-transform");
  c.header("X-Accel-Buffering", "no");
  return streamSSE(c, async s => {
    let destroyed = false;
    const closeRef: { current?: () => void } = {};
    const sink: BalanceSink = {
      get destroyed() { return destroyed; },
      write(chunk) {
        if (destroyed) return;
        void s.write(chunk).catch(() => { destroyed = true; closeRef.current?.(); });
      },
    };
    closeRef.current = u.mediaBilling.connectBalanceEvents(parsed.data.accountIds.split(","), sink);
    s.onAbort(() => { destroyed = true; closeRef.current?.(); });
    while (!s.aborted && !destroyed) await s.sleep(1000);
    destroyed = true;
    closeRef.current?.();
  });
});

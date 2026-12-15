import { Hono } from "hono";
import { stream } from "hono/streaming";
import { z } from "zod";
import u from "@/utils";
import { error, success } from "@/lib/responseFormat";
import { t, translateError } from "@/lib/i18n";
import { thinkingLevels } from "@/lib/modelReasoning";
import { getAgentModelConfiguration } from "@/agent/runtime/model";
import { detectMimeType } from "@/utils/media/priceReference";
import { toHttpRequest } from "@/http/request";

export const singleAgent = new Hono();

const answerSchema = z.strictObject({
  sessionId: z.uuid(), callId: z.uuid(), cancelled: z.boolean().optional(), skipped: z.boolean().optional(),
  answer: z.string().trim().min(1).max(8000).optional(),
  values: z.record(z.string().max(64), z.union([z.string().max(8000), z.number(), z.boolean(), z.null(), z.array(z.string().max(300)).max(20)])).optional(),
});

singleAgent.post("/answer", async c => {
  const parsed = answerSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json(error("参数错误", null, 400), 400);
  const { sessionId, callId, ...response } = parsed.data;
  return c.json(success(u.singleAgent.answer(sessionId, callId, response)));
});

const controlSchema = z.strictObject({ sessionId: z.uuid(), runId: z.uuid().optional(), action: z.enum(["pause", "resume", "stop", "close"]) });

singleAgent.post("/control", async c => {
  const parsed = controlSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json(error("参数错误", null, 400), 400);
  return c.json(success(await u.singleAgent.control(parsed.data.sessionId, parsed.data.action, parsed.data.runId)));
});

const toolResultSchema = z.strictObject({
  sessionId: z.uuid(), callId: z.uuid(), partial: z.boolean().optional(), error: z.string().max(20000).optional(),
  result: z.looseObject({
    content: z.array(z.union([
      z.looseObject({ type: z.literal("text"), text: z.string() }),
      z.looseObject({ type: z.literal("image"), data: z.string(), mimeType: z.string().startsWith("image/") }),
    ])),
    details: z.json().default({}),
  }).optional(),
}).refine(input => (input.result !== undefined) !== (input.error !== undefined), "必须提供工具结果或错误信息")
  .refine(input => !input.partial || input.result !== undefined, "工具增量必须提供结果");

singleAgent.post("/toolResult", async c => {
  const parsed = toolResultSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json(error("参数错误", null, 400), 400);
  const { sessionId, callId, ...result } = parsed.data;
  u.singleAgent.toolResult(sessionId, callId, result);
  return c.json(success());
});

const toolName = z.string().regex(/^[a-zA-Z0-9_-]{1,128}$/);
const createSchema = z.strictObject({
  tools: z.array(z.union([
    toolName,
    z.strictObject({ plugin: toolName, names: z.array(toolName).min(1).refine(names => new Set(names).size === names.length, "工具名称不能重复").optional() }),
    z.strictObject({ node: z.string().max(96).regex(/^[a-z][a-zA-Z0-9]*$/), names: z.array(toolName).min(1).refine(names => new Set(names).size === names.length, "工具名称不能重复").optional() }),
    z.strictObject({
      name: toolName, label: z.string().trim().min(1).max(200).optional(), description: z.string().trim().min(1).max(20000),
      parameters: z.record(z.string(), z.json()).refine(value => value.type === "object" && JSON.stringify(value).length <= 100000, "工具参数必须是 JSON 对象结构，且不超过 100 KB"),
      executionMode: z.enum(["sequential", "parallel"]).optional(),
    }),
  ])).max(128),
  directory: z.string().min(1).max(4096).optional(),
  systemPrompt: z.string().max(100000).optional(),
});

singleAgent.post("/create", async c => {
  const parsed = createSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json(error("参数错误", null, 400), 400);
  const req = toHttpRequest(c);
  u.mcpControl.assertAppRequest(req);
  const input = parsed.data;
  const directory = input.directory ? await u.workspace.resolveWorkspace(req, input.directory) : undefined;
  const controller = new AbortController();
  let sessionId: string | undefined;
  const abort = () => {
    if (controller.signal.aborted) return;
    controller.abort();
    if (sessionId) void u.singleAgent.close(sessionId).catch(cause => console.error("清理临时对话失败：", cause));
  };
  c.req.raw.signal.addEventListener("abort", abort, { once: true });
  try {
    const result = await u.singleAgent.create({ ...input, directory }, controller.signal);
    sessionId = result.sessionId;
    controller.signal.throwIfAborted();
    c.header("Cache-Control", "no-store");
    return c.json(success(result));
  } catch (cause) {
    if (sessionId) await u.singleAgent.close(sessionId);
    throw cause;
  } finally {
    c.req.raw.signal.removeEventListener("abort", abort);
  }
});

const maxImageBytes = 10 * 1024 * 1024;
const imageSchema = z.strictObject({
  type: z.literal("image"),
  data: z.string().min(4).max(Math.ceil(maxImageBytes / 3) * 4).regex(/^[A-Za-z0-9+/]+={0,2}$/),
  mimeType: z.enum(["image/png", "image/jpeg", "image/webp", "image/gif"]),
}).refine(image => {
  const bytes = Buffer.from(image.data, "base64");
  return bytes.byteLength > 0 && bytes.byteLength <= maxImageBytes && bytes.toString("base64") === image.data
    && detectMimeType(bytes, "") === image.mimeType;
}, { error: () => t`图片内容、格式或大小无效，单张图片不能超过 10 MiB` });

const runSchema = z.strictObject({
  sessionId: z.uuid(), runId: z.uuid(), prompt: z.string().trim().min(1).max(100000),
  providerId: z.string().min(1).max(200), modelId: z.string().min(1).max(500),
  thinkingLevel: z.enum(thinkingLevels).optional(),
  includeToolResults: z.boolean().optional(),
  compaction: z.boolean().optional(),
  images: z.array(imageSchema).max(16).refine(images => images.reduce((total, image) => total + Buffer.byteLength(image.data, "base64"), 0) <= 64 * 1024 * 1024, { error: () => t`本次对话图片总量不能超过 64 MiB` }).optional(),
});

singleAgent.post("/run", async c => {
  const parsed = runSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json(error("参数错误", null, 400), 400);
  u.mcpControl.assertAppRequest(toHttpRequest(c));
  const input = parsed.data;
  await getAgentModelConfiguration(input.providerId, input.modelId, input.thinkingLevel);
  const controller = new AbortController();
  c.req.raw.signal.addEventListener("abort", () => controller.abort(), { once: true });
  const buffered: string[] = [];
  let streamWrite: ((chunk: string) => void) | undefined;
  const write = (chunk: string) => {
    if (streamWrite) streamWrite(chunk);
    else buffered.push(chunk);
  };
  const send = (event: { type: string; message?: string }) => {
    write(`${JSON.stringify(event.type === "error" ? { ...event, message: translateError(new Error(event.message ?? "")) } : event)}\n`);
  };
  const start = Promise.withResolvers<void>();
  let started = false;
  const runPromise = u.singleAgent.run(input, send as Parameters<typeof u.singleAgent.run>[1], controller.signal, () => {
    started = true;
    start.resolve();
  });
  try {
    await Promise.race([start.promise, runPromise]);
    if (!started) throw new Error("对话启动失败");
  } catch (cause) {
    controller.abort();
    throw cause;
  }
  c.header("Content-Type", "application/x-ndjson; charset=utf-8");
  c.header("Cache-Control", "no-store, no-transform");
  c.header("X-Accel-Buffering", "no");
  return stream(c, async s => {
    let writeChain: Promise<unknown> = Promise.resolve();
    streamWrite = chunk => {
      writeChain = writeChain.then(() => s.write(chunk)).catch(() => controller.abort());
    };
    for (const chunk of buffered.splice(0)) streamWrite(chunk);
    s.onAbort(() => controller.abort());
    const heartbeat = setInterval(() => {
      void s.write("\n").catch(() => controller.abort());
    }, 1000);
    try {
      await runPromise;
      await writeChain;
    } catch {
      // ACT: 运行期错误由 singleAgent 通过 error 事件上报，流在这里结束。
    } finally {
      clearInterval(heartbeat);
      controller.abort();
    }
  });
});

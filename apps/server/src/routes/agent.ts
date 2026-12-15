import { Hono } from "hono";
import { stream } from "hono/streaming";
import { parseFrontmatter } from "@earendil-works/pi-coding-agent";
import { readFile } from "@vidora/file";
import { join, relative } from "node:path";
import { z } from "zod";
import { safeStringify, type CanvasInfo } from "@vidora/tools-scaffold/runtime";
import type { AgentEvent, AgentSessionStatus } from "@/agent/runtime/types";
import u from "@/utils";
import { error, success } from "@/lib/responseFormat";
import { translateError, translateMessage } from "@/lib/i18n";
import { thinkingLevels } from "@/lib/modelReasoning";
import { getAgentModelConfiguration } from "@/agent/runtime/model";
import { toHttpRequest } from "@/http/request";

export const agent = new Hono();

agent.post("/answer", async c => {
  const parsed = z.object({
    directory: z.string().min(1).max(4096),
    callId: z.uuid(),
    cancelled: z.boolean().optional(),
    skipped: z.boolean().optional(),
    answer: z.string().trim().min(1).max(8000).optional(),
    values: z.record(z.string().max(64), z.union([z.string().max(8000), z.number(), z.boolean(), z.null(), z.array(z.string().max(300)).max(20)])).optional(),
  }).safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json(error("参数错误", null, 400), 400);
  const req = toHttpRequest(c);
  const { directory, callId, ...response } = parsed.data;
  const cwd = await u.workspace.resolveWorkspace(req, directory);
  return c.json(success(u.question.answerQuestion(cwd, callId, response, u.workspace.isLocalWorkspaceRequest(req))));
});

agent.post("/branch", async c => {
  const parsed = z.object({
    directory: z.string().min(1).max(4096),
    sessionFile: z.string().regex(/^[\w-]+\.jsonl$/),
    entryId: z.string().min(1).max(128).optional(),
    replyTo: z.string().min(1).max(128).optional(),
  }).safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json(error("参数错误", null, 400), 400);
  const { directory, sessionFile, entryId, replyTo } = parsed.data;
  const { directory: cwd, path } = await u.workspaceFile.resolveWorkspaceFile(toHttpRequest(c), directory, `.agent/sessions/${sessionFile}`);
  c.header("Cache-Control", "no-store");
  return c.json(success(await u.agent.branchAgentConversation(cwd, path, { entryId, replyTo })));
});

agent.post("/canvasResult", async c => {
  const parsed = z.object({
    directory: z.string().min(1),
    callId: z.uuid(),
    result: z.json().optional(),
    error: z.string().min(1).max(8000).optional(),
    cancelled: z.boolean().optional(),
    unavailable: z.boolean().optional(),
  }).safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json(error("参数错误", null, 400), 400);
  const { directory, callId, ...response } = parsed.data;
  const cwd = await u.workspace.resolveWorkspace(toHttpRequest(c), directory);
  u.canvas.finishCanvasCall(cwd, callId, response);
  return c.json(success());
});

agent.post("/create", async c => {
  const parsed = z.object({ directory: z.string().min(1).max(4096) }).safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json(error("参数错误", null, 400), 400);
  const cwd = await u.workspace.resolveWorkspace(toHttpRequest(c), parsed.data.directory);
  return c.json(success(await u.agent.createAgentConversation(cwd)));
});

const sessionQuerySchema = z.object({
  directory: z.string().min(1).max(4096), sessionFile: z.string().regex(/^[\w-]+\.jsonl$/),
});

agent.get("/get", async c => {
  const parsed = sessionQuerySchema.safeParse(c.req.query());
  if (!parsed.success) return c.json(error("参数错误", null, 400), 400);
  const { directory, sessionFile } = parsed.data;
  const { directory: cwd, path } = await u.workspaceFile.resolveWorkspaceFile(toHttpRequest(c), directory, `.agent/sessions/${sessionFile}`);
  c.header("Cache-Control", "no-store");
  return c.json(success(await u.agent.getAgentSession(cwd, path)));
});

agent.get("/status", async c => {
  const parsed = sessionQuerySchema.safeParse(c.req.query());
  if (!parsed.success) return c.json(error("参数错误", null, 400), 400);
  const { directory, sessionFile } = parsed.data;
  const { path } = await u.workspaceFile.resolveWorkspaceFile(toHttpRequest(c), directory, `.agent/sessions/${sessionFile}`);
  const active = u.agent.getActiveAgentSession(path);
  c.header("Cache-Control", "no-store");
  return c.json(success<AgentSessionStatus>({
    running: Boolean(active), runId: active?.runId, compacting: active?.session?.isCompacting ?? false,
    queue: u.agent.getAgentQueue(active),
  }));
});

agent.get("/list", async c => {
  const parsed = z.object({ directory: z.string().min(1).max(4096) }).safeParse(c.req.query());
  if (!parsed.success) return c.json(error("参数错误", null, 400), 400);
  const cwd = await u.workspace.resolveWorkspace(toHttpRequest(c), parsed.data.directory);
  c.header("Cache-Control", "no-store");
  try {
    const { path } = await u.workspaceFile.resolveWorkspacePath(cwd, ".agent/sessions");
    return c.json(success(await u.agent.listAgentSessions(cwd, path)));
  } catch (cause) {
    if ((cause as NodeJS.ErrnoException).code !== "ENOENT") throw cause;
    return c.json(success([]));
  }
});

const mentionShape = {
  operation: z.enum(["canvases", "nodes", "outputs", "selectCanvas", "assets", "selectAsset"]),
  directory: z.string().min(1).max(4096), canvasId: z.string().min(1).max(4096).optional(),
  nodeId: z.string().min(1).max(256).optional(), outputId: z.string().min(1).max(256).optional(),
  path: z.string().max(4096).optional(), query: z.string().max(200).optional(), cursor: z.string().max(4096).optional(),
  limit: z.coerce.number().int().min(1).max(50).optional(),
};

agent.get("/mentionSource", async c => {
  const parsed = z.object(mentionShape).safeParse(c.req.query());
  if (!parsed.success) return c.json(error("参数错误", null, 400), 400);
  const args = parsed.data;
  const directory = await u.workspace.resolveWorkspace(toHttpRequest(c), args.directory);
  const signal = c.req.raw.signal;
  const options = { query: args.query, cursor: args.cursor, limit: args.limit, signal };
  let result: unknown;
  if (args.operation === "canvases") result = await u.mentionFiles.listMentionCanvases(directory, signal);
  else if (args.operation === "assets") result = await u.mentionFiles.queryMentionAssets({ ...options, path: args.path });
  else if (args.operation === "selectAsset") {
    if (!args.path) return c.json(error("请选择素材", null, 400), 400);
    result = await u.mentionFiles.selectMentionAsset(args.path);
  } else {
    if (!args.canvasId) return c.json(error("请选择画布", null, 400), 400);
    if (args.operation === "nodes") result = await u.mentionFiles.queryStoredMentionNodes(directory, args.canvasId, options);
    else {
      if (!args.nodeId) return c.json(error("请选择节点", null, 400), 400);
      result = await u.mentionFiles.storedMentionOutput(directory, args.canvasId, args.nodeId, args.operation === "selectCanvas" ? args.outputId ?? null : undefined);
    }
  }
  signal.throwIfAborted();
  c.header("Cache-Control", "no-store");
  return c.json(success(result));
});

agent.delete("/message", async c => {
  const parsed = z.object({
    directory: z.string().min(1).max(4096),
    sessionFile: z.string().regex(/^[\w-]+\.jsonl$/),
    entryIds: z.array(z.string().min(1).max(128)).min(1).max(1000).optional(),
    replyTo: z.string().min(1).max(128).optional(),
  }).safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json(error("参数错误", null, 400), 400);
  const { directory, sessionFile, entryIds, replyTo } = parsed.data;
  const { directory: cwd, path } = await u.workspaceFile.resolveWorkspaceFile(toHttpRequest(c), directory, `.agent/sessions/${sessionFile}`);
  c.header("Cache-Control", "no-store");
  return c.json(success(await u.agent.deleteAgentMessage(cwd, path, { entryIds, replyTo })));
});

const queueSchema = z.object({
  directory: z.string().min(1).max(4096),
  sessionFile: z.string().regex(/^[\w-]+\.jsonl$/),
  runId: z.uuid(),
});

agent.post("/queue/clear", async c => {
  const parsed = queueSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json(error("参数错误", null, 400), 400);
  const { directory, sessionFile, runId } = parsed.data;
  const { path } = await u.workspaceFile.resolveWorkspaceFile(toHttpRequest(c), directory, `.agent/sessions/${sessionFile}`);
  c.header("Cache-Control", "no-store");
  return c.json(success(u.agent.clearAgentQueue(path, runId)));
});

agent.patch("/rename", async c => {
  const parsed = z.object({
    directory: z.string().min(1).max(4096),
    sessionFile: z.string().regex(/^[\w-]+\.jsonl$/),
    name: z.string().trim().min(1).max(80),
  }).safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json(error("参数错误", null, 400), 400);
  const { directory, sessionFile, name } = parsed.data;
  const { directory: cwd, path } = await u.workspaceFile.resolveWorkspaceFile(toHttpRequest(c), directory, `.agent/sessions/${sessionFile}`);
  return c.json(success(await u.agent.renameAgentSession(cwd, path, name.trim())));
});

const skillDefaultPromptSchema = z.string().max(2000).transform(value => value.replace(/\r\n?/g, "\n").trim())
  .refine(value => !!value && !/^\/skill:/i.test(value) && !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value));

agent.get("/skills", async c => {
  const parsed = z.object({ directory: z.string().min(1).max(4096) }).safeParse(c.req.query());
  if (!parsed.success) return c.json(error("参数错误", null, 400), 400);
  const cwd = await u.workspace.resolveWorkspace(toHttpRequest(c), parsed.data.directory);
  const { skills } = u.agent.loadAgentSkills(cwd);
  const workspaceSkills = join(cwd, "skill");
  const globalSkills = u.skillFile.directory();
  const items = await Promise.all(skills.map(async ({ name, description, filePath }) => {
    const { frontmatter } = parseFrontmatter(await readFile(filePath, "utf8"));
    const metadata = frontmatter.metadata && typeof frontmatter.metadata === "object" && !Array.isArray(frontmatter.metadata)
      ? frontmatter.metadata as Record<string, unknown> : {};
    const item = {
      name,
      displayName: typeof metadata.displayName === "string" && metadata.displayName.trim() ? metadata.displayName : name,
      description,
    };
    const template = skillDefaultPromptSchema.safeParse(metadata.defaultPrompt);
    if (!template.success) return item;
    const root = u.workspaceFile.isWithin(workspaceSkills, filePath) ? workspaceSkills : globalSkills;
    if (!u.workspaceFile.isWithin(root, filePath) || !await u.workspaceFile.resolveWorkspacePath(root, relative(root, filePath)).catch(() => undefined)) return item;
    return { ...item, defaultPrompt: template.data };
  }));
  c.header("Cache-Control", "no-store");
  return c.json(success(items));
});

agent.post("/stop", async c => {
  const parsed = z.object({
    directory: z.string().min(1).max(4096),
    runIds: z.array(z.uuid()).max(1000),
  }).safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json(error("参数错误", null, 400), 400);
  const cwd = await u.workspace.resolveWorkspace(toHttpRequest(c), parsed.data.directory);
  await u.agent.stopAgentRuns(cwd, parsed.data.runIds);
  return c.json(success());
});

const runSchema = z.object({
  prompt: z.string().trim(), directory: z.string().min(1),
  runId: z.uuid().optional(),
  expectedRunId: z.uuid().optional(),
  attachments: u.agent.agentAttachmentsSchema.optional(),
  mentions: u.agent.agentMentionsSchema.optional(),
  providerId: z.string().min(1), modelId: z.string().min(1),
  thinkingLevel: z.enum(thinkingLevels).optional(),
  sessionFile: z.string().regex(/^[\w-]+\.jsonl$/).optional(),
  resendFrom: z.string().min(1).max(128).optional(),
  streamingBehavior: z.enum(["steer", "followUp"]).optional(),
  canvas: z.strictObject({
    id: z.string().max(256),
    tools: z.array(z.strictObject({
      nodeId: z.string().min(1).max(256),
      name: z.string().max(101).regex(/^node:[a-z][a-zA-Z0-9]*$/),
      nodeLabel: z.string().max(200).optional(),
      description: z.string().max(4000),
      parameters: z.record(z.string(), z.json()).refine(value => value.type === "object", "函数参数必须是 object JSON Schema"),
    })).max(1000),
  }).optional(),
});

agent.post("/", async c => {
  const parsed = runSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json(error("参数错误", null, 400), 400);
  const { directory, canvas, runId = crypto.randomUUID(), ...options } = parsed.data;
  if (options.streamingBehavior && !options.expectedRunId) {
    return c.json(error("排队或引导需要指定当前任务标识，请刷新对话后重试", null, 400), 400);
  }
  const req = toHttpRequest(c);
  const controller = new AbortController();
  let bridge: ReturnType<typeof u.canvas.createCanvasContext> | undefined;
  let questions: ReturnType<typeof u.question.createQuestionContext> | undefined;
  let heartbeat: ReturnType<typeof setInterval> | undefined;
  let send: ((event: AgentEvent) => void) | undefined;
  let unregister = () => {};
  const finished = Promise.withResolvers<void>();
  let closed = false;
  let writeChain: Promise<unknown> = Promise.resolve();
  const close = () => {
    if (closed) return;
    closed = true;
    clearInterval(heartbeat);
    bridge?.dispose();
    questions?.dispose();
    controller.abort();
  };
  const stop = () => {
    controller.abort(new DOMException("已停止生成", "AbortError"));
    close();
  };
  const workspace = u.workspace.resolveWorkspace(req, directory);
  const run = { runId, directory: workspace.then(cwd => cwd, () => undefined), abort: stop, finished: finished.promise };
  unregister = u.agent.registerAgentRun(run);
  let cwd: string;
  try {
    cwd = await workspace;
    controller.signal.throwIfAborted();
    await getAgentModelConfiguration(options.providerId, options.modelId, options.thinkingLevel);
  } catch (cause) {
    close();
    unregister();
    finished.resolve();
    throw cause;
  }
  c.header("Content-Type", "application/x-ndjson; charset=utf-8");
  c.header("Cache-Control", "no-cache, no-transform");
  c.header("X-Accel-Buffering", "no");
  return stream(c, async (s): Promise<void> => {
    const write = (chunk: string) => {
      writeChain = writeChain.then(() => s.write(chunk)).catch(() => { closed = true; });
    };
    send = (event: AgentEvent) => {
      if (event.type === "error") event = { ...event, message: translateMessage(event.message) };
      if (event.type === "session") options.sessionFile = event.file;
      u.agent.trackAgentEvent(cwd, options.sessionFile, event);
      if (!closed) write(`${safeStringify(event)}\n`);
    };
    s.onAbort(close);
    try {
      bridge = canvas ? u.canvas.createCanvasContext(cwd, canvas as CanvasInfo, send, reason => controller.abort(reason)) : undefined;
      questions = u.question.createQuestionContext(cwd, send, stop);
      heartbeat = setInterval(() => {
        if (!closed) write("\n");
      }, 20000);
      await u.agent.run({ ...options, runId, cwd, canvas: bridge?.context, question: questions.context, signal: controller.signal, onCancel: stop }, send);
      send({ type: "done" });
      await writeChain;
    } catch (cause) {
      send?.({ type: "error", message: cause instanceof Error ? translateError(cause) : translateMessage("Agent 运行失败") });
      await writeChain;
    } finally {
      close();
      unregister();
      finished.resolve();
    }
  });
});

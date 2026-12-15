import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import type { HttpRequest as Request } from "@/lib/httpRequest";
import { AgentCard, Artifact, createTeamAgentCard, createTeamA2aFetchHandler, type TeamA2aRequest } from "@vidora/teams-scaffold/a2a";
import { teamNameSchema } from "@vidora/teams-scaffold/runtime";
import type { CanvasContext } from "@vidora/tools-scaffold/runtime";
import { createAgentModel } from "@/agent/runtime/model";
import { createAgentTools } from "@/agent/tools";
import { createTeamRunner } from "@/agent/teams";
import { readTeam } from "@/utils/teams";
import { callControl, getConnection } from "@/utils/mcp/control";
import { authenticateA2a, getA2aSettings, getA2aSignal, getA2aUrl, resolveA2aWorkspace } from "@/agent/a2a/settings";
import { toHttpRequest } from "@/http/request";

export const a2a = new Hono();

type Endpoint = {
  handler: ReturnType<typeof createTeamA2aFetchHandler>;
  card: AgentCard;
  signal: AbortSignal;
  pending: Map<string, { runner: Awaited<ReturnType<typeof createTeamRunner>>; userId: string }>;
};

const endpoints = new Map<string, Endpoint>();

async function getEndpoint(name: string, req: Request): Promise<Endpoint | undefined> {
  if (!getA2aSettings().enabled) return undefined;
  const configurationSignal = getA2aSignal();
  const team = await readTeam(name);
  if (!team.enabled) return undefined;
  const card = createTeamAgentCard(team.manifest, `${getA2aUrl(req)}/${name}`);
  const existing = endpoints.get(name);
  if (existing?.signal === configurationSignal) {
    Object.assign(existing.card, card);
    return existing;
  }
  // ACT: 任务由 SDK 保存在单进程内存；仅等待补充的协调者额外保留 Pi 上下文，重启后需重新发起任务。
  const pending = new Map<string, { runner: Awaited<ReturnType<typeof createTeamRunner>>; userId: string }>();
  const execute = async (request: TeamA2aRequest) => {
    try {
      const signal = AbortSignal.any([request.signal, configurationSignal]);
      signal.throwIfAborted();
      if (!(await readTeam(name)).enabled) throw new Error("团队已禁用，不能接收新消息");
      if (request.message.parts.some(part => part.content?.$case !== "text")) throw new Error("此团队入口只接受文本，不下载远端附件；请在文本中提供已授权工作区的相对路径");
      const task = request.message.parts.map(part => part.content?.$case === "text" ? part.content.value : "").join("\n").trim();
      if (!task || task.length > 24000) throw new Error("团队任务文本应为 1 到 24000 字符");
      let current = pending.get(request.taskId);
      if (current && current.userId !== request.userId) throw new Error("任务不属于当前调用方");
      if (request.task && !current) throw new Error("任务上下文已释放，请创建新任务");
      if (!current) {
        const settings = getA2aSettings();
        const cwd = await resolveA2aWorkspace();
        // 保存时已规范化目录；不允许运行前把该目录替换成指向其他位置的链接。
        if (cwd !== settings.directory) throw new Error("A2A 工作目录已变化，请在设置中重新授权");
        const { runtime, runtimeModel, effectiveThinkingLevel } = await createAgentModel(settings.providerId, settings.modelId, settings.thinkingLevel);
        const connection = getConnection(undefined, cwd);
        const canvas: CanvasContext | undefined = connection ? {
          id: connection.state.canvasId ?? "a2a", tools: connection.state.tools,
          call: (call, callSignal) => callControl(connection.id, call.name, call.args, callSignal ?? signal, cwd),
        } : undefined;
        const tools = await createAgentTools(cwd, canvas);
        current = { userId: request.userId, runner: await createTeamRunner({
          name, cwd, tools, canvas, modelRuntime: runtime,
          model: runtimeModel, thinkingLevel: effectiveThinkingLevel,
        }) };
        pending.set(request.taskId, current);
      }
      const { result } = await current.runner.run(task, signal, text => request.emit({ type: "status", text }), true);
      signal.throwIfAborted();
      if (result.status === "inputRequired") return { status: "inputRequired" as const, text: result.result };
      pending.delete(request.taskId);
      if (result.status !== "completed") throw new Error(result.result || "团队未完成任务");
      return { status: "completed" as const, text: result.result, artifacts: [teamArtifact(request.taskId, result.result)] };
    } catch (error) { pending.delete(request.taskId); throw error; }
  };
  const endpoint: Endpoint = {
    card,
    signal: configurationSignal,
    pending,
    handler: createTeamA2aFetchHandler({ card, execute, onCancel: taskId => { pending.delete(taskId); } }),
  };
  endpoints.set(name, endpoint);
  configurationSignal.addEventListener("abort", () => { pending.clear(); endpoints.delete(name); }, { once: true });
  return endpoint;
}

function teamArtifact(taskId: string, text: string) {
  return Artifact.fromJSON({
    artifactId: taskId, name: "团队结果", parts: [{ text, mediaType: "text/plain" }],
  });
}

a2a.use("*", bodyLimit({
  maxSize: 2 * 1024 * 1024,
  onError: c => c.json({ error: "payload too large" }, 413),
}));

a2a.get("/:name/.well-known/agent-card.json", async c => {
  const parsed = teamNameSchema.safeParse(c.req.param("name"));
  if (!parsed.success) return c.body(null, 404);
  const endpoint = await getEndpoint(parsed.data, toHttpRequest(c));
  if (!endpoint) return c.body(null, 404);
  return Response.json(AgentCard.toJSON(await endpoint.handler.card()));
});

a2a.post("/:name", async c => {
  const parsed = teamNameSchema.safeParse(c.req.param("name"));
  if (!parsed.success) return c.body(null, 404);
  const req = toHttpRequest(c);
  const endpoint = await getEndpoint(parsed.data, req);
  if (!endpoint) return c.body(null, 404);
  const userId = await authenticateA2a(req);
  if (!userId) return c.json({ error: "unauthorized" }, 401, { "WWW-Authenticate": "Bearer" });
  return endpoint.handler.handle(c.req.raw, userId);
});

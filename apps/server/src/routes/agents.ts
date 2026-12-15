import { Hono } from "hono";
import { randomBytes } from "node:crypto";
import { z } from "zod";
import { createTeamA2aClient } from "@vidora/teams-scaffold/a2a";
import u from "@/utils";
import { error, success } from "@/lib/responseFormat";
import { getBuiltinPlugins } from "@/lib/builtinPlugins";
import { thinkingLevels } from "@/lib/modelReasoning";
import { getAgentModelConfiguration } from "@/agent/runtime/model";
import { toHttpRequest } from "@/http/request";

export const agents = new Hono();
const isLocal = (c: Parameters<typeof toHttpRequest>[0]) => u.workspace.isLocalWorkspaceRequest(toHttpRequest(c));

agents.get("/get", async c => {
  const settings = u.a2aSettings.getA2aSettings();
  const base = u.a2aSettings.getA2aUrl(toHttpRequest(c));
  const builtin = getBuiltinPlugins().agent;
  const list = (await u.teams.listTeams()).map(team => ({
    ...team,
    builtin: team.kind === "local" && builtin.has(team.name),
    ...(team.kind === "local" && team.enabled && settings.enabled ? { cardUrl: `${base}/${team.name}/.well-known/agent-card.json` } : {}),
  }));
  return c.json(success({ agents: list, canManage: isLocal(c) }));
});

agents.post("/connect", async c => {
  const parsed = z.object({
    name: z.string().regex(u.teams.teamNamePattern),
    cardUrl: z.string().url().max(4096).refine(value => {
      const url = new URL(value);
      return ["http:", "https:"].includes(url.protocol) && !url.username && !url.password && !url.hash;
    }),
    token: z.string().max(8192).optional(),
  }).safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json(error("参数错误", null, 400), 400);
  if (!isLocal(c)) return c.json(error("请在桌面端或服务器本机连接远端团队", null, 403), 403);
  const { name, cardUrl, token } = parsed.data;
  const signal = AbortSignal.timeout(20000);
  const client = await createTeamA2aClient({ url: cardUrl, token, fetch: ((input, init) => fetch(input, { ...init, signal })) as typeof fetch });
  const card = await client.getAgentCard();
  await u.teams.saveRemoteTeam({ name, cardUrl, ...(token ? { token } : {}), enabled: true, card });
  return c.json(success({ name }, "远端团队已连接"));
});

agents.post("/install", async c => {
  const parsed = z.object({
    fileName: z.string().max(128).optional(),
    base64: z.string().min(1).max(Math.ceil(20 * 1024 * 1024 / 3) * 4).base64().optional(),
    url: z.string().url().max(4096).optional(),
    force: z.boolean().optional(),
    version: z.string().trim().min(1).max(256).optional(),
  }).safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json(error("参数错误", null, 400), 400);
  if (!isLocal(c)) return c.json(error("请在桌面端或服务器本机安装团队", null, 403), 403);
  const { fileName, base64, url, force, version } = parsed.data;
  if (url ? base64 !== undefined : fileName === undefined || base64 === undefined) return c.json(error("请选择文件或填写远端地址", null, 400), 400);
  const result = url ? await u.pluginInstall.installRemotePlugin("agent", url, fileName, force, version)
    : await u.teams.installTeam(fileName!, Buffer.from(base64!, "base64"), force);
  return c.json(success(result, "团队已安装"));
});

agents.get("/read", async c => {
  const parsed = z.object({ name: z.string().regex(u.teams.teamNamePattern) }).safeParse(c.req.query());
  if (!parsed.success) return c.json(error("参数错误", null, 400), 400);
  if (!isLocal(c)) return c.json(error("请在桌面端或服务器本机读取团队文件", null, 403), 403);
  return c.json(success(await u.teams.readEditableTeam(parsed.data.name)));
});

agents.put("/save", async c => {
  const parsed = z.object({ name: z.string().regex(u.teams.teamNamePattern), path: z.string().min(1).max(1024), content: z.string() }).safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json(error("参数错误", null, 400), 400);
  if (!isLocal(c)) return c.json(error("请在桌面端或服务器本机编辑团队文件", null, 403), 403);
  await u.teams.saveTeamFile(parsed.data.name, parsed.data.path, parsed.data.content);
  return c.json(success(null, "已保存"));
});

agents.put("/setEnabled", async c => {
  const parsed = z.object({ name: z.string().regex(u.teams.teamNamePattern), enabled: z.boolean() }).safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json(error("参数错误", null, 400), 400);
  if (!isLocal(c)) return c.json(error("请在桌面端或服务器本机管理团队", null, 403), 403);
  await u.teams.setEnabled(parsed.data.name, parsed.data.enabled);
  return c.json(success({ name: parsed.data.name, enabled: parsed.data.enabled }));
});

agents.delete("/uninstall", async c => {
  const parsed = z.object({ name: z.string().regex(u.teams.teamNamePattern) }).safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json(error("参数错误", null, 400), 400);
  if (!isLocal(c)) return c.json(error("请在桌面端或服务器本机卸载团队", null, 403), 403);
  await u.teams.uninstall(parsed.data.name);
  return c.json(success(null, "团队已卸载"));
});

agents.get("/a2a/get", async c => {
  if (!isLocal(c)) return c.json(error("请在桌面端或服务器本机读取 A2A 设置", null, 403), 403);
  const settings = u.a2aSettings.getA2aSettings();
  c.header("Cache-Control", "no-store");
  return c.json(success({ ...settings, token: settings.token || undefined, url: u.a2aSettings.getA2aUrl(toHttpRequest(c)) }));
});

agents.put("/a2a/save", async c => {
  const parsed = z.object({
    enabled: z.boolean(), directory: z.string().max(4096),
    providerId: z.string().max(256), modelId: z.string().max(256),
    thinkingLevel: z.enum(thinkingLevels).optional(),
  }).safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json(error("参数错误", null, 400), 400);
  if (!isLocal(c)) return c.json(error("请在桌面端或服务器本机管理 A2A 设置", null, 403), 403);
  const { enabled, providerId, modelId, thinkingLevel } = parsed.data;
  let directory = parsed.data.directory;
  if (enabled) {
    await getAgentModelConfiguration(providerId, modelId, thinkingLevel);
    directory = await u.a2aSettings.resolveA2aWorkspace(directory);
  }
  const previous = u.a2aSettings.getA2aSettings();
  const token = previous.token.length >= 32 ? previous.token : enabled ? randomBytes(32).toString("hex") : "";
  const settings = { enabled, directory, providerId, modelId, thinkingLevel, token };
  u.conf.set("a2a", settings);
  c.header("Cache-Control", "no-store");
  return c.json(success({ ...settings, token: token || undefined, url: u.a2aSettings.getA2aUrl(toHttpRequest(c)) }));
});

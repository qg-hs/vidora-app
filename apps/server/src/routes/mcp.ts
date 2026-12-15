import { Hono } from "hono";
import { streamSSE } from "hono/streaming";
import { z } from "zod";
import u from "@/utils";
import skill from "@vidora/mcp/skill" with { type: "text" };
import { error, success } from "@/lib/responseFormat";
import type { ControlSink } from "@/utils/mcp/control";
import { toHttpRequest } from "@/http/request";

export const mcp = new Hono();
const isLocal = (c: Parameters<typeof toHttpRequest>[0]) => u.workspace.isLocalWorkspaceRequest(toHttpRequest(c));

mcp.get("/status", c => {
  u.mcpControl.assertAppRequest(toHttpRequest(c));
  const runtime = u.mcpRuntime.getMcpRuntime();
  const origin = u.mcpControl.getAppOrigin(toHttpRequest(c));
  c.header("Cache-Control", "no-store");
  return c.json(success({
    enabled: u.mcpControl.getMcpSettings().enabled,
    connections: u.mcpControl.listConnections(),
    ...runtime,
    endpoint: ["localhost", "127.0.0.1", "[::1]"].includes(new URL(origin).hostname) ? runtime.endpoint : `${origin}/mcp`,
  }));
});

mcp.get("/skill", c => {
  u.mcpControl.assertAppRequest(toHttpRequest(c));
  return new Response(skill, {
    headers: {
      "Content-Type": "text/markdown; charset=utf-8",
      "Content-Disposition": 'attachment; filename="SKILL.md"',
      "Cache-Control": "no-store",
    },
  });
});

mcp.get("/servers/list", c => {
  const canManage = isLocal(c);
  const servers = u.mcpServers.listMcpServers();
  return c.json(success({
    servers: canManage ? servers : servers.map(({ id, name, transport, enabled, status, toolCount }) => ({ id, name, transport, enabled, status, toolCount })),
    canManage,
    localSupported: true,
  }));
});

mcp.put("/servers/save", async c => {
  const parsed = z.object({ server: u.mcpServers.mcpServerSchema }).safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json(error("参数错误", null, 400), 400);
  if (!isLocal(c)) return c.json(error("请在桌面端或服务器本机管理 MCP", null, 403), 403);
  return c.json(success(await u.mcpServers.saveMcpServer(parsed.data.server), "MCP 配置已保存"));
});

mcp.delete("/servers/remove", async c => {
  const parsed = z.object({ id: z.uuid() }).safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json(error("参数错误", null, 400), 400);
  if (!isLocal(c)) return c.json(error("请在桌面端或服务器本机管理 MCP", null, 403), 403);
  await u.mcpServers.removeMcpServer(parsed.data.id);
  return c.json(success(null, "MCP 已移除"));
});

mcp.post("/servers/setEnabled", async c => {
  const parsed = z.object({ id: z.uuid(), enabled: z.boolean() }).safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json(error("参数错误", null, 400), 400);
  if (!isLocal(c)) return c.json(error("请在桌面端或服务器本机管理 MCP", null, 403), 403);
  return c.json(success(await u.mcpServers.setMcpServerEnabled(parsed.data.id, parsed.data.enabled)));
});

mcp.post("/servers/test", async c => {
  const parsed = z.object({ server: u.mcpServers.mcpServerSchema }).safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json(error("参数错误", null, 400), 400);
  if (!isLocal(c)) return c.json(error("请在桌面端或服务器本机测试 MCP", null, 403), 403);
  return c.json(success(await u.mcpServers.testMcpServer(parsed.data.server), "MCP 连接成功"));
});

mcp.post("/servers/importDxt", async c => {
  const parsed = z.object({
    fileName: z.string().min(1).max(128),
    content: z.string().min(1).max(Math.ceil(u.mcpDxt.maxDxtBytes / 3) * 4).base64(),
    userConfig: u.mcpDxt.dxtUserConfigSchema,
  }).safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json(error("参数错误", null, 400), 400);
  if (!isLocal(c)) return c.json(error("请在桌面端或服务器本机导入 MCP", null, 403), 403);
  return c.json(success(await u.mcpDxt.importDxt(parsed.data.fileName, parsed.data.content, parsed.data.userConfig), "DXT 已导入"));
});

mcp.post("/servers/importJson", async c => {
  const parsed = z.object({ source: z.string().min(1).max(1024 * 1024) }).safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json(error("参数错误", null, 400), 400);
  if (!isLocal(c)) return c.json(error("请在桌面端或服务器本机管理 MCP", null, 403), 403);
  return c.json(success({ servers: u.mcpServers.importMcpServers(parsed.data.source) }, "MCP 配置已导入"));
});

mcp.post("/servers/inspectDxt", async c => {
  const parsed = z.object({
    fileName: z.string().min(1).max(128),
    content: z.string().min(1).max(Math.ceil(u.mcpDxt.maxDxtBytes / 3) * 4).base64(),
  }).safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json(error("参数错误", null, 400), 400);
  if (!isLocal(c)) return c.json(error("请在桌面端或服务器本机导入 MCP", null, 403), 403);
  return c.json(success(u.mcpDxt.inspectDxt(parsed.data.fileName, parsed.data.content)));
});

mcp.get("/control/events", async c => {
  const parsed = z.object({ connectionId: z.uuid() }).safeParse(c.req.query());
  if (!parsed.success) return c.json(error("参数错误", null, 400), 400);
  u.mcpControl.assertControlRequest(toHttpRequest(c));
  c.header("Cache-Control", "no-cache, no-transform");
  c.header("X-Accel-Buffering", "no");
  return streamSSE(c, async stream => {
    let destroyed = false;
    const closeRef: { current?: () => void } = {};
    const sink: ControlSink = {
      get destroyed() { return destroyed; },
      write(chunk) {
        if (destroyed) return;
        void stream.write(chunk).catch(() => { destroyed = true; closeRef.current?.(); });
      },
      end() { destroyed = true; },
    };
    closeRef.current = u.mcpControl.connectControl(parsed.data.connectionId, toHttpRequest(c), sink);
    stream.onAbort(() => { destroyed = true; closeRef.current?.(); });
    while (!stream.aborted && !destroyed) await stream.sleep(1000);
    destroyed = true;
    closeRef.current?.();
  });
});

mcp.post("/control/state", async c => {
  const parsed = z.object({
    connectionId: z.uuid(), revision: z.number().int().positive(), state: u.mcpControl.controlStateSchema,
  }).safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json(error("参数错误", null, 400), 400);
  u.mcpControl.assertControlRequest(toHttpRequest(c));
  u.mcpControl.updateControlState(parsed.data.connectionId, parsed.data.revision, parsed.data.state);
  return c.json(success());
});

mcp.post("/control/result", async c => {
  const parsed = z.object({
    connectionId: z.uuid(), callId: z.uuid(), result: z.json().optional(), error: z.string().max(20000).optional(),
  }).safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json(error("参数错误", null, 400), 400);
  u.mcpControl.assertControlRequest(toHttpRequest(c));
  u.mcpControl.finishControlCall(parsed.data.connectionId, parsed.data.callId, parsed.data);
  return c.json(success());
});

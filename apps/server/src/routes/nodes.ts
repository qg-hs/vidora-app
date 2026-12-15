import { Hono } from "hono";
import { z } from "zod";
import u from "@/utils";
import { error, success } from "@/lib/responseFormat";
import { translateMessage } from "@/lib/i18n";
import { getBuiltinPlugins } from "@/lib/builtinPlugins";
import { toHttpRequest } from "@/http/request";

export const nodes = new Hono();
const isLocal = (c: Parameters<typeof toHttpRequest>[0]) => u.workspace.isLocalWorkspaceRequest(toHttpRequest(c));

nodes.get("/get", async c => {
  const canConfigure = isLocal(c);
  const disabled = new Set(u.conf.get("disabledBuiltinNodes", []));
  const names = [...getBuiltinPlugins().node].sort((left, right) => left.localeCompare(right));
  const list = await Promise.all(names.map(async name => {
    const metadata = await u.nodePlugins.readNode(name).catch((cause: NodeJS.ErrnoException) => {
      if (cause.code === "ENOENT") return null;
      return { name, displayName: name, version: "", author: "", readme: "", github: "", configRules: [], installedAt: 0, loadError: translateMessage(cause instanceof Error ? cause.message : "节点文件无法读取") };
    });
    return metadata && {
      loadError: "", ...metadata, builtin: true, enabled: !disabled.has(name),
      config: canConfigure ? u.nodePlugins.getNodeConfig(metadata) : {}, canConfigure,
    };
  }));
  c.header("Cache-Control", "no-store");
  return c.json(success(list.filter(Boolean)));
});

nodes.put("/save", async c => {
  const parsed = z.object({ name: u.nodePlugins.nodeNameSchema, config: z.record(z.string(), z.json()) }).safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json(error("参数错误", null, 400), 400);
  if (!isLocal(c)) return c.json(error("请在桌面端或服务器本机管理节点配置", null, 403), 403);
  const { name, config } = parsed.data;
  const { configRules } = await u.nodePlugins.readNode(name);
  const value = u.nodePlugins.validateNodeConfig(configRules, config);
  u.conf.set("nodeConfigs", { ...u.conf.get("nodeConfigs", {}), [name]: value });
  return c.json(success(value, "节点配置已保存"));
});

nodes.put("/setEnabled", async c => {
  const parsed = z.object({ name: u.nodePlugins.nodeNameSchema, enabled: z.boolean() }).safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json(error("参数错误", null, 400), 400);
  if (!isLocal(c)) return c.json(error("请在桌面端或服务器本机管理节点", null, 403), 403);
  const { name, enabled } = parsed.data;
  await u.nodePlugins.readNode(name);
  const disabled = new Set(u.conf.get("disabledBuiltinNodes", []));
  if (enabled ? disabled.delete(name) : !disabled.has(name)) {
    if (!enabled) disabled.add(name);
    u.conf.set("disabledBuiltinNodes", [...disabled]);
  }
  return c.json(success({ name, enabled }));
});

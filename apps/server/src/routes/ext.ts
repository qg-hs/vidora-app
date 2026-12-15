import { Hono } from "hono";
import { z } from "zod";
import u from "@/utils";
import { error, success } from "@/lib/responseFormat";
import { translateMessage } from "@/lib/i18n";
import { getBuiltinPlugins } from "@/lib/builtinPlugins";
import { toHttpRequest } from "@/http/request";

export const ext = new Hono();
const isLocal = (c: Parameters<typeof toHttpRequest>[0]) => u.workspace.isLocalWorkspaceRequest(toHttpRequest(c));

ext.get("/list", async c => {
  const canManage = isLocal(c);
  const disabled = new Set(u.conf.get("disabledBuiltinExtensions", []));
  const names = [...getBuiltinPlugins().ext].sort((left, right) => left.localeCompare(right));
  const list = await Promise.all(names.map(async name => {
    const metadata = await u.extPlugins.readExt(name).catch((cause: NodeJS.ErrnoException) => {
      if (cause.code === "ENOENT") return null;
      return { name, id: name, displayName: name, extensions: [], resourceKind: "file", version: "", readme: "", author: "", github: "", configRules: [], installedAt: 0, loadError: translateMessage(cause instanceof Error ? cause.message : "文件扩展无法读取") };
    });
    return metadata && {
      loadError: "", ...metadata, canManage, canConfigure: canManage, builtin: true, enabled: !disabled.has(name),
      config: canManage ? u.extPlugins.getExtConfig(metadata) : {},
    };
  }));
  c.header("Cache-Control", "no-store");
  return c.json(success(list.filter(Boolean)));
});

ext.put("/save", async c => {
  const parsed = z.object({ name: u.extPlugins.extNameSchema, config: z.record(z.string(), z.json()) }).safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json(error("参数错误", null, 400), 400);
  if (!isLocal(c)) return c.json(error("请在桌面端或服务器本机管理文件扩展配置", null, 403), 403);
  const { name, config } = parsed.data;
  const { configRules } = await u.extPlugins.readExt(name);
  const value = u.extPlugins.validateExtConfig(configRules, config);
  u.conf.set("extConfigs", { ...u.conf.get("extConfigs", {}), [name]: value });
  return c.json(success(value, "文件扩展配置已保存"));
});

ext.put("/setEnabled", async c => {
  const parsed = z.object({ name: u.extPlugins.extNameSchema, enabled: z.boolean() }).safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json(error("参数错误", null, 400), 400);
  if (!isLocal(c)) return c.json(error("请在桌面端或服务器本机管理文件扩展", null, 403), 403);
  const { name, enabled } = parsed.data;
  await u.extPlugins.readExt(name);
  const disabled = new Set(u.conf.get("disabledBuiltinExtensions", []));
  if (enabled ? disabled.delete(name) : !disabled.has(name)) {
    if (!enabled) disabled.add(name);
    u.conf.set("disabledBuiltinExtensions", [...disabled]);
  }
  return c.json(success({ name, enabled }));
});

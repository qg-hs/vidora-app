import { Hono } from "hono";
import { lstat, realpath, rm, unlink, writeFile } from "@vidora/file";
import { resolve } from "node:path";
import { z } from "zod";
import u from "@/utils";
import { error, success } from "@/lib/responseFormat";
import { getBuiltinPlugins } from "@/lib/builtinPlugins";
import { toHttpRequest } from "@/http/request";

export const tools = new Hono();
const isLocal = (c: Parameters<typeof toHttpRequest>[0]) => u.workspace.isLocalWorkspaceRequest(toHttpRequest(c));

tools.get("/get", async c => {
  const canManage = isLocal(c);
  const builtin = getBuiltinPlugins().tool;
  const list = (await u.plugins.listTools()).map(tool => ({ ...tool, builtin: builtin.has(tool.name) }));
  return c.json(success({ tools: canManage ? list : list.map(tool => ({ ...tool, config: {} })), canManage }));
});

tools.get("/client", async c => {
  const parsed = z.object({ name: u.plugins.toolNameSchema, version: z.string().regex(/^[a-f0-9]{64}$/) }).safeParse(c.req.query());
  if (!parsed.success) return c.json(error("参数错误", null, 400), 400);
  const { name, version } = parsed.data;
  const disabled = await lstat(resolve(u.plugins.toolsDirectory, `${name}.disabled`)).catch((cause: NodeJS.ErrnoException) => { if (cause.code === "ENOENT") return null; throw cause; });
  if (disabled) return c.json(error("工具已禁用", null, 404), 404);
  const tool = await u.plugins.readTool(name).catch((cause: NodeJS.ErrnoException) => { if (cause.code === "ENOENT") return null; throw cause; });
  if (!tool) return c.json(error("工具不存在", null, 404), 404);
  const { revision, metadata, client } = tool;
  if (!metadata.components?.length || !client || revision !== version) return c.json(error("工具界面不存在或版本已更新", null, 404), 404);
  const styleId = JSON.stringify(`vidoraToolStyle:${name}`);
  const style = `\n;(() => { const id = ${styleId}; let style = document.getElementById(id); if (!style) { style = document.createElement("style"); style.id = id; document.head.append(style); } style.textContent = ${JSON.stringify(client.css)}; })();\n`;
  c.header("Cache-Control", "no-cache");
  c.header("Content-Type", "application/javascript; charset=utf-8");
  return c.body(client.code + style);
});

tools.get("/renderers", async c => {
  const renderers = (await u.plugins.listTools()).filter(tool => tool.enabled && !tool.loadError && tool.components.length)
    .map(tool => ({ name: tool.name, tools: tool.components, url: `/api/tools/client?name=${tool.name}&version=${tool.revision}` }));
  c.header("Cache-Control", "no-cache");
  return c.json(success(renderers));
});

tools.put("/save", async c => {
  const parsed = z.object({ name: u.plugins.toolNameSchema, config: z.record(z.string(), z.json()) }).safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json(error("参数错误", null, 400), 400);
  if (!isLocal(c)) return c.json(error("请在桌面端或服务器本机管理工具", null, 403), 403);
  const { name, config } = parsed.data;
  const release = await u.workspaceFile.lockWorkspaceFiles([resolve(u.plugins.toolsDirectory, `${name}.tool.js`)]);
  try {
    const { plugin } = await u.plugins.loadTool(name);
    const value = u.plugins.validateToolConfig(plugin, config);
    u.conf.set("toolConfigs", { ...u.conf.get("toolConfigs", {}), [name]: value });
    return c.json(success(value, "工具配置已保存"));
  } finally { release(); }
});

tools.post("/install", async c => {
  const parsed = z.object({
    fileName: z.string().max(104).regex(/^[a-z][a-zA-Z0-9]*\.tool\.js$/).optional(),
    source: z.string().min(1).max(20 * 1024 * 1024).optional(),
    url: z.string().url().max(4096).optional(),
    force: z.boolean().optional(),
    version: z.string().trim().min(1).max(256).optional(),
  }).safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json(error("参数错误", null, 400), 400);
  if (!isLocal(c)) return c.json(error("请在桌面端或服务器本机管理工具", null, 403), 403);
  const { fileName, source, url, force, version } = parsed.data;
  if (url ? source !== undefined : fileName === undefined || source === undefined) return c.json(error("请选择文件或填写远端地址", null, 400), 400);
  const result = url
    ? await u.pluginInstall.installRemotePlugin("tool", url, fileName, force, version)
    : await u.pluginInstall.installTool(fileName!, source!, force);
  return c.json(success(result, "工具已安装"));
});

tools.put("/setEnabled", async c => {
  const parsed = z.object({ name: u.plugins.toolNameSchema, enabled: z.boolean() }).safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json(error("参数错误", null, 400), 400);
  if (!isLocal(c)) return c.json(error("请在桌面端或服务器本机管理工具", null, 403), 403);
  const { name, enabled } = parsed.data;
  const release = await u.workspaceFile.lockWorkspaceFiles([resolve(u.plugins.toolsDirectory, `${name}.tool.js`)]);
  try {
    if (!(await lstat(resolve(u.plugins.toolsDirectory, `${name}.tool.js`))).isFile()) return c.json(error("工具文件无效", null, 400), 400);
    const markerPath = resolve(u.plugins.toolsDirectory, `${name}.disabled`);
    const marker = await lstat(markerPath).catch((cause: NodeJS.ErrnoException) => { if (cause.code === "ENOENT") return null; throw cause; });
    if (marker && !marker.isFile()) return c.json(error("工具状态文件无效", null, 409), 409);
    if (enabled) {
      const { plugin, metadata } = await u.plugins.loadTool(name);
      u.plugins.validateToolConfig(plugin, u.plugins.getToolConfig(metadata));
      if (marker) await unlink(markerPath);
    } else if (!marker) await writeFile(markerPath, "", { flag: "wx" });
    return c.json(success({ name, enabled }));
  } finally { release(); }
});

tools.delete("/uninstall", async c => {
  const parsed = z.object({ name: u.plugins.toolNameSchema }).safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json(error("参数错误", null, 400), 400);
  if (!isLocal(c)) return c.json(error("请在桌面端或服务器本机管理工具", null, 403), 403);
  const { name } = parsed.data;
  const path = resolve(u.plugins.toolsDirectory, `${name}.tool.js`);
  const resources = resolve(u.plugins.toolsDirectory, "pluginResources");
  const toolResources = resolve(resources, name);
  const release = await u.workspaceFile.lockWorkspaceFiles([path, toolResources]);
  try {
    if (!(await lstat(path)).isFile()) return c.json(error("工具文件无效", null, 400), 400);
    const resourceInfo = await lstat(toolResources).catch((cause: NodeJS.ErrnoException) => { if (cause.code !== "ENOENT") throw cause; });
    if (resourceInfo) {
      const parent = await lstat(resources);
      if (!parent.isDirectory() || parent.isSymbolicLink() || !resourceInfo.isDirectory() || resourceInfo.isSymbolicLink()
        || !u.workspaceFile.isWithin(await realpath(u.plugins.toolsDirectory), await realpath(toolResources))) {
        return c.json(error("工具文件无效", null, 400), 400);
      }
      await rm(toolResources, { recursive: true });
    }
    await unlink(path);
    await unlink(resolve(u.plugins.toolsDirectory, `${name}.disabled`)).catch((cause: NodeJS.ErrnoException) => { if (cause.code !== "ENOENT") throw cause; });
    const configs = u.conf.get("toolConfigs", {});
    delete configs[name];
    u.conf.set("toolConfigs", configs);
    return c.json(success(null, "工具已卸载"));
  } finally { release(); }
});

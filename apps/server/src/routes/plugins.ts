import { Hono } from "hono";
import { createHash } from "node:crypto";
import { loadSkillsFromDir } from "@earendil-works/pi-coding-agent";
import { zip } from "fflate";
import { lstat, readFile, readdir, realpath } from "@vidora/file";
import { basename, dirname, join, resolve } from "node:path";
import { pluginDevelopmentSchema, type PluginInstallPreview } from "@/lib/pluginDevelopment";
import { toHttpRequest } from "@/http/request";
import { z } from "zod";
import u from "@/utils";
import { error, success } from "@/lib/responseFormat";

export const plugins = new Hono();

plugins.post("/install", async c => {
  u.mcpControl.assertAppRequest(toHttpRequest(c));
  const parsed = z.object({
    type: z.enum(["tool", "skill", "provider", "agent"]),
    url: z.string().url().max(4096),
    allowTerminal: z.boolean().optional(),
  }).safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json(error("参数错误", null, 400), 400);
  const result = await u.pluginInstall.installRemotePlugin(parsed.data.type, parsed.data.url, undefined, false, undefined, undefined, parsed.data.allowTerminal === true);
  return c.json(success(result, "插件已安装"));
});

const isLocal = (c: Parameters<typeof toHttpRequest>[0]) => u.workspace.isLocalWorkspaceRequest(toHttpRequest(c));

plugins.post("/develop", async c => {
  const parsed = z.object({
    directory: z.string().min(1).max(4096),
    installDigest: z.string().regex(/^[a-f0-9]{64}$/).optional(),
    ...pluginDevelopmentSchema.shape,
    action: z.union([pluginDevelopmentSchema.shape.action, z.literal("previewInstall")]),
  }).safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json(error("参数错误", null, 400), 400);
  if (!isLocal(c)) return c.json(error("请在桌面端或服务器本机管理工具", null, 403), 403);
  const { directory, installDigest, action, ...args } = parsed.data;
  if (action === "install" && !installDigest) return c.json(error("请在桌面端或服务器本机确认安装插件", null, 400), 400);
  const input = pluginDevelopmentSchema.parse({ ...args, action: action === "previewInstall" ? "install" : action });
  const controller = new AbortController();
  c.req.raw.signal.addEventListener("abort", () => controller.abort(new Error("画布操作已取消")), { once: true });
  const workspace = await u.workspace.resolveWorkspace(toHttpRequest(c), directory);
  let preview: PluginInstallPreview | undefined;
  async function installTool(fileName: string, source: string) {
    controller.signal.throwIfAborted();
    if (input.action !== "install") throw Object.assign(new Error("参数错误"), { status: 400 });
    const digest = createHash("sha256").update(fileName).update("\0").update(source).digest("hex");
    // 首次调用只读构建回执，用户确认后再核对同一产物，防止等待期间的重建替换安装内容。
    if (action === "previewInstall") {
      preview = { type: "tool", fileName, digest };
      return { name: fileName };
    }
    if (digest !== installDigest) throw Object.assign(new Error("构建产物已被修改，请重新构建"), { status: 409 });
    return u.pluginInstall.installTool(fileName, source, false, undefined, controller.signal);
  }
  const result = await u.pluginDevelopment.runPluginDevelopment(workspace, input, controller.signal, installTool);
  return c.json(success(preview ?? result));
});

const maxExportBytes = 20 * 1024 * 1024;

plugins.get("/export", async c => {
  const parsed = z.object({
    type: z.enum(["tool", "skill", "agent"]),
    name: z.string().min(1).max(96).regex(/^[a-zA-Z0-9][a-zA-Z0-9-]*$/),
  }).safeParse(c.req.query());
  if (!parsed.success) return c.json(error("参数错误", null, 400), 400);
  if (!isLocal(c)) return c.json(error("请在桌面端或服务器本机导出插件", null, 403), 403);
  const { type, name } = parsed.data;
  if (type === "agent") {
    const { files } = await u.teams.readTeam(name);
    const bytes = await new Promise<Uint8Array>((resolveZip, reject) => {
      zip(Object.fromEntries([...files].map(([path, content]) => [`${name}/${path}`, content])), { level: 1 }, (cause, data) => cause ? reject(cause) : resolveZip(data));
    });
    if (bytes.byteLength > maxExportBytes) return c.json(error("团队 ZIP 文件不能超过 20 MB", null, 413), 413);
    return new Response(bytes, { headers: {
      "Cache-Control": "no-store", "Content-Type": "application/octet-stream",
      "Content-Disposition": `attachment; filename="${name}.agent.zip"`,
    } });
  }
  const root = await realpath(dirname(u.conf.path));
  const directory = resolve(root, `${type}s`);
  if (!(await lstat(directory)).isDirectory() || !u.workspaceFile.isWithin(root, await realpath(directory))) {
    return c.json(error("插件目录无效", null, 400), 400);
  }
  let totalBytes = 0;
  async function readFileBytes(path: string) {
    if (!u.workspaceFile.isWithin(directory, await realpath(path))) throw Object.assign(new Error("插件资源超出目录范围"), { status: 400 });
    const file = await lstat(path);
    if (!file.isFile()) throw Object.assign(new Error("插件不能包含链接或特殊文件"), { status: 400 });
    if (totalBytes + file.size > maxExportBytes) throw Object.assign(new Error("插件文件总大小不能超过 20 MB"), { status: 413 });
    const bytes = await readFile(path);
    totalBytes += bytes.byteLength;
    if (totalBytes > maxExportBytes) throw Object.assign(new Error("插件文件总大小不能超过 20 MB"), { status: 413 });
    return bytes;
  }

  if (type !== "skill") {
    if (!/^[a-z][a-zA-Z0-9]*$/.test(name)) return c.json(error("插件名称无效", null, 400), 400);
    const fileName = `${name}.tool.js`;
    const bytes = await readFileBytes(join(directory, fileName));
    return new Response(bytes, { headers: {
      "Cache-Control": "no-store", "Content-Type": "application/octet-stream",
      "Content-Disposition": `attachment; filename="${fileName}"`,
    } });
  }

  const skill = loadSkillsFromDir({ dir: directory, source: "user" }).skills.find(item => item.name === name);
  if (!skill) return c.json(error("技能不存在", null, 404), 404);
  const files: Record<string, Uint8Array> = Object.create(null);
  let entries = 0;
  async function collectFiles(path: string, prefix: string) {
    const children = await readdir(path, { withFileTypes: true });
    for (const child of children) {
      if (++entries > 2000) throw Object.assign(new Error("技能最多包含 2000 个文件和目录"), { status: 413 });
      const filePath = join(path, child.name);
      const archivePath = u.pluginInstall.skillPath(`${prefix}/${child.name}`, child.isDirectory());
      if (child.isDirectory()) await collectFiles(filePath, archivePath);
      else files[archivePath] = await readFileBytes(filePath);
    }
  }

  if (basename(skill.filePath) === "SKILL.md" && dirname(skill.baseDir) === directory) {
    if (!(await lstat(skill.baseDir)).isDirectory() || !u.workspaceFile.isWithin(directory, await realpath(skill.baseDir))) {
      return c.json(error("技能目录无效", null, 400), 400);
    }
    await collectFiles(skill.baseDir, name);
  } else {
    files[`${name}/SKILL.md`] = await readFileBytes(skill.filePath);
  }
  const bytes = await new Promise<Uint8Array>((resolveZip, reject) => {
    zip(files, { level: 1 }, (cause, data) => cause ? reject(cause) : resolveZip(data));
  });
  if (bytes.byteLength > maxExportBytes) return c.json(error("技能 ZIP 文件不能超过 20 MB", null, 413), 413);
  return new Response(bytes, { headers: {
    "Cache-Control": "no-store", "Content-Type": "application/octet-stream",
    "Content-Disposition": `attachment; filename="${name}.zip"`,
  } });
});


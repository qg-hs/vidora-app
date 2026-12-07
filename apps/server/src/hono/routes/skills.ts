import { Hono } from "hono";
import { loadSkillsFromDir, parseFrontmatter } from "@earendil-works/pi-coding-agent";
import { lstat, readFile } from "@vidora/file";
import { dirname, resolve } from "node:path";
import { z } from "zod";
import u from "@/utils";
import { error, success } from "@/lib/responseFormat";
import { getBuiltinPlugins } from "@/lib/builtinPlugins";
import { toHttpRequest } from "../request";

export const skills = new Hono();
const isLocal = (c: Parameters<typeof toHttpRequest>[0]) => u.workspace.isLocalWorkspaceRequest(toHttpRequest(c));

skills.get("/get", async c => {
  const skillsDirectory = resolve(dirname(u.conf.path), "skills");
  const { skills: list } = loadSkillsFromDir({ dir: skillsDirectory, source: "user" });
  const builtin = getBuiltinPlugins().skill;
  const items = await Promise.all(list.map(async skill => {
    const { frontmatter } = parseFrontmatter(await readFile(skill.filePath, "utf8"));
    const baseDir = dirname(skill.filePath);
    const info = await lstat(dirname(baseDir) === skillsDirectory ? baseDir : skill.filePath);
    const metadata = frontmatter.metadata && typeof frontmatter.metadata === "object" && !Array.isArray(frontmatter.metadata)
      ? frontmatter.metadata as Record<string, unknown> : {};
    let github = "";
    if (typeof metadata.github === "string" && URL.canParse(metadata.github)) {
      const url = new URL(metadata.github);
      if (url.origin === "https://github.com" && !url.username && !url.password) github = url.href;
    }
    return {
      name: skill.name,
      installedAt: u.conf.get("pluginInstalledAt", {})[`skill:${skill.name}`] ?? (info.birthtimeMs || info.mtimeMs),
      builtin: builtin.has(skill.name.toLowerCase()),
      version: typeof metadata.version === "string" ? metadata.version.trim() : "",
      displayName: typeof metadata.displayName === "string" && metadata.displayName.trim() ? metadata.displayName : skill.name,
      description: skill.description,
      author: typeof metadata.author === "string" ? metadata.author : "",
      github,
      enabled: u.skillFile.isEnabled(skill.name),
    };
  }));
  return c.json(success(items.sort((left, right) => left.name.localeCompare(right.name))));
});

skills.get("/list", async c => {
  const parsed = z.object({ name: z.string().min(1).max(1024) }).safeParse(c.req.query());
  if (!parsed.success) return c.json(error("参数错误", null, 400), 400);
  if (!isLocal(c)) return c.json(error("请在桌面端或服务器本机查看技能文件", null, 403), 403);
  const release = await u.workspaceFile.lockWorkspaceFiles([u.skillFile.directory()]);
  try {
    const { mainPath, files } = await u.skillFile.list(parsed.data.name);
    c.header("Cache-Control", "no-store");
    return c.json(success({ mainPath, files }));
  } finally { release(); }
});

skills.get("/read", async c => {
  const parsed = z.object({ name: z.string().min(1).max(1024), path: z.string().min(1).max(1024).optional() }).safeParse(c.req.query());
  if (!parsed.success) return c.json(error("参数错误", null, 400), 400);
  if (!isLocal(c)) return c.json(error("请在桌面端或服务器本机读取技能", null, 403), 403);
  const release = await u.workspaceFile.lockWorkspaceFiles([u.skillFile.directory()]);
  try {
    const { target } = await u.skillFile.locate(parsed.data.name, parsed.data.path);
    const bytes = await readFile(target);
    if (bytes.byteLength > u.skillFile.maxBytes) return c.json(error("技能文件不能超过 20 MB", null, 413), 413);
    if (bytes.includes(0)) return c.json(error("该文件不是文本内容，无法在编辑器中打开", null, 400), 400);
    let content: string;
    try { content = new TextDecoder("utf-8", { fatal: true }).decode(bytes); }
    catch { return c.json(error("该文件不是有效的 UTF-8 文本，无法在编辑器中打开", null, 400), 400); }
    c.header("Cache-Control", "no-store");
    return c.json(success({ content }));
  } finally { release(); }
});

skills.put("/save", async c => {
  const parsed = z.object({ name: z.string().min(1).max(1024), path: z.string().min(1).max(1024).optional(), content: z.string() }).safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json(error("参数错误", null, 400), 400);
  if (!isLocal(c)) return c.json(error("请在桌面端或服务器本机编辑技能", null, 403), 403);
  const { name, path, content } = parsed.data;
  if (Buffer.byteLength(content, "utf8") > u.skillFile.maxBytes) return c.json(error("技能文件不能超过 20 MB", null, 413), 413);
  if (content.includes("\u0000")) return c.json(error("内容不能包含空字符", null, 400), 400);
  const release = await u.workspaceFile.lockWorkspaceFiles([u.skillFile.directory()]);
  try {
    const { target, isMain } = await u.skillFile.locate(name, path);
    if (isMain) {
      try {
        const normalized = content.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
        if (!/^---\n[\s\S]*?\n---(?:\n|$)/.test(normalized) || !/^---(?:\n|$)/.test(normalized.slice(normalized.indexOf("\n---", 3) + 1))) throw new Error("frontmatter");
        const { frontmatter } = parseFrontmatter(content);
        z.object({ name: z.literal(name), description: z.string().max(1024).refine(value => Boolean(value.trim())) }).parse(frontmatter);
      } catch {
        return c.json(error("SKILL.md 必须包含合法 YAML、与原技能相同的字符串 name，以及非空且不超过 1024 字符的 description", null, 400), 400);
      }
    }
    await u.workspaceFile.writeWorkspaceFile(target, content);
    return c.json(success(null, "已保存"));
  } finally { release(); }
});

skills.put("/setEnabled", async c => {
  const parsed = z.object({ name: z.string().min(1).max(1024), enabled: z.boolean() }).safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json(error("参数错误", null, 400), 400);
  if (!isLocal(c)) return c.json(error("请在桌面端或服务器本机管理技能", null, 403), 403);
  const release = await u.workspaceFile.lockWorkspaceFiles([u.skillFile.directory()]);
  try {
    await u.skillFile.setEnabled(parsed.data.name, parsed.data.enabled);
    return c.json(success({ name: parsed.data.name, enabled: parsed.data.enabled }));
  } finally { release(); }
});


skills.post("/create", async c => {
  const parsed = z.object({ name: z.string().min(1).max(1024), path: z.string().min(1).max(1024) }).safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json(error("参数错误", null, 400), 400);
  if (!isLocal(c)) return c.json(error("请在桌面端或服务器本机新增技能文件", null, 403), 403);
  const release = await u.workspaceFile.lockWorkspaceFiles([u.skillFile.directory()]);
  try {
    const target = await u.skillFile.resolveNewFile(parsed.data.name, parsed.data.path);
    try { await u.workspaceFile.writeWorkspaceFile(target, "", true); }
    catch (cause) {
      if ((cause as NodeJS.ErrnoException).code === "EEXIST") return c.json(error("已存在同名文件或目录", null, 409), 409);
      throw cause;
    }
    return c.json(success(null, "文件已创建"));
  } finally { release(); }
});

skills.post("/install", async c => {
  const maxBytes = 20 * 1024 * 1024;
  const parsed = z.object({
    fileName: z.string().max(128).optional(),
    base64: z.string().min(1).max(Math.ceil(maxBytes / 3) * 4).base64().optional(),
    url: z.string().url().max(4096).optional(),
    force: z.boolean().optional(),
    version: z.string().trim().min(1).max(256).optional(),
  }).safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json(error("参数错误", null, 400), 400);
  if (!isLocal(c)) return c.json(error("请在桌面端或服务器本机安装技能", null, 403), 403);
  const { fileName, base64, url, force, version } = parsed.data;
  if (url ? base64 !== undefined : fileName === undefined || base64 === undefined) return c.json(error("请选择文件或填写远端地址", null, 400), 400);
  const result = url
    ? await u.pluginInstall.installRemotePlugin("skill", url, fileName, force, version)
    : await u.pluginInstall.installSkill(fileName!, Buffer.from(base64!, "base64"), force);
  return c.json(success(result, "技能已安装"));
});

skills.put("/move", async c => {
  const parsed = z.object({ name: z.string().min(1).max(1024), path: z.string().min(1).max(1024), target: z.string().min(1).max(1024) }).safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json(error("参数错误", null, 400), 400);
  if (!isLocal(c)) return c.json(error("请在桌面端或服务器本机移动技能文件", null, 403), 403);
  const release = await u.workspaceFile.lockWorkspaceFiles([u.skillFile.directory()]);
  try {
    const { source: sourcePath, target: targetPath } = await u.skillFile.move(parsed.data.name, parsed.data.path, parsed.data.target);
    try { await u.workspaceFile.renameWorkspaceFile(sourcePath, targetPath); }
    catch (cause) {
      if ((cause as NodeJS.ErrnoException).code === "EEXIST") return c.json(error("已存在同名文件或目录", null, 409), 409);
      throw cause;
    }
    return c.json(success(null, "文件已移动"));
  } finally { release(); }
});

skills.put("/order", async c => {
  const parsed = z.object({ name: z.string().min(1).max(1024), order: z.array(z.string().min(1).max(1024)).max(2000) }).safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json(error("参数错误", null, 400), 400);
  if (!isLocal(c)) return c.json(error("请在桌面端或服务器本机调整技能文件顺序", null, 403), 403);
  const release = await u.workspaceFile.lockWorkspaceFiles([u.skillFile.directory()]);
  try {
    await u.skillFile.saveOrder(parsed.data.name, parsed.data.order);
    return c.json(success(null, "顺序已保存"));
  } finally { release(); }
});

skills.delete("/uninstall", async c => {
  const parsed = z.object({ name: z.string().min(1).max(1024) }).safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json(error("参数错误", null, 400), 400);
  if (!isLocal(c)) return c.json(error("请在桌面端或服务器本机卸载技能", null, 403), 403);
  const release = await u.workspaceFile.lockWorkspaceFiles([u.skillFile.directory()]);
  try {
    await u.skillFile.uninstall(parsed.data.name);
    return c.json(success(null, "技能已卸载"));
  } finally { release(); }
});

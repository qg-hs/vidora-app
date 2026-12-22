import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { lstat, mkdir, mkdtemp, open, readdir, readFile, realpath, rm, stat } from "@vidora/file";
import { execFile, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { promisify } from "node:util";
import { z } from "zod";
import { zip } from "fflate";
import { basename, dirname, join, relative, resolve, sep } from "node:path";
import { error, success } from "@/lib/responseFormat";
import { t, translateError, translateMessage } from "@/lib/i18n";
import { getRuntimePlatform } from "@/lib/platform";
import u from "@/utils";
import { toHttpRequest } from "@/http/request";

export const workspaces = new Hono();

const maxWorkspaceFileBytes = 1024 * 1024 * 1024;
workspaces.use("/files/write", bodyLimit({
  maxSize: maxWorkspaceFileBytes,
  onError: c => c.json(error("工作区文件不能超过 1 GB", null, 413), 413),
}));

workspaces.get("/check", async c => {
  const directory = c.req.query("directory");
  if (!directory) return c.json(error("缺少 directory 参数", null, 400), 400);
  const resolved = await u.workspace.resolveWorkspace(toHttpRequest(c), directory);
  c.header("Cache-Control", "no-store");
  return c.json(success({ directory: resolved }));
});

workspaces.get("/files/list", async c => {
  const directory = c.req.query("directory");
  if (!directory) return c.json(error("缺少 directory 参数", null, 400), 400);
  const result = await u.workspaceFile.resolveWorkspaceFile(toHttpRequest(c), directory, c.req.query("path") ?? "");
  const entries = await readdir(result.path, { withFileTypes: true });
  c.header("Cache-Control", "no-store");
  return c.json(success({
    directory: result.directory,
    empty: entries.length === 0,
    entries: entries.filter(entry => entry.isFile() || entry.isDirectory()).map(entry => ({
      name: entry.name,
      path: relative(result.directory, join(result.path, entry.name)).split(sep).join("/"),
      type: entry.isDirectory() ? "directory" : "file",
    })).sort((a, b) => a.name.localeCompare(b.name, "zh-CN", { numeric: true })),
  }));
});

const fileQuerySchema = z.object({
  directory: z.string().min(1).max(4096),
  path: z.string().max(4096),
});

workspaces.get("/files/videoPoster", async c => {
  const parsed = fileQuerySchema.extend({ path: z.string().min(1).max(4096) }).safeParse(c.req.query());
  if (!parsed.success) return c.json(error("参数错误", null, 400), 400);
  const { path } = await u.workspaceFile.resolveWorkspaceFile(toHttpRequest(c), parsed.data.directory, parsed.data.path);
  const poster = await u.mediaPreview.readVideoPoster(path);
  c.header("Cache-Control", "no-store");
  if (!poster) return c.body(null, 204);
  return c.body(new Uint8Array(poster), 200, { "Content-Type": "image/jpeg" });
});

const writeQuerySchema = fileQuerySchema.extend({
  exclusive: z.enum(["true", "false"]).optional(),
  returnRevision: z.enum(["true"]).optional(),
  expectedRevision: z.string().regex(/^[a-f0-9]{64}$/).optional(),
  encoding: z.enum(["utf-8", "utf-8-bom", "utf-16le", "utf-16be"]).optional(),
});

workspaces.get("/files/read", async c => {
  const parsed = fileQuerySchema.extend({
    snapshot: z.enum(["true"]).optional(),
    maxBytes: z.coerce.number().int().positive().max(20 * 1024 * 1024).optional(),
  }).safeParse(c.req.query());
  if (!parsed.success) return c.json(error("参数错误", null, 400), 400);
  const { directory, path } = await u.workspaceFile.resolveWorkspaceFile(toHttpRequest(c), parsed.data.directory, parsed.data.path);
  const info = await lstat(path);
  if (!info.isFile()) return c.json(error("只能读取文件", null, 400), 400);
  c.header("Cache-Control", "no-store");
  if (parsed.data.snapshot === "true") {
    if (parsed.data.maxBytes !== undefined && info.size > parsed.data.maxBytes) return c.json(error("文件超过本次文本读取的大小限制", null, 413), 413);
    const bytes = await readFile(path);
    if (parsed.data.maxBytes !== undefined && bytes.length > parsed.data.maxBytes) return c.json(error("文件超过本次文本读取的大小限制", null, 413), 413);
    const encoding = bytes[0] === 0xff && bytes[1] === 0xfe ? "utf-16le"
      : bytes[0] === 0xfe && bytes[1] === 0xff ? "utf-16be"
        : bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf ? "utf-8-bom" : "utf-8";
    try {
      const text = new TextDecoder(encoding === "utf-8-bom" ? "utf-8" : encoding, { fatal: true }).decode(bytes);
      if (text.includes("\0")) throw new Error("binary");
      return c.json(success({ text, encoding, revision: createHash("sha256").update(bytes).digest("hex") }));
    } catch {
      return c.json(error("文件不是受支持的 UTF-8 或带 BOM 的 UTF-16 文本，请先用原编辑器转换编码后再打开，原文件未修改", null, 415), 415);
    }
  }
  return new Response(Bun.file(path), { headers: { "Cache-Control": "no-store" } });
});

workspaces.put("/files/write", async c => {
  const parsed = writeQuerySchema.safeParse(c.req.query());
  if (!parsed.success) return c.json(error("参数错误", null, 400), 400);
  const { directory, path } = await u.workspaceFile.resolveWorkspaceFile(toHttpRequest(c), parsed.data.directory, parsed.data.path);
  u.workspaceFile.protectWorkspaceRoot(directory, path);
  const release = await u.workspaceFile.lockWorkspaceFiles([path]);
  let revision: string | undefined;
  try {
    let bytes = Buffer.from(await c.req.arrayBuffer());
    if (parsed.data.expectedRevision) {
      const previous = await readFile(path).catch((cause: NodeJS.ErrnoException) => {
        if (cause.code === "ENOENT") throw Object.assign(new Error("文件已被删除或移动，未覆盖磁盘内容"), { status: 409, code: "ESTALE" });
        throw cause;
      });
      if (createHash("sha256").update(previous).digest("hex") !== parsed.data.expectedRevision) {
        throw Object.assign(new Error("文件已被其他编辑器修改，当前修改已保留，请重新载入磁盘版本或另存副本"), { status: 409, code: "ESTALE" });
      }
    }
    if (parsed.data.encoding && parsed.data.encoding !== "utf-8") {
      const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
      if (parsed.data.encoding === "utf-8-bom") bytes = Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(text)]);
      else {
        const encoded = Buffer.from(text, "utf16le");
        if (parsed.data.encoding === "utf-16be") encoded.swap16();
        bytes = Buffer.concat([Buffer.from(parsed.data.encoding === "utf-16be" ? [0xfe, 0xff] : [0xff, 0xfe]), encoded]);
      }
    }
    await u.workspaceFile.writeWorkspaceFile(path, bytes, parsed.data.exclusive === "true");
    if (parsed.data.expectedRevision || parsed.data.returnRevision) revision = createHash("sha256").update(bytes).digest("hex");
    return c.json(success(revision ? { revision } : undefined));
  } finally { release(); }
});

workspaces.post("/files/mkdir", async c => {
  const parsed = fileQuerySchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json(error("参数错误", null, 400), 400);
  const { directory, path } = await u.workspaceFile.resolveWorkspaceFile(toHttpRequest(c), parsed.data.directory, parsed.data.path);
  u.workspaceFile.protectWorkspaceRoot(directory, path);
  const release = await u.workspaceFile.lockWorkspaceFiles([path]);
  try { await mkdir(path); } finally { release(); }
  return c.json(success());
});

workspaces.delete("/files/remove", async c => {
  const parsed = fileQuerySchema.extend({ recursive: z.boolean().optional() }).safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json(error("参数错误", null, 400), 400);
  const { directory, path } = await u.workspaceFile.resolveWorkspaceFile(toHttpRequest(c), parsed.data.directory, parsed.data.path);
  u.workspaceFile.protectWorkspaceRoot(directory, path);
  const release = await u.workspaceFile.lockWorkspaceFiles([path]);
  try { await u.workspaceFile.removeWorkspaceFile(directory, path, parsed.data.recursive === true); } finally { release(); }
  return c.json(success());
});

workspaces.post("/files/rename", async c => {
  const parsed = fileQuerySchema.extend({ target: z.string().min(1).max(4096) }).safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json(error("参数错误", null, 400), 400);
  const source = await u.workspaceFile.resolveWorkspaceFile(toHttpRequest(c), parsed.data.directory, parsed.data.path);
  const target = await u.workspaceFile.resolveWorkspacePath(source.directory, parsed.data.target);
  u.workspaceFile.protectWorkspaceRoot(source.directory, source.path);
  u.workspaceFile.protectWorkspaceRoot(target.directory, target.path);
  target.path = resolve(dirname(target.path), basename(resolve(source.directory, parsed.data.target)));
  const release = await u.workspaceFile.lockWorkspaceFiles([source.path, target.path]);
  try { await u.workspaceFile.renameWorkspaceFile(source.path, target.path); } finally { release(); }
  return c.json(success());
});

workspaces.post("/files/copy", async c => {
  const parsed = fileQuerySchema.extend({ target: z.string().min(1).max(4096) }).safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json(error("参数错误", null, 400), 400);
  const source = await u.workspaceFile.resolveWorkspaceFile(toHttpRequest(c), parsed.data.directory, parsed.data.path);
  const target = await u.workspaceFile.resolveWorkspacePath(source.directory, parsed.data.target);
  u.workspaceFile.protectWorkspaceRoot(source.directory, source.path);
  u.workspaceFile.protectWorkspaceRoot(target.directory, target.path);
  const release = await u.workspaceFile.lockWorkspaceFiles([source.path, target.path]);
  try {
    await u.workspaceFile.copyWorkspaceFile(source.path, target.path);
    return c.json(success());
  } catch (cause) {
    if (!(cause instanceof Error) || (cause as NodeJS.ErrnoException).code !== "ECOPYINCOMPLETE") throw cause;
    return c.json(error(cause.message, { code: "ECOPYINCOMPLETE", partial: true, target: parsed.data.target }, 500), 500);
  } finally { release(); }
});


workspaces.get("/list", async c => {
  const parsed = z.object({ path: z.string().max(4096).optional() }).safeParse(c.req.query());
  if (!parsed.success) return c.json(error("参数错误", null, 400), 400);
  const root = await u.workspace.getWorkspaceRoot(toHttpRequest(c));
  const target = resolve(root, parsed.data.path ?? "");
  if (!u.workspaceFile.isWithin(root, target)) return c.json(error("只能选择服务器工作区内的目录", null, 403), 403);
  try {
    const directory = await realpath(target);
    if (!u.workspaceFile.isWithin(root, directory)) return c.json(error("只能选择服务器工作区内的目录", null, 403), 403);
    const entries = await readdir(directory, { withFileTypes: true });
    const path = relative(root, directory).split(sep).join("/");
    c.header("Cache-Control", "no-store");
    return c.json(success({
      path, absolutePath: directory,
      parent: path ? relative(root, dirname(directory)).split(sep).join("/") : null,
      directories: entries.filter(entry => entry.isDirectory()).map(entry => ({ name: entry.name, path: [path, entry.name].filter(Boolean).join("/") }))
        .sort((a, b) => a.name.localeCompare(b.name, "zh-CN", { numeric: true })),
    }));
  } catch (cause) {
    const code = (cause as NodeJS.ErrnoException).code;
    if (code === "ENOENT" || code === "ENOTDIR") return c.json(error("目录不存在", null, 404), 404);
    if (code === "EACCES" || code === "EPERM") return c.json(error("没有权限访问此目录", null, 403), 403);
    throw cause;
  }
});

workspaces.post("/files/importImage", async c => {
  const parsed = z.strictObject({ directory: z.string().min(1).max(4096), url: z.string().min(1).max(16384) }).safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json(error("参数错误", null, 400), 400);
  const directory = await u.workspace.resolveWorkspace(toHttpRequest(c), parsed.data.directory);
  return c.json(success(await u.chatImages.importImage(directory, parsed.data.url)));
});

workspaces.get("/files/export", async c => {
  const parsed = z.object({ directory: z.string().min(1).max(4096) }).safeParse(c.req.query());
  if (!parsed.success) return c.json(error("参数错误", null, 400), 400);
  const directory = await u.workspace.resolveWorkspace(toHttpRequest(c), parsed.data.directory);
  const maxBytes = maxWorkspaceFileBytes;
  const files: Record<string, Uint8Array> = Object.create(null);
  let entries = 0;
  let totalBytes = 0;
  const signal = c.req.raw.signal;

  async function collectFiles(path: string, prefix = "") {
    for (const child of await readdir(path, { withFileTypes: true })) {
      signal.throwIfAborted();
      if (++entries > 10000) throw Object.assign(new Error("项目导出最多包含 10000 个文件和目录"), { status: 413 });
      if (/[\\:]/.test(child.name)) throw Object.assign(new Error("项目包含无法安全导出为 ZIP 的文件名"), { status: 400 });
      const filePath = join(path, child.name);
      const archivePath = prefix ? `${prefix}/${child.name}` : child.name;
      const info = await lstat(filePath);
      if (info.isSymbolicLink() || (!info.isFile() && !info.isDirectory())) throw Object.assign(new Error("项目不能包含符号链接或特殊文件"), { status: 400 });
      const actualPath = await realpath(filePath);
      if (!u.workspaceFile.isWithin(directory, actualPath)) throw Object.assign(new Error("项目文件超出工作区范围"), { status: 403 });
      if (info.isDirectory()) {
        files[`${archivePath}/`] = new Uint8Array();
        await collectFiles(actualPath, archivePath);
        continue;
      }
      if (totalBytes + info.size > maxBytes) throw Object.assign(new Error("项目文件总大小不能超过 1 GB"), { status: 413 });
      const file = await open(actualPath, "r");
      try {
        const current = await file.stat();
        if (!current.isFile() || current.dev !== info.dev || current.ino !== info.ino) throw Object.assign(new Error("项目文件在导出期间发生变化，请重试"), { status: 409 });
        const chunks: Buffer[] = [];
        for await (const chunk of file.createReadStream({ autoClose: false, highWaterMark: 64 * 1024 })) {
          signal.throwIfAborted();
          totalBytes += chunk.length;
          if (totalBytes > maxBytes) throw Object.assign(new Error("项目文件总大小不能超过 1 GB"), { status: 413 });
          chunks.push(chunk);
        }
        files[archivePath] = Buffer.concat(chunks);
      } finally { await file.close(); }
    }
  }

  await collectFiles(directory);
  const bytes = await new Promise<Uint8Array>((resolve, reject) => {
    const abort = () => reject(new Error("项目导出已取消"));
    signal.addEventListener("abort", abort, { once: true });
    zip(files, { level: 1 }, (cause, data) => {
      signal.removeEventListener("abort", abort);
      if (cause) reject(cause);
      else resolve(data);
    });
  });
  if (bytes.byteLength > maxBytes) return c.json(error("项目 ZIP 文件不能超过 1 GB", null, 413), 413);
  return new Response(bytes, {
    status: 200,
    headers: {
      "Cache-Control": "no-store",
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(`${basename(directory) || "项目"}.zip`)}`,
    },
  });
});

workspaces.post("/reveal", async c => {
  const parsed = z.object({ directory: z.string().min(1).max(4096), path: z.string().max(4096) }).safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json(error("参数错误", null, 400), 400);
  const native = getRuntimePlatform().nativeDevelopment;
  if (!native || !u.workspace.isLocalWorkspaceRequest(toHttpRequest(c))) return c.json(error("仅支持本机开发页面打开文件所在位置", null, 403), 403);
  const { path } = await u.workspaceFile.resolveWorkspaceFile(toHttpRequest(c), parsed.data.directory, parsed.data.path);
  await stat(path);
  const child = process.platform === "win32"
    ? spawn(resolve(process.env.WINDIR ?? "C:\\Windows", "explorer.exe"), ["/select,", path], { windowsHide: true, stdio: "ignore" })
    : spawn("/usr/bin/open", ["-R", path], { stdio: "ignore" });
  await new Promise<void>((resolve, reject) => { child.once("error", reject); child.once("spawn", resolve); });
  child.unref();
  return c.json(success());
});

const runFile = promisify(execFile);

workspaces.post("/selectDirectory", async c => {
  const req = toHttpRequest(c);
  const nativePicker = process.platform === "win32" || process.platform === "darwin";
  const native = nativePicker && u.workspace.isLocalHostRequest(req);
  c.header("Cache-Control", "no-store");
  if (!native) return c.json(success({ native: false, directory: null }));
  if (!u.workspace.isLocalWorkspaceRequest(req)) return c.json(error("仅允许本机页面选择目录", null, 403), 403);
  const windowsScript = `
$ErrorActionPreference = "Stop"
[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)
Add-Type -AssemblyName System.Windows.Forms
[System.Windows.Forms.Application]::EnableVisualStyles()
$dialog = [System.Windows.Forms.FolderBrowserDialog]::new()
$dialog.Description = "选择工作目录"
$owner = [System.Windows.Forms.Form]::new()
$owner.ShowInTaskbar = $false
$owner.Opacity = 0
try {
  # ACT: 隐形父窗口先显示，系统目录弹窗才能继承置顶状态。
  $owner.Show()
  $owner.TopMost = $true
  $owner.Activate()
  if ($dialog.ShowDialog($owner) -eq [System.Windows.Forms.DialogResult]::OK) { [Console]::Write($dialog.SelectedPath) }
} finally { $dialog.Dispose(); $owner.Dispose() }
`;
  const macScript = `try
  return POSIX path of (choose folder with prompt "选择工作目录")
on error number -128
  return ""
end try`;
  try {
    const { stdout } = process.platform === "win32"
      ? await runFile("powershell.exe", ["-NoProfile", "-NonInteractive", "-STA", "-Command", windowsScript], { windowsHide: true })
      : await runFile("/usr/bin/osascript", ["-e", macScript]);
    const selected = stdout.replace(/\r?\n$/, "");
    const directory = selected ? await realpath(selected) : null;
    return c.json(success({ native: true, directory }));
  } catch {
    return c.json(error("无法打开本机文件夹选择器，请重试", null, 500), 500);
  }
});

const cloneInputSchema = z.strictObject({
  directory: z.string().min(1).max(4096),
  url: z.string().min(1).max(16384),
  name: z.string().trim().min(1).max(200),
});

workspaces.post("/clone", async c => {
  const parsed = cloneInputSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json(error("参数错误", null, 400), 400);
  const input = parsed.data;
  const parent = await u.workspace.resolveWorkspace(toHttpRequest(c), input.directory);
  const controller = new AbortController();
  c.req.raw.signal.addEventListener("abort", () => controller.abort(new Error("项目克隆已取消")), { once: true });
  const timeout = AbortSignal.timeout(300000);
  const signal = AbortSignal.any([controller.signal, timeout]);
  let directory: string | undefined;
  let created: Awaited<ReturnType<typeof lstat>> | undefined;
  let release: (() => void) | undefined;
  try {
    // ACT: 复用内存 ZIP 校验，压缩包和解压内容各限 512 MB、2 万条目；更大项目需改为流式暂存与解压。
    const maxBytes = 512 * 1024 * 1024;
    const bytes = await u.workspaceDownload.downloadPublicFile(input.url, { signal, maxBytes, label: "项目包", httpsOnly: true });
    signal.throwIfAborted();
    const files = u.pluginInstall.skillZip(bytes, { maxBytes, maxEntries: 20000 });
    const paths = [...files.keys()];
    const hasCanvas = paths.some(path => {
      const content = files.get(path)!;
      // ACT: 只解析非素材目录内不超过 20 MB 的画布候选；包内所有文件仍原样保存，避免为识别项目解析超大 JSON。
      if (path.split("/").some(part => part.toLowerCase() === "assets") || !/\.json$/i.test(path) || content.byteLength > 20 * 1024 * 1024) return false;
      try {
        const canvas = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(content));
        if (canvas?.vidoraCanvas !== true || !Array.isArray(canvas.nodes) || !Array.isArray(canvas.edges) || !canvas.viewport
          || ![canvas.viewport.x, canvas.viewport.y, canvas.viewport.zoom].every(Number.isFinite) || canvas.viewport.zoom <= 0) return false;
        const nodeIds = new Set<string>();
        for (const node of canvas.nodes) {
          if (!node || typeof node.id !== "string" || !node.id || nodeIds.has(node.id)) return false;
          nodeIds.add(node.id);
        }
        return canvas.edges.every((edge: { source?: unknown; target?: unknown }) => edge
          && typeof edge.source === "string" && typeof edge.target === "string" && nodeIds.has(edge.source) && nodeIds.has(edge.target));
      } catch { return false; }
    });
    if (!hasCanvas) throw Object.assign(new Error("项目包必须包含有效的 vidora 画布 JSON 文件"), { status: 400 });
    signal.throwIfAborted();
    let name = input.name.replace(/[<>:"/\\|?*\x00-\x1f]/g, "_").replace(/[. ]+$/, "").slice(0, 80);
    if (!name || /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(name)) name = "vidora";
    directory = await mkdtemp(join(parent, `${name}-`));
    created = await lstat(directory);
    if (!u.workspaceFile.isWithin(parent, await realpath(directory))) throw new Error("项目下载目录超出所选位置");
    release = await u.workspaceFile.lockWorkspaceFiles([directory]);
    for (const [path, content] of files) {
      signal.throwIfAborted();
      const candidate = await u.workspaceFile.resolveWorkspacePath(directory, path, true);
      await mkdir(dirname(candidate.path), { recursive: true });
      const target = await u.workspaceFile.resolveWorkspacePath(directory, path);
      await u.workspaceFile.writeWorkspaceFile(target.path, content, true);
    }
    signal.throwIfAborted();
    return c.json(success({ directory }));
  } catch (cause) {
    if (directory && created) {
      try {
        const current = await lstat(directory);
        const actual = await realpath(directory);
        if (current.isSymbolicLink() || current.ino !== created.ino || current.dev !== created.dev
          || actual !== directory || !u.workspaceFile.isWithin(parent, actual) || directory === parent) throw new Error("项目目录已变更，未自动删除");
        await rm(directory, { recursive: true });
      } catch (cleanupError) {
        throw new Error(t`项目克隆失败，未能清理下载目录 ${directory}：${cleanupError instanceof Error ? translateError(cleanupError) : translateMessage("请检查目录权限")}`, { cause });
      }
    }
    if (timeout.aborted && !controller.signal.aborted) throw Object.assign(new Error("项目克隆超时（5 分钟），请检查网络后重试", { cause }), { status: 504 });
    throw cause;
  } finally {
    release?.();
  }
});


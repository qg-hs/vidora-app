import { constants, copyFile, cp, lstat, mkdir, open, readdir, rename, rm, rmdir, unlink, realpath, writeAtomic } from "@vidora/file";
import { dirname, isAbsolute, relative, resolve, sep } from "node:path";
import type { HttpRequest as Request } from "@/lib/httpRequest";
import { resolveWorkspace } from "@/utils/workspace";
import { t, translateError, translateMessage } from "@/lib/i18n";

export async function writeWorkspaceFile(path: string, content: string | Uint8Array, exclusive = false) {
  await writeAtomic(path, content, { exclusive });
}

export async function copyWorkspaceFile(source: string, target: string) {
  const info = await lstat(source);
  if (info.isSymbolicLink() || (!info.isFile() && !info.isDirectory())) throw Object.assign(new Error("只能复制普通文件或文件夹"), { status: 403 });
  if (!info.isDirectory()) return copyFile(source, target, constants.COPYFILE_EXCL);
  if (isWithin(source, target)) throw Object.assign(new Error("不能把文件夹复制到自身或子目录"), { status: 400 });
  await mkdir(target);
  try {
    await cp(source, target, {
      recursive: true,
      force: false,
      errorOnExist: true,
      dereference: false,
      async filter(path) {
        const entry = await lstat(path);
        if (entry.isSymbolicLink() || (!entry.isFile() && !entry.isDirectory()) || !isWithin(source, await realpath(path))) {
          throw new Error("不能复制包含符号链接或特殊文件的文件夹");
        }
        return true;
      },
    });
  } catch (cause) {
    // ACT: 失败保留已复制内容，不递归回滚删除可能被外部加入文件的目标目录。
    throw Object.assign(new Error(t`复制未完成，已复制的内容保留在 ${target}。${cause instanceof Error ? translateError(cause) : translateMessage("请检查文件权限后重试")}`, { cause }), { code: "ECOPYINCOMPLETE" });
  }
}

export async function renameWorkspaceFile(source: string, target: string) {
  const info = await lstat(source);
  if (source === target || (process.platform === "win32" && source.toLowerCase() === target.toLowerCase())) {
    if (source !== target) await rename(source, target);
    return;
  }
  if (info.isDirectory()) {
    const exists = await lstat(target).catch((err: NodeJS.ErrnoException) => { if (err.code === "ENOENT") return null; throw err; });
    if (exists) throw Object.assign(new Error("已存在同名文件或目录"), { code: "EEXIST" });
    await rename(source, target);
    return;
  }
  await copyFile(source, target, constants.COPYFILE_EXCL);
  // ACT: 目标完整写入后才移除源文件；移除失败只回滚本次目标。
  try { await unlink(source); }
  catch (err) {
    await unlink(target).catch(error => console.warn(`重命名回滚失败：${target}`, error));
    throw err;
  }
}

async function hasCanvasFile(path: string, excludedPath?: string): Promise<boolean> {
  if (excludedPath && isWithin(excludedPath, path)) return false;
  const info = await lstat(path).catch((error: NodeJS.ErrnoException) => { if (error.code === "ENOENT") return null; throw error; });
  if (!info) return false;
  if (info.isDirectory()) {
    for (const entry of await readdir(path, { withFileTypes: true })) {
      if (entry.isDirectory() && ["assets", ".agent"].includes(entry.name.toLowerCase())) continue;
      if ((entry.isFile() || entry.isDirectory()) && await hasCanvasFile(resolve(path, entry.name), excludedPath)) return true;
    }
    return false;
  }
  if (!info.isFile() || !/\.json$/i.test(path)) return false;
  const file = await open(path, "r");
  try {
    const buffer = Buffer.alloc(4096);
    const { bytesRead } = await file.read(buffer, 0, buffer.length, 0);
    const header = buffer.toString("utf8", 0, bytesRead);
    if (!/^\s*\{/.test(header)) return false;
    // ACT: 与前端一致，只快速识别根对象首字段；其他顺序完整解析，避免嵌套标记误判。
    if (/^\s*\{\s*"vidoraCanvas"\s*:\s*true\s*[,}]/.test(header)) return true;
    return JSON.parse((bytesRead < buffer.length ? header : await file.readFile("utf8")).trimStart())?.vidoraCanvas === true;
  } catch (error) {
    if (error instanceof SyntaxError) return false;
    throw error;
  } finally { await file.close(); }
}

const deletingCanvases = new Set<string>();
export async function removeWorkspaceFile(directory: string, path: string, recursive = false) {
  const info = await lstat(path);
  if (info.isDirectory() && !recursive) return rmdir(path);
  directory = await realpath(directory);
  const ignored = relative(directory, path).split(sep).some(part => ["assets", ".agent"].includes(part.toLowerCase()));
  if (ignored || !await hasCanvasFile(path)) return rm(path, { recursive });
  const key = process.platform === "win32" ? directory.toLowerCase() : directory;
  // ACT: 单进程内仅协调画布删除，避免锁根目录影响 Agent 会话及并行素材清理；多进程需共享此锁。
  if (deletingCanvases.has(key)) throw Object.assign(new Error("画布正在删除，请稍后重试"), { status: 409, code: "EBUSY" });
  deletingCanvases.add(key);
  try {
    if (!await hasCanvasFile(directory, path)) {
      throw Object.assign(new Error("项目里需要保留至少一个画布。你可以先新建一个，再删除这个画布。"), { status: 409, code: "ELASTCANVAS" });
    }
    await rm(path, { recursive });
  } finally { deletingCanvases.delete(key); }
}

export function isWithin(root: string, path: string) {
  const offset = relative(root, path);
  return offset !== ".." && !offset.startsWith(`..${sep}`) && !isAbsolute(offset);
}

export async function resolveWorkspaceFile(req: Request, directory: string, path: string) {
  const root = await resolveWorkspace(req, directory);
  return resolveWorkspacePath(root, path);
}

export async function resolveWorkspacePath(root: string, path: string, allowMissingParents = false) {
  if (isAbsolute(path) || path.split(/[\\/]/).some(part => part === ".." || /[<>:"|?*\x00-\x1f]/.test(part)
    || (process.platform === "win32" && part !== "." && (/[. ]$/.test(part) || /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(part))))) {
    throw Object.assign(new Error("文件路径无效"), { status: 400 });
  }
  const target = resolve(root, path);
  const info = await lstat(target).catch((err: NodeJS.ErrnoException) => { if (err.code === "ENOENT") return null; throw err; });
  if (info?.isSymbolicLink()) throw Object.assign(new Error("不能通过符号链接操作文件"), { status: 403 });
  let parent = dirname(target);
  if (!info && allowMissingParents) {
    while (!(await lstat(parent).catch((err: NodeJS.ErrnoException) => { if (err.code === "ENOENT") return null; throw err; }))) parent = dirname(parent);
  }
  const actual = info ? await realpath(target) : resolve(await realpath(parent), relative(parent, target));
  if (!isWithin(root, actual)) throw Object.assign(new Error("只能操作当前工作区内的文件"), { status: 403 });
  return { directory: root, path: actual };
}

// ACT: 桌面和独立 Server 均为单进程；路径锁把并发写改成排队，而不是把正常并发当失败。
type LockOptions = { operation?: string; signal?: AbortSignal; timeoutMs?: number };
type LockHolder = { owner: string; operation: string };
type PendingLock = {
  owner: string;
  keys: string[];
  operation: string;
  resolve: (release: () => void) => void;
  reject: (error: unknown) => void;
  signal?: AbortSignal;
  timer?: ReturnType<typeof setTimeout>;
  onAbort?: () => void;
};
const activeLocks = new Map<string, LockHolder>();
const pendingLocks: PendingLock[] = [];

function lockKey(path: string) {
  const key = resolve(path);
  return process.platform === "win32" ? key.toLowerCase() : key;
}

function activeConflict(keys: string[]) {
  for (const key of keys) {
    for (const busy of activeLocks.keys()) {
      if (isWithin(key, busy) || isWithin(busy, key)) return busy;
    }
  }
}

function grantLocks(owner: string, keys: string[], operation: string) {
  for (const key of keys) activeLocks.set(key, { owner, operation });
  let released = false;
  return () => {
    if (released) return;
    released = true;
    for (const key of keys) if (activeLocks.get(key)?.owner === owner) activeLocks.delete(key);
    drainPendingLocks();
  };
}

function pendingConflict(keys: string[], before: number) {
  for (let index = 0; index < before; index++) {
    for (const waiting of pendingLocks[index]!.keys) {
      for (const key of keys) if (isWithin(key, waiting) || isWithin(waiting, key)) return true;
    }
  }
  return false;
}

function drainPendingLocks() {
  for (let index = 0; index < pendingLocks.length;) {
    const request = pendingLocks[index]!;
    // ACT: 同一路径族按到达顺序放行；无关路径不排队，避免长任务阻塞整个工作区。
    if (activeConflict(request.keys) || pendingConflict(request.keys, index)) {
      index++;
      continue;
    }
    pendingLocks.splice(index, 1);
    if (request.timer) clearTimeout(request.timer);
    if (request.signal && request.onAbort) request.signal.removeEventListener("abort", request.onAbort);
    if (request.signal?.aborted) {
      request.reject(request.signal.reason ?? Object.assign(new Error("文件操作已取消"), { code: "ABORT_ERR" }));
      continue;
    }
    request.resolve(grantLocks(request.owner, request.keys, request.operation));
  }
}

export async function lockWorkspaceFiles(paths: string[], options: LockOptions = {}) {
  const keys = [...new Set(paths.map(lockKey))];
  const owner = crypto.randomUUID();
  const operation = options.operation ?? "文件操作";
  if (!activeConflict(keys)) return grantLocks(owner, keys, operation);

  const timeoutMs = options.timeoutMs ?? 30_000;
  return new Promise<() => void>((resolvePromise, reject) => {
    const request: PendingLock = { owner, keys, operation, resolve: resolvePromise, reject, signal: options.signal };
    const fail = (error: unknown) => {
      const index = pendingLocks.indexOf(request);
      if (index >= 0) pendingLocks.splice(index, 1);
      if (request.timer) clearTimeout(request.timer);
      if (request.signal && request.onAbort) request.signal.removeEventListener("abort", request.onAbort);
      reject(error);
    };
    const onAbort = () => fail(options.signal?.reason ?? Object.assign(new Error("文件操作已取消"), { code: "ABORT_ERR" }));
    request.onAbort = onAbort;
    request.timer = setTimeout(() => {
      const busy = activeConflict(keys) ?? keys[0]!;
      const holder = activeLocks.get(busy);
      fail(Object.assign(new Error(`文件正在使用，请等待操作完成：${busy}${holder ? `（${holder.operation}）` : ""}`), { status: 409, code: "EBUSY" }));
    }, timeoutMs);
    if (options.signal?.aborted) return onAbort();
    options.signal?.addEventListener("abort", onAbort, { once: true });
    pendingLocks.push(request);
  });
}

export function protectWorkspaceRoot(directory: string, path: string) {
  if (directory === path) throw Object.assign(new Error("不能修改工作区根目录"), { status: 400 });
}

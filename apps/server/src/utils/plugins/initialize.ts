import { cp, lstat, mkdir, readFile, readdir, rename, rm, unlink, writeAtomic, writeFile } from "@vidora/file";
import { createHash } from "node:crypto";
import { dirname, resolve } from "node:path";

// ACT: 内置插件按源内容修订同步；用户新增的文件/目录不在源清单内，不会被删除。
export async function directoryRevision(root: string) {
  const hash = createHash("sha256");
  async function walk(directory: string, prefix: string) {
    const entries = await readdir(directory, { withFileTypes: true }).catch((error: NodeJS.ErrnoException) => {
      if (error.code === "ENOENT") return [];
      throw error;
    });
    for (const entry of entries.sort((left, right) => left.name.localeCompare(right.name))) {
      if (entry.isSymbolicLink() || entry.name === ".DS_Store") continue;
      if (entry.isDirectory()) await walk(resolve(directory, entry.name), `${prefix}${entry.name}/`);
      else if (entry.isFile()) {
        hash.update(`${prefix}${entry.name}\0`);
        hash.update(await readFile(resolve(directory, entry.name)));
        hash.update("\0");
      }
    }
  }
  await walk(root, "");
  return hash.digest("hex");
}

// ACT: 先复制到同目录临时目录，再把旧目录改名备份；任一步失败都保留可恢复的旧内容。
export async function replaceDirectory(source: string, target: string, prefix: string) {
  const parent = dirname(target);
  const temporary = resolve(parent, `${prefix}${crypto.randomUUID()}`);
  const backup = resolve(parent, `${prefix}backup-${crypto.randomUUID()}`);
  let exists: Awaited<ReturnType<typeof lstat>> | null = null;
  try {
    await cp(source, temporary, { recursive: true, force: true });
    exists = await lstat(target).catch((error: NodeJS.ErrnoException) => {
      if (error.code === "ENOENT") return null;
      throw error;
    });
    if (exists) await rename(target, backup);
    await rename(temporary, target);
  } catch (error) {
    if (exists) await rename(backup, target).catch(() => {});
    throw error;
  } finally {
    await rm(temporary, { recursive: true, force: true }).catch(error => console.warn(`内置插件暂存目录清理失败：${temporary}`, error));
  }
  if (exists) await rm(backup, { recursive: true, force: true }).catch(error => console.warn(`内置插件备份清理失败：${backup}`, error));
}

export default async function initializePlugins(targetDirectory: string, sourceDirectory: string, fileFilter?: RegExp | readonly string[], revision?: string) {
  const marker = resolve(targetDirectory, "initialized");
  const initialized = await readFile(marker, "utf8").catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") return null;
    throw error;
  });
  if (initialized !== null && (revision === undefined || initialized === revision)) return;

  const entries = await readdir(sourceDirectory, { withFileTypes: true }).catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") return null;
    throw error;
  });
  if (!entries) return;
  await mkdir(targetDirectory, { recursive: true });
  const files = entries.filter(file => fileFilter
    ? file.isFile() && (fileFilter instanceof RegExp ? fileFilter.test(file.name) : fileFilter.includes(file.name))
    : file.isDirectory());
  if (!files.length && revision === undefined) return;
  for (const file of files) {
    const source = resolve(sourceDirectory, file.name);
    const target = resolve(targetDirectory, file.name);
    if (revision === undefined) {
      await cp(source, target, { recursive: true, force: false });
      continue;
    }
    if (file.isDirectory()) {
      await replaceDirectory(source, target, ".pluginSync-");
      continue;
    }
    // ACT: 版本同步仅覆盖匹配的内置单文件；同目录 rename 保留失败时的旧文件。
    const temporary = resolve(targetDirectory, `.pluginSync${crypto.randomUUID()}`);
    try {
      await cp(source, temporary, { force: true });
      await rename(temporary, target);
    } catch (error) {
      await unlink(temporary).catch((cleanupError: NodeJS.ErrnoException) => {
        if (cleanupError.code !== "ENOENT") console.warn(`插件同步临时文件清理失败：${temporary}`, cleanupError);
      });
      throw error;
    }
  }
  // 同一构建只同步一次；安装器移除标记以支持同版本重装，构建变化支持升级和降级。
  await (revision === undefined ? writeFile(marker, "", { flag: "wx" }) : writeAtomic(marker, revision, { mode: 0o666 })).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== "EEXIST") throw error;
  });
}

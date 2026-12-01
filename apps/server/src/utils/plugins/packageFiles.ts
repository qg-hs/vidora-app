import { lstat, readFile, realpath } from "@vidora/file";
import { resolve } from "node:path";

type PluginGroup = "nodes" | "ext";

export async function readPackageFile(group: PluginGroup, name: string, fileName: "plugin.json" | "server.tool.js") {
  const root = process.env.VIDORA_PLUGIN_METADATA_ROOT;
  if (!root || !/^[a-z][a-zA-Z0-9]*$/.test(name)) {
    throw Object.assign(new Error("内置插件不存在"), { code: "ENOENT", status: 404 });
  }
  if (!(await lstat(root)).isDirectory()) throw Object.assign(new Error("内置插件目录无效"), { status: 403 });
  const parent = resolve(await realpath(root), group, name);
  const directory = await realpath(parent);
  // 内置资源应位于固定包目录，不允许符号链接把读文件或模块加载重定向到其他目录。
  if (directory !== parent) throw Object.assign(new Error("内置插件目录无效"), { status: 403 });
  const path = resolve(directory, fileName);
  const file = await lstat(path);
  if (!file.isFile()) throw Object.assign(new Error("内置插件文件无效"), { status: 403 });
  if (file.size > 20 * 1024 * 1024) throw Object.assign(new Error("内置插件文件不能超过 20 MB"), { status: 413 });
  return { path, source: await readFile(path, "utf8"), modifiedAt: file.mtimeMs };
}

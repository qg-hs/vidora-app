import { createHash } from "node:crypto";
import { resolve } from "node:path";
import { lstat, readFile, readdir, rm } from "@vidora/file";
import { setBuiltinPlugins } from "@/lib/builtinPlugins";
import { setLocaleFallback } from "@/lib/i18n";
import initializePlugins, { directoryRevision } from "@/utils/plugins/initialize";
import initializeSkills from "@/utils/skills/initialize";
import { detectLocale, normalizeLocale } from "@vidora/i18n";

async function bundledPluginRevision(roots: (string | undefined)[]) {
  const hash = createHash("sha256");
  for (const root of roots) {
    if (!root) continue;
    const entries = await readdir(root, { withFileTypes: true }).catch((error: NodeJS.ErrnoException) => {
      if (error.code === "ENOENT") return [];
      throw error;
    });
    for (const entry of entries.filter(entry => entry.isFile()).sort((left, right) => left.name.localeCompare(right.name))) {
      hash.update(entry.name);
      hash.update(await readFile(resolve(root, entry.name)));
    }
  }
  return hash.digest("hex");
}

export async function initializeServer({
  webRoot,
  dataDirectory,
  toolsRoot,
  pluginMetadataRoot,
  skillsRoot,
  agentsRoot,
  pluginRevision,
}: {
  webRoot: string;
  dataDirectory?: string;
  toolsRoot?: string;
  pluginMetadataRoot: string;
  skillsRoot?: string;
  agentsRoot?: string;
  pluginRevision?: string;
}) {
  if (dataDirectory) process.env.VIDORA_DATA_DIR = resolve(dataDirectory);
  process.env.VIDORA_WEB_ROOT = resolve(webRoot);
  process.env.VIDORA_PLUGIN_METADATA_ROOT = resolve(pluginMetadataRoot);
  if (dataDirectory) {
    for (const legacy of ["nodes", "ext"] as const) {
      const directory = resolve(dataDirectory, legacy);
      const exists = await lstat(directory).catch((error: NodeJS.ErrnoException) => {
        if (error.code === "ENOENT") return null;
        throw error;
      });
      if (!exists?.isDirectory()) continue;
      // ACT: 旧版把内置节点/扩展复制到这里，当前版本从发行包读取；清理后不再生成。
      await rm(directory, { recursive: true, force: true })
        .catch(error => console.warn(`旧版插件目录清理失败：${directory}`, error));
    }
  }
  const { default: conf } = await import("@/utils/conf");
  const { initializeNetwork } = await import("@/utils/network");
  await initializeNetwork();
  setLocaleFallback(() => normalizeLocale((conf.get("settings", {}).ui as { language?: unknown } | undefined)?.language)
    ?? detectLocale([Intl.DateTimeFormat().resolvedOptions().locale]));
  // ACT: 以内置文件内容生成修订号，客户端更新后自动同步内置插件，不受旧 initialized 标记影响。
  const builtinRevision = pluginRevision ?? await bundledPluginRevision([toolsRoot]);
  if (dataDirectory && toolsRoot)
    await initializePlugins(resolve(dataDirectory, "tools"), toolsRoot, /^[a-z][a-zA-Z0-9]*\.tool\.js$/, builtinRevision);
  const builtinSkills = skillsRoot ? await initializeSkills(skillsRoot, dataDirectory ? resolve(dataDirectory, "skills") : undefined) : new Set<string>();
  if (dataDirectory && agentsRoot) await initializePlugins(resolve(dataDirectory, "agents"), agentsRoot, undefined, await directoryRevision(agentsRoot));
  // ACT: 内置身份取自当前发行包，不依赖作者或安装记录。
  const builtinPlugins = Object.fromEntries(await Promise.all(
    Object.entries({ tool: toolsRoot, node: resolve(pluginMetadataRoot, "nodes"), ext: resolve(pluginMetadataRoot, "ext"), agent: agentsRoot }).map(async ([type, root]) => {
      const entries = root ? await readdir(root, { withFileTypes: true }).catch((error: NodeJS.ErrnoException) => {
        if (error.code === "ENOENT") return [];
        throw error;
      }) : [];
      const names = entries.flatMap(entry => {
        if (type === "tool") return entry.isFile() && /^[a-z][a-zA-Z0-9]*\.tool\.js$/.test(entry.name) ? [entry.name.slice(0, -8)] : [];
        if (!entry.isDirectory()) return [];
        if (type === "agent") return [entry.name];
        return /^[a-z][a-zA-Z0-9]*$/.test(entry.name) ? [type === "ext" ? `ext-${entry.name}` : entry.name] : [];
      });
      return [type, new Set(names)];
    }),
  ));
  builtinPlugins.skill = builtinSkills;
  setBuiltinPlugins(builtinPlugins);
  const { initializePluginServerRuntime } = await import("@/utils/pluginServer");
  initializePluginServerRuntime();
}

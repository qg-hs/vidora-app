import { createHash } from "node:crypto";
import { resolve } from "node:path";
import { readFile, readdir } from "@vidora/file";
import { setBuiltinPlugins } from "@/lib/builtinPlugins";
import { setLocaleFallback } from "@/lib/i18n";
import initializePlugins from "@/utils/plugins/initialize";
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
  if (dataDirectory && agentsRoot) await initializePlugins(resolve(dataDirectory, "agents"), agentsRoot);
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

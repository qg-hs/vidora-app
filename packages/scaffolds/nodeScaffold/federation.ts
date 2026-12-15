import { basename, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { mkdir, readFile, writeAtomic } from "@vidora/file";
import { federation } from "@module-federation/vite";
import vue from "@vitejs/plugin-vue";
import { defineConfig, type PluginOption, type UserConfig } from "vite";
import postcssConfig from "../../../postcss.config.ts";

const uiShares = ["vue", "element-plus"];
const nodeShares = [...uiShares, "@xyflow/vue", "three", "@earendil-works/pi-agent-core", "@earendil-works/pi-ai", "@vidora/model-icons"];
const i18nShare = "@vidora/i18n/vue";

interface FederationBuildOptions {
  group: "nodes" | "ext";
  name: string;
  configUrl: string;
  readMetadata: (addWatchFile: (path: string) => void) => Record<string, unknown> | Promise<Record<string, unknown>>;
  serverTool?: string;
  plugins?: PluginOption[];
}

export function createFederationConfig({ group, name, configUrl, readMetadata, serverTool, plugins = [] }: FederationBuildOptions) {
  const root = fileURLToPath(new URL(".", configUrl));
  if (!/^[a-z][a-zA-Z0-9]*$/.test(name) || basename(root) !== name || basename(dirname(root)) !== group) {
    throw new Error(`MF 插件名与目录不匹配：${group}/${name} (${root})`);
  }
  const projectDir = resolve(root, "../../../..");
  const isNode = group === "nodes";
  const entryFile = isNode ? "src/index.vue" : "src/index.ts";
  const metadataDir = resolve(projectDir, "build/pluginMetadata", group, name);
  return defineConfig(async () => {
    const shareNames = isNode ? nodeShares : name === "md" ? [...uiShares, i18nShare] : uiShares;
    const shared = Object.fromEntries(await Promise.all(shareNames.map(async dependency => {
      // 使用 Web 工作区实际提供的版本，避免误用不同的 Pi 传递依赖。
      const packageName = dependency === i18nShare ? "@vidora/i18n" : dependency;
      const packagePath = resolve(projectDir, "apps/web/node_modules", packageName, "package.json");
      const manifest = JSON.parse(await readFile(packagePath, "utf8"));
      if (manifest.name !== packageName || typeof manifest.version !== "string" || !manifest.version.trim()) {
        throw new Error(`无法确认 MF 共享依赖版本：${dependency}`);
      }
      return [dependency, {
        singleton: true, strictVersion: true, requiredVersion: manifest.version, import: false as const, allowNodeModulesSuffixMatch: true,
      }];
    })));

    let metadata: string;
    let serverSource: string | undefined;
    return {
      root,
      base: "./",
      publicDir: false,
      css: isNode ? { postcss: postcssConfig } : undefined,
      define: { "process.env.NODE_ENV": JSON.stringify("production") },
      resolve: { dedupe: shareNames.map(share => share === i18nShare ? "@vidora/i18n" : share) },
      plugins: [
        ...plugins,
        vue(),
        federation({
          name: `vidora_${group}_${name}`,
          filename: "remoteEntry.js",
          exposes: { "./plugin": `./${entryFile}` },
          shared,
          manifest: true,
          dts: false,
        }),
        {
          name: "emitPluginMetadata",
          async generateBundle() {
            const packagePath = resolve(root, "package.json");
            const readmePath = resolve(root, "readme.md");
            this.addWatchFile(packagePath);
            this.addWatchFile(readmePath);
            const packageInfo = JSON.parse(await readFile(packagePath, "utf8"));
            const version = typeof packageInfo.version === "string" ? packageInfo.version.trim() : "";
            if (!version) throw new Error(`插件 package.json 缺少有效的 version：${name}`);
            const readme = await readFile(readmePath, "utf8").catch((error: NodeJS.ErrnoException) => {
              if (error.code === "ENOENT") return "";
              throw error;
            });
            if (serverTool !== undefined) {
              const toolPath = resolve(root, serverTool);
              this.addWatchFile(toolPath);
              serverSource = await readFile(toolPath, "utf8");
              const header = serverSource.match(/^\/\*! vidoraTool:([^\r\n]*) \*\/(?:\r?\n|$)/)?.[1];
              if (!header || JSON.parse(header).name !== name || Buffer.byteLength(serverSource, "utf8") > 20 * 1024 * 1024) {
                throw new Error(`节点配套服务必须是同名且不超过 20 MB 的已构建工具：${name}`);
              }
            }
            const definition = await readMetadata(path => this.addWatchFile(path));
            metadata = JSON.stringify({ ...definition, version, readme, ...(serverSource ? { server: "server.tool.js" } : {}) });
          },
          async writeBundle() {
            await mkdir(metadataDir, { recursive: true });
            if (serverSource) await writeAtomic(resolve(metadataDir, "server.tool.js"), serverSource);
            await writeAtomic(resolve(metadataDir, "plugin.json"), metadata);
          },
        },
      ],
      build: {
        outDir: resolve(projectDir, "build/mfPlugins", group, name),
        emptyOutDir: true,
        target: "esnext",
        cssCodeSplit: true,
        rolldownOptions: { input: resolve(root, entryFile) },
      },
    } satisfies UserConfig;
  });
}

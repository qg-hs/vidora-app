import { cp, createReadStream, lstat, mkdir, readFile, readdir, realpath } from "@vidora/file";
import { createHash } from "node:crypto";
import { basename, extname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { Plugin } from "vite";

const pluginGroups = ["nodes", "ext"] as const;
const sharedPackages = {
  vue: "vue",
  "@xyflow/vue": "@xyflow/vue",
  "element-plus": "element-plus",
  three: "three",
  "@vidora/model-icons": "@vidora/model-icons",
  "@vidora/i18n/vue": "@vidora/i18n",
  "@earendil-works/pi-agent-core": "@earendil-works/pi-agent-core",
  "@earendil-works/pi-ai": "@earendil-works/pi-ai",
};
const outputRoot = fileURLToPath(new URL("../../build/mfPlugins/", import.meta.url));
const privateArtifacts = new Set(["plugin.json", "server.tool.js", "mf-stats.json", ".vite"]);
const devContentTypes: Record<string, string> = {
  ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".wasm": "application/wasm",
  ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp",
  ".woff": "font/woff", ".woff2": "font/woff2",
};

async function assetFiles(directory: string, prefix = ""): Promise<string[]> {
  const entries = await readdir(resolve(directory, prefix), { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    if (privateArtifacts.has(entry.name)) continue;
    const relativePath = `${prefix}${entry.name}`;
    if (entry.isDirectory()) files.push(...await assetFiles(directory, `${relativePath}/`));
    else if (entry.isFile()) files.push(relativePath);
    else throw new Error(`MF2 产物不是普通文件：${relativePath}`);
  }
  return files;
}

async function readSharedVersions() {
  return Object.fromEntries(await Promise.all(Object.entries(sharedPackages).map(async ([key, name]) => {
    const { version } = JSON.parse(await readFile(new URL(`./node_modules/${name}/package.json`, import.meta.url), "utf8"));
    if (typeof version !== "string" || !version) throw new Error(`无法确认 MF2 宿主共享依赖版本：${name}`);
    return [key, version] as const;
  })));
}

export function mfPluginAssets(): Plugin {
  const entriesByKey: Record<string, string> = Object.create(null);
  return {
    name: "vidoraMfPluginAssets",
    async config(_config, { command }) {
      const sharedVersions = await readSharedVersions();
      if (command === "build") {
        for (const group of pluginGroups) {
          const entries = await readdir(resolve(outputRoot, group), { withFileTypes: true });
          if (!entries.some(entry => entry.isDirectory())) throw new Error(`请先构建 MF2 插件：${group}`);
          for (const { name } of entries.filter(entry => entry.isDirectory() && /^[a-z][a-zA-Z0-9]*$/.test(entry.name))) {
            const directory = resolve(outputRoot, group, name);
            const manifest = JSON.parse(await readFile(resolve(directory, "mf-manifest.json"), "utf8"));
            const files = (await assetFiles(directory)).sort();
            if (manifest.name !== `vidora_${group}_${name}` || manifest.metaData?.remoteEntry?.type !== "module"
              || !manifest.exposes?.some((entry: { path: string }) => entry.path === "./plugin") || !files.includes("remoteEntry.js")) {
              throw new Error(`MF2 插件产物无效：${group}/${name}`);
            }
            for (const { name: dependency, requiredVersion } of manifest.shared) {
              if (!Object.hasOwn(sharedVersions, dependency) || sharedVersions[dependency] !== requiredVersion) {
                throw new Error(`MF2 插件 ${group}/${name} 的共享依赖与宿主不一致：${dependency}`);
              }
            }
            const hash = createHash("sha256");
            for (const file of files) {
              const content = await readFile(resolve(directory, file));
              hash.update(JSON.stringify([file, content.byteLength])).update(content);
            }
            entriesByKey[`${group}/${name}`] = hash.digest("hex");
          }
        }
      }
      return {
        define: {
          vidoraMfPluginEntries: JSON.stringify(entriesByKey),
          vidoraMfSharedVersions: JSON.stringify(sharedVersions),
        },
      };
    },
    configureServer(server) {
      // Tauri 开发 sidecar 可以使用随机端口；浏览器从 Vite 同源直接读取前端构建资源。
      server.middlewares.use("/mfPlugins", (request, response, next) => {
        const path = request.url?.split("?", 1)[0] ?? "";
        const notFound = () => { response.statusCode = 404; response.end(); };
        const contentType = devContentTypes[extname(path)];
        if ((request.method !== "GET" && request.method !== "HEAD") || !contentType
          || !/^\/(nodes|ext)\/[a-z][a-zA-Z0-9]*\/(remoteEntry\.js|mf-manifest\.json|assets\/[\w-][\w.-]*)$/.test(path)
          || privateArtifacts.has(basename(path)) || path.endsWith(".tool.js")) return notFound();
        void realpath(outputRoot).then(async root => {
          const asset = resolve(root, path.slice(1));
          if (await realpath(asset) !== asset) return notFound();
          const info = await lstat(asset);
          if (!info.isFile()) return notFound();
          response.setHeader("Content-Type", contentType);
          response.setHeader("Content-Length", info.size);
          response.setHeader("Cache-Control", "no-cache");
          if (request.method === "HEAD") return response.end();
          const stream = createReadStream(asset);
          stream.on("error", error => response.destroy(error));
          response.on("close", () => stream.destroy());
          stream.pipe(response);
        }).catch((error: NodeJS.ErrnoException) => {
          if (error.code === "ENOENT" || error.code === "ENOTDIR") return notFound();
          next(error);
        });
      });
    },
    async writeBundle({ dir }) {
      if (!dir) return;
      for (const [key, assetRevision] of Object.entries(entriesByKey)) {
        const target = resolve(dir, "mfPlugins", key, assetRevision);
        await mkdir(target, { recursive: true });
        await cp(resolve(outputRoot, key), target, { recursive: true, filter: source => !privateArtifacts.has(basename(source)) });
      }
    },
  };
}

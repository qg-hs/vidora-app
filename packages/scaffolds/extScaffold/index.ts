import { fileURLToPath } from "node:url";
import { loadConfigFromFile } from "vite";
import { z } from "zod";
import { createFederationConfig } from "@vidora/nodes-scaffold/federation";
import { defineExt, type ExtDefinition } from "./src/runtime.ts";

export type ExtMetadata = Omit<ExtDefinition, "load">;

export function createExtConfig(config: ExtMetadata, configUrl: string) {
  defineExt({ ...config, load: async () => ({ default: {} }) });
  const root = fileURLToPath(new URL(".", configUrl));
  const metadataPath = fileURLToPath(new URL("./src/metadata.ts", configUrl));

  return createFederationConfig({
    group: "ext",
    name: config.id.slice(4),
    configUrl,
    async readMetadata(addWatchFile) {
      addWatchFile(metadataPath);
      const loaded = await loadConfigFromFile({ command: "build", mode: "production" }, metadataPath, root);
      if (!loaded) throw new Error(`扩展缺少声明文件：${metadataPath}`);
      for (const dependency of loaded.dependencies) addWatchFile(dependency);
      const { load: _load, ...metadata } = defineExt({ ...loaded.config as unknown as ExtMetadata, load: async () => ({ default: {} }) });
      if (metadata.id !== config.id) throw new Error("修改扩展 ID 后请重新启动构建命令");
      const configRules = z.array(z.record(z.string(), z.json())).max(100).parse(metadata.configRules ?? []);
      return { ...metadata, name: metadata.id, configRules };
    },
  });
}

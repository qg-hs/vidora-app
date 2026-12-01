import type { Rule } from "@form-create/element-ui";
import type { PluginOption } from "vite";
import { z } from "zod";
import { createFederationConfig } from "./federation.ts";

export interface NodeConfig {
  name: string;
  displayName: string;
  author: string;
  github: string;
  configRules?: Rule[];
  serverTool?: string;
}

export function createNodeConfig(config: NodeConfig, configUrl: string, options: { plugins?: PluginOption[] } = {}) {
  const metadata = {
    name: config.name,
    displayName: config.displayName.trim(),
    author: config.author.trim(),
    github: config.github.trim(),
    configRules: z.array(z.record(z.string(), z.json())).max(100).parse(config.configRules ?? []),
  };
  if (!metadata.displayName) throw new Error("插件显示名不能为空");
  if (metadata.github) {
    const url = new URL(metadata.github);
    if (url.origin !== "https://github.com" || url.username || url.password) throw new Error("GitHub 地址必须是 https://github.com 下的地址");
  }

  return createFederationConfig({
    group: "nodes",
    name: config.name,
    configUrl,
    readMetadata: () => metadata,
    serverTool: config.serverTool,
    plugins: options.plugins,
  });
}

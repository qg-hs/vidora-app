import { createInstance } from "@module-federation/runtime";
import * as vueRuntime from "vue";
import * as vueFlowRuntime from "@xyflow/vue";
import * as elementPlusRuntime from "element-plus";
import * as threeRuntime from "three";
import * as i18nRuntime from "@vidora/i18n/vue";
import * as modelIcons from "@vidora/model-icons";
import { runAgentLoop } from "@earendil-works/pi-agent-core";
import { createAssistantMessageEventStream, createInitialSystemMessage } from "@earendil-works/pi-ai";

declare const vidoraMfSharedVersions: Readonly<Record<string, string>>;
declare const vidoraMfPluginEntries: Readonly<Record<string, string>>;

function share(name: string, module: object) {
  const version = vidoraMfSharedVersions[name];
  if (!version) throw new Error(`MF2 宿主未声明共享依赖：${name}`);
  return { version, lib: () => module, shareConfig: { singleton: true, strictVersion: true, requiredVersion: version } };
}

const runtime = createInstance({
  name: "vidoraHost",
  remotes: [],
  shareStrategy: "loaded-first",
  shared: {
    vue: share("vue", vueRuntime),
    "@xyflow/vue": share("@xyflow/vue", vueFlowRuntime),
    "element-plus": share("element-plus", elementPlusRuntime),
    three: share("three", threeRuntime),
    "@vidora/model-icons": share("@vidora/model-icons", modelIcons),
    "@vidora/i18n/vue": share("@vidora/i18n/vue", i18nRuntime),
    "@earendil-works/pi-agent-core": share("@earendil-works/pi-agent-core", { runAgentLoop }),
    "@earendil-works/pi-ai": share("@earendil-works/pi-ai", { createAssistantMessageEventStream, createInitialSystemMessage }),
  },
});
const registered = new Set<string>();

export async function loadMfPlugin<T>(group: "nodes" | "ext", name: string): Promise<T> {
  if (!/^[a-z][a-zA-Z0-9]*$/.test(name)) throw new Error("插件名称无效");
  const key = `${group}/${name}`;
  const revision = Object.hasOwn(vidoraMfPluginEntries, key) ? vidoraMfPluginEntries[key] : undefined;
  if (!import.meta.env.DEV && !revision) throw new Error(`未找到内置插件的 MF2 产物：${name}`);
  const remoteName = `vidora_${group}_${name}`;
  if (!registered.has(remoteName)) {
    // 只从宿主构建内置索引推导路径，不接受清单或安装包指定的 remote URL。
    const entry = new URL(`/mfPlugins/${key}/${revision ? `${revision}/` : ""}remoteEntry.js`, window.location.href).href;
    runtime.registerRemotes([{ name: remoteName, entry, type: "module" }]);
    registered.add(remoteName);
  }
  const module = await runtime.loadRemote<{ default: T }>(`${remoteName}/plugin`);
  if (!module?.default) throw new Error("插件没有默认导出");
  return module.default;
}

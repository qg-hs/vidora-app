import type { NodeTypesObject } from "@xyflow/vue";
import { shallowReactive, type Component } from "vue";

type NodeComponent = Exclude<NodeTypesObject[string], string>;

const components = shallowReactive(new Map<string, NodeComponent>());
const requests = new Map<string, Promise<NodeComponent>>();

export function getNodeIcon(type?: string): Component | undefined {
  if (!type?.startsWith("remote-")) return;
  return (components.get(type.slice(7)) as { icon?: Component } | undefined)?.icon;
}

export function loadNodeComponent(name: string, force = false): Promise<NodeComponent> {
  const pending = requests.get(name);
  if (pending) return pending;
  const cached = components.get(name);
  if (!force && cached) return Promise.resolve(cached);
  const request = import("@/lib/mfPluginRuntime")
    .then(({ loadMfPlugin }) => loadMfPlugin<NodeComponent>("nodes", name))
    .then(component => {
      if (typeof component !== "object" && typeof component !== "function") throw new Error(`节点 ${name} 未导出组件`);
      components.set(name, component);
      return component;
    })
    .finally(() => requests.delete(name));
  requests.set(name, request);
  return request;
}

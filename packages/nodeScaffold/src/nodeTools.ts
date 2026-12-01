import { getCurrentScope, onScopeDispose, toRaw } from "vue";
import { z } from "zod";
import { useNodeId } from "@xyflow/vue";
import { useCanvasFlow as useVueFlow } from "./flowCompat";
import type { NodeToolInfo, NodeToolsContext } from "@vidora/tools-scaffold/runtime";

export { z };
export type { NodeToolCall, NodeToolInfo, NodeToolsContext } from "@vidora/tools-scaffold/runtime";

export interface NodeToolDefinition<Schema extends z.ZodType = z.ZodType> {
  name: string;
  description: string;
  parameters: Schema;
  execute(args: z.output<Schema>, context: { signal?: AbortSignal }): unknown | Promise<unknown>;
}

type RegisteredNodeTool = NodeToolInfo & Pick<NodeToolDefinition, "execute">;
type NodeToolsRegistry = { nodes: Map<string, Map<string, RegisteredNodeTool>>; version: number };

// MF2 包与宿主使用同一画布 store，不依赖每次新建的 Flow 包装对象。
const nodeToolsKey = Symbol.for("vidora.nodeToolsIndex");

function getRegistry(flow: ReturnType<typeof useVueFlow>) {
  const host = toRaw(flow.store) as typeof flow.store & { [nodeToolsKey]?: NodeToolsRegistry };
  if (!host[nodeToolsKey]) {
    Object.defineProperty(host, nodeToolsKey, { value: { nodes: new Map(), version: 0 } satisfies NodeToolsRegistry });
  }
  return host[nodeToolsKey]!;
}

export const nodeTools = {
  register<Schema extends z.ZodType>(definition: NodeToolDefinition<Schema>) {
    if (!getCurrentScope()) throw new Error("请在节点 setup 中注册 nodeTools");
    const nodeId = useNodeId();
    if (!nodeId) throw new Error("当前组件不属于画布节点");
    if (!/^[a-z][a-zA-Z0-9]{0,63}$/.test(definition.name)) throw new Error("节点函数名必须使用小驼峰，最多 64 个字符");
    const parameters = z.toJSONSchema(definition.parameters, { io: "input", target: "draft-07" });
    if (!definition.description.trim() || parameters.type !== "object" || typeof definition.execute !== "function") {
      throw new Error("节点函数需要描述、Zod 对象参数和 execute 方法");
    }
    const registry = getRegistry(useVueFlow());
    const name = `node:${definition.name}` as const;
    const entry: RegisteredNodeTool = {
      nodeId, name, description: definition.description.trim(),
      parameters,
      async execute(args, context) {
        const input: Record<string, unknown> = { ...(args as Record<string, unknown>) };
        const allowed = (parameters as { properties?: Record<string, unknown> }).properties;
        // ACT: 兼容模型把外层 nodeTools 的标识和元数据复制进 args；节点函数自己声明同名字段时保留。
        if ((input.name === name || input.name === name.slice(5)) && !allowed?.name) delete input.name;
        if (input.nodeId === nodeId && !allowed?.nodeId) delete input.nodeId;
        for (const key of ["description", "parameters", "nodeLabel"]) if (!allowed?.[key]) delete input[key];
        const parsed = await definition.parameters.safeParseAsync(input);
        if (!parsed.success) {
          throw new Error(`节点函数 ${name} 参数校验失败，未执行。请按以下 parameters 修正 args；需要其他操作时，用 getNodeTools 查询此节点的函数后分别调用，不要原样重试。${JSON.stringify({
            nodeId, name, description: entry.description, parameters, issues: parsed.error.issues,
          })}`);
        }
        context.signal?.throwIfAborted();
        return definition.execute(parsed.data, context);
      },
    };
    const tools = registry.nodes.get(nodeId) ?? new Map<string, RegisteredNodeTool>();
    registry.nodes.set(nodeId, tools);
    tools.set(name, entry);
    registry.version++;
    const unregister = () => {
      if (tools.get(name) !== entry) return;
      tools.delete(name);
      if (!tools.size) registry.nodes.delete(nodeId);
      registry.version++;
    };
    onScopeDispose(unregister);
    return unregister;
  },
};

// 在画布 setup 中创建，按需读取当前节点函数，不复制全量注册表；不在画布组件内时传入对应的 Vue Flow 实例。
export function useNodeToolsContext(flow = useVueFlow()) {
  const registry = getRegistry(flow);
  function* list(nodeIds: string[], names?: string[]): IterableIterator<NodeToolInfo> {
    const nameSet = names ? new Set(names) : undefined;
    for (const nodeId of new Set(nodeIds)) {
      const node = flow.findNode(nodeId);
      if (!node) continue;
      for (const entry of registry.nodes.get(nodeId)?.values() ?? []) {
        if (nameSet && !nameSet.has(entry.name)) continue;
        const { execute: _execute, ...info } = entry;
        yield { ...info, nodeLabel: String(node.data.label ?? nodeId) };
      }
    }
  }
  return (): NodeToolsContext => ({
    get tools() { return [...list([...registry.nodes.keys()])]; },
    get version() { return registry.version; },
    list,
    async call({ nodeId, name, args }, signal) {
      const timeout = AbortSignal.timeout(120000);
      const callSignal = signal ? AbortSignal.any([signal, timeout]) : timeout;
      callSignal.throwIfAborted();
      const entry = registry.nodes.get(nodeId)?.get(name);
      if (!entry) throw new Error(`节点未注册函数 ${name}，请先通过 getNodeTools 查询可用节点函数`);
      if (!flow.findNode(nodeId)) throw new Error("节点函数已卸载或不属于本轮画布");
      let cancel: () => void = () => {};
      try {
        const result = await Promise.race([
          Promise.resolve().then(() => {
            callSignal.throwIfAborted();
            if (registry.nodes.get(nodeId)?.get(name) !== entry || !flow.findNode(nodeId)) throw new Error("节点函数已卸载或不属于本轮画布");
            return entry.execute(args, { signal: callSignal });
          }),
          new Promise<never>((_resolve, reject) => {
            cancel = () => reject(callSignal.reason);
            callSignal.addEventListener("abort", cancel, { once: true });
          }),
        ]);
        callSignal.throwIfAborted();
        return result ?? null;
      } finally {
        callSignal.removeEventListener("abort", cancel);
      }
    },
  });
}

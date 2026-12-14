import {
  enhanceFlow,
  setupCanvasFlow,
  useCanvasFlow,
  useCanvasNode,
  wrapCanvasNode,
  type CanvasFlow,
  type CanvasNode,
} from "@vidora/nodes-scaffold/flowCompat";
import type { Node, VueFlowInstance } from "@xyflow/vue";

export * from "@xyflow/vue";
export { enhanceFlow, wrapCanvasNode, type CanvasFlow, type CanvasNode };

// setNodes 会把入参挂到 internals.userNode；回传内部代理会让它指向自身。
export function toFlowNode({ internals, ...node }: CanvasNode): Node {
  return node;
}

// ACT: Vue Flow 的 fitView 会等待节点尺寸初始化；未完成测量时 Promise 可能长期不 resolve，工具调用会一直停在执行中。
export async function fitViewWithTimeout(flow: CanvasFlow, options?: Parameters<CanvasFlow["fitView"]>[0], timeoutMs = 5000) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      flow.fitView(options).catch(() => false),
      new Promise<boolean>(resolve => { timer = setTimeout(() => resolve(false), timeoutMs); }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export const setupVueFlow = setupCanvasFlow;
export const useVueFlow = useCanvasFlow;
export const useNode = useCanvasNode;
export type { VueFlowInstance };

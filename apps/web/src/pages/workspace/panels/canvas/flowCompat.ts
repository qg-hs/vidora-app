import {
  enhanceFlow,
  setupCanvasFlow,
  useCanvasFlow,
  useCanvasNode,
  wrapCanvasNode,
  type CanvasFlow,
  type CanvasNode,
} from "@vidora/nodes-scaffold/flowCompat";
import type { VueFlowInstance } from "@xyflow/vue";

export * from "@xyflow/vue";
export { enhanceFlow, wrapCanvasNode, type CanvasFlow, type CanvasNode };
export const setupVueFlow = setupCanvasFlow;
export const useVueFlow = useCanvasFlow;
export const useNode = useCanvasNode;
export type { VueFlowInstance };

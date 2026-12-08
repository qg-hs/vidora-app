import { computed, reactive, type ComputedRef, type WritableComputedRef } from "vue";
type KeyFilter = string | string[] | null;
import {
  setupVueFlow as setupRawFlow,
  useNode as useRawNode,
  useVueFlow as useRawFlow,
  useVueFlowStore,
  type Edge,
  type InternalNode,
  type Node,
  type NodeHandleBounds,
  type VueFlowInstance,
  type VueFlowProps,
  type XYPosition,
  type HandleType,
  type Position,
} from "@xyflow/vue";

export type CanvasNode = InternalNode & {
  readonly computedPosition: XYPosition;
  dimensions: { width: number; height: number };
  parentNode?: string;
  readonly handleBounds?: NodeHandleBounds;
  readonly isParent: boolean;
  isValidTargetPos?: (...args: unknown[]) => boolean;
};

export type CanvasFlow = Omit<VueFlowInstance, "getNodes" | "getSelectedNodes"> & {
  store: ReturnType<typeof useVueFlowStore>;
  nodes: ComputedRef<Node[]>;
  edges: ComputedRef<Edge[]>;
  nodeLookup: ComputedRef<Map<string, CanvasNode>>;
  getNodes: ComputedRef<CanvasNode[]>;
  getSelectedNodes: ComputedRef<CanvasNode[]>;
  findNode<T = Record<string, unknown>>(id?: string | null): (CanvasNode & { data: T }) | undefined;
  findEdge(id?: string | null): Edge | undefined;
  dimensions: ComputedRef<{ width: number; height: number }>;
  nodeTypes: ComputedRef<Record<string, unknown>>;
  nodesConnectable: ComputedRef<boolean>;
  userSelectionActive: ComputedRef<boolean>;
  autoPanSpeed: ComputedRef<number>;
  multiSelectionActive: WritableComputedRef<boolean>;
  userSelectionRect: WritableComputedRef<import("@xyflow/vue").Rect | null>;
  snapToGrid: ComputedRef<boolean>;
  snapGrid: ComputedRef<[number, number]>;
  connectionLookup: ComputedRef<Map<string, Map<string, { source: string; target: string }>>>;
  connectionEndHandle: ComputedRef<import("@xyflow/vue").HandleBounds | null>;
  zoomActivationKeyCode: ComputedRef<KeyFilter | null>;
  zoomOnPinch: ComputedRef<boolean>;
  minZoom: ComputedRef<number>;
  maxZoom: ComputedRef<number>;
  screenToFlowCoordinate: (position: XYPosition) => XYPosition;
  vueFlowRef: ComputedRef<HTMLDivElement | null>;
  nodesSelectionActive: WritableComputedRef<boolean>;
  connectionStartHandle: ComputedRef<{ nodeId: string; id: string | null; type: HandleType } | null>;
  connectionStatus: ComputedRef<"valid" | "invalid" | null>;
  endConnection(): void;
  removeSelectedElements(): void;
  startConnection(start: { nodeId: string; id?: string | null; type: HandleType; position?: Position }, point: XYPosition): void;
};

const proxies = new WeakMap<InternalNode, CanvasNode>();

/** 将 Vue Flow 2 的内部节点映射为旧画布代码使用的 enriched 节点字段。 */
export function wrapCanvasNode(node: InternalNode): CanvasNode {
  const cached = proxies.get(node);
  if (cached) return cached;
  const proxy = new Proxy(node, {
    get(target, key, receiver) {
      if (key === "computedPosition") return target.internals.positionAbsolute;
      if (key === "dimensions") return { width: target.measured.width ?? target.width ?? 0, height: target.measured.height ?? target.height ?? 0 };
      if (key === "parentNode") return target.parentId;
      if (key === "handleBounds") return target.internals.handleBounds;
      if (key === "isParent") return target.internals.isParent;
      return Reflect.get(target, key, receiver);
    },
    set(target, key, value, receiver) {
      if (key === "parentNode") { target.parentId = value as string | undefined; return true; }
      if (key === "dimensions") {
        target.measured = { ...(value as { width?: number; height?: number }) };
        return true;
      }
      if (key === "computedPosition") { target.internals.positionAbsolute = value as XYPosition; return true; }
      return Reflect.set(target, key, value, receiver);
    },
  }) as CanvasNode;
  proxies.set(node, proxy);
  return proxy;
}

// ACT: 同一个节点在组件、findNode、getNodes 中必须返回同一个代理，否则“节点是否仍是当前节点”的引用比较永远失败。
const sharedNodeProxies = new WeakMap<object, Map<string, CanvasNode>>();

function getSharedNodeProxy(store: ReturnType<typeof useVueFlowStore>, id: string) {
  let proxies = sharedNodeProxies.get(store);
  if (!proxies) {
    proxies = new Map();
    sharedNodeProxies.set(store, proxies);
  }
  const cached = proxies.get(id);
  if (cached) return cached;
  let lastInternal: InternalNode | undefined;
  const currentInternal = () => {
    const internal = store.nodeLookup.get(id);
    if (internal) lastInternal = internal;
    return internal ?? lastInternal;
  };
  const proxy = new Proxy({} as CanvasNode, {
    get(_target, key) {
      const internal = currentInternal();
      if (!internal) return undefined;
      const value = Reflect.get(wrapCanvasNode(internal), key);
      // ACT: Vue Flow 2 把内部节点 markRaw，data 的原地修改默认不触发响应；节点组件依赖响应式更新模型、保存状态。
      return key === "data" && value && typeof value === "object" ? reactive(value as Record<string, unknown>) : value;
    },
    set(_target, key, value) {
      const internal = currentInternal();
      return internal ? Reflect.set(wrapCanvasNode(internal), key, value) : false;
    },
    has(_target, key) {
      const internal = currentInternal();
      return internal ? key in wrapCanvasNode(internal) : false;
    },
    ownKeys() {
      const internal = currentInternal();
      return internal ? Reflect.ownKeys(wrapCanvasNode(internal)) : [];
    },
    getOwnPropertyDescriptor(_target, key) {
      const internal = currentInternal();
      return internal ? Reflect.getOwnPropertyDescriptor(wrapCanvasNode(internal), key) : undefined;
    },
  }) as CanvasNode;
  proxies.set(id, proxy);
  return proxy;
}

export function enhanceFlow(flow: VueFlowInstance, store: ReturnType<typeof useVueFlowStore>): CanvasFlow {
  const toInternal = (node: Node) => getSharedNodeProxy(store, node.id);
  return Object.assign({}, flow, {
    store,
    vueFlowRef: computed(() => store.vueFlowRef),
    nodesSelectionActive: computed({
      get: () => store.nodesSelectionActive,
      set: (value: boolean) => { store.nodesSelectionActive = value; },
    }),
    connectionStartHandle: computed(() => store.connection.inProgress ? store.connection.fromHandle : null),
    connectionStatus: computed(() => {
      if (!store.connection.inProgress || store.connection.isValid === null) return null;
      return store.connection.isValid ? "valid" : "invalid";
    }),
    endConnection: () => flow.cancelConnection(),
    removeSelectedElements: () => { void flow.deleteElements({ nodes: [...flow.getSelectedNodes.value], edges: [...flow.getSelectedEdges.value] }); },
    startConnection: () => {},
    nodes: computed(() => store.nodes),
    edges: computed(() => store.edges),
    nodeLookup: computed(() => store.nodeLookup as unknown as Map<string, CanvasNode>),
    getNodes: computed(() => store.nodes.map(toInternal)),
    getSelectedNodes: computed(() => store.nodes.filter(node => node.selected).map(toInternal)),
    findNode: <T = Record<string, unknown>>(id?: string | null) => {
      const node = id ? store.nodeLookup.get(id) : undefined;
      return node ? getSharedNodeProxy(store, id!) as CanvasNode & { data: T } : undefined;
    },
    findEdge: (id?: string | null) => id ? store.edgeLookup.get(id) : undefined,
    dimensions: computed(() => store.dimensions),
    nodeTypes: computed(() => (store.nodeTypes ?? {}) as Record<string, unknown>),
    nodesConnectable: computed(() => store.nodesConnectable),
    userSelectionActive: computed(() => store.userSelectionActive),
    autoPanSpeed: computed(() => store.autoPanSpeed),
    multiSelectionActive: computed({
      get: () => store.multiSelectionActive,
      set: (value: boolean) => { store.multiSelectionActive = value; },
    }),
    snapToGrid: computed(() => store.snapToGrid),
    snapGrid: computed(() => store.snapGrid as [number, number]),
    connectionLookup: computed(() => store.connectionLookup as unknown as Map<string, Map<string, { source: string; target: string }>>),
    connectionEndHandle: computed(() => store.connection.inProgress ? store.connection.toHandle : null),
    zoomActivationKeyCode: computed(() => store.zoomActivationKeyCode as KeyFilter | null),
    zoomOnPinch: computed(() => store.zoomOnPinch),
    minZoom: computed(() => store.minZoom),
    maxZoom: computed(() => store.maxZoom),
    userSelectionRect: computed({
      get: () => store.userSelectionRect,
      set: (value) => { store.userSelectionRect = value; },
    }),
    screenToFlowCoordinate: flow.screenToFlowPosition,
  }) as CanvasFlow;
}

export function useCanvasFlow(): CanvasFlow {
  return enhanceFlow(useRawFlow(), useVueFlowStore());
}

export function setupCanvasFlow(options?: VueFlowProps): CanvasFlow {
  const flow = setupRawFlow(options);
  return enhanceFlow(flow, useVueFlowStore());
}

export function useCanvasNode<T = Record<string, unknown>>(id?: string) {
  const result = useRawNode(id);
  const store = useVueFlowStore();
  return { ...result, node: getSharedNodeProxy(store, result.id) as CanvasNode & { data: T } };
}

export { setupCanvasFlow as setupVueFlow, useCanvasFlow as useVueFlow, useCanvasNode as useNode };

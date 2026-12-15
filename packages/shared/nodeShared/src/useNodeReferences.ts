import { computed, h, inject, nextTick, onScopeDispose, ref, render } from "vue";
import { useVueFlow } from "@vidora/nodes-scaffold/runtime";
import { useFlowNode as useNode } from "@vidora/nodes-scaffold/runtime";
import { IconMusic } from "@tabler/icons-vue";
import { isTypeCompatible, validateConnection, type NodeData } from "@vidora/nodes-scaffold/connection";
import { useNodeEvent } from "@vidora/nodes-scaffold/nodeEvent";
import { isNodeOutput, type NodeInputValue, type NodeMediaValue } from "@vidora/nodes-scaffold/values";
import type { MentionItem } from "x-sender";

export type ReferenceMention = MentionItem & { value: string; label?: string; dataType?: string; previewable?: boolean };
export type MaterialMention = {
  id: string;
  name: string;
  dataType: "IMAGE" | "VIDEO" | "AUDIO" | "STRING";
  source: string;
  sourceHandle: string;
  disabled: boolean;
  media?: NodeMediaValue;
};

const audioIconElement = document.createElement("div");
render(h(IconMusic, { color: "#409eff" }), audioIconElement);
const audioAvatar = `data:image/svg+xml,${encodeURIComponent(audioIconElement.innerHTML)}`;
render(null, audioIconElement);

export function useNodeReferences(handleId = "in") {
  const { id, node } = useNode<NodeData & { referenceOrder?: Record<string, string[]> }>();
  const flow = useVueFlow();
  const { findNode, removeEdges } = flow;
  const selectNodeAsset = inject<((targetId: string, targetHandleId: string) => Promise<{ source: string; sourceHandle: string } | undefined>) | undefined>("selectNodeAsset", undefined);
  const batchHistory = inject<(action: () => Promise<void>) => Promise<void>>("batchCanvasHistory", action => action());
  let disposed = false;
  onScopeDispose(() => { disposed = true; });
  const inputValues = ref<NodeInputValue[]>([]);
  const previews = ref(new Map<string, string>());
  const refList = computed({
    get() {
      const order = new Map(node.data.referenceOrder?.[handleId]?.map((key, index) => [key, index]));
      return [...inputValues.value].sort((a, b) => (order.get(referenceKey(a)) ?? order.size) - (order.get(referenceKey(b)) ?? order.size));
    },
    set(values: NodeInputValue[]) {
      node.data.referenceOrder = { ...node.data.referenceOrder, [handleId]: values.map(referenceKey) };
    },
  });
  const referenceMentions = computed<ReferenceMention[]>(() => refList.value.flatMap((item, index) =>
    typeof item.dataType === "string" && ["IMAGE", "VIDEO", "AUDIO", "STRING", "FILE"].includes(item.dataType)
      ? [{
          id: referenceKey(item),
          label: findNode<NodeData>(item.source)?.data.label?.trim() || item.source,
          dataType: item.dataType,
          name: item.dataType === "AUDIO"
            ? `参考 ${index + 1}：${findNode<NodeData>(item.source)?.data.label?.trim() || item.value?.url.split(/[\\/]/).pop() || "音频"}`
            : `参考 ${index + 1}`,
          value: `{{ref ${index + 1}}}`,
          avatar: item.dataType === "AUDIO" ? audioAvatar : previews.value.get(referenceKey(item)) || undefined,
          previewable: item.dataType === "IMAGE" || item.dataType === "VIDEO",
        }]
      : []
  ));
  const materialMentions = computed<MaterialMention[]>(() => {
    const connected = new Set(flow.getEdges.value.filter(edge => edge.target === id && edge.targetHandle === handleId).map(edge => edge.source));
    const targetHandle = node.data.handles?.find(handle => handle.type === "target" && handle.id === handleId);
    return flow.getNodes.value.flatMap(sourceNode => {
      if (sourceNode.id === id || connected.has(sourceNode.id)) return [];
      const data = sourceNode.data as NodeData;
      return (data.handles ?? []).flatMap<MaterialMention>(handle => {
        if (handle.type !== "source") return [];
        const output = data.outputs?.[handle.id];
        const valid = isNodeOutput(output) && isTypeCompatible(output.dataType, handle.dataType);
        const dataType = valid ? output.dataType : (Array.isArray(handle.dataType) ? handle.dataType : handle.dataType.split(","))
          .map(type => type.trim()).find(type => ["IMAGE", "VIDEO", "AUDIO", "STRING"].includes(type));
        if (dataType !== "IMAGE" && dataType !== "VIDEO" && dataType !== "AUDIO" && dataType !== "STRING") return [];
        const connection = { source: sourceNode.id, sourceHandle: handle.id, target: id, targetHandle: handleId };
        return [{
          id: referenceKey(connection),
          name: data.label?.trim() || sourceNode.id,
          dataType,
          source: sourceNode.id,
          sourceHandle: handle.id,
          disabled: !valid || (output.dataType === "STRING" && !output.value.trim()) || !flow.nodesConnectable.value
            || !targetHandle || !isTypeCompatible(output.dataType, targetHandle.dataType)
            || sourceNode.connectable === false || node.connectable === false
            || !validateConnection(connection, { sourceNode, targetNode: node, nodes: flow.getNodes.value, edges: flow.getEdges.value }),
          media: valid && (output.dataType === "IMAGE" || output.dataType === "VIDEO" || output.dataType === "AUDIO") ? output.value : undefined,
        }];
      });
    });
  });

  async function selectMaterialReference(referenceId: string) {
    if (disposed || findNode(id) !== node) return;
    const current = materialMentions.value.find(item => item.id === referenceId);
    if (!current || current.disabled) return;
    flow.addEdges({ id: crypto.randomUUID(), source: current.source, sourceHandle: current.sourceHandle, target: id, targetHandle: handleId });
    await nextTick();
    if (!disposed) return referenceMentions.value.find(item => item.id === referenceId);
  }

  async function selectAssetReference() {
    if (disposed || findNode(id) !== node) return;
    if (!selectNodeAsset) throw new Error("当前画布未提供全局素材库选择能力");
    const source = await selectNodeAsset(id, handleId);
    await nextTick();
    if (!disposed && source) return referenceMentions.value.find(item => item.id === referenceKey(source));
  }

  useNodeEvent().on(`input:${handleId}`, (values) => {
    inputValues.value = values;
    const ids = new Set(values.filter(item => item.dataType === "IMAGE" || item.dataType === "VIDEO").map(referenceKey));
    for (const key of previews.value.keys()) {
      if (!ids.has(key)) previews.value.delete(key);
    }
  });

  function setReferencePreview(item: NodeInputValue, url: string) {
    previews.value.set(referenceKey(item), url);
  }

  function removeReference(item: NodeInputValue) {
    removeEdges(edges => edges.filter(edge =>
      edge.target === id && edge.targetHandle === handleId && edge.source === item.source && edge.sourceHandle === item.sourceHandle
    ));
  }

  async function addImageReferences(references: { path: string; mimeType: string; label?: string }[]) {
    if (!references.length) return [];
    if (disposed || findNode(id) !== node) throw new Error("节点已变化，请重新操作");
    if (!flow.nodesConnectable.value || node.connectable === false) throw new Error("当前画布不允许连接参考图");
    const type = "remote-imageNode";
    const byPath = new Map<string, { source: string; sourceHandle: string; edgeId?: string; disabled?: boolean }>();
    const keyOf = (path: string) => path.replaceAll("\\", "/").split("/").filter(part => part && part !== ".").join("/");
    for (const item of materialMentions.value) {
      if (item.dataType !== "IMAGE" || !item.media) continue;
      const key = keyOf(item.media.url);
      const existing = byPath.get(key);
      if (!existing || (!item.disabled && (existing.disabled || findNode(item.source)?.type === "remote-imageGenerationNode"))) {
        byPath.set(key, item);
      }
    }
    for (const edge of flow.getEdges.value) {
      if (edge.target !== id || edge.targetHandle !== handleId || !edge.sourceHandle) continue;
      const output = findNode<NodeData>(edge.source)?.data.outputs?.[edge.sourceHandle];
      if (output?.dataType === "IMAGE") byPath.set(keyOf(output.value.url), { source: edge.source, sourceHandle: edge.sourceHandle, edgeId: edge.id });
    }
    const pending: { sourceId: string; reference: typeof references[number] }[] = [];
    const edges: { id: string; source: string; sourceHandle: string; target: string; targetHandle: string }[] = [];
    const results = references.map(reference => {
      const key = keyOf(reference.path);
      let entry = byPath.get(key);
      if (entry?.disabled) throw new Error("现有图片节点暂不可连接，请检查端口或节点状态");
      if (!entry) {
        if (!flow.nodeTypes?.value?.[type]) throw new Error("请先启用图片节点插件");
        entry = { source: crypto.randomUUID(), sourceHandle: "image" };
        pending.push({ sourceId: entry.source, reference });
      }
      const edgeId = entry.edgeId ?? crypto.randomUUID();
      if (!entry.edgeId) {
        const { source, sourceHandle } = entry;
        edges.push({ id: edgeId, source, sourceHandle, target: id, targetHandle: handleId });
        byPath.set(key, { source, sourceHandle, edgeId });
      }
      return { nodeId: entry.source, edgeId, path: reference.path, mimeType: reference.mimeType };
    });
    if (!edges.length) return results;
    const previous = node.data.referenceOrder;
    const order = refList.value.map(referenceKey);
    await batchHistory(async () => {
      try {
        if (pending.length) flow.addNodes(pending.map(({ sourceId, reference }, index) => ({
          id: sourceId,
          type,
          position: { x: node.computedPosition.x - 400, y: node.computedPosition.y + index * 320 },
          data: {
            label: reference.label?.trim() || "参考图",
            outputs: { image: { dataType: "IMAGE", value: { url: reference.path, mimeType: reference.mimeType } } },
          },
        })));
        flow.addEdges(edges);
        node.data.referenceOrder = { ...previous, [handleId]: [...order, ...edges.map(referenceKey)] };
        await nextTick();
        if (edges.some(edge => !flow.findEdge(edge.id))) throw new Error("图片参考连线未生效，请检查画布");
      } catch (error) {
        node.data.referenceOrder = previous;
        flow.removeEdges(edges.map(edge => edge.id));
        if (pending.length) flow.removeNodes(pending.map(entry => entry.sourceId), true, false);
        throw error;
      }
    });
    return results;
  }

  async function addImageReference(path: string, mimeType: string, label?: string) {
    const [result] = await addImageReferences([{ path, mimeType, label }]);
    return result!;
  }

  return { refList, referenceMentions, materialMentions, selectMaterialReference, selectAssetReference, setReferencePreview, removeReference, addImageReference, addImageReferences };
}

export function referenceKey(item: { source: string; sourceHandle: string }) {
  return encodeURIComponent(JSON.stringify([item.source, item.sourceHandle]));
}

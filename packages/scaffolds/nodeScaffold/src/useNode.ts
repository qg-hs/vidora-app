import { computed, getCurrentInstance, inject, readonly, ref, watch, type Component, type Ref } from "vue";
import { useCanvasFlow as useVueFlow, useCanvasNode as useFlowNode } from "./flowCompat";
import { isTypeCompatible, type NodeData, type NodeHandle } from "./connection";
import { isNodeOutput, type NodeOutputs } from "./values";
import { useNodeEvent } from "./nodeEvent";
import { nodeTools } from "./nodeTools";
import { notifyWorkspaceFilesChanged, useNodeFiles } from "./workspaceFiles";
import { useNodeAi } from "./nodeAi";
import { useNodeFfmpeg } from "./nodeFfmpeg";
import { useNodeAsr } from "./nodeAsr";
import { useNodeServer } from "./nodeServer";
import { useNodePreviewReady } from "./useNodePreviewReady";
import type { NodeDocumentContext } from "./nodeDocument";

export type NodeOptions<T extends NodeOutputs = NodeOutputs> = {
  label?: string;
  icon?: Component;
  handles?: NodeHandle[];
  outputs?: T;
  onModelsChanged?: () => unknown;
};

export function useNode<T extends NodeOutputs = NodeOutputs>(options: NodeOptions<T> = {}) {
  const { id, node } = useFlowNode();
  const documentContext = inject<NodeDocumentContext | undefined>("nodeDocument", undefined);
  const getNodeConfig = inject<((nodeType: string) => Record<string, unknown>) | undefined>("nodeConfig", undefined);
  const config = computed(() => readonly(getNodeConfig?.(node.type ?? "") ?? {}));
  const previewReady = useNodePreviewReady();
  const { updateNodeInternals } = useVueFlow();
  const defaults = getCurrentInstance()?.type as Pick<NodeOptions, "handles" | "icon"> | undefined;
  const handles = ref<NodeHandle[]>(options.handles ?? structuredClone(defaults?.handles ?? []));
  const savedOutputs = Object.fromEntries(Object.entries(node.data.outputs ?? {}).filter(([handleId, output]) => {
    const handle = handles.value.find(item => item.type === "source" && item.id === handleId);
    const defaultOutput = options.outputs?.[handleId];
    return handle && isNodeOutput(output) && isTypeCompatible(output.dataType, handle.dataType)
      && (!defaultOutput || defaultOutput.dataType === output.dataType);
  }));
  const outputs = ref({ ...options.outputs, ...savedOutputs }) as Ref<T>;
  const getWorkspaceDirectory = inject<() => string>("workspaceDirectory");
  // 后台任务在服务端落盘；只跟踪媒体路径的增减，不让正文或预览数据变更刷新文件树。
  watch(() => Object.values(outputs.value).flatMap(output => typeof output?.value === "object" && output.value?.url ? [output.value.url] : []), (current, previous) => {
    const paths = [...new Set([...current.filter(path => !previous.includes(path)), ...previous.filter(path => !current.includes(path))])];
    if (!paths.length || !getWorkspaceDirectory) return;
    let directory: string;
    try { directory = getWorkspaceDirectory(); } catch { return; }
    notifyWorkspaceFilesChanged({ directory, paths });
  }, { flush: "post" });
  const nodeProps = computed(() => ({
    previewReady: previewReady.value,
    label: typeof node.data.label === "string" ? node.data.label : options.label,
    icon: options.icon ?? defaults?.icon,
    handles: handles.value,
    outputs: outputs.value,
  }));
  const nodeEvent = useNodeEvent();
  const { getWorkspaceFiles, uploadFile, removeNodeFiles, useFileUrl, pickAsset } = useNodeFiles();

  return {
    id,
    node,
    config,
    previewReady,
    nodeProps,
    handles,
    outputs,
    nodeEvent,
    nodeTools,
    ai: useNodeAi({ onModelsChanged: options.onModelsChanged }),
    ffmpeg: useNodeFfmpeg(),
    asr: useNodeAsr(),
    server: useNodeServer(),
    files: {
      getWorkspaceFiles,
      useFileUrl,
      uploadFile: (file: File) => uploadFile(id, file),
      removeNodeFiles: () => removeNodeFiles(id),
      pickAsset: pickAsset && ((kind: "image" | "video" | "audio") => pickAsset(id, kind)),
    },
    updateNodeInternals: () => {
      if (!documentContext?.targets.has(id)) updateNodeInternals([id]);
    },
  };
}

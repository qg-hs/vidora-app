<template>
  <nodeSkeleton v-if="loading" loading :label="nodeLabel" :handles="nodeHandles" :outputs="nodeOutputs" />
  <component v-else-if="component && !error && !runtimeError" :is="component" v-bind="$attrs" />
  <el-card v-else class="remoteNodeState failed" shadow="never" role="alert">
    <div class="stateHeader">
      <strong>{{ nodeLabel }}</strong>
      <span class="stateLabel">error</span>
      <div class="stateActions nodrag nopan" @pointerdown.stop @mousedown.stop @dblclick.stop>
        <el-button :icon="IconRefresh" text :loading="reloading" title="重新加载节点" aria-label="重新加载节点" @click.stop="retry" />
        <el-button :icon="IconTrash" text title="移除节点" aria-label="移除节点" @click.stop="removeNodes(nodeId)" />
      </div>
    </div>
    <p>{{ error || runtimeError || "远程节点未加载，请确认插件已安装并启用" }}</p>
  </el-card>
</template>

<script setup lang="ts">
import { computed, inject, onErrorCaptured, ref, watch, type Component } from "vue";
import { useNode, useVueFlow } from "../flowCompat";
import { ElButton, ElCard } from "element-plus";
import { IconRefresh, IconTrash } from "@tabler/icons-vue";
import { nodeSkeleton, type NodeData } from "@vidora/nodes-scaffold/runtime";

defineOptions({ inheritAttrs: false });
const props = defineProps<{ component?: Component | string; error?: string; loading?: boolean }>();
const { node } = useNode();
const nodeLabel = computed(() => { const data = node.data as NodeData; return typeof data.label === "string" && data.label ? data.label : node.type || ""; });
const nodeHandles = computed(() => (node.data as NodeData).handles);
const nodeOutputs = computed(() => (node.data as NodeData).outputs);
const nodeId = computed(() => node.id);
const { removeNodes } = useVueFlow();
const reload = inject<((type: string) => Promise<void>)>("reloadRemoteNode");
const runtimeError = ref("");
const reloading = ref(false);

onErrorCaptured(error => {
  runtimeError.value = error instanceof Error ? error.message : String(error);
  console.error(`远程节点 ${node.type} (${node.id}) 运行失败`, error);
  return false;
});
watch(() => [props.component, props.loading] as const, ([component, loading], [previous, wasLoading]) => {
  if (component !== previous || (wasLoading && !loading && !props.error)) runtimeError.value = "";
});

async function retry() {
  if (!reload || reloading.value) return;
  reloading.value = true;
  try { if (node.type) await reload(node.type); }
  catch (error) { runtimeError.value = error instanceof Error ? error.message : String(error); }
  finally { reloading.value = false; }
}
</script>

<style scoped lang="scss">
.remoteNodeState {
  width: 320px;
  &.failed { border-color: var(--el-color-danger); }
  .stateHeader {
    display: flex;
    align-items: center;
    gap: 8px;
    strong { flex: 1; min-width: 0; overflow-wrap: anywhere; }
    .stateLabel { font-size: 12px; color: var(--el-text-color-secondary); }
    .stateActions {
      display: flex;
      .el-button { width: 28px; height: 28px; margin: 0; padding: 0; }
    }
  }
  &.failed .stateLabel { color: var(--el-color-danger); }
  p { margin: 10px 0 0; font-size: 12px; color: var(--el-text-color-secondary); white-space: pre-wrap; overflow-wrap: anywhere; }
}
</style>

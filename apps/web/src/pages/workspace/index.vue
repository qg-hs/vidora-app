<template>
  <main class="workspacePage" :inert="workspaceStore.projectLoadingVisible" :style="{ '--agentWidth': `${agentVisible ? agentWidth : 0}px` }">
    <canvasPanel
      :key="workspaceStore.project?.directory"
      v-model:selectedTool="selectedTool"
      ref="canvasPanelRef"
      class="canvasPanel"
      :class="{ backgroundPanel: activePanel !== 'canvas' }"
      :inert="activePanel !== 'canvas'"
      :aria-hidden="activePanel !== 'canvas'"
      :active="activePanel === 'canvas'"
      :settingsVisible="settingsVisible" />
    <keep-alive :key="workspaceStore.project?.directory" :max="1">
      <documentPanel
        v-if="activePanel === 'document'"
        :key="workspaceStore.project?.directory"
        :ref="setDocumentPanel"
        :readNode="readDocumentNode"
        :readNodes="readDocumentNodes"
        :focusNode="focusDocumentNode"
        :mountNode="mountDocumentNode"
        :resolveNodeFile="resolveDocumentNodeFile"
        :observeNode="observeDocumentNode"
        :flushNodes="flushDocumentNodes"
        :fileAction="performFileAction"
        :saveNode="saveDocumentNode" />
    </keep-alive>
    <workspaceMenu v-model:agentVisible="agentVisible" class="workspaceMenu" @openSettings="settingsVisible = true" />
    <div class="workspaceTools">
      <div v-if="activePanel === 'document'" class="documentProject">
        <icon-folder :size="15" aria-hidden="true" />
        <span class="projectName" :title="workspaceStore.project?.name">{{ workspaceStore.project?.name }}</span>
        <el-divider direction="vertical" />
        <el-button class="documentCanvasButton" text aria-label="切换画布" :disabled="settingsVisible" @click="openCanvasPicker">
          <span>{{ currentCanvasName }}</span><icon-chevron-down :size="14" aria-hidden="true" />
        </el-button>
      </div>
      <el-segmented :modelValue="activePanel" class="panelSwitcher" :options="panelOptions" size="small" aria-label="切换面板" @change="switchPanel">
        <template #default="{ item }">
          <span class="panelOption">
            <component :is="item.icon" :size="15" aria-hidden="true" />
            {{ item.label }}
          </span>
        </template>
      </el-segmented>
      <div class="bottomTools">
        <el-card v-if="activePanel === 'canvas'" class="toolMenu" shadow="never" :bodyStyle="{ padding: '3px 4px' }">
          <div class="toolMenuContent" role="toolbar" aria-label="画布工具">
            <el-tooltip content="添加节点" placement="top" :showArrow="false" :hideAfter="0" :enterable="false" :triggerKeys="[]">
              <el-button class="toolButton addNodeButton" type="primary" :disabled="!canvasPanelRef?.canvasReady || settingsVisible" aria-label="添加节点" aria-haspopup="menu" @click="canvasPanelRef?.addNodeAtPointer()">
                <icon-plus :size="16" aria-hidden="true" />
                <span class="addNodeLabel">添加节点</span>
              </el-button>
            </el-tooltip>
            <el-tooltip :content="selectedTool === 'move' ? '移动工具，点击切换为抓手' : '抓手工具，点击切换为移动'" placement="top" :showArrow="false" :hideAfter="0" :enterable="false" :triggerKeys="[]">
              <el-button
                class="toolButton"
                text
                :type="selectedTool === 'hand' ? 'primary' : 'default'"
                :aria-pressed="selectedTool === 'hand'"
                aria-label="切换抓手/移动工具"
                @click="selectedTool = selectedTool === 'move' ? 'hand' : 'move'">
                <component :is="selectedTool === 'move' ? IconPointer : IconHandStop" :size="18" aria-hidden="true" />
              </el-button>
            </el-tooltip>
            <el-tooltip content="搜索节点" placement="top" :showArrow="false" :hideAfter="0" :enterable="false" :triggerKeys="[]">
              <el-button class="toolButton" text :disabled="!canvasPanelRef?.canvasReady || settingsVisible" aria-label="搜索节点" @click="canvasPanelRef?.openNodeSearch()">
                <icon-search :size="18" aria-hidden="true" />
              </el-button>
            </el-tooltip>
          </div>
        </el-card>
      </div>
    </div>
    <floatingAgent ref="floatingAgentRef" v-model="agentVisible" :inert="workspaceStore.projectLoadingVisible" @resize="agentWidth = $event" />
    <settings ref="settingsDialog" v-model="settingsVisible" />
  </main>
</template>

<script setup lang="ts">
import { translate } from "@vidora/i18n/vue";
import { computed, defineAsyncComponent, nextTick, onMounted, onScopeDispose, provide, ref, shallowRef, watch, type ComponentPublicInstance } from "vue";
import { onBeforeRouteLeave } from "vue-router";
import axios from "axios";
import { IconVector, IconFileText, IconPointer, IconHandStop, IconPlus, IconSearch, IconFolder, IconChevronDown } from "@tabler/icons-vue";
import { ElMessage, ElMessageBox } from "element-plus";
import settings from "@/components/settings/index.vue";
import { useWorkspaceStore } from "@/stores/workspace";
import { registerWorkspaceControl, waitForControlValue } from "@/lib/mcpControl";
import { useProviderBalances } from "@/lib/providerBilling";
import canvasPanel from "./panels/canvas/canvasHost.vue";
import type { DocumentNodeOptions } from "./panels/canvas/canvasFiles";
import workspaceMenu from "./components/workspaceMenu.vue";
import floatingAgent from "./components/floatingAgent.vue";

const documentPanel = defineAsyncComponent(() => import("./panels/document/index.vue"));

const activePanel = ref<"canvas" | "document">("canvas");
const selectedTool = ref<"move" | "hand">("move");
const sideButtonEvents = ["mousedown", "mouseup", "auxclick"] as const;
// 鼠标侧键会直接触发原生历史导航，需在 DOM 事件阶段拦截，避免生成中的工作区被误关闭。
function preventSideButtonNavigation(event: MouseEvent) {
  if (event.button === 3 || event.button === 4) event.preventDefault();
}
onMounted(() => {
  for (const eventName of sideButtonEvents) window.addEventListener(eventName, preventSideButtonNavigation, true);
});
onScopeDispose(() => {
  for (const eventName of sideButtonEvents) window.removeEventListener(eventName, preventSideButtonNavigation, true);
});
const workspaceStore = useWorkspaceStore();
useProviderBalances();
const panelOptions = [
  { label: "画布", value: "canvas", icon: IconVector },
  { label: "文档", value: "document", icon: IconFileText },
];
const agentVisible = ref(!!workspaceStore.pendingAgentMessage && workspaceStore.pendingAgentMessage.directory === workspaceStore.project?.directory);
watch(() => workspaceStore.pendingAgentMessage, message => {
  if (message?.directory && message.directory === workspaceStore.project?.directory) agentVisible.value = true;
});
const floatingAgentRef = ref<InstanceType<typeof floatingAgent>>();
const agentWidth = ref(0);
const settingsVisible = ref(false);
const settingsDialog = ref<InstanceType<typeof settings>>();
function openSettingsPanel(id: string) { return settingsDialog.value?.openPanel(id); }
provide("openSettingsPanel", openSettingsPanel);
defineExpose({ openSettingsPanel });
const canvasPanelRef = ref<InstanceType<typeof canvasPanel>>();
const currentCanvasName = computed(() => canvasPanelRef.value?.canvasId?.split("/").at(-1)?.replace(/\.json$/i, "") || translate("选择画布"));
async function openCanvasPicker() {
  if (await switchPanel("canvas")) canvasPanelRef.value?.openCanvasPicker();
}
watch(() => canvasPanelRef.value?.canvasListReady, ready => {
  workspaceStore.projectLoading = !ready;
}, { immediate: true });
onScopeDispose(() => { workspaceStore.projectLoading = false; });
const documentPanelCache = shallowRef<{ directory: string; instance: InstanceType<typeof documentPanel> }>();
const documentPanelRef = computed(() => documentPanelCache.value?.directory === workspaceStore.project?.directory ? documentPanelCache.value?.instance : undefined);
watch(() => workspaceStore.project?.directory, () => {
  documentPanelCache.value?.instance.cancelSave();
  documentPanelCache.value = undefined;
}, { flush: "sync" });
function setDocumentPanel(value: Element | ComponentPublicInstance | null) {
  const directory = workspaceStore.project?.directory;
  // KeepAlive 失活会清空模板 ref，保留同一工作区实例以协调后台文档保存和文件操作。
  if (value && directory) documentPanelCache.value = { directory, instance: value as InstanceType<typeof documentPanel> };
}
provide("canvas", () => canvasPanelRef.value?.getCanvasContext());
provide("mentionCanvas", () => canvasPanelRef.value?.mentionSource);
provide("captureNodeReference", (nodeId: string) => {
  const source = canvasPanelRef.value?.mentionSource;
  const canvasId = source?.currentCanvasId();
  const directory = workspaceStore.project?.directory;
  const insert = floatingAgentRef.value?.captureMentionInsertion();
  if (!source || !canvasId || !directory || !insert) return;
  const current = () => directory === workspaceStore.project?.directory && activePanel.value === "canvas" && canvasId === source.currentCanvasId();
  return async () => {
    if (!current()) throw new Error(translate("画布已切换，请重新打开节点"));
    const output = source.outputs(canvasId, nodeId)?.find(item => item.available);
    if (!output) throw new Error(translate("这个输出暂无内容，请重新选择"));
    const mention = await source.selectCanvas(canvasId, nodeId, output.id);
    if (!mention || !current()) throw new Error(translate("画布已切换，请重新打开节点"));
    await insert(mention);
  };
});
provide("activateCanvasPanel", () => switchPanel("canvas"));
provide("openWorkspaceCanvas", openWorkspaceCanvas);
provide("openWorkspaceFile", openWorkspaceFile);
provide("performWorkspaceFileAction", (directory: string, action: "copy" | "rename" | "move" | "delete", path: string, target?: string, entryType: "canvas" | "directory" = "canvas") =>
  documentPanelRef.value ? documentPanelRef.value.performFileAction(directory, action, path, target, entryType) : performFileAction(directory, action, path, target));

const controlLifetime = new AbortController();
let fileNavigation: AbortController | undefined;
watch([() => workspaceStore.project?.directory, activePanel], ([directory, panel], [previousDirectory]) => {
  if (directory !== previousDirectory || panel !== "document") fileNavigation?.abort();
}, { flush: "sync" });
const canvasReadNames = new Set(["getCanvas", "findCanvasNodes", "getCanvasNodes", "getCanvasEdges", "getNodeTools"]);
onScopeDispose(() => {
  controlLifetime.abort(new Error("工作区已关闭"));
  // 离开守卫已完成保存，先释放文档观察者，避免画布卸载被当成节点删除。
  documentPanelRef.value?.cancelSave();
});
registerWorkspaceControl({
  getState: () => ({
    directory: workspaceStore.project?.directory ?? null,
    canvasId: canvasPanelRef.value?.canvasId || null,
    panel: activePanel.value,
    tools: canvasPanelRef.value?.canvasReady ? canvasPanelRef.value.getCanvasContext()?.tools ?? [] : [],
    document: documentPanelRef.value?.getDocument(false),
  }),
  flushSave,
  async call(request, signal) {
    const directory = workspaceStore.project?.directory;
    if (!directory) throw new Error("请先打开工作区");
    const callSignal = AbortSignal.any([signal, controlLifetime.signal]);
    const checkDirectory = () => {
      callSignal.throwIfAborted();
      if (directory !== workspaceStore.project?.directory) throw new Error("工作区已切换，本次调用已停止");
    };
    checkDirectory();
    // ACT: 画布面板始终挂载；只读工具直接读当前画布，不切换面板、不等待文档保存。
    if (canvasReadNames.has(request.name)) {
      const panel = canvasPanelRef.value;
      const context = panel?.canvasReady || (!panel?.canvasId && panel?.canvasListReady) ? panel?.getCanvasContext(true) : undefined;
      if (context) return context.call({ name: request.name, args: request.args }, callSignal);
    }
    if (request.name === "switchPanel") {
      if (request.args.panel !== "canvas" && request.args.panel !== "document") throw new Error("未知面板");
      if (!(await switchPanel(request.args.panel))) throw new Error("面板切换失败，请检查文档是否保存成功");
      if (request.args.panel === "document") await waitForControlValue(() => documentPanelRef.value?.ready ? documentPanelRef.value : undefined, callSignal);
      checkDirectory();
      return { panel: activePanel.value };
    }
    if (["getDocument", "openDocument", "writeDocument"].includes(request.name)) {
      if (!(await switchPanel("document"))) throw new Error("文档面板无法打开");
      const panel = await waitForControlValue(() => documentPanelRef.value?.ready ? documentPanelRef.value : undefined, callSignal);
      checkDirectory();
      if (request.name === "openDocument") await panel.openDocument(request.args, callSignal);
      if (request.name === "writeDocument") await panel.writeDocument(request.args, callSignal);
      checkDirectory();
      return panel.getDocument();
    }
    if (!(await switchPanel("canvas"))) throw new Error("画布面板无法打开");
    const context = await waitForControlValue(
      () => (canvasPanelRef.value?.canvasReady || (!canvasPanelRef.value?.canvasId && canvasPanelRef.value?.canvasListReady) ? canvasPanelRef.value.getCanvasContext() : undefined),
      callSignal
    );
    checkDirectory();
    return context.call({ name: request.name, args: request.args }, callSignal);
  },
});

async function flushSave() {
  await documentPanelRef.value?.flushSave();
  await canvasPanelRef.value?.flushSave();
}

onBeforeRouteLeave(async () => {
  if (canvasPanelRef.value?.saveBusy) {
    ElMessage.warning("画布操作尚未完成，请稍后退出");
    return false;
  }
  try {
    await flushSave();
    return true;
  } catch (error) {
    const message = axios.isAxiosError<{ message?: string }>(error)
      ? error.response?.data?.message || error.message
      : error instanceof Error
      ? error.message
      : translate("项目保存失败");
    const leave = await ElMessageBox.confirm(`无法保存项目：${message}。文件或目录可能已被移动或删除。仍然退出将丢弃尚未保存的修改。`, "项目未保存", {
      type: "warning",
      confirmButtonText: "仍然退出",
      confirmButtonType: "danger",
      cancelButtonText: "留在项目",
      closeOnClickModal: false,
    }).then(
      () => true,
      () => false
    );
    if (leave) {
      documentPanelRef.value?.cancelSave();
      canvasPanelRef.value?.cancelSave();
    }
    return leave;
  }
});

async function switchPanel(value: string | number | boolean) {
  if (value !== "canvas" && value !== "document") return false;
  try {
    if (activePanel.value === "document") await documentPanelRef.value?.flushSave();
    activePanel.value = value;
    await nextTick();
    return true;
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : "文本保存失败");
    return false;
  }
}

async function openWorkspaceFile(directory: string, href: string) {
  if (directory !== workspaceStore.project?.directory) {
    ElMessage.warning(translate("工作目录已切换，请重新打开文件"));
    return;
  }
  fileNavigation?.abort();
  const navigation = fileNavigation = new AbortController();
  const signal = AbortSignal.any([navigation.signal, controlLifetime.signal]);
  try {
    if (activePanel.value !== "document" && !(await switchPanel("document"))) return;
    const panel = await waitForControlValue(() => documentPanelRef.value?.ready ? documentPanelRef.value : undefined,
      AbortSignal.any([signal, AbortSignal.timeout(15_000)]));
    signal.throwIfAborted();
    await panel.locateWorkspaceFile(href, signal);
  } catch (error) {
    if (!signal.aborted) ElMessage.error(axios.isAxiosError(error) ? error.response?.data?.message || error.message
      : error instanceof Error ? error.message : translate("无法定位工作区文件"));
  } finally {
    if (fileNavigation === navigation) fileNavigation = undefined;
  }
}

async function openWorkspaceCanvas(directory: string, canvasPath: string) {
  if (directory !== workspaceStore.project?.directory) throw new Error(translate("工作目录已切换，请重新打开文件"));
  if (activePanel.value !== "canvas" && !await switchPanel("canvas")) return;
  if (directory !== workspaceStore.project?.directory) throw new Error(translate("工作目录已切换，请重新打开文件"));
  if (!canvasPanelRef.value) throw new Error(translate("画布尚未就绪"));
  await canvasPanelRef.value.activateCanvas(canvasPath, controlLifetime.signal);
}

function readDocumentNode(directory: string, canvasPath: string, nodeId: string) {
  if (!canvasPanelRef.value) throw new Error("画布尚未就绪");
  return canvasPanelRef.value.readDocumentNode(directory, canvasPath, nodeId);
}

function readDocumentNodes(directory: string, options?: DocumentNodeOptions) {
  if (!canvasPanelRef.value) throw new Error("画布尚未就绪");
  return canvasPanelRef.value.readDocumentNodes(directory, options);
}

async function focusDocumentNode(directory: string, canvasPath: string, nodeId: string) {
  if (!directory || workspaceStore.project?.directory !== directory) throw new Error("工作目录已切换，请重新选择节点");
  if (!await switchPanel("canvas")) throw new Error("画布面板无法打开");
  if (!canvasPanelRef.value) throw new Error("画布尚未就绪");
  await canvasPanelRef.value.focusDocumentNode(directory, canvasPath, nodeId);
}

function mountDocumentNode(directory: string, canvasPath: string, nodeId: string, target: HTMLElement) {
  if (!canvasPanelRef.value) throw new Error("画布尚未就绪");
  return canvasPanelRef.value.mountDocumentNode(directory, canvasPath, nodeId, target);
}

function resolveDocumentNodeFile(directory: string, path: string) {
  if (!canvasPanelRef.value) throw new Error("画布尚未就绪");
  return canvasPanelRef.value.resolveDocumentNodeFile(directory, path);
}

function observeDocumentNode(directory: string, canvasPath: string, nodeId: string, onState: (state: { dirty: boolean; error: string; deleted: boolean }) => void) {
  if (!canvasPanelRef.value) throw new Error("画布尚未就绪");
  return canvasPanelRef.value.observeDocumentNode(directory, canvasPath, nodeId, onState);
}

async function flushDocumentNodes() {
  if (!canvasPanelRef.value) throw new Error("画布尚未就绪");
  await canvasPanelRef.value.flushSave();
}

function performFileAction(directory: string, action: "copy" | "rename" | "move" | "delete", path: string, target?: string, nodeId?: string) {
  if (!canvasPanelRef.value) throw new Error("画布尚未就绪");
  return canvasPanelRef.value.performFileAction(directory, action, path, target, nodeId);
}

function saveDocumentNode(directory: string, canvasPath: string, nodeId: string, handleId: string, text: string, expectedText?: string) {
  if (!canvasPanelRef.value) throw new Error("画布尚未就绪");
  return canvasPanelRef.value.saveDocumentNode(directory, canvasPath, nodeId, handleId, text, expectedText);
}
</script>

<style scoped lang="scss">
.workspacePage {
  position: relative;
  width: 100%;
  height: calc(100dvh - var(--desktop-titlebar-height));
  background-color: var(--el-bg-color);

  :deep(.workspaceMenu > .el-card),
  :deep(.canvasMenu),
  :deep(.balanceCard),
  :deep(.canvasControlsCard),
  .panelSwitcher,
  .documentProject,
  .toolMenu {
    border-radius: var(--ui-radius);
    background: color-mix(in srgb, var(--el-bg-color-overlay) 76%, transparent);
    backdrop-filter: blur(12px);
    border-color: var(--el-border-color-light);
    box-shadow: none;
  }

  .canvasPanel {
    position: absolute;
    inset: 0;
    width: calc(100% - var(--agentWidth, 0px));
    container: canvasWorkspace / inline-size;

    &.backgroundPanel {
      opacity: 0;
      visibility: hidden;
      pointer-events: none;
    }
  }

  .workspaceMenu {
    position: absolute;
    top: 15px;
    right: calc(15px + var(--agentWidth, 0px));
    z-index: 5;
  }

  .workspaceTools {
    position: absolute;
    inset: 0;
    width: calc(100% - var(--agentWidth, 0px));
    container: workspaceTools / inline-size;
    pointer-events: none;

    .documentProject {
      position: absolute;
      top: 15px;
      left: 15px;
      z-index: 5;
      display: flex;
      align-items: center;
      gap: 6px;
      max-width: calc(50% - 90px);
      height: 34px;
      padding: 0 6px 0 8px;
      border: 1px solid var(--el-border-color-light);
      color: var(--el-text-color-primary);
      font-size: 13px;
      font-weight: 550;
      pointer-events: auto;

      > svg { flex-shrink: 0; color: var(--el-text-color-secondary); }
      .projectName { min-width: 0; max-width: 120px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .el-divider { margin: 0; flex: none; }
      .documentCanvasButton {
        min-width: 0;
        margin: 0;
        height: 28px;
        padding: 0 4px;
        font-size: 12px;
        :deep(> span) { display: flex; align-items: center; gap: 3px; min-width: 0; }
        span { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        svg { flex-shrink: 0; }
      }
    }

    .panelSwitcher {
      --el-border-radius-base: var(--ui-radius);
      --el-segmented-color: var(--el-text-color-secondary);
      --el-segmented-item-selected-color: var(--el-color-primary);
      --el-segmented-item-selected-bg-color: var(--el-color-primary-light-9);
      --el-segmented-item-hover-bg-color: var(--el-fill-color-light);
      position: absolute;
      top: 15px;
      left: 50%;
      z-index: 5;
      min-height: 34px;
      padding: 3px;
      border: 1px solid var(--el-border-color-light);
      font-size: 12px;
      transform: translateX(-50%);
      pointer-events: auto;

      .panelOption {
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 4px;
        padding: 0 6px;
        line-height: 24px;
        font-weight: 550;
      }
    }

    .bottomTools {
      position: absolute;
      bottom: 15px;
      left: 50%;
      z-index: 5;
      display: flex;
      align-items: center;
      transform: translateX(-50%);
      pointer-events: auto;

      .toolMenu {
        flex-shrink: 0;
        transition: none;

        .toolMenuContent {
          display: flex;
          align-items: center;
          gap: 2px;

          .toolButton {
            width: 28px;
            height: 28px;
            margin: 0;
            padding: 0;

            &.addNodeButton {
              width: auto;
              min-width: 28px;
              padding: 0 8px;
              margin-right: 3px;
              font-size: 12px;
              font-weight: 550;
              color: var(--vidora-primary-ink, var(--el-color-white));

              :deep(> span) { display: inline-flex; align-items: center; gap: 4px; }
            }
          }
        }
      }
    }

    @container workspaceTools (max-width: 760px) {
      .panelSwitcher { top: 55px; }
      .documentProject { max-width: calc(100% - 154px); }
    }

    @container workspaceTools (max-width: 460px) {
      .documentProject > svg { display: none; }
      .documentProject .projectName { max-width: 68px; }
      .bottomTools .toolMenu .toolMenuContent .addNodeLabel { display: none; }
    }
  }
}
</style>

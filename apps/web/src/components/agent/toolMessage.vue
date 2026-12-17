<template>
  <component v-if="renderer && (!activityRow || hideDetails)" :is="renderer" :tool="tool" :directory="directory" :toolSessionId="toolSessionId" @copy="copyToolContent" />
  <el-text v-if="rendererError" type="danger">工具界面加载失败，请停止后重试：{{ rendererError }}</el-text>
  <chatReasoning v-if="!hideDetails" v-model:collapsed="collapsed" class="messageReasoning toolCall" expandIconPlacement="left" :activityRow="activityRow">
    <template #expandIcon><component :is="collapsed ? IconChevronRight : IconChevronDown" :size="14" aria-hidden="true" /></template>
    <template #header>
      <span class="toolHeader" :class="{ activityToolHeader: activityRow }" :data-status="tool.status">
        <icon-tool :size="14" />
        <span class="toolName">{{ tool.name === "installMarketPlugin" ? "安装插件" : renderer ? "操作工具" : tool.name || "工具调用" }}</span>
        <span class="toolState">{{ tool.name === 'subAgent' && tool.status === 'success' ? '调用已返回' : toolStatusLabels[tool.status] }}</span>
      </span>
    </template>
    <template v-if="activityRow && renderer" #afterToggle>
      <div class="activityRenderer">
        <component :is="renderer" :tool="tool" :directory="directory" :toolSessionId="toolSessionId" @copy="copyToolContent" />
      </div>
    </template>
    <div v-if="!collapsed" class="toolDetails">
      <template v-for="(data, index) in [args, result]" :key="index">
        <template v-if="data">
          <span class="toolLabel">
            {{ index === 0 ? "参数" : "结果" }}
            <el-button v-if="!data.markdown" text size="small" :icon="IconCopy" :aria-label="index === 0 ? '复制工具参数' : '复制工具结果'" @click="emit('copy', data.content)" />
          </span>
          <messageMarkdown v-if="data.markdown" class="toolData" :class="{ toolError: index === 1 && tool.status === 'error' }" :content="data.markdown" :directory="directory" :codeOptions="toolCodeOptions" />
          <pre v-else class="toolData toolPlain" :class="{ toolError: index === 1 && tool.status === 'error' }" tabindex="0" :aria-label="index === 0 ? '工具参数' : '工具结果'">{{ data.content }}</pre>
        </template>
      </template>
    </div>
  </chatReasoning>
</template>

<script setup lang="ts">
import { computed, onErrorCaptured, ref, shallowRef, watch, type Component } from "vue";
import { getCachedToolComponent, loadToolComponent } from "@vidora/tools-scaffold/client";
import { IconChevronDown, IconChevronRight, IconCopy, IconTool } from "@tabler/icons-vue";
import chatReasoning from "./conversation/chatReasoning.vue";
import type { AgentToolCall } from "@vidora/server/agent/types";
import messageMarkdown from "@/components/messageMarkdown.vue";
import marketInstallApproval from "./marketInstallApproval.vue";

const { tool, directory, toolSessionId, hideDetails, activityRow } = defineProps<{ tool: AgentToolCall; directory?: string; toolSessionId?: string; hideDetails?: boolean; activityRow?: boolean }>();
const emit = defineEmits<{ copy: [content: string] }>();
const renderer = shallowRef<Component>();
const rendererError = ref("");
watch(() => [tool.name, tool.question?.callId] as const, async ([name], previous, onCleanup) => {
  let active = true;
  onCleanup(() => { active = false; });
  rendererError.value = "";
  if (name === "installMarketPlugin" && !toolSessionId) {
    renderer.value = marketInstallApproval;
    return;
  }
  if (name !== previous?.[0]) renderer.value = name === "subAgent" ? undefined : getCachedToolComponent(name);
  if (name === "subAgent") return;
  const initialRenderer = renderer.value;
  try {
    const component = await loadToolComponent(name);
    if (active && (!rendererError.value || component !== initialRenderer)) {
      renderer.value = component;
      rendererError.value = "";
      if (!component && tool.status === "running" && tool.question?.callId) rendererError.value = "该工具未提供可用的交互组件";
    }
  } catch (error) {
    if (active) {
      renderer.value = undefined;
      rendererError.value = error instanceof Error ? error.message : String(error);
    }
  }
}, { immediate: true });
onErrorCaptured(error => {
  if (!renderer.value) return;
  renderer.value = undefined;
  rendererError.value = error.message;
  return false;
});
const collapsed = defineModel<boolean>("collapsed", { default: true });
const toolStatusLabels = { running: "调用中…", success: "已完成", error: "调用失败", interrupted: "已中断" };
const toolCodeOptions = { maxHeight: "var(--agentLogDetailMaxHeight, 240px)", lineNumbers: false };
const args = computed(() => formatToolData(tool.args));
const result = computed(() => formatToolData(tool.result));

// ACT: renderer 未声明 copy 事件时，Vue 会把监听器透传成根元素的原生 copy 事件；忽略非文本事件，避免把 ClipboardEvent 当内容写入剪贴板。
function copyToolContent(content: unknown) {
  if (typeof content === "string") emit("copy", content);
}

function formatToolData(value: unknown) {
  if (value === undefined) return;
  try {
    const content = JSON.stringify(typeof value === "string" ? JSON.parse(value) : value, null, 2) ?? "";
    // ACT: 超过 16K 字符只渲染完整文本，限制高亮与 token DOM 开销；更大数据量可改为虚拟行。
    return { content, markdown: content.length <= 16_384 ? `~~~json\n${content}\n~~~` : undefined };
  } catch {
    return { content: String(value), markdown: undefined };
  }
}
</script>

<style scoped lang="scss">
.toolCall {
  min-width: 0;

  .toolHeader {
    display: flex;
    align-items: center;
    gap: 6px;
    min-width: 0;
    color: var(--el-text-color-secondary);

    .toolName {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .toolState {
      flex-shrink: 0;
      font-size: 12px;
    }

    &.activityToolHeader {
      .toolName { color: var(--el-text-color-regular); }
      .toolState { margin-inline-start: auto; }
    }
    &[data-status="error"] .toolState { color: var(--el-color-danger); }
  }

  .activityRenderer {
    min-width: 0;
    padding-inline-start: 36px;
  }

  .toolDetails {
    display: flex;
    flex-direction: column;
    gap: 4px;
    min-width: 0;
    font-size: 12px;

    .toolLabel {
      display: flex;
      align-items: center;
      justify-content: space-between;
      color: var(--el-text-color-secondary);
    }

    .toolData {
      margin: 0 0 6px;
      font-size: 12px;
      line-height: 1.5;

      :deep([data-stream-markdown="code-block"]) {
        margin: 0;
        border-radius: var(--ui-radius);
      }

      :deep([data-stream-markdown="code-block-content"]) {
        overscroll-behavior-x: contain;
        overscroll-behavior-y: var(--agentLogDetailOverscrollY, contain);
        pre {
          white-space: pre;
          overflow-wrap: normal;
        }
      }

      &.toolError :deep([data-stream-markdown="code-block"]) { border-color: var(--el-color-danger-light-5); }

      &.toolPlain {
        min-width: 0;
        max-width: 100%;
        max-height: var(--agentLogDetailMaxHeight, 240px);
        padding: 12px;
        overflow: auto;
        overscroll-behavior-x: contain;
        overscroll-behavior-y: var(--agentLogDetailOverscrollY, contain);
        white-space: pre;
        overflow-wrap: normal;
        font-family: ui-monospace, SFMono-Regular, Consolas, monospace;
        color: var(--el-text-color-primary);
        background: var(--el-fill-color-light);
        border: 1px solid var(--el-border-color-lighter);
        border-radius: var(--ui-radius);

        &.toolError { border-color: var(--el-color-danger-light-5); }
      }
    }
  }
}
</style>

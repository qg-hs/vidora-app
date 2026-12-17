<template>
  <chatReasoning v-if="part.content || part.streaming" :activityRow="activityRow" :collapsed="collapsed" @update:collapsed="emit('update:collapsed', $event)">
    <template #expandIcon><component :is="collapsed ? IconChevronRight : IconChevronDown" :size="14" aria-hidden="true" /></template>
    <template #header>
      <span class="thinkingHeader" :class="{ activityThinking: activityRow }">
        <icon-atom :size="14" aria-hidden="true" />
        <span>{{ part.streaming ? translate('思考中…') : translate('已思考') }}</span>
        <span v-if="part.duration !== undefined" class="thinkingDuration">{{ translate(' · {0} 秒', { 0: part.duration.toFixed(1) }) }}</span>
      </span>
    </template>
    <div v-if="part.content" class="thinkingContent" tabindex="0">
      <messageMarkdown :content="part.content" :streaming="!!part.streaming" :directory="directory" />
    </div>
  </chatReasoning>
</template>

<script setup lang="ts">
import { translate } from "@vidora/i18n/vue";
import { IconChevronDown, IconChevronRight } from "@tabler/icons-vue";
import messageMarkdown from "@/components/messageMarkdown.vue";
import chatReasoning from "./chatReasoning.vue";
import type { AgentMessagePart } from "../types";

defineProps<{ part: Extract<AgentMessagePart, { type: "thinking" }>; collapsed: boolean; directory?: string; activityRow?: boolean }>();
const emit = defineEmits<{ "update:collapsed": [value: boolean] }>();
</script>

<style scoped lang="scss">
.thinkingHeader {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: var(--el-text-color-secondary);
  font-variant-numeric: tabular-nums;

  &.activityThinking {
    color: var(--el-text-color-regular);

    .thinkingDuration { color: var(--el-text-color-secondary); }
  }
}

.thinkingContent {
  max-height: var(--agentLogDetailMaxHeight, min(280px, 40vh));
  overflow-y: auto;
  overscroll-behavior-y: var(--agentLogDetailOverscrollY, contain);
}
</style>

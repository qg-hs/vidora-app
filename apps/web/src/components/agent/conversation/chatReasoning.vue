<template>
  <div class="chatReasoning" :class="{ compactReasoning: compact, activityReasoning: activityRow }">
    <button :id="compact ? toggleId : undefined" class="reasoningToggle" type="button" :aria-expanded="!collapsed" @click="toggle">
      <span class="reasoningIcon"><slot name="expandIcon" /></span>
      <span class="reasoningTitle"><slot name="header" /></span>
    </button>
    <slot name="afterToggle" />
    <div v-if="!collapsed" class="reasoningBody" :role="compact ? 'region' : undefined" :aria-labelledby="compact ? toggleId : undefined"><slot /></div>
  </div>
</template>

<script setup lang="ts">
import { useId } from "vue";

const collapsed = defineModel<boolean>("collapsed", { default: true });
defineProps<{ expandIconPlacement?: "left" | "right"; compact?: boolean; activityRow?: boolean }>();
const toggleId = useId();

function toggle(event: MouseEvent) {
  const button = event.currentTarget as HTMLButtonElement;
  collapsed.value = !collapsed.value;
  if (collapsed.value) return;
  // 实时回复的虚拟列表会随内容扩展滚到底部；展开后保留能再次收起的按钮。
  requestAnimationFrame(() => {
    if (button.isConnected && !collapsed.value) button.scrollIntoView({ block: "nearest", inline: "nearest" });
  });
}
</script>

<style scoped lang="scss">
.chatReasoning {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.reasoningToggle {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  padding: 2px 0;
  border: 0;
  background: transparent;
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;
}

.reasoningIcon {
  display: inline-flex;
  flex-shrink: 0;
  align-items: center;
  color: var(--el-text-color-secondary);
}

.reasoningTitle {
  min-width: 0;
}

.reasoningBody {
  padding: 4px 0 4px 22px;
  color: var(--el-text-color-secondary);
}

.activityReasoning > .reasoningToggle {
  min-height: 28px;
  padding: 3px 4px;
  border-radius: var(--ui-radius);

  > .reasoningTitle { flex: 1; }
  &:hover { background: var(--el-fill-color); }
  &:focus-visible { outline: 2px solid var(--el-color-primary); outline-offset: -1px; }
}

.compactReasoning {
  > .reasoningToggle {
    align-self: flex-start;
    max-width: 100%;
    min-height: 30px;
    padding: 4px 9px;
    border: 1px solid var(--el-border-color);
    border-radius: var(--ui-radius-large);
    background: var(--el-fill-color-blank);
    color: var(--el-text-color-regular);
    font-size: 12px;

    &:hover { background: var(--el-fill-color-light); }
    &:focus-visible { outline: 2px solid var(--el-color-primary); outline-offset: 2px; }
  }

  > .reasoningBody {
    margin-top: 8px;
    padding: 8px 12px;
    border-radius: var(--ui-radius-large);
    background: var(--el-fill-color-light);
  }
}
</style>

<template>
  <div class="canvasEmpty">
    <div class="emptyHint">
      <icon-click :size="20" aria-hidden="true" />
      <span>双击画布 自由生成节点</span>
    </div>
    <div class="emptyActions">
      <button
        v-for="item in actions"
        :key="item.type"
        class="emptyAction"
        type="button"
        :disabled="!availableNodes.some(node => node.type === item.type)"
        @pointerdown.stop
        @dblclick.stop
        @click.stop="emit('create', item.type)">
        <span class="actionIcon"><component :is="getNodeIcon(item.type) ?? IconBox" :size="16" aria-hidden="true" /></span>
        <span>{{ item.label }}</span>
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { IconBox, IconClick } from "@tabler/icons-vue";
import { getNodeIcon } from "../loadNodeComponent";

defineProps<{ availableNodes: { type: string }[] }>();
const emit = defineEmits<{ create: [type: string] }>();
const actions = [
  { type: "remote-imageGenerationNode", label: "图片生成" },
  { type: "remote-videoGenerationNode", label: "视频生成" },
  { type: "remote-audioGenerationNode", label: "音频生成" },
];
</script>

<style scoped lang="scss">
.canvasEmpty {
  position: absolute;
  inset: 0;
  z-index: 4;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 16px;
  padding: 24px;
  pointer-events: none;
  user-select: none;

  .emptyHint {
    display: flex;
    align-items: center;
    gap: 8px;
    color: var(--el-text-color-secondary);
    font-size: 13px;
    font-weight: 500;
  }

  .emptyActions {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 7px;
    max-width: 100%;

    .emptyAction {
      display: flex;
      align-items: center;
      gap: 8px;
      min-height: 38px;
      padding: 6px 10px;
      border: 1px solid var(--el-border-color-light);
      border-radius: var(--ui-radius);
      background: var(--el-bg-color-overlay);
      color: var(--el-text-color-primary);
      font: inherit;
      font-size: 13px;
      font-weight: 550;
      text-align: left;
      cursor: pointer;
      pointer-events: auto;
      transition: background-color 0.15s, border-color 0.15s;

      &:hover:not(:disabled) {
        background: var(--el-color-primary-light-9);
        color: var(--vidora-accent-text, var(--el-color-primary));
        border-color: var(--el-color-primary-light-5);
      }

      &:focus-visible {
        outline: 2px solid var(--el-color-primary);
        outline-offset: 3px;
      }

      &:disabled {
        opacity: 0.45;
        cursor: not-allowed;
      }

      .actionIcon {
        display: flex;
        align-items: center;
        justify-content: center;
        flex: 0 0 24px;
        height: 24px;
        border-radius: var(--ui-radius-small);
        background: var(--el-color-primary-light-9);
        color: var(--vidora-accent-text, var(--el-color-primary));
      }
    }
  }
}
</style>

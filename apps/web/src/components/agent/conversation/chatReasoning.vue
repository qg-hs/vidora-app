<template>
  <div class="chatReasoning">
    <button class="reasoningToggle" type="button" :aria-expanded="!collapsed" @click="collapsed = !collapsed">
      <span class="reasoningIcon"><slot name="expandIcon" /></span>
      <span class="reasoningTitle"><slot name="header" /></span>
    </button>
    <div v-if="!collapsed" class="reasoningBody"><slot /></div>
  </div>
</template>

<script setup lang="ts">
const collapsed = defineModel<boolean>("collapsed", { default: true });
defineProps<{ expandIconPlacement?: "left" | "right" }>();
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
</style>

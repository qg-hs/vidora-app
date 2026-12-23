<template>
  <el-select ref="select" v-bind="$attrs">
    <template v-for="(_, slotName) in $slots" #[slotName]="slotProps">
      <slot :name="slotName" v-bind="slotProps ?? {}" />
    </template>
    <template v-if="empty && settingsPanel && openSettingsPanel && !$attrs.loading && !$slots.empty" #empty>
      <div class="emptyModels">
        <span>暂无可用模型</span>
        <el-button link type="primary" @click="configureModels">配置模型</el-button>
      </div>
    </template>
  </el-select>
</template>

<script setup lang="ts">
import { inject, ref } from "vue";
import { ElButton, ElSelect } from "element-plus";

defineOptions({ inheritAttrs: false });
const props = defineProps<{ empty: boolean; settingsPanel?: "mediaModel" | "languageModel" }>();
defineSlots<InstanceType<typeof ElSelect>["$slots"]>();
const select = ref<InstanceType<typeof ElSelect>>();
const openSettingsPanel = inject<(id: string) => void>("openSettingsPanel");
function configureModels() {
  if (!props.settingsPanel) return;
  select.value?.blur();
  openSettingsPanel?.(props.settingsPanel);
}
</script>

<style scoped>
.emptyModels {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  padding: 16px 12px;
  color: var(--el-text-color-secondary);
  font-size: 12px;
}
</style>

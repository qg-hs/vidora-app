<template>
  <div class="pluginConfig">
    <h4>配置</h4>
    <form-create v-model="formValues" v-model:api="formApi" :rule="formRules" :option="formOptions" />
    <el-alert v-if="configError" :title="configError" type="error" :closable="false" showIcon />
    <draftFooter :dirty="dirty" :saving="saving" :confirming="leavePending" :canSave="canManage && !!formApi" @save="saveConfig" @discard="discardChanges" @continue="finishLeave(false)" />
  </div>
</template>

<script setup lang="ts">
import axios from "axios";
import { computed, nextTick, ref, shallowRef, toRaw, watch } from "vue";
import formCreate, { type Api, type Options } from "@vidora/provider-web/formCreate";
import { ElMessage } from "element-plus";
import type { Plugin } from "./types";
import { extensionConfig, saveExtensionConfig } from "@/pages/workspace/panels/document/extensions";
import draftFooter from "../../draftFooter.vue";
import useSettingsDraft from "../../useSettingsDraft";

const { plugin, canManage } = defineProps<{ plugin: Plugin; canManage: boolean }>();
const formApi = shallowRef<Api>();
const formRules = shallowRef<ReturnType<typeof formCreate.copyRules>>([]);
const formValues = ref<Record<string, unknown>>({});
const saving = ref(false);
const configError = ref("");
const baseline = ref("");
const snapshot = () => JSON.stringify(formValues.value);
const dirty = computed(() => snapshot() !== baseline.value);
const { leavePending, requestLeave, finishLeave } = useSettingsDraft(dirty, saving);
const formOptions = computed<Options>(() => ({ form: { labelPosition: "top", size: "small", disabled: saving.value || !canManage }, submitBtn: false, resetBtn: false }));

function resetForm() {
  formRules.value = formCreate.copyRules(plugin.configRules ?? []);
  formValues.value = structuredClone(toRaw(plugin.config ?? {}));
  configError.value = "";
  baseline.value = snapshot();
}

resetForm();
watch(formApi, async api => {
  if (!api) return;
  await nextTick();
  baseline.value = snapshot();
}, { once: true });

watch(() => plugin, () => resetForm());

async function discardChanges() {
  resetForm();
  await nextTick();
  baseline.value = snapshot();
  finishLeave(true);
}

async function saveConfig() {
  if (!canManage || saving.value || !formApi.value) return;
  saving.value = true;
  configError.value = "";
  try {
    if (!(await formApi.value.validate().catch(() => false))) return;
    const path = plugin.type === "ext" ? "ext" : plugin.type === "node" ? "nodes" : "tools";
    if (plugin.type === "ext") {
      await saveExtensionConfig(plugin.name, formApi.value.formData());
      plugin.config = extensionConfig(plugin.name);
    } else {
      const { data } = await axios.put(`/api/${path}/save`, { name: plugin.name, config: formApi.value.formData() }, { headers: { "x-vidora-workspace": "1" } });
      if (data.code !== 200) throw new Error(data.message || "保存插件配置失败");
      plugin.config = data.data;
    }
    if (plugin.type === "node") window.dispatchEvent(new Event("vidora:node-config-updated"));
    formValues.value = structuredClone(toRaw(plugin.config ?? {}));
    baseline.value = snapshot();
    finishLeave(true);
    ElMessage.success("插件配置已保存");
  } catch (error) {
    configError.value = axios.isAxiosError(error)
      ? error.response?.data?.message || "保存失败，请重试；当前填写的内容已保留"
      : error instanceof Error ? error.message : "保存失败，请重试";
  } finally { saving.value = false; }
}
defineExpose({ requestLeave, dirty, saving });
</script>

<style lang="scss" scoped>
.pluginConfig {
  margin-top: 18px;
  border-top: 1px solid var(--el-border-color-lighter);
  padding-top: 14px;
  h4 { margin: 0 0 12px; font-size: 14px; }
  :deep(.draftFooter) { margin-top: 12px; position: sticky; bottom: 0; z-index: 1; }
}
</style>

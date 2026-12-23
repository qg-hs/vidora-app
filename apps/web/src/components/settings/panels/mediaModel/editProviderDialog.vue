<template>
  <div class="inlineEditor">
    <div class="editorHeading">
      <div class="editorIdentity">
        <div class="editorBreadcrumb">媒体模型 <span>/</span> {{ provider?.label }}<template v-if="modelEditorVisible || testVisible"><span>/</span> {{ testVisible ? '测试' : '模型配置' }}</template></div>
        <h3>{{ testVisible ? '测试媒体模型' : modelEditorVisible ? selectedModel?.label || '添加模型' : provider?.label }}</h3>
        <span class="editorSubtitle">{{ modelEditorVisible || testVisible ? selectedModel?.id : provider?.fileName }}</span>
      </div>
      <div class="editorActions">
        <el-button v-if="testVisible" text size="small" :icon="IconArrowLeft" :disabled="testBusy || saving" @click="editModel(editingModelIndex)">返回模型配置</el-button>
        <template v-else-if="modelEditorVisible">
          <el-button text size="small" :icon="IconArrowLeft" :disabled="saving" @click="selectProvider">返回配置</el-button>
          <el-button v-if="selectedModel && selectedModel.type !== 'text'" type="primary" size="small" :icon="IconPlayerPlay" :loading="loadingTestModel !== undefined" :disabled="saving" @click="testModel(editingModelIndex!)">测试</el-button>
          <el-popconfirm v-if="selectedModel" title="确定删除此模型？" confirmButtonText="删除" cancelButtonText="取消" @confirm="removeModel(editingModelIndex!)">
            <template #reference><el-button text size="small" type="danger" :icon="IconTrash" :disabled="saving">删除</el-button></template>
          </el-popconfirm>
        </template>
        <slot v-else name="actions" />
      </div>
    </div>
    <div class="editorScroll">
      <section v-show="!modelEditorVisible && !testVisible" class="providerForm">
        <messageMarkdown v-if="provider?.readme" class="providerReadme" :content="provider.readme" />
        <h4>连接配置</h4>
        <form-create v-model="formValues" v-model:api="formApi" :rule="formRules" :option="formOptions" />
        <div class="modelHeader">
          <h4>模型配置</h4>
          <el-button :icon="IconPlus" size="small" :disabled="saving" @click="editModel()">手动添加</el-button>
        </div>
        <div class="modelSummary">
          <strong>{{ models.length ? models.length + ' 个模型' : '暂无模型' }}</strong>
          <p>{{ models.length ? '从左侧选择模型，编辑其独立配置。' : '手动添加模型或获取模型列表。' }}</p>
        </div>
      </section>
      <modelEditor v-if="modelEditorVisible" :key="modelEditorKey" ref="modelEditorRef" inline :model="selectedModel" :models="models" @confirmed="confirmModel" />
      <providerTestPanel v-if="testVisible && testProvider" :source="testSource" :provider="testProvider" :config="testConfig" :modelId="testModelId" :models="testProvider.models" compact @busyChange="testBusy = $event" />
      <el-alert v-if="formError" class="formError" :title="formError" type="error" :closable="false" showIcon />
    </div>
    <draftFooter :dirty="dirty" :saving="saving" :confirming="leavePending" :canSave="!!formApi && !testBusy && loadingTestModel === undefined" @save="saveModels" @discard="discardChanges" @continue="finishLeave(false)" />
  </div>
</template>

<script setup lang="ts">
import { translate } from "@vidora/i18n/vue";

import axios from "axios";
import { computed, nextTick, onBeforeUnmount, ref, shallowRef, toRaw, watch } from "vue";
import { IconPlus, IconTrash, IconArrowLeft, IconPlayerPlay } from "@tabler/icons-vue";
import formCreate, { copyProviderRules, type Api, type Options } from "@vidora/provider-web/formCreate";
import messageMarkdown from "@/components/messageMarkdown.vue";
import type { MediaProvider, MediaProviderModel } from "@vidora/provider-web/types";
import { settings, saveSettings } from "@/stores/settings";
import { invalidateNodeModels } from "@vidora/nodes-scaffold/nodeAi";
import providerTestPanel from "./providerTestPanel.vue";
import modelEditor from "@vidora/provider-web/modelEditor";
import draftFooter from "../../draftFooter.vue";
import useSettingsDraft from "../../useSettingsDraft";

const { provider } = defineProps<{ provider?: MediaProvider }>();
const modelEditorRef = ref<InstanceType<typeof modelEditor>>();
const modelEditorKey = ref(0);
const emit = defineEmits<{ saved: [provider: MediaProvider] }>();
const models = ref<MediaProviderModel[]>([]);
const modelEditorVisible = ref(false);
const editingModelIndex = ref<number>();
const saving = ref(false);
const formApi = shallowRef<Api>();
const formRules = shallowRef<ReturnType<typeof formCreate.copyRules>>([]);
const formValues = ref<Record<string, unknown>>({});
const formOptions = computed<Options>(() => ({ form: { labelPosition: "top", disabled: saving.value }, appendValue: false, submitBtn: false, resetBtn: false }));
const revision = ref("");
const formError = ref("");
const testVisible = ref(false);
const testBusy = ref(false);
const baseline = ref("");
const snapshot = () => JSON.stringify({ models: models.value, config: formValues.value });
const dirty = computed(() => snapshot() !== baseline.value || !!modelEditorRef.value?.dirty);
const { leavePending, requestLeave, finishLeave } = useSettingsDraft(dirty, computed(() => saving.value || testBusy.value));
const selectedModel = computed(() => editingModelIndex.value === undefined ? undefined : models.value[editingModelIndex.value]);
const loadingTestModel = ref<number>();
const testModelId = ref("");
const testProvider = shallowRef<MediaProvider>();
const testSource = ref("");
const testConfig = ref<Record<string, unknown>>({});
let testLoading: AbortController | undefined;
let baselineReady = false;
function resetEditor() {
  testLoading?.abort();
  testLoading = undefined;
  loadingTestModel.value = undefined;
  testVisible.value = false;
  testBusy.value = false;
  formError.value = "";
  modelEditorVisible.value = false;
  editingModelIndex.value = undefined;
  const configs = settings.value.mediaProviderConfigs as Record<string, Record<string, unknown>> | undefined;
  formRules.value = copyProviderRules(provider);
  formValues.value = structuredClone(toRaw((provider && configs?.[provider.id]) ?? {}));
  revision.value = provider?.revision ?? "";
  models.value = JSON.parse(JSON.stringify(provider?.models ?? []));
  baseline.value = snapshot();
}

resetEditor();
watch(formApi, async api => {
  if (!api || baselineReady) return;
  await nextTick();
  baselineReady = true;
  baseline.value = snapshot();
});
onBeforeUnmount(() => testLoading?.abort());

async function testModel(index: number) {
  if (!commitModel()) return;
  const model = models.value[index];
  if (saving.value || loadingTestModel.value !== undefined || !provider || !model || model.type === "text") return;
  const controller = new AbortController();
  testLoading = controller;
  loadingTestModel.value = index;
  formError.value = "";
  try {
    const currentProvider = { ...provider, models: JSON.parse(JSON.stringify(models.value)) as MediaProviderModel[] };
    const currentRevision = revision.value;
    const config = structuredClone(toRaw(formApi.value?.formData() ?? formValues.value));
    const modelId = model.id;
    const { data } = await axios.get<{ code: number; data: { source: string; revision: string }; message?: string }>("/api/providers/media/source", {
      params: { fileName: currentProvider.fileName }, headers: { "x-vidora-workspace": "1" }, signal: controller.signal,
    });
    if (controller.signal.aborted) return;
    if (data.code !== 200 || !data.data) throw new Error(data.message || "读取供应商代码失败");
    if (data.data.revision !== currentRevision) throw new Error("供应商代码已更新，请重新打开编辑窗口后测试");
    testSource.value = data.data.source;
    testProvider.value = currentProvider;
    testConfig.value = config;
    testModelId.value = modelId;
    testVisible.value = true;
    modelEditorVisible.value = false;
    editingModelIndex.value = index;
  } catch (error) {
    if (!controller.signal.aborted) formError.value = axios.isAxiosError(error) ? error.response?.data?.message || error.message : error instanceof Error ? error.message : "读取供应商代码失败";
  } finally {
    if (testLoading === controller) { testLoading = undefined; loadingTestModel.value = undefined; }
  }
}

function commitModel() {
  return !modelEditorVisible.value || !modelEditorRef.value?.dirty || modelEditorRef.value.confirmModel();
}

function selectProvider() {
  if (saving.value || testBusy.value || loadingTestModel.value !== undefined || !commitModel()) return;
  testVisible.value = false;
  modelEditorVisible.value = false;
  editingModelIndex.value = undefined;
}

function editModel(index?: number) {
  if (saving.value || testBusy.value || loadingTestModel.value !== undefined || !commitModel()) return;
  testVisible.value = false;
  editingModelIndex.value = index;
  modelEditorKey.value++;
  modelEditorVisible.value = true;
}

function confirmModel(model: MediaProviderModel) {
  const index = editingModelIndex.value;
  if (index === undefined) {
    models.value.push(model);
    editingModelIndex.value = models.value.length - 1;
  } else {
    models.value.splice(index, 1, model);
  }
}

function removeModel(index: number) {
  if (saving.value) return;
  models.value.splice(index, 1);
  modelEditorVisible.value = false;
  editingModelIndex.value = undefined;
}

async function discardChanges() {
  resetEditor();
  await nextTick();
  baseline.value = snapshot();
  finishLeave(true);
}

async function saveModels() {
  if (saving.value || testBusy.value || !provider || !formApi.value || !commitModel()) return;
  const { id: providerId, fileName } = provider;
  formError.value = "";
  let modelsSaved = false;
  let configSaved = false;
  saving.value = true;
  try {
    if (!(await formApi.value.validate().then(() => true, () => false))) {
      testVisible.value = false;
      modelEditorVisible.value = false;
      editingModelIndex.value = undefined;
      return;
    }
    const config = formApi.value.formData();
    if ("apiKey" in config) {
      config.apiKey = typeof config.apiKey === "string" ? config.apiKey.trim() : "";
      if ((config.apiKey as string).length > 8192) throw new Error("API Key 过长");
    }
    const ids = new Set<string>();
    const values = models.value.map((item, index) => {
      const id = item.id.trim();
      const label = item.label.trim();
      if (!id || !label) throw new Error(`请填写第 ${index + 1} 个模型的 ID 和显示名称`);
      if (ids.has(id)) throw new Error(`模型 ID 重复：${id}`);
      ids.add(id);
      return { ...item, id, label };
    });
    const { data } = await axios.put<{ code: number; data: MediaProvider; message?: string }>("/api/providers/media/save", {
      fileName, revision: revision.value, models: values,
    });
    if (data.code !== 200 || !data.data) throw new Error(data.message || "保存模型失败");
    revision.value = data.data.revision;
    modelsSaved = true;
    emit("saved", data.data);
    invalidateNodeModels("media");
    await saveSettings(settings => {
      const configs = settings.mediaProviderConfigs as Record<string, Record<string, unknown>> | undefined;
      if (configs !== undefined && (!configs || typeof configs !== "object" || Array.isArray(configs))) throw new Error("媒体供应商配置格式无效");
      const current = configs?.[providerId];
      if (current !== undefined && (!current || typeof current !== "object" || Array.isArray(current))) throw new Error("当前供应商配置格式无效");
      if (Object.entries(config).every(([field, value]) => JSON.stringify(value) === JSON.stringify(current?.[field]))) return;
      return { mediaProviderConfigs: { ...configs, [providerId]: { ...current, ...config } } };
    });
    configSaved = true;
    const response = await axios.get<{ code: number; data: MediaProvider[]; message?: string }>("/api/providers/media/list");
    if (response.data.code !== 200 || !Array.isArray(response.data.data)) throw new Error(response.data.message || "读取最新模型失败");
    const latest = response.data.data.find(item => item.fileName === fileName);
    if (!latest) throw new Error("供应商已不存在");
    revision.value = latest.revision;
    models.value = JSON.parse(JSON.stringify(latest.models));
    baseline.value = snapshot();
    modelEditorKey.value++;
    finishLeave(true);
    emit("saved", latest);
  } catch (error) {
    const message = axios.isAxiosError(error) ? error.response?.data?.message || error.message : error instanceof Error ? error.message : translate("保存失败，请重试");
    formError.value = configSaved ? `模型与连接配置已保存，读取最新模型失败：${message}。请重新打开编辑。`
      : modelsSaved ? `模型已保存，连接配置未保存：${message}。填写内容已保留，请重试。` : message;
  } finally {
    saving.value = false;
  }
}
defineExpose({ models, selectedModelIndex: editingModelIndex, modelEditorVisible, testVisible, editModel, selectProvider, requestLeave, saving, testBusy });
</script>

<style lang="scss" scoped src="../../providerEditor.scss"></style>
<style lang="scss" scoped>
.providerForm {
  .providerReadme { margin-bottom: 16px; }
  h4 { margin: 0 0 12px; font-size: 14px; font-weight: 600; }
  .modelHeader {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    margin: 16px 0 10px;
    padding-top: 14px;
    border-top: 1px solid var(--el-border-color-lighter);
    h4 { margin: 0; }
  }
  .modelSummary {
    padding: 12px;
    border: 1px solid var(--el-border-color-lighter);
    border-radius: var(--el-border-radius-base);
    strong { font-size: 13px; }
    p { margin: 4px 0 0; color: var(--el-text-color-secondary); font-size: 12px; }
  }
}
</style>

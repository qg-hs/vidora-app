<template>
  <div class="inlineEditor">
    <div class="editorHeading">
      <div class="editorIdentity">
        <div class="editorBreadcrumb">
          文本模型 <span>/</span> {{ form.label || '添加供应商' }}<template v-if="selectedModel"> <span>/</span> 模型配置</template>
        </div>
        <h3>{{ resultsVisible ? '选择要添加的模型' : selectedModel ? selectedModel.label || '添加模型' : form.label || '添加供应商' }}</h3>
        <span v-if="!resultsVisible && (selectedModel?.id || form.id)" class="editorSubtitle">{{ selectedModel?.id || form.id }}</span>
      </div>
      <div class="editorActions">
        <el-button v-if="selectedModel || resultsVisible" text size="small" :icon="IconArrowLeft" @click="selectModel()">返回配置</el-button>
        <el-popconfirm v-if="selectedModel && !resultsVisible" title="确定删除此模型？" confirmButtonText="删除" cancelButtonText="取消" @confirm="removeModel(selectedModel.key)">
          <template #reference><el-button text type="danger" :icon="IconTrash" size="small" :disabled="saving" aria-label="删除模型">删除</el-button></template>
        </el-popconfirm>
        <slot v-if="!selectedModel && !resultsVisible" name="actions" />
      </div>
    </div>
    <div class="editorScroll">
      <el-form ref="providerForm" :model="form" :rules="rules" labelPosition="top" :disabled="saving" class="customProviderForm">
        <section v-show="!selectedModel && !resultsVisible">
          <h4 class="sectionTitle">连接配置</h4>
          <div class="formGrid">
            <el-form-item label="Provider ID" prop="id"><el-input v-model="form.id" placeholder="例如 myProvider" /></el-form-item>
            <el-form-item label="显示名称" prop="label"><el-input v-model="form.label" placeholder="供应商的显示名称" /></el-form-item>
            <el-form-item label="API 地址" prop="apiUrl" required><el-input v-model="form.apiUrl" dir="ltr" placeholder="https://api.example.com/v1" /></el-form-item>
            <el-form-item label="API 协议" prop="protocol" required>
              <el-select v-model="form.protocol" aria-label="API 协议">
                <el-option v-for="protocol in protocols" :key="protocol" :label="protocol" :value="protocol" />
              </el-select>
            </el-form-item>
          </div>
          <el-form-item label="API 密钥" prop="apiKey">
            <el-input v-model="form.apiKey" type="password" dir="ltr" showPassword autocomplete="off" placeholder="本地无鉴权服务可留空" />
          </el-form-item>
          <el-form-item label="自定义请求头" prop="headers" class="requestHeaders">
            <div class="headersEditor">
              <div v-for="item in form.headers" :key="item.key" class="headerRow">
                <el-input v-model="item.name" class="headerName" dir="ltr" autocomplete="off" placeholder="请求头名称" aria-label="请求头名称" />
                <el-input v-model="item.value" type="password" dir="ltr" showPassword autocomplete="off" placeholder="请求头值（可留空）" aria-label="请求头值" />
                <el-button text type="danger" :icon="IconTrash" aria-label="删除请求头" @click="form.headers = form.headers.filter(header => header.key !== item.key)" />
              </div>
              <el-button text :icon="IconPlus" @click="addRequestHeader">添加请求头</el-button>
            </div>
          </el-form-item>
          <div class="modelHeader">
            <h4>模型配置</h4>
            <el-button :icon="IconDownload" size="small" :loading="fetching" @click="fetchModels">获取模型列表</el-button>
          </div>
          <div class="modelSummary">
            <div>
              <strong>{{ models.length ? models.length + ' 个模型' : '暂无模型' }}</strong>
              <p>{{ models.length ? '从左侧选择模型，编辑其独立配置。' : '获取模型列表或手动添加模型。' }}</p>
            </div>
            <el-button size="small" :icon="IconPlus" @click="addManualModel">手动添加模型</el-button>
          </div>
        </section>
        <section v-if="selectedModel && !resultsVisible" class="modelSettings">
          <h4 class="sectionTitle">模型信息</h4>
          <div class="formGrid">
            <el-form-item label="显示名称"><el-input v-model="selectedModel.label" placeholder="显示名称" aria-label="模型显示名称" /></el-form-item>
            <el-form-item label="模型 ID" required><el-input v-model="selectedModel.id" placeholder="模型 ID" aria-label="模型 ID" /></el-form-item>
          </div>
          <h4 class="sectionTitle">Token 限制</h4>
          <div class="formGrid tokenSettings">
            <el-form-item label="上下文窗口">
              <el-input-number v-model="selectedModel.contextWindow" :min="1" :max="Number.MAX_SAFE_INTEGER" :precision="0" controlsPosition="right" placeholder="未设置" aria-label="上下文窗口" />
            </el-form-item>
            <el-form-item label="最大输出 token">
              <el-input-number v-model="selectedModel.maxOutputTokens" :min="1" :max="Number.MAX_SAFE_INTEGER" :precision="0" controlsPosition="right" placeholder="未设置" aria-label="最大输出 token" />
            </el-form-item>
          </div>
          <el-form-item class="reasoningMode" label="思考强度档位">
            <el-select :modelValue="getReasoningMode(selectedModel)" aria-label="思考强度配置方式" @update:modelValue="setReasoningMode(selectedModel, $event)">
              <el-option label="继承模型目录" value="inherit" />
              <el-option label="禁用思考强度" value="disabled" />
              <el-option label="自定义档位" value="custom" />
            </el-select>
          </el-form-item>
          <div v-if="getReasoningMode(selectedModel) === 'custom'" class="reasoningSettings">
            <div class="reasoningChoices" aria-label="支持的思考档位">
              <el-checkbox v-for="level in thinkingLevels" :key="level" class="reasoningChoice" border :modelValue="hasReasoningLevel(selectedModel, level)" @update:modelValue="setReasoningLevel(selectedModel, level, !!$event)">
                {{ thinkingLevelLabels[level] }}
              </el-checkbox>
            </div>
            <el-text type="info" size="small">勾选支持的档位并填写接口值；off 可留空，不指定强度值。</el-text>
            <div class="reasoningMappings">
              <div v-for="level in thinkingLevels.filter(level => hasReasoningLevel(selectedModel!, level))" :key="level" class="reasoningRow">
                <div class="reasoningLevel"><span>{{ thinkingLevelLabels[level] }}</span><span class="reasoningKey">{{ level }}</span></div>
                <el-input :modelValue="getReasoningValue(selectedModel, level)" :placeholder="level === 'off' ? '留空使用协议默认值' : '接口值，例如 ' + level" :aria-label="level + ' 接口值'" @update:modelValue="setReasoningValue(selectedModel, level, $event)" />
              </div>
            </div>
          </div>
        </section>
      </el-form>
      <section v-if="resultsVisible" class="resultsPanel">
        <el-input v-model="modelSearch" clearable :prefixIcon="IconSearch" placeholder="搜索模型 ID 或显示名称" aria-label="搜索模型" />
        <div class="modelResults">
          <el-auto-resizer>
            <template #default="{ height, width }">
              <el-table-v2 :columns="resultColumns" :data="filteredModels" :width="width" :height="height" :rowHeight="38" :headerHeight="36" rowKey="id" fixed />
            </template>
          </el-auto-resizer>
        </div>
        <div class="resultActions">
          <el-text type="info" size="small">{{ filteredModels.length }} 个结果，已勾选 {{ selectedIds.size }} 个</el-text>
          <el-button type="primary" size="small" :disabled="!selectedIds.size" @click="addSelectedModels">添加勾选的模型（{{ selectedIds.size }}）</el-button>
        </div>
      </section>
      <el-alert v-if="formError" class="formError" :title="formError" type="error" :closable="false" showIcon />
    </div>
    <draftFooter :dirty="dirty" :creating="!originalId" :saving="saving" :confirming="leavePending" :canSave="!fetching" :saveLabel="originalId ? '保存修改' : '添加供应商'" @save="addProvider" @discard="discardChanges" @continue="finishLeave(false)" />
  </div>
</template>

<script setup lang="ts">
import { computed, h, onBeforeUnmount, reactive, ref, shallowRef, watch } from "vue";
import axios from "axios";
import { t } from "@vidora/i18n/vue";
import { ElCheckbox, type FormInstance, type FormRules, type Column } from "element-plus";
import {
  IconPlus,
  IconDownload,
  IconTrash,
  IconArrowLeft,
  IconSearch,
} from "@tabler/icons-vue";
import { customProviders, saveSettings, type CustomProvider, type CustomProviderModel } from "@/stores/settings";
import { thinkingLevels, type ThinkingLevel, type ReasoningEfforts } from "@vidora/server/modelReasoning";
import draftFooter from "../../draftFooter.vue";
import useSettingsDraft from "../../useSettingsDraft";

const props = defineProps<{ provider?: CustomProvider }>();
const emit = defineEmits<{ saved: [id: string]; cancelled: [] }>();
const originalId = ref(props.provider?.id);
const providerForm = ref<FormInstance>();
const form = reactive({ id: "", label: "", apiUrl: "", protocol: "openai-completions", apiKey: "", headers: [] as { key: string; name: string; value: string }[] });
const models = ref<(CustomProviderModel & { key: string })[]>([]);
const selectedModelKey = ref<string>();
const selectedModel = computed(() => models.value.find(model => model.key === selectedModelKey.value));
const snapshot = () => JSON.stringify({ form, models: models.value });
const baseline = ref("");
const dirty = computed(() => snapshot() !== baseline.value);
const fetchedModels = shallowRef<CustomProviderModel[]>([]);
const selectedIds = ref(new Set<string>());
const modelSearch = ref("");
const saving = ref(false);
const { leavePending, requestLeave, finishLeave } = useSettingsDraft(dirty, saving);
const thinkingLevelLabels: Record<ThinkingLevel, string> = { off: "关闭", minimal: "最小", low: "低", medium: "中", high: "高", xhigh: "极高", max: "最高" };
const protocols = ["openai-completions", "openai-responses", "anthropic-messages"];
const addedIds = computed(() => new Set(models.value.map((item) => item.id.trim())));
const filteredModels = computed(() => {
  const query = modelSearch.value.trim().toLowerCase();
  return query ? fetchedModels.value.filter((item) => `${item.id} ${item.label}`.toLowerCase().includes(query)) : fetchedModels.value;
});
const resultColumns = computed<Column[]>(() => [
  {
    key: "selection",
    width: 42,
    cellRenderer: ({ rowData }) =>
      h(ElCheckbox, {
        modelValue: selectedIds.value.has(rowData.id),
        disabled: addedIds.value.has(rowData.id),
        ariaLabel: t`选择 ${rowData.id}`,
        onChange: (value: boolean | string | number) => {
          if (value) selectedIds.value.add(rowData.id);
          else selectedIds.value.delete(rowData.id);
        },
      }),
  },
  { key: "id", dataKey: "id", title: "模型 ID", width: 240, flexGrow: 1 },
  { key: "label", dataKey: "label", title: "显示名称", width: 200, flexGrow: 1 },
]);
const resultsVisible = ref(false);
const fetching = ref(false);
const formError = ref("");
let request: AbortController | undefined;
const rules: FormRules = {
  id: [
    { required: true, message: "请输入 Provider ID", trigger: "blur" },
    { pattern: /^[a-zA-Z0-9][a-zA-Z0-9._-]*$/, message: "仅支持字母、数字、点、下划线和短横线", trigger: "blur" },
  ],
  label: [{ required: true, whitespace: true, message: "请输入显示名称", trigger: "blur" }],
  apiUrl: [
    {
      validator: (_rule, value, callback) => {
        try {
          const url = new URL(value);
          if (!["http:", "https:"].includes(url.protocol) || url.username || url.password || url.search || url.hash) throw new Error();
          callback();
        } catch {
          callback(new Error("请输入有效的 HTTP API 基础地址，不包含查询参数"));
        }
      },
      trigger: "blur",
    },
  ],
  headers: [{
    validator: (_rule, _value, callback) => {
      try { getProviderHeaders(); callback(); }
      catch (error) { callback(error as Error); }
    },
    trigger: "blur",
  }],
};

resetForm(props.provider);
onBeforeUnmount(() => request?.abort());
watch([() => form.id, () => form.apiUrl, () => form.protocol, () => form.apiKey], () => request?.abort());
watch(() => form.headers, () => request?.abort(), { deep: true });

function resetForm(provider?: CustomProvider) {
  Object.assign(form, { id: "", label: "", apiUrl: "", protocol: "openai-completions", apiKey: "" });
  form.headers = [];
  models.value = [];
  selectedModelKey.value = undefined;
  resultsVisible.value = false;
  fetchedModels.value = [];
  selectedIds.value = new Set();
  modelSearch.value = "";
  formError.value = "";
  if (provider) {
    const { models: providerModels, id, label, apiUrl, protocol, apiKey, headers } = provider;
    Object.assign(form, { id, label, apiUrl, protocol, apiKey });
    form.headers = Object.entries(headers ?? {}).map(([name, value]) => ({ key: crypto.randomUUID(), name, value }));
    models.value = providerModels.map(item => ({ ...item, key: crypto.randomUUID() }));
  }
  baseline.value = snapshot();
}

function selectModel(key?: string) {
  selectedModelKey.value = key;
  resultsVisible.value = false;
}

function discardChanges() {
  request?.abort();
  if (leavePending.value) {
    resetForm(props.provider);
    finishLeave(true);
  } else if (!originalId.value) {
    emit("cancelled");
  } else {
    resetForm(props.provider);
  }
}

function removeModel(key: string) {
  models.value = models.value.filter(model => model.key !== key);
  if (selectedModelKey.value === key) selectModel();
}

function addRequestHeader() {
  form.headers.push({ key: crypto.randomUUID(), name: "", value: "" });
}

function getProviderHeaders() {
  const entries: [string, string][] = [];
  const names = new Set<string>();
  for (const item of form.headers) {
    const name = item.name.trim();
    if (!name && /^[\t ]*$/.test(item.value)) continue;
    if (!name) throw new Error("请输入请求头名称");
    if (!/^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/.test(name)) throw new Error("请求头名称只能包含字母、数字和 HTTP 标记字符");
    if (names.has(name.toLowerCase())) throw new Error("请求头名称不能重复（不区分大小写）");
    if (!/^[\t\x20-\x7e\x80-\xff]*$/.test(item.value)) throw new Error("请求头值不能包含控制字符、换行或非 Latin1 字符");
    names.add(name.toLowerCase());
    entries.push([name, item.value]);
  }
  return entries.length ? Object.fromEntries(entries) : undefined;
}

async function fetchModels() {
  if (saving.value || fetching.value) return;
  selectModel();
  fetching.value = true;
  formError.value = "";
  const controller = new AbortController();
  request = controller;
  try {
    if (!(await providerForm.value?.validateField(["apiUrl", "headers"]).catch(() => false)) || controller.signal.aborted) return;
    const { data } = await axios.post(
      "/api/providers/models",
      { apiUrl: form.apiUrl.trim(), protocol: form.protocol, apiKey: form.apiKey.trim(), headers: getProviderHeaders() },
      { signal: controller.signal, timeout: 35000 }
    );
    if (controller.signal.aborted) return;
    if (data.code !== 200 || !Array.isArray(data.data)) throw new Error(data.message || "获取模型列表失败");
    fetchedModels.value = data.data;
    selectedIds.value = new Set();
    modelSearch.value = "";
    resultsVisible.value = true;
  } catch (error) {
    if (!controller.signal.aborted) {
      formError.value = axios.isAxiosError(error)
        ? error.response?.data?.message || "获取模型列表失败，请检查连接配置"
        : error instanceof Error
        ? error.message
        : "获取模型列表失败";
    }
  } finally {
    if (request === controller) {
      request = undefined;
      fetching.value = false;
    }
  }
}

function addSelectedModels() {
  const added = new Set(addedIds.value);
  for (const item of fetchedModels.value) {
    if (selectedIds.value.has(item.id) && !added.has(item.id)) {
      models.value.push({ ...item, key: crypto.randomUUID() });
      added.add(item.id);
    }
  }
  selectModel();
}

function addManualModel() {
  const key = crypto.randomUUID();
  models.value.push({ key, id: "", label: "" });
  selectModel(key);
}

function getReasoningMode(model: CustomProviderModel) {
  return model.reasoningEfforts === undefined ? "inherit" : model.reasoningEfforts === false ? "disabled" : "custom";
}

function setReasoningMode(model: CustomProviderModel, mode: string) {
  model.reasoningEfforts = mode === "inherit" ? undefined : mode === "disabled" ? false : {};
}

function hasReasoningLevel(model: CustomProviderModel, level: ThinkingLevel) {
  return !!model.reasoningEfforts && Object.hasOwn(model.reasoningEfforts, level);
}

function getReasoningValue(model: CustomProviderModel, level: ThinkingLevel) {
  return model.reasoningEfforts && model.reasoningEfforts[level] || "";
}

function setReasoningLevel(model: CustomProviderModel, level: ThinkingLevel, enabled: boolean) {
  const efforts = { ...(model.reasoningEfforts || {}) };
  if (enabled) efforts[level] = level === "off" ? null : level;
  else delete efforts[level];
  model.reasoningEfforts = efforts;
}

function setReasoningValue(model: CustomProviderModel, level: ThinkingLevel, value: string) {
  model.reasoningEfforts = { ...(model.reasoningEfforts || {}), [level]: level === "off" && !value ? null : value };
}

async function addProvider() {
  if (fetching.value || saving.value) return;
  formError.value = "";
  if (!(await providerForm.value?.validate().catch(() => false))) {
    selectModel();
    return;
  }
  const providerId = originalId.value;
  const ids = models.value.map((item) => item.id.trim());
  if (ids.some((id) => !id) || new Set(ids).size !== ids.length) {
    formError.value = "模型 ID 不能为空或重复";
    return;
  }
  if (
    models.value.some((item) =>
      [item.contextWindow, item.maxOutputTokens].some((value) => value != null && (!Number.isSafeInteger(value) || value < 1))
    )
  ) {
    formError.value = "token 限制必须为正整数或留空";
    return;
  }
  for (const item of models.value) {
    const efforts = item.reasoningEfforts;
    if (!efforts) continue;
    if (!Object.keys(efforts).some(level => level !== "off")) {
      formError.value = `${item.id} 请至少启用一个思考档位，或选择继承目录 / 禁用`;
      return;
    }
    if (Object.entries(efforts).some(([level, value]) => !(level === "off" && value === null) && (typeof value !== "string" || !value.trim()))) {
      formError.value = `${item.id} 的思考档位接口值不能为空，只有 off 可以留空`;
      return;
    }
  }
  saving.value = true;
  try {
    const updatedProvider = {
      ...form,
      label: form.label.trim(),
      apiUrl: form.apiUrl.trim(),
      apiKey: form.apiKey.trim(),
      headers: getProviderHeaders(),
      models: models.value.map(({ key, ...item }) => ({
        ...item,
        id: item.id.trim(),
        label: item.label.trim() || item.id.trim(),
        contextWindow: item.contextWindow ?? undefined,
        maxOutputTokens: item.maxOutputTokens ?? undefined,
        reasoningEfforts: item.reasoningEfforts
          ? Object.fromEntries(Object.entries(item.reasoningEfforts).map(([level, value]) => [level, value === null ? null : value.trim()])) as ReasoningEfforts
          : item.reasoningEfforts,
      })),
    };
    await saveSettings(settings => {
      const existing = settings.customProviders;
      if (existing !== undefined && !Array.isArray(existing)) throw new Error("已保存的供应商配置格式不正确");
      if (existing?.some(item => typeof item?.id === "string" && item.id !== providerId && item.id.toLowerCase() === updatedProvider.id.toLowerCase())) {
        throw new Error("Provider ID 已存在");
      }
      if (providerId && !existing?.some(item => item.id === providerId)) throw new Error("供应商已不存在");
      return { customProviders: providerId
        ? existing!.map(item => item.id === providerId ? { ...item, ...updatedProvider } : item)
        : [...(existing ?? []), updatedProvider] };
    });
    const selectedId = selectedModel.value?.id.trim();
    const stored = customProviders.value.find(item => item.id === updatedProvider.id);
    originalId.value = updatedProvider.id;
    resetForm(stored ?? updatedProvider);
    if (selectedId) selectModel(models.value.find(item => item.id === selectedId)?.key);
    finishLeave(true);
    emit("saved", updatedProvider.id);
  } catch (error) {
    formError.value = error instanceof Error ? error.message : "保存失败，请重试；当前填写的内容已保留";
  } finally {
    saving.value = false;
  }
}
defineExpose({ models, selectedModelKey, addManualModel, selectModel, requestLeave, saving });
</script>

<style lang="scss" scoped src="../../providerEditor.scss"></style>

<style lang="scss" scoped>
.customProviderForm {
  .sectionTitle { margin: 0 0 12px; font-size: 14px; font-weight: 600; }
  .formGrid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0 14px;
    .el-input-number { width: 100%; }
  }
  .requestHeaders {
    .headersEditor {
      width: 100%;
      .headerRow {
        display: grid;
        grid-template-columns: minmax(0, 1fr) minmax(0, 1.5fr) auto;
        gap: 8px;
        margin-bottom: 8px;
      }
    }
  }
  .modelHeader {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    margin: 16px 0 10px;
    padding-top: 14px;
    border-top: 1px solid var(--el-border-color-lighter);
    h4 { margin: 0; font-size: 14px; }
  }
  .modelSummary {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 8px;
    padding: 12px;
    border: 1px solid var(--el-border-color-lighter);
    border-radius: var(--el-border-radius-base);
    strong { font-size: 13px; }
    p { margin: 4px 0 0; font-size: 12px; color: var(--el-text-color-secondary); }
  }
  .modelSettings {
    .reasoningChoices {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(72px, 1fr));
      gap: 8px;
      margin-bottom: 10px;
      .reasoningChoice {
        justify-content: center;
        margin: 0;
        padding: 0 8px;
        background: var(--el-bg-color);
        &.is-checked { background: var(--el-color-primary-light-9); }
      }
    }
    .reasoningMappings {
      display: grid;
      gap: 8px;
      margin-top: 10px;
      .reasoningRow {
        display: grid;
        grid-template-columns: 112px minmax(0, 1fr);
        align-items: center;
        gap: 12px;
        .reasoningLevel {
          display: flex;
          align-items: center;
          gap: 8px;
          .reasoningKey { color: var(--el-text-color-secondary); font-size: 12px; }
        }
      }
    }
  }
  @container (max-width: 420px) {
    .formGrid { grid-template-columns: 1fr; }
    .requestHeaders .headersEditor .headerRow { grid-template-columns: minmax(0, 1fr) auto; .headerName { grid-column: 1 / -1; } }
  }
}
.modelResults { height: min(360px, 45dvh); margin: 12px 0; }
.resultActions { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; }
</style>

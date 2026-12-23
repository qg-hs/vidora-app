<template>
  <div class="providerWorkspace">
    <aside class="providerBrowser" aria-label="媒体供应商">
      <header class="browserHeader">
        <h2>媒体模型</h2>
        <div class="browserActions">
          <span>{{ visibleProviders.length }} 个供应商 · {{ modelCount }} 个模型</span>
          <el-button type="primary" size="small" :icon="IconPlus" :disabled="busy" @click="openProvider(undefined, 'source')">添加供应商</el-button>
        </div>
      </header>
      <div class="browserScroll">
        <div v-for="provider in visibleProviders" :key="provider.fileName" class="providerGroup">
          <button type="button" class="providerTreeRow" :class="{ active: editingProvider?.fileName === provider.fileName && !editorRef?.modelEditorVisible && !editorRef?.testVisible }"
            :aria-expanded="editingProvider?.fileName === provider.fileName" :disabled="busy" @click="openProvider(provider)">
            <span class="providerMark"><img v-if="provider.icon" :src="provider.icon" alt="" /><icon-photo-video v-else :size="16" aria-hidden="true" /></span>
            <span class="treeLabel"><strong>{{ provider.label }}</strong><small>{{ provider.fileName }}</small></span>
            <span class="treeCount">{{ providerModels(provider).length }}</span>
            <component :is="editingProvider?.fileName === provider.fileName ? IconChevronDown : IconChevronRight" :size="14" aria-hidden="true" />
          </button>
          <div v-if="editingProvider?.fileName === provider.fileName && mode === 'models' && !provider.loadError" class="modelTree">
            <span v-if="!providerModels(provider).length" class="treeEmpty">暂无模型</span>
            <button v-for="(model, index) in providerModels(provider)" :key="index" type="button" class="modelTreeRow"
              :aria-pressed="editorRef?.selectedModelIndex === index && (editorRef.modelEditorVisible || editorRef.testVisible)" :disabled="busy" @click="openProvider(provider, 'models', index)">
              <component :is="modelIcons[model.type]" :size="14" aria-hidden="true" />
              <span class="treeLabel"><strong>{{ model.label }}</strong><small>{{ model.id }}</small></span>
            </button>
            <el-button text type="primary" size="small" :icon="IconPlus" :disabled="busy" @click="editorRef?.editModel()">手动添加模型</el-button>
          </div>
        </div>
        <div v-if="creating" class="providerGroup">
          <div class="providerTreeRow active"><span class="providerMark"><icon-plus :size="16" aria-hidden="true" /></span><span class="treeLabel"><strong>新建供应商</strong></span></div>
        </div>
        <div v-if="!visibleProviders.length && !creating" class="browserEmpty"><icon-photo-video :size="22" aria-hidden="true" /><span>暂无供应商</span></div>
      </div>
    </aside>
    <section class="providerDetail" aria-label="媒体供应商配置">
      <addCustomProviderDialog v-if="props.visible && mode === 'source' && (editingProvider || creating)" :key="editorKey" ref="sourceRef" :provider="editingProvider" @added="handleSourceSaved" @saved="handleSourceSaved" @cancelled="selectFirstProvider">
        <template v-if="editingProvider" #actions><el-button text size="small" :disabled="busy" @click="openProvider(editingProvider)">返回配置</el-button></template>
      </addCustomProviderDialog>
      <editProviderDialog v-else-if="props.visible && editingProvider && !editingProvider.loadError" :key="editorKey" ref="editorRef" :provider="editingProvider" @saved="saveProviderItem">
        <template #actions>
          <el-button v-if="editingProvider.modelsUrl" text size="small" :icon="IconDownload" :loading="fetchingFile === editingProvider.fileName" :disabled="busy || !editingProvider.revision" @click="fetchModels(editingProvider)">获取模型</el-button>
          <el-button text size="small" :icon="IconDownload" :loading="downloadingFile === editingProvider.fileName" :disabled="busy || !editingProvider.revision" title="下载供应商源码（.ts）" @click="downloadProvider(editingProvider)">下载源码</el-button>
          <el-button text size="small" :icon="IconCode" :disabled="busy || !editingProvider.revision" @click="openProvider(editingProvider, 'source')">编辑代码</el-button>
          <el-popconfirm title="确定删除此供应商及其模型？" confirmButtonText="删除" cancelButtonText="取消" @confirm="deleteProvider(editingProvider!)">
            <template #reference><el-button text type="danger" size="small" :icon="IconTrash" :disabled="busy || !editingProvider.revision">删除</el-button></template>
          </el-popconfirm>
        </template>
      </editProviderDialog>
      <div v-else-if="editingProvider?.loadError" class="inlineEditor">
        <div class="editorHeading">
          <div class="editorIdentity"><h3>{{ editingProvider.label }}</h3><span class="editorSubtitle">{{ editingProvider.fileName }}</span></div>
          <div class="editorActions">
            <el-button text size="small" :icon="IconDownload" :disabled="busy || !editingProvider.revision" @click="downloadProvider(editingProvider)">下载源码</el-button>
            <el-button text size="small" :icon="IconCode" :disabled="busy || !editingProvider.revision" @click="openProvider(editingProvider, 'source')">编辑代码</el-button>
            <el-popconfirm title="确定删除此供应商及其模型？" confirmButtonText="删除" cancelButtonText="取消" @confirm="deleteProvider(editingProvider!)">
              <template #reference><el-button text type="danger" size="small" :icon="IconTrash" :disabled="busy || !editingProvider.revision">删除</el-button></template>
            </el-popconfirm>
          </div>
        </div>
        <div class="editorScroll"><el-alert :title="editingProvider.loadError" type="error" showIcon :closable="false" /></div>
      </div>
      <div v-else class="detailEmpty"><icon-photo-video :size="30" aria-hidden="true" /><strong>未选择供应商</strong><p>添加供应商后可在此设置连接与管理模型。</p></div>
    </section>
  </div>
</template>

<script setup lang="ts">
import { translate } from "@vidora/i18n/vue";
import axios from "axios";
import { computed, nextTick, onMounted, onBeforeUnmount, ref, shallowRef, watch } from "vue";
import { ElMessage } from "element-plus";
import { IconPlus, IconTrash, IconDownload, IconCode, IconPhotoVideo, IconChevronRight, IconChevronDown, IconPhoto, IconVideo, IconMusic, IconMessageCircle } from "@tabler/icons-vue";
import addCustomProviderDialog from "./addCustomProviderDialog.vue";
import editProviderDialog from "./editProviderDialog.vue";
import type { MediaProvider } from "@vidora/provider-web/types";
import { saveSettings } from "@/stores/settings";
import { invalidateNodeModels } from "@vidora/nodes-scaffold/nodeAi";
import saveFile from "@/lib/saveFile";

const props = defineProps<{ visible?: boolean }>();
const editorRef = ref<InstanceType<typeof editProviderDialog>>();
const sourceRef = ref<InstanceType<typeof addCustomProviderDialog>>();
const providers = ref<MediaProvider[]>([]);
const visibleProviders = computed(() => providers.value);
const modelCount = computed(() => providers.value.reduce((count, item) => count + item.models.length, 0));
const editingProvider = shallowRef<MediaProvider>();
const mode = ref<"models" | "source">("models");
const creating = ref(false);
const editorKey = ref(0);
const changing = ref(false);
const deletingFile = ref("");
const fetchingFile = ref("");
const downloadingFile = ref("");
const busy = computed(() => changing.value || !!fetchingFile.value || !!deletingFile.value || !!downloadingFile.value || !!editorRef.value?.saving || !!editorRef.value?.testBusy || !!sourceRef.value?.saving);
const modelIcons = { image: IconPhoto, video: IconVideo, audio: IconMusic, text: IconMessageCircle };
let loadRequest = 0;

function selectFirstProvider() {
  editingProvider.value = providers.value[0];
  mode.value = "models";
  creating.value = false;
  editorKey.value++;
}

watch([() => props.visible, visibleProviders], ([visible]) => {
  if (visible && !creating.value && !editingProvider.value && providers.value.length) selectFirstProvider();
}, { immediate: true });
watch(() => props.visible, (visible, previous) => {
  if (visible && !previous && creating.value) selectFirstProvider();
});

async function requestEditorLeave() {
  return await (mode.value === "source" ? sourceRef.value?.requestLeave() : editorRef.value?.requestLeave()) ?? true;
}

async function beforeLeave() {
  if (changing.value || deletingFile.value || fetchingFile.value || downloadingFile.value) return false;
  return requestEditorLeave();
}

async function openProvider(provider?: MediaProvider, nextMode: "models" | "source" = "models", modelIndex?: number) {
  if (busy.value) return;
  if (provider && provider.fileName === editingProvider.value?.fileName && mode.value === nextMode && !creating.value) {
    if (nextMode === "models") {
      if (modelIndex === undefined) editorRef.value?.selectProvider();
      else editorRef.value?.editModel(modelIndex);
    }
    return;
  }
  changing.value = true;
  try {
    if (!await requestEditorLeave()) return;
    editingProvider.value = provider && providers.value.find(item => item.fileName === provider.fileName);
    mode.value = nextMode;
    creating.value = !provider;
    editorKey.value++;
    await nextTick();
    if (modelIndex !== undefined) editorRef.value?.editModel(modelIndex);
  } finally {
    changing.value = false;
  }
}

function handleSourceSaved(provider: MediaProvider) {
  saveProviderItem(provider);
  editingProvider.value = provider;
  mode.value = "models";
  creating.value = false;
  editorKey.value++;
}

function providerModels(provider: MediaProvider) {
  return editingProvider.value?.fileName === provider.fileName && editorRef.value
    ? editorRef.value.models : provider.models;
}

defineExpose({ beforeLeave });

function refreshInstalled(event: WindowEventMap["vidora:plugin-installed"]) {
  if (event.detail.type === "provider") void loadProviders();
}
onMounted(() => {
  void loadProviders();
  window.addEventListener("vidora:plugin-installed", refreshInstalled);
});
onBeforeUnmount(() => {
  loadRequest++;
  window.removeEventListener("vidora:plugin-installed", refreshInstalled);
});

async function loadProviders() {
  const request = ++loadRequest;
  try {
    const { data } = await axios.get<{ data: MediaProvider[] }>("/api/providers/media/list");
    if (request === loadRequest) providers.value = data.data;
  } catch (error) {
    if (request === loadRequest) ElMessage.error(axios.isAxiosError(error) ? error.response?.data?.message || error.message : "读取媒体供应商失败");
  }
}

async function downloadProvider(provider: MediaProvider) {
  if (busy.value || !provider.revision) return;
  downloadingFile.value = provider.fileName;
  try {
    await saveFile(async () => {
      const { data } = await axios.get<{ code: number; data: { source: string }; message?: string }>("/api/providers/media/source", {
        params: { fileName: provider.fileName }, headers: { "x-vidora-workspace": "1" },
      });
      if (data.code !== 200 || typeof data.data?.source !== "string") throw new Error(data.message || translate("读取供应商代码失败"));
      return new Blob([data.data.source], { type: "text/plain;charset=utf-8" });
    }, provider.fileName);
  } catch (error) {
    ElMessage.error(axios.isAxiosError<{ message?: string }>(error) ? error.response?.data?.message || translate("下载供应商源码失败")
      : error instanceof Error ? error.message : translate("下载供应商源码失败"));
  } finally { downloadingFile.value = ""; }
}

async function fetchModels(provider: MediaProvider) {
  if (busy.value || !provider.modelsUrl || !provider.revision || provider.loadError) return;
  if (editingProvider.value?.fileName === provider.fileName) {
    changing.value = true;
    try {
      if (!await requestEditorLeave()) return;
    } finally { changing.value = false; }
  }
  const current = providers.value.find(item => item.fileName === provider.fileName);
  if (!current?.revision || current.loadError || !current.modelsUrl) return;
  fetchingFile.value = current.fileName;
  try {
    const { data } = await axios.post<{ code: number; data: MediaProvider; message: string }>("/api/providers/media/models", {
      fileName: current.fileName, revision: current.revision,
    }, { timeout: 35000 });
    if (data.code !== 200 || !data.data) throw new Error(data.message || "获取模型失败");
    saveProviderItem(data.data);
    if (editingProvider.value?.fileName === data.data.fileName) editorKey.value++;
    invalidateNodeModels("media");
    ElMessage.success("模型列表已更新");
  } catch (error) {
    ElMessage.error(axios.isAxiosError(error) ? error.response?.data?.message || error.message : error instanceof Error ? error.message : "获取模型失败，请重试");
  } finally { fetchingFile.value = ""; }
}

async function deleteProvider(provider: MediaProvider) {
  if (busy.value || !provider.revision) return;
  deletingFile.value = provider.fileName;
  let deleted = false;
  try {
    await axios.delete("/api/providers/media/delete", { data: { fileName: provider.fileName, revision: provider.revision } });
    deleted = true;
    loadRequest++;
    invalidateNodeModels("media");
    providers.value = providers.value.filter(item => item.fileName !== provider.fileName);
    if (editingProvider.value?.fileName === provider.fileName) selectFirstProvider();
    await saveSettings(settings => {
      const configs = settings.mediaProviderConfigs;
      if (!configs || typeof configs !== "object" || Array.isArray(configs) || !Object.hasOwn(configs, provider.id)) return;
      const current = { ...configs } as Record<string, unknown>;
      delete current[provider.id];
      return { mediaProviderConfigs: current };
    });
  } catch (error) {
    const message = axios.isAxiosError(error) ? error.response?.data?.message || error.message : error instanceof Error ? error.message : translate("删除失败，请重试");
    ElMessage.error(deleted ? `供应商已删除，但相关连接配置清理失败：${message}` : message);
  } finally { deletingFile.value = ""; }
}

function saveProviderItem(provider: MediaProvider) {
  loadRequest++;
  const index = providers.value.findIndex(item => item.fileName === provider.fileName);
  if (index < 0) providers.value.push(provider);
  else providers.value.splice(index, 1, provider);
  if (editingProvider.value?.fileName === provider.fileName) editingProvider.value = provider;
}
</script>

<style lang="scss" scoped src="../../providerList.scss"></style>

<style lang="scss" scoped src="../../providerEditor.scss"></style>

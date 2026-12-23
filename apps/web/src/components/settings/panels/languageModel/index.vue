<template>
  <div class="providerWorkspace">
    <aside class="providerBrowser" aria-label="文本供应商">
      <header class="browserHeader">
        <h2>文本模型</h2>
        <div class="browserActions">
          <span>{{ visibleProviders.length }} 个供应商 · {{ modelCount }} 个模型</span>
          <el-button type="primary" size="small" :icon="IconPlus" :disabled="busy" @click="openProvider()">添加供应商</el-button>
        </div>
      </header>
      <div class="browserScroll">
        <div v-for="provider in visibleProviders" :key="provider.id" class="providerGroup">
          <button type="button" class="providerTreeRow" :class="{ active: editingProvider?.id === provider.id && !editorRef?.selectedModelKey }"
            :aria-expanded="editingProvider?.id === provider.id" :disabled="busy" @click="openProvider(provider)">
            <span class="providerMark">
              <img v-if="provider.icon" :src="provider.icon" alt="" />
              <icon-database v-else :size="16" aria-hidden="true" />
            </span>
            <span class="treeLabel">
              <strong>{{ provider.label }}</strong>
              <small>{{ provider.id }}</small>
            </span>
            <span class="treeCount">{{ providerModels(provider).length }}</span>
            <component :is="editingProvider?.id === provider.id ? IconChevronDown : IconChevronRight" :size="14" aria-hidden="true" />
          </button>
          <div v-if="editingProvider?.id === provider.id" class="modelTree">
            <span v-if="!providerModels(provider).length" class="treeEmpty">暂无模型</span>
            <button v-for="(model, index) in providerModels(provider)" :key="model.key" type="button" class="modelTreeRow"
              :aria-pressed="editorRef?.selectedModelKey === model.key" :disabled="busy" @click="openProvider(provider, index)">
              <icon-message-circle :size="14" aria-hidden="true" />
              <span class="treeLabel"><strong>{{ model.label || '新模型' }}</strong><small>{{ model.id }}</small></span>
            </button>
            <el-button text type="primary" size="small" :icon="IconPlus" :disabled="busy" @click="editorRef?.addManualModel()">手动添加模型</el-button>
          </div>
        </div>
        <div v-if="creating" class="providerGroup">
          <button type="button" class="providerTreeRow active" :disabled="busy" @click="editorRef?.selectModel()">
            <span class="providerMark"><icon-plus :size="16" aria-hidden="true" /></span>
            <span class="treeLabel"><strong>新建供应商</strong></span>
          </button>
          <div class="modelTree">
            <span v-if="!editorRef?.models.length" class="treeEmpty">暂无模型</span>
            <button v-for="model in editorRef?.models" :key="model.key" type="button" class="modelTreeRow"
              :aria-pressed="editorRef?.selectedModelKey === model.key" :disabled="busy" @click="editorRef?.selectModel(model.key)">
              <icon-message-circle :size="14" aria-hidden="true" />
              <span class="treeLabel"><strong>{{ model.label || '新模型' }}</strong><small>{{ model.id }}</small></span>
            </button>
            <el-button text type="primary" size="small" :icon="IconPlus" :disabled="busy" @click="editorRef?.addManualModel()">手动添加模型</el-button>
          </div>
        </div>
        <div v-if="!visibleProviders.length && !creating" class="browserEmpty"><icon-database :size="22" aria-hidden="true" /><span>暂无供应商</span></div>
      </div>
    </aside>
    <section class="providerDetail" aria-label="供应商配置">
      <addCustomProviderDialog v-if="props.visible && (editingProvider || creating)" :key="editorKey" ref="editorRef" :provider="editingProvider" @saved="handleSaved" @cancelled="selectFirstProvider">
        <template v-if="editingProvider" #actions>
          <el-button text size="small" :icon="IconDownload" :loading="downloadingId === editingProvider.id" :disabled="busy" title="下载供应商配置（不含密钥）" @click="downloadProvider(editingProvider)">下载配置</el-button>
          <el-popconfirm title="确定删除此供应商及其模型？" confirmButtonText="删除" cancelButtonText="取消" @confirm="deleteProvider(editingProvider!.id)">
            <template #reference><el-button text type="danger" :icon="IconTrash" size="small" :loading="deletingId === editingProvider.id" :disabled="busy">删除</el-button></template>
          </el-popconfirm>
        </template>
      </addCustomProviderDialog>
      <div v-else class="detailEmpty">
        <icon-database :size="30" aria-hidden="true" />
        <strong>未选择供应商</strong>
        <p>添加供应商后可在此设置连接与管理模型。</p>
      </div>
    </section>
  </div>
</template>

<script setup lang="ts">
import { translate } from "@vidora/i18n/vue";
import { thinkingLevels } from "@vidora/server/modelReasoning";
import { computed, ref, shallowRef, watch, nextTick } from "vue";
import { ElMessage } from "element-plus";
import { customProviders, saveSettings, type CustomProvider } from "@/stores/settings";
import { IconPlus, IconTrash, IconDownload, IconDatabase, IconChevronRight, IconChevronDown, IconMessageCircle } from "@tabler/icons-vue";
import addCustomProviderDialog from "./addCustomProviderDialog.vue";
import saveFile from "@/lib/saveFile";

const props = defineProps<{ visible?: boolean }>();
const editorRef = ref<InstanceType<typeof addCustomProviderDialog>>();
const editingProvider = shallowRef<CustomProvider>();
const editorKey = ref(0);
const creating = ref(false);
const changing = ref(false);
const deletingId = ref("");
const downloadingId = ref("");
const busy = computed(() => changing.value || !!deletingId.value || !!downloadingId.value || !!editorRef.value?.saving);
const visibleProviders = computed(() => customProviders.value);
const modelCount = computed(() => visibleProviders.value.reduce((count, item) => count + item.models.length, 0));

function selectFirstProvider() {
  creating.value = false;
  editingProvider.value = visibleProviders.value[0];
  editorKey.value++;
}

watch([() => props.visible, visibleProviders], ([visible]) => {
  if (!visible) return;
  if (!creating.value && !editingProvider.value && visibleProviders.value.length) selectFirstProvider();
}, { immediate: true });
watch(() => props.visible, (visible, previous) => {
  if (visible && !previous && creating.value) selectFirstProvider();
});

async function beforeLeave() {
  if (deletingId.value || downloadingId.value || changing.value) return false;
  return await editorRef.value?.requestLeave() ?? true;
}

async function openProvider(provider?: CustomProvider, modelIndex?: number) {
  if (busy.value) return;
  if (provider?.id === editingProvider.value?.id && !creating.value && provider) {
    editorRef.value?.selectModel(modelIndex === undefined ? undefined : editorRef.value.models[modelIndex]?.key);
    return;
  }
  changing.value = true;
  try {
    if (!(await editorRef.value?.requestLeave() ?? true)) return;
    editingProvider.value = provider;
    creating.value = !provider;
    editorKey.value++;
    await nextTick();
    if (modelIndex !== undefined) editorRef.value?.selectModel(editorRef.value.models[modelIndex]?.key);
  } finally {
    changing.value = false;
  }
}

function handleSaved(id: string) {
  creating.value = false;
  editingProvider.value = visibleProviders.value.find(item => item.id === id);
}

function providerModels(provider: CustomProvider) {
  return editingProvider.value?.id === provider.id && editorRef.value
    ? editorRef.value.models
    : provider.models.map((model, index) => ({ ...model, key: String(index) }));
}

defineExpose({ beforeLeave });

function getProviderVersion(provider: CustomProvider) {
  const version = provider.version;
  return typeof version === "string" ? version.trim() : "";
}

async function downloadProvider(provider: CustomProvider) {
  if (busy.value) return;
  downloadingId.value = provider.id;
  try {
    const url = URL.canParse(provider.apiUrl) ? new URL(provider.apiUrl) : undefined;
    const apiUrl = url && ["http:", "https:"].includes(url.protocol) && !url.username && !url.password && !url.search && !url.hash ? provider.apiUrl : undefined;
    // ACT: 明确列出可导出字段，不序列化含密钥和自定义请求头的原配置。
    const data = {
      id: provider.id, label: provider.label, apiUrl, protocol: provider.protocol, version: getProviderVersion(provider) || undefined,
      models: provider.models.map(({ id, label, contextWindow, maxOutputTokens, reasoningEfforts }) => ({
        id, label, contextWindow, maxOutputTokens,
        reasoningEfforts: reasoningEfforts && Object.fromEntries(thinkingLevels.filter(level => Object.hasOwn(reasoningEfforts, level))
          .map(level => [level, reasoningEfforts[level]])),
      })),
    };
    const fileId = provider.id.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 200);
    await saveFile(new Blob([JSON.stringify(data, null, 2) + "\n"], { type: "application/json;charset=utf-8" }), `provider-${fileId}.json`);
  } catch { ElMessage.error(translate("下载供应商配置失败")); }
  finally { downloadingId.value = ""; }
}

async function deleteProvider(id: string) {
  if (busy.value) return;
  deletingId.value = id;
  try {
    await saveSettings(settings => {
      const current = settings.customProviders;
      if (!Array.isArray(current)) throw new Error("配置格式错误");
      return { customProviders: current.filter(item => item?.id !== id) };
    });
    if (editingProvider.value?.id === id) selectFirstProvider();
  } catch { ElMessage.error("删除失败，请重试"); }
  finally { deletingId.value = ""; }
}
</script>

<style lang="scss" scoped src="../../providerList.scss"></style>

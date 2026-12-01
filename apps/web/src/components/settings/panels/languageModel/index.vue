<template>
  <div class="providerList">
    <div class="itemList">
      <el-card v-for="item in visibleProviders" :key="item.id" class="providerItem" shadow="never">
        <div class="providerHeader">
          <div v-if="item.icon" class="providerMark" aria-hidden="true">
            <img class="providerLogo" :src="item.icon" alt="" />
          </div>
          <div class="providerInfo">
            <div class="providerHeading">
              <el-text class="providerName" tag="strong">{{ item.label }}</el-text>
            </div>
            <el-text class="providerId" size="small" type="info" :title="item.id">{{ item.id }}</el-text>
          </div>
          <el-button
            class="providerDownload" text :icon="IconDownload"
            title="下载供应商配置（不含密钥）" aria-label="下载供应商配置"
            :loading="downloadingId === item.id" :disabled="busy" @click="downloadProvider(item)" />
        </div>
        <div class="providerFooter">
          <div class="providerMeta">
            <el-tag v-if="getProviderVersion(item)" size="small" type="info" effect="plain">v{{ getProviderVersion(item) }}</el-tag>
            <el-text size="small" type="info">{{ item.models.length }} 个模型</el-text>
          </div>
          <el-space class="itemActions" wrap>
            <el-button text :icon="IconEdit" :disabled="busy" @click="openProvider(item)">编辑</el-button>
            <el-popconfirm title="确定删除此供应商及其模型？" confirmButtonText="删除" cancelButtonText="取消" @confirm="deleteProvider(item.id)">
              <template #reference><el-button text type="danger" :icon="IconTrash" :loading="deletingId === item.id" :disabled="busy">删除</el-button></template>
            </el-popconfirm>
          </el-space>
        </div>
      </el-card>
    </div>
    <div class="providerActions">
      <el-button class="addButton" :icon="IconPlus" @click="openProvider()">添加供应商</el-button>
    </div>
    <component :is="addCustomProviderDialog" v-model="providerDialogVisible" :provider="editingProvider" />
  </div>
</template>

<script setup lang="ts">
import { translate } from "@vidora/i18n/vue";
import { thinkingLevels } from "@vidora/server/modelReasoning";
import { computed, defineAsyncComponent, ref, shallowRef, type Component } from "vue";
import { ElMessage } from "element-plus";
import { customProviders, saveSettings, type CustomProvider } from "@/stores/settings";
import { IconPlus, IconEdit, IconTrash, IconDownload } from "@tabler/icons-vue";
import saveFile from "@/lib/saveFile";

defineProps<{ visible?: boolean }>();
const addCustomProviderDialog = shallowRef<Component>();
const providerDialogVisible = ref(false);
const editingProvider = ref<CustomProvider>();
const deletingId = ref("");
const downloadingId = ref("");
const busy = computed(() => !!deletingId.value || !!downloadingId.value);
const visibleProviders = computed(() => customProviders.value);

function getProviderVersion(provider: CustomProvider) {
  const version = provider.version;
  return typeof version === "string" ? version.trim() : "";
}

function openProvider(provider?: CustomProvider) {
  addCustomProviderDialog.value ??= defineAsyncComponent(() => import("./addCustomProviderDialog.vue"));
  editingProvider.value = provider;
  providerDialogVisible.value = true;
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
  } catch { ElMessage.error("删除失败，请重试"); }
  finally { deletingId.value = ""; }
}
</script>

<style lang="scss" scoped src="../../providerList.scss"></style>

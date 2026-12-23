<template>
  <div class="pluginsPanel">
    <header class="pluginToolbar">
      <div class="pluginToolbarHeader">
        <h2>插件管理</h2>
        <nav class="pluginNav" aria-label="插件列表">
          <button class="navButton" type="button" :aria-pressed="activeTab === 'installed'" @click="selectTab('installed')">已安装</button>
          <button class="navButton" type="button" :aria-pressed="activeTab === 'mcp'" @click="selectTab('mcp')">MCP</button>
          <button class="navButton" type="button" :aria-pressed="activeTab === 'ffmpeg'" @click="selectTab('ffmpeg')">FFmpeg</button>
        </nav>
        <el-button class="developerGuideButton" text size="small" :icon="IconBook" @click="developerGuideVisible = true">开发者文档</el-button>
      </div>
    </header>
    <div v-if="activeTab === 'ffmpeg'" class="ffmpegContent"><ffmpeg :visible /></div>
    <mcpServers v-else-if="activeTab === 'mcp'" ref="mcpRef" :visible />
    <div v-else class="providerWorkspace">
      <aside class="providerBrowser" aria-label="已安装插件列表">
        <header class="browserHeader">
          <form class="pluginSearch" role="search" @submit.prevent="applySearch">
            <el-input v-model="searchQuery" size="small" placeholder="搜索插件" aria-label="搜索插件" clearable @clear="applySearch" />
            <el-button size="small" nativeType="submit">搜索</el-button>
          </form>
          <div class="pluginActions">
            <el-button size="small" type="primary" :icon="IconUpload" :loading="installing" aria-label="安装本地插件" @click="pluginFileInput?.click()">安装插件</el-button>
            <input ref="pluginFileInput" type="file" accept=".tool.js,.agent.zip,.zip,.md,.tar,.tar.gz,.tgz" hidden @change="installFile" />
            <template v-if="selectedType === 'agent'">
              <el-button size="small" :icon="IconLink" :disabled="loading || !canManageAgents" @click="agentConnectVisible = true">连接远程 Agent</el-button>
              <el-button size="small" :icon="IconSettings" :disabled="loading || !canManageAgents" @click="a2aSettingsVisible = true">A2A 服务</el-button>
            </template>
          </div>
          <div class="typeFilters" role="group" aria-label="插件类型">
            <button class="filterButton" type="button" :aria-pressed="selectedType === 'all'" @click="selectedType = 'all'">全部<span v-if="installedCounts.all !== undefined">{{ installedCounts.all }}</span></button>
            <button v-for="(category, type) in pluginTypes" :key="type" class="filterButton" type="button" :aria-pressed="selectedType === type" @click="selectedType = type">
              {{ category.label }}<span v-if="installedCounts[type] !== undefined">{{ installedCounts[type] }}</span>
            </button>
          </div>
          <el-checkbox v-model="hideBuiltin" size="small">隐藏内置插件</el-checkbox>
        </header>
        <div class="browserScroll" :aria-busy="loading">
          <el-alert v-for="message in visibleLoadErrors" :key="message" class="loadError" :title="message" type="error" :closable="false" showIcon />
          <button v-for="plugin in visiblePlugins" :key="plugin.key" type="button" class="providerTreeRow"
            :class="{ active: selectedPlugin?.key === plugin.key }" :aria-pressed="selectedPlugin?.key === plugin.key" :disabled="changing || loading" @click="selectPlugin(plugin)">
            <span class="providerMark"><component :is="pluginTypes[plugin.type].icon" :size="17" aria-hidden="true" /></span>
            <span class="treeLabel"><strong>{{ plugin.displayName }}</strong><small>{{ pluginTypes[plugin.type].label }}{{ plugin.builtin ? ' · 内置' : '' }}</small></span>
            <span class="pluginState" :class="{ disabled: plugin.enabled === false }" :aria-label="plugin.enabled === false ? '已禁用' : '已启用'" />
          </button>
          <div v-if="loading" class="browserEmpty" role="status">正在加载插件…</div>
          <div v-else-if="!visiblePlugins.length && !visibleLoadErrors.length" class="browserEmpty"><icon-box :size="22" aria-hidden="true" />暂无符合条件的已安装插件</div>
        </div>
      </aside>
      <section class="providerDetail" aria-label="插件配置">
        <div v-if="selectedPlugin" :key="selectedPlugin.key" class="inlineEditor">
          <header class="editorHeading">
            <div class="editorIdentity">
              <div class="editorBreadcrumb">插件管理 / {{ pluginTypes[selectedPlugin.type].label }}</div>
              <h3>{{ selectedPlugin.displayName }}</h3>
              <span class="editorSubtitle">{{ selectedPlugin.name }}</span>
            </div>
            <div class="editorActions">
              <el-button v-if="selectedPlugin.type === 'skill'" :disabled="loading || pendingPlugins.has(selectedPlugin.key)" size="small" @click="selectedSkill = selectedPlugin">编辑</el-button>
              <el-button v-if="selectedPlugin.type === 'agent' && selectedPlugin.kind === 'local'" :disabled="!canManageAgents || loading || pendingPlugins.has(selectedPlugin.key)" size="small" @click="selectedAgent = selectedPlugin">编辑</el-button>
              <el-button v-if="selectedPlugin.type === 'agent' && selectedPlugin.cardUrl" size="small" :icon="IconCopy" @click="copyCard(selectedPlugin.cardUrl)">Card</el-button>
              <el-button v-if="selectedPlugin.type === 'skill' || selectedPlugin.type === 'tool' || (selectedPlugin.type === 'agent' && selectedPlugin.kind === 'local')"
                text size="small" :icon="IconShare" :loading="exportingPlugins.has(selectedPlugin.key)" :disabled="loading || pendingPlugins.has(selectedPlugin.key) || (selectedPlugin.type === 'tool' && !canManageTools) || (selectedPlugin.type === 'agent' && !canManageAgents)" @click="exportPlugin(selectedPlugin)">导出分享</el-button>
              <el-popconfirm v-if="canUninstallPlugin(selectedPlugin)" :title="'确定卸载“' + selectedPlugin.displayName + '”' + (selectedPlugin.type === 'skill' ? '及其附属文件' : '') + '吗？'" width="280"
                confirmButtonText="卸载" cancelButtonText="取消" confirmButtonType="danger" hideIcon @confirm="updatePlugin(selectedPlugin!, 'uninstall')">
                <template #reference><el-button text type="danger" size="small" :loading="pendingPlugins.has(selectedPlugin.key)" :disabled="!canEditPlugin(selectedPlugin) || loading || pendingPlugins.has(selectedPlugin.key) || exportingPlugins.has(selectedPlugin.key)">卸载</el-button></template>
              </el-popconfirm>
            </div>
          </header>
          <div class="editorScroll">
            <el-alert v-if="selectedPlugin.loadError" :title="selectedPlugin.loadError" type="error" :closable="false" showIcon />
            <p v-if="selectedPlugin.description" class="pluginDescription">{{ selectedPlugin.description }}</p>
            <div class="pluginMeta">
              <el-tag v-if="selectedPlugin.builtin" type="info" size="small" effect="plain">内置</el-tag>
              <el-tag :type="pluginTypes[selectedPlugin.type].tagType" size="small" effect="plain">{{ pluginTypes[selectedPlugin.type].label }}</el-tag>
              <span v-if="selectedPlugin.author">{{ selectedPlugin.author }}</span>
              <span v-if="selectedPlugin.version">v{{ selectedPlugin.version }}</span>
              <a v-if="selectedPlugin.github" :href="selectedPlugin.github" target="_blank" rel="noopener noreferrer" :aria-label="selectedPlugin.displayName + ' 的 GitHub'" title="GitHub"><icon-external-link :size="14" /></a>
            </div>
            <div class="pluginToggleRow">
              <span>{{ selectedPlugin.enabled === false ? '已禁用' : '已启用' }}</span>
              <el-switch :modelValue="selectedPlugin.enabled !== false" size="small" :loading="pendingPlugins.has(selectedPlugin.key)" :disabled="!canEditPlugin(selectedPlugin) || loading || pendingPlugins.has(selectedPlugin.key)" :aria-label="'启用 ' + selectedPlugin.displayName" @change="updatePlugin(selectedPlugin!, 'setEnabled', $event === true)" />
            </div>
            <el-alert v-if="hasMissingConfig(selectedPlugin)" title="有必填配置未填写" type="warning" :closable="false" showIcon />
            <pluginConfigDialog v-if="(selectedPlugin.type === 'tool' || selectedPlugin.type === 'node' || selectedPlugin.type === 'ext') && selectedPlugin.configRules?.length" :key="selectedPlugin.key" ref="configRef" :plugin="selectedPlugin" :canManage="canConfigurePlugin(selectedPlugin) && !loading && !pendingPlugins.has(selectedPlugin.key)" />
            <details v-if="selectedPlugin.readme" class="pluginReadme" :open="!selectedPlugin.configRules?.length">
              <summary>说明</summary>
              <messageMarkdown :content="selectedPlugin.readme" />
            </details>
          </div>
        </div>
        <div v-else class="detailEmpty"><icon-box :size="30" aria-hidden="true" /><strong>未选择插件</strong><p>安装插件后可在此查看和管理插件。</p></div>
      </section>
      <agentEditorDialog v-if="selectedAgent" :key="selectedAgent.key" :agent="selectedAgent" :canManage="canManageAgents" @saved="refreshInstalled" @closed="selectedAgent = undefined" />
      <agentConnectDialog v-if="agentConnectVisible" @saved="refreshInstalled" @closed="agentConnectVisible = false" />
      <a2aSettingsDialog v-if="a2aSettingsVisible" @saved="refreshInstalled" @closed="a2aSettingsVisible = false" />
      <skillEditorDialog v-if="selectedSkill" :key="selectedSkill.key" :skill="selectedSkill" @saved="refreshInstalled" @closed="selectedSkill = undefined" />
    </div>
    <developerDocsDialog v-model="developerGuideVisible" />
  </div>
</template>

<script setup lang="ts">
import { translate } from "@vidora/i18n/vue";
import axios from "axios";
import { computed, defineAsyncComponent, markRaw, onMounted, onBeforeUnmount, ref, watch } from "vue";
import { IconBox, IconBook, IconTool, IconFileText, IconExternalLink, IconSparkles2, IconUpload, IconShare, IconLink, IconSettings, IconCopy } from "@tabler/icons-vue";
import { ElMessage, ElMessageBox } from "element-plus";
import saveFile from "@/lib/saveFile";
import { writeClipboardText } from "@/lib/clipboard";
import pluginConfigDialog from "./pluginConfigDialog.vue";
import developerDocsDialog from "./developerDocsDialog.vue";
import skillEditorDialog from "./skillEditorDialog.vue";
import ffmpeg from "./ffmpeg.vue";
import mcpServers from "./mcpServers.vue";
import agentEditorDialog from "./agentEditorDialog.vue";
import agentConnectDialog from "./agentConnectDialog.vue";
import a2aSettingsDialog from "./a2aSettingsDialog.vue";
import type { Plugin, PluginType } from "./types";
import { installPluginFile } from "../../installPluginFile";

const { visible = true } = defineProps<{ visible?: boolean }>();
const pluginTypes = {
  node: { label: "节点", path: "nodes", icon: IconBox, tagType: "primary" },
  ext: { label: "文件扩展", path: "ext", icon: IconFileText, tagType: "info" },
  skill: { label: "技能", path: "skills", icon: IconBook, tagType: "success" },
  tool: { label: "工具", path: "tools", icon: IconTool, tagType: "warning" },
  agent: { label: "Agent", path: "agents", icon: IconSparkles2, tagType: "danger" },
} as const;
const activeTab = ref<"installed" | "mcp" | "ffmpeg">("installed");
const selectedType = ref<PluginType | "all">("all");
const installedPlugins = ref<Plugin[]>([]);
const hideBuiltin = ref(false);
const filteredInstalledPlugins = computed(() => installedPlugins.value.filter(plugin => !hideBuiltin.value || !plugin.builtin));
const loading = ref(false);
const loadErrors = ref<Partial<Record<PluginType, string>>>({});
const canManageTools = ref(false);
const canManageAgents = ref(false);
const selectedAgent = ref<Plugin>();
const agentConnectVisible = ref(false);
const a2aSettingsVisible = ref(false);
const pendingPlugins = ref(new Set<string>());
const exportingPlugins = ref(new Set<string>());
const pluginFileInput = ref<HTMLInputElement>();
const installing = ref(false);
const refreshKey = ref(0);
const refreshInstalled = () => {
  refreshKey.value++;
};
onMounted(() => window.addEventListener("vidora:plugin-installed", refreshInstalled));
onBeforeUnmount(() => window.removeEventListener("vidora:plugin-installed", refreshInstalled));
const selectedPlugin = ref<Plugin>();
const configRef = ref<InstanceType<typeof pluginConfigDialog>>();
const mcpRef = ref<InstanceType<typeof mcpServers>>();
const changing = ref(false);
const selectedSkill = ref<Plugin>();
const developerGuideVisible = ref(false);
const messageMarkdown = defineAsyncComponent(() => import("@/components/messageMarkdown.vue"));
const requestHeaders = { "x-vidora-workspace": "1" };
const searchQuery = ref("");
const appliedQuery = ref("");
const installedCounts = computed(() => {
  const counts: Partial<Record<PluginType | "all", number>> = {};
  if (loading.value) return counts;
  if (!Object.keys(loadErrors.value).length) counts.all = filteredInstalledPlugins.value.length;
  for (const type of Object.keys(pluginTypes) as PluginType[]) {
    if (!loadErrors.value[type]) counts[type] = filteredInstalledPlugins.value.filter((plugin) => plugin.type === type).length;
  }
  return counts;
});
const visibleLoadErrors = computed(() =>
  Object.entries(loadErrors.value)
    .filter(([type]) => selectedType.value === "all" || type === selectedType.value)
    .map(([, message]) => message)
);
const visiblePlugins = computed(() => {
  return filteredInstalledPlugins.value.filter(
    (plugin) =>
      (selectedType.value === "all" || plugin.type === selectedType.value) &&
      [plugin.name, plugin.displayName, plugin.author, plugin.description].some((value) =>
        value?.toLowerCase().includes(appliedQuery.value.toLowerCase())
      )
  );
});
watch([visiblePlugins, loading], ([items, isLoading]) => {
  if (isLoading || configRef.value?.dirty) return;
  const selected = items.find(item => item.key === selectedPlugin.value?.key);
  selectedPlugin.value = selected ?? items[0];
});

async function beforeLeave() {
  if (changing.value) return false;
  if (activeTab.value === "mcp") return await mcpRef.value?.beforeLeave() ?? true;
  return await configRef.value?.requestLeave() ?? true;
}

async function selectTab(tab: typeof activeTab.value) {
  if (tab === activeTab.value || changing.value) return;
  changing.value = true;
  try {
    const allowed = activeTab.value === "mcp" ? await mcpRef.value?.beforeLeave() : await configRef.value?.requestLeave();
    if (allowed === false) return;
    activeTab.value = tab;
  } finally { changing.value = false; }
}

async function selectPlugin(plugin: Plugin) {
  if (plugin.key === selectedPlugin.value?.key || changing.value) return;
  changing.value = true;
  try {
    if (await configRef.value?.requestLeave() === false) return;
    selectedPlugin.value = plugin;
  } finally { changing.value = false; }
}

defineExpose({ beforeLeave });

function canConfigurePlugin(plugin: Plugin) {
  return plugin.type === "node" || plugin.type === "ext" ? plugin.canConfigure === true : plugin.type === "tool" && canManageTools.value;
}

function hasMissingConfig(plugin: Plugin) {
  if (!canConfigurePlugin(plugin)) return false;
  return (plugin.configRules ?? []).some((rule) => {
    const required = rule.required === true || (Array.isArray(rule.validate) && rule.validate.some((validation) =>
      validation && typeof validation === "object" && "required" in validation && validation.required === true));
    if (!required || typeof rule.field !== "string") return false;
    const config = plugin.config ?? {};
    const value = Object.hasOwn(config, rule.field) ? config[rule.field] : rule.value;
    return value == null || (typeof value === "string" && !value.trim()) || (Array.isArray(value) && !value.length);
  });
}

watch(
  () => [visible, activeTab.value, refreshKey.value],
  async (_value, _previous, onCleanup) => {
    if (!visible || activeTab.value !== "installed") return;
    const controller = new AbortController();
    onCleanup(() => controller.abort());
    loading.value = true;
    loadErrors.value = {};
    canManageTools.value = false;
    canManageAgents.value = false;
    installedPlugins.value = [];
    const results = await Promise.all(
      (Object.keys(pluginTypes) as PluginType[]).map(async (type) => {
        const category = pluginTypes[type];
        if (!category.path) return [];
        try {
          const { data } = await axios.get(`/api/${category.path}/${type === "ext" ? "list" : "get"}`, {
            signal: controller.signal,
            headers: { ...requestHeaders, "Cache-Control": "no-cache" },
          });
          const items = type === "tool" ? data.data?.tools : type === "agent" ? data.data?.agents : data.data;
          if (data.code !== 200 || !Array.isArray(items) || items.some((item) => !item || typeof item.name !== "string"))
            throw new Error(`${category.label}列表格式错误`);
          if (controller.signal.aborted) return [];
          if (type === "tool") canManageTools.value = data.data.canManage === true;
          if (type === "agent") canManageAgents.value = data.data.canManage === true;
          return items.map((item) => ({
            ...item,
            type,
            key: `${type}:${item.name}`,
            displayName: item.displayName || item.name,
            configRules: markRaw(item.configRules ?? []),
          } as Plugin));
        } catch (error) {
          if (!controller.signal.aborted) loadErrors.value[type] = errorMessage(error, `加载${category.label}失败，请重新打开列表重试`);
          return [];
        }
      })
    );
    if (controller.signal.aborted) return;
    installedPlugins.value = results.flat().sort((left, right) => (right.installedAt ?? 0) - (left.installedAt ?? 0));
    loading.value = false;
  },
  { immediate: true }
);
function applySearch() {
  appliedQuery.value = searchQuery.value.trim();
}

function errorMessage(error: unknown, fallback: string) {
  if (axios.isAxiosError(error)) return typeof error.response?.data?.message === "string" ? error.response.data.message : fallback;
  return error instanceof Error ? error.message : fallback;
}

async function copyCard(url: string) {
  try {
    await writeClipboardText(url);
    ElMessage.success("Agent Card 地址已复制");
  } catch {
    await ElMessageBox.alert(url, "Agent Card 地址", { confirmButtonText: "关闭" }).catch(() => {});
  }
}

function canEditPlugin(plugin: Plugin) {
  return (
    activeTab.value === "installed" &&
    ((plugin.type === "node" && plugin.canConfigure === true) || plugin.type === "skill" || (plugin.type === "ext" && plugin.canManage === true) || (plugin.type === "tool" && canManageTools.value) || (plugin.type === "agent" && canManageAgents.value))
  );
}

async function installFile(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = "";
  if (!file || installing.value) return;
  installing.value = true;
  try {
    const type = /\.agent\.zip$/i.test(file.name)
      ? "agent"
      : /\.tool\.js$/i.test(file.name)
      ? "tool"
      : /\.(zip|md|tar|tar\.gz|tgz)$/i.test(file.name)
      ? "skill"
      : undefined;
    if (!type) throw new Error("不支持这个安装文件。请选择工具 .tool.js 或技能 .zip、.md、.tar、.tar.gz、.tgz。");

    await installPluginFile(type, file);
    ElMessage.success(`${pluginTypes[type].label}已安装`);
  } catch (error) {
    ElMessage.error(errorMessage(error, "安装插件失败，请重试"));
  } finally {
    installing.value = false;
  }
}

async function exportPlugin(plugin: Plugin) {
  if (
    activeTab.value !== "installed" ||
    plugin.type === "node" || plugin.type === "ext" ||
    (plugin.type === "agent" && (plugin.kind !== "local" || !canManageAgents.value)) ||
    exportingPlugins.value.has(plugin.key) ||
    pendingPlugins.value.has(plugin.key) ||
    loading.value ||
    (plugin.type === "tool" && !canManageTools.value)
  )
    return;
  exportingPlugins.value.add(plugin.key);
  try {
    const fileName = `${plugin.name}.${plugin.type === "tool" ? "tool.js" : plugin.type === "agent" ? "agent.zip" : "zip"}`;
    await saveFile(
      () =>
        axios
          .get<Blob>("/api/plugins/export", { params: { type: plugin.type, name: plugin.name }, responseType: "blob", headers: requestHeaders })
          .then(({ data }) => data),
      fileName
    );
  } catch (error) {
    let message = errorMessage(error, "导出插件失败，请重试");
    if (axios.isAxiosError(error) && error.response?.data instanceof Blob) {
      const data = await error.response.data
        .text()
        .then(JSON.parse)
        .catch(() => null);
      if (typeof data?.message === "string") message = data.message;
    }
    ElMessage.error(message);
  } finally {
    exportingPlugins.value.delete(plugin.key);
  }
}

function canUninstallPlugin(plugin: Plugin) {
  return plugin.type === "skill" || plugin.type === "agent" || (plugin.type === "tool" && !plugin.builtin);
}

async function updatePlugin(plugin: Plugin, action: "setEnabled" | "uninstall", enabled?: boolean) {
  if (
    !canEditPlugin(plugin) ||
    loading.value ||
    pendingPlugins.value.has(plugin.key) ||
    exportingPlugins.value.has(plugin.key) ||
    (action === "uninstall" && !canUninstallPlugin(plugin))
  )
    return;
  pendingPlugins.value.add(plugin.key);
  const actionLabel = action === "uninstall" ? translate("卸载插件") : translate("更新插件状态");
  try {
    const url = `/api/${pluginTypes[plugin.type].path}/${action}`;
    const { data } =
      action === "uninstall"
        ? await axios.delete(url, { data: { name: plugin.name }, headers: requestHeaders })
        : await axios.put(url, { name: plugin.name, enabled }, { headers: requestHeaders });
    if (data.code !== 200) throw new Error(data.message || `${actionLabel}失败`);
    if (action === "uninstall") {
      installedPlugins.value = installedPlugins.value.filter((item) => item.key !== plugin.key);
      if (selectedSkill.value?.key === plugin.key) selectedSkill.value = undefined;
      if (selectedAgent.value?.key === plugin.key) selectedAgent.value = undefined;
      if (selectedPlugin.value?.key === plugin.key) selectedPlugin.value = undefined;
      ElMessage.success("插件已卸载");
    } else plugin.enabled = enabled;
    if (plugin.type === "node")
      window.dispatchEvent(new CustomEvent("vidora:plugin-installed", { detail: { type: plugin.type, name: plugin.name } }));
    if (plugin.type === "ext") window.dispatchEvent(new CustomEvent("vidora:ext-updated", { detail: { name: plugin.name } }));
  } catch (error) {
    ElMessage.error(errorMessage(error, `${actionLabel}失败，请重试`));
  } finally {
    pendingPlugins.value.delete(plugin.key);
  }
}
</script>

<style lang="scss" scoped src="../../providerList.scss"></style>
<style lang="scss" scoped src="../../providerEditor.scss"></style>
<style lang="scss" scoped>
.pluginsPanel {
  height: 100%;
  min-height: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  .pluginToolbar {
    flex-shrink: 0;
    padding: 10px 12px;
    border-bottom: 1px solid var(--el-border-color-lighter);
    .pluginToolbarHeader {
      display: flex;
      align-items: center;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 8px;
      h2 { margin: 0; font-size: 16px; font-weight: 600; }
      .pluginNav {
        display: flex;
        align-items: center;
        gap: 3px;
        padding: 3px;
        background: var(--el-fill-color-light);
        border-radius: var(--el-border-radius-base);
        .navButton {
          padding: 5px 12px;
          border: 1px solid transparent;
          background: transparent;
          border-radius: var(--el-border-radius-small);
          color: var(--el-text-color-secondary);
          font: inherit;
          cursor: pointer;
          &[aria-pressed="true"] { color: var(--vidora-accent-text, var(--el-color-primary)); background: var(--el-color-primary-light-9); border-color: var(--el-color-primary-light-7); }
        }
      }
    }
  }
  > .providerWorkspace, > :deep(.mcpServers) { flex: 1; min-height: 0; height: auto; }
  .ffmpegContent { flex: 1; min-height: 0; overflow-y: auto; padding: 16px 18px; }
  .pluginSearch, .pluginActions {
    display: flex;
    align-items: center;
    gap: 6px;
    .el-button { margin: 0; }
  }
  .pluginActions { margin-top: 8px; flex-wrap: wrap; }
  .typeFilters {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
    margin: 10px 0 4px;
    .filterButton {
      display: inline-flex;
      align-items: center;
      gap: 3px;
      padding: 4px 6px;
      border: 1px solid transparent;
      border-radius: var(--el-border-radius-small);
      background: transparent;
      color: var(--el-text-color-secondary);
      font: inherit;
      font-size: 12px;
      cursor: pointer;
      span { font-size: 10px; }
      &[aria-pressed="true"] { color: var(--vidora-accent-text, var(--el-color-primary)); background: var(--el-color-primary-light-9); border-color: var(--el-color-primary-light-7); }
    }
  }
  .pluginState {
    flex-shrink: 0;
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: var(--el-color-success);
    &.disabled { background: var(--el-text-color-placeholder); }
  }
  .pluginDescription { margin: 0 0 12px; color: var(--el-text-color-regular); line-height: 1.7; }
  .pluginMeta {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px;
    color: var(--el-text-color-secondary);
    font-size: 12px;
    a { color: var(--el-text-color-secondary); }
  }
  .pluginToggleRow {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    margin: 14px 0;
    border: 1px solid var(--el-border-color-lighter);
    border-radius: var(--el-border-radius-base);
    padding: 8px 12px;
  }
  .pluginReadme { margin-top: 16px; summary { cursor: pointer; font-weight: 500; } }
  .loadError { margin-bottom: 8px; }
}
</style>

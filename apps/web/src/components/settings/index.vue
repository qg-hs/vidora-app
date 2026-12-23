<template>
  <el-dialog v-model="visible" class="settingsDialog" title="设置" width="min(1120px, calc(100vw - 24px))" alignCenter appendToBody :beforeClose="closeSettings" :closeOnClickModal="false">
    <div class="settings">
      <aside class="sidebar" aria-label="设置分类">
        <template v-for="item in settingsPanels" :key="item.id">
          <h3 v-if="item.groupLabel" class="settingsGroupLabel">{{ item.groupLabel }}</h3>
          <button
            class="settingsItem"
            type="button"
            :aria-label="item.id === 'about' && hasDesktopUpdate ? `${item.label}，有新版本可用` : item.label"
            :aria-pressed="activePanel.id === item.id"
            @click="selectPanel(item)">
            <el-badge class="panelIcon" isDot :hidden="item.id !== 'about' || !hasDesktopUpdate">
              <component :is="item.icon" :size="18" aria-hidden="true" />
            </el-badge>
            <span>{{ item.label }}</span>
          </button>
        </template>
      </aside>
      <section class="content" :class="{ splitContent }" :aria-label="activePanel.label">
        <h2 v-if="!splitContent" class="panelTitle">{{ activePanel.label }}</h2>
        <div class="panelContent">
          <transition name="el-fade-in" mode="out-in">
            <keep-alive include="personalization">
              <component
                :is="activePanel.component"
                ref="activePanelRef"
                v-bind="
                  ['plugins', 'languageModel', 'mediaModel', 'personalization'].includes(activePanel.id) ? { visible } : {}
                " />
            </keep-alive>
          </transition>
        </div>
      </section>
    </div>
  </el-dialog>
</template>

<script setup lang="ts">
import { computed, defineAsyncComponent, ref, shallowRef } from "vue";
import { hasDesktopUpdate } from "@/stores/desktopUpdate";
import {
  IconSettings,
  IconPhotoVideo,
  IconInfoCircle,
  IconCode,
  IconPlugConnected,
  IconBox,
  IconUserCog,
  IconSubtitlesAi,
  IconNetwork,
} from "@tabler/icons-vue";

const settingsPanels = [
  { id: "general", label: "通用设置", icon: IconSettings, component: defineAsyncComponent(() => import("./panels/general/index.vue")) },
  {
    id: "languageModel",
    label: "文本模型",
    icon: IconSubtitlesAi,
    groupLabel: "模型",
    component: defineAsyncComponent(() => import("./panels/languageModel/index.vue")),
  },
  { id: "mediaModel", label: "媒体模型", icon: IconPhotoVideo, component: defineAsyncComponent(() => import("./panels/mediaModel/index.vue")) },
  { id: "plugins", label: "插件管理", icon: IconBox, groupLabel: "插件", component: defineAsyncComponent(() => import("./panels/plugins/index.vue")) },
  { id: "mcp", label: "MCP", icon: IconPlugConnected, groupLabel: "通讯", component: defineAsyncComponent(() => import("./panels/mcp/index.vue")) },
  { id: "network", label: "网络设置", icon: IconNetwork, component: defineAsyncComponent(() => import("./panels/network/index.vue")) },
  {
    id: "personalization",
    label: "个性化",
    icon: IconUserCog,
    groupLabel: "其他",
    component: defineAsyncComponent(() => import("./panels/personalization/index.vue")),
  },
  { id: "developer", label: "开发者选项", icon: IconCode, component: defineAsyncComponent(() => import("./panels/developer/index.vue")) },
  { id: "about", label: "关于", icon: IconInfoCircle, component: defineAsyncComponent(() => import("./panels/about/index.vue")) },
];
const activePanel = shallowRef(settingsPanels[0]!);
const visible = defineModel<boolean>({ default: false });
const activePanelRef = shallowRef<{ beforeLeave?: () => Promise<boolean> }>();
const changingPanel = ref(false);
const splitContent = computed(() => ["general", "languageModel", "mediaModel", "plugins", "mcp"].includes(activePanel.value.id));

async function selectPanel(panel: (typeof settingsPanels)[number]) {
  if (panel.id === activePanel.value.id || changingPanel.value) return;
  changingPanel.value = true;
  try {
    if (await activePanelRef.value?.beforeLeave?.() === false) return;
    activePanel.value = panel;
  } finally {
    changingPanel.value = false;
  }
}

async function closeSettings(done: () => void) {
  if (changingPanel.value) return;
  changingPanel.value = true;
  try {
    if (await activePanelRef.value?.beforeLeave?.() === false) return;
    done();
  } finally {
    changingPanel.value = false;
  }
}

function openPanel(id: string) {
  const panel = settingsPanels.find(item => item.id === id);
  if (!panel) return false;
  if (visible.value) void selectPanel(panel);
  else {
    activePanel.value = panel;
    visible.value = true;
  }
  return true;
}

defineExpose({ openPanel });
</script>

<style lang="scss">
.settingsDialog {
  padding: 0;
  overflow: hidden;

  > .el-dialog__header {
    margin: 0;
    padding: 13px 46px 13px 18px;
    border-bottom: 1px solid var(--el-border-color-lighter);

    .el-dialog__title { font-size: 15px; font-weight: 600; }
  }
  > .el-dialog__body { padding: 0; }
}
.settingsSubDialog {
  padding: 0;
  overflow: hidden;

  > .el-dialog__header {
    margin: 0;
    padding: 13px 46px 13px 18px;
    border-bottom: 1px solid var(--el-border-color-lighter);
    .el-dialog__title { font-size: 15px; font-weight: 600; }
  }
  > .el-dialog__body { padding: 16px 18px; }
  > .el-dialog__footer {
    padding: 10px 18px;
    border-top: 1px solid var(--el-border-color-lighter);
  }
}
</style>

<style lang="scss" scoped>
.settings {
  display: grid;
  grid-template-columns: 150px minmax(0, 1fr);
  height: min(76vh, calc(100dvh - 100px));
  min-height: 0;
  overflow: hidden;

  .sidebar {
    min-height: 0;
    overflow-y: auto;
    padding: 12px 8px;
    border-inline-end: 1px solid var(--el-border-color-lighter);
    background: var(--el-bg-color-page);

    .settingsGroupLabel {
      margin: 14px 10px 6px;
      color: var(--el-text-color-secondary);
      font-size: 11px;
      font-weight: 400;
    }

    .settingsItem {
      display: flex;
      align-items: center;
      gap: 9px;
      width: 100%;
      padding: 8px 10px;
      margin-bottom: 2px;
      border: 1px solid transparent;
      border-radius: var(--el-border-radius-base);
      background: transparent;
      color: var(--el-text-color-regular);
      font: inherit;
      font-size: 13px;
      text-align: start;
      cursor: pointer;

      .panelIcon { display: inline-flex; flex-shrink: 0; }
      > span { min-width: 0; overflow-wrap: anywhere; }
      &:hover { background: var(--el-fill-color-light); }
      &[aria-pressed="true"] {
        background: var(--el-color-primary-light-9);
        border-color: var(--el-color-primary-light-7);
        color: var(--vidora-accent-text, var(--el-color-primary));
      }
      &:focus-visible { outline: 2px solid var(--el-color-primary); }
    }
  }

  .content {
    display: flex;
    flex-direction: column;
    min-width: 0;
    min-height: 0;
    padding: 16px 20px 0;
    overflow: hidden;

    .panelTitle {
      flex-shrink: 0;
      margin: 0 0 14px;
      font-size: 18px;
      font-weight: 600;
    }
    .panelContent {
      flex: 1;
      min-height: 0;
      overflow: auto;
      overscroll-behavior: contain;
      padding-bottom: 20px;
    }
    &.splitContent {
      padding: 0;
      .panelContent { overflow: hidden; padding-bottom: 0; }
    }
  }

  @media (max-width: 700px) {
    grid-template-columns: 44px minmax(0, 1fr);
    .sidebar {
      padding: 10px 3px;
      .settingsGroupLabel { margin: 10px 0 4px; text-align: center; }
      .settingsItem {
        justify-content: center;
        padding: 8px 2px;
        span { display: none; }
      }
    }
    .content { padding: 12px; &.splitContent { padding: 0; } }
  }
}
</style>

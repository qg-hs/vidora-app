<template>
  <el-config-provider :locale="elementLocale">
      <desktopTitlebar v-if="immersiveTitlebar || desktopWindowMenu" :class="{ homeChrome: route.path === '/home' }"
        :menus="menus" :menuDirection="direction" :showWindowControls="immersiveTitlebar" @menuAction="execute" />
      <router-view v-slot="{ Component: currentComponent }">
        <transition name="el-fade-in" mode="out-in">
          <component :is="currentComponent" ref="menuPage" />
        </transition>
      </router-view>
      <loadingPage v-model:visible="workspaceStore.projectLoadingVisible" v-model:drawn="workspaceStore.projectLoadingDrawn" :active="workspaceStore.projectLoading" />
      <workspacePicker v-if="actualPlatform.isDesktop" ref="menuPicker" hideTrigger />
      <desktopPluginGuide v-if="guideVisible" v-model="guideVisible" />
      <ffmpegRequired />
      <quitConfirmDialog />
  </el-config-provider>
</template>

<script setup lang="ts">
import { computed, defineAsyncComponent, onBeforeUnmount, shallowRef, watchEffect } from "vue";
import { useRoute } from "vue-router";
import { listen } from "@tauri-apps/api/event";
import { invoke } from "@tauri-apps/api/core";
import { ElMessageBox, useZIndex } from "element-plus";
import { elementLocales } from "@vidora/i18n/elementPlus";
import { locale } from "@vidora/i18n/vue";
import { registerAppearance } from "@/lib/appearance";
import { isTauri } from "@/lib/apiUrl";
import { actualPlatform, desktopWindowMenu, immersiveTitlebar } from "@/lib/platform";
import { useWorkspaceStore } from "@/stores/workspace";
import loadingPage from "@/components/loadingPage.vue";
import { useMcpControl } from "@/lib/mcpControl";
import ffmpegRequired from "@/components/settings/ffmpegRequired.vue";
import quitConfirmDialog from "@/components/quitConfirmDialog.vue";
import desktopTitlebar from "@/components/desktopTitlebar.vue";
import workspacePicker from "@/pages/home/workspacePicker.vue";
import { useDesktopMenu, type DesktopMenuPage } from "@/lib/desktopMenu";
import "element-plus/theme-chalk/dark/css-vars.css";

useMcpControl();
let unlistenServerExit: (() => void) | undefined;
if (isTauri()) {
  void listen<number | null>("desktop-server-exit", event => {
    if (event.payload === 0) return;
    void ElMessageBox.confirm("本机服务已停止，未保存的操作可能丢失。", "服务已退出", {
      confirmButtonText: "重启应用",
      cancelButtonText: "稍后",
      type: "error",
      customClass: "serviceExitDialog",
      showClose: false,
      closeOnClickModal: false,
      closeOnPressEscape: false,
    }).then(() => invoke("restart_app")).catch(() => undefined);
  }).then(unlisten => { unlistenServerExit = unlisten; });
}
const workspaceStore = useWorkspaceStore();
const route = useRoute();
const menuPage = shallowRef<DesktopMenuPage>();
const menuPicker = shallowRef<InstanceType<typeof workspacePicker>>();
const { menus, direction, guideVisible, execute } = useDesktopMenu(menuPage, menuPicker);
const desktopPluginGuide = defineAsyncComponent(() => import("@/components/desktopPluginGuide.vue"));

const elementLocale = computed(() => elementLocales[locale.value]);

function preventPageZoom(event: WheelEvent) {
  if (event.ctrlKey || event.metaKey) event.preventDefault();
}
function preventPageZoomShortcut(event: KeyboardEvent) {
  if ((event.ctrlKey || event.metaKey) && !event.altKey && ["+", "=", "-", "0"].includes(event.key)) event.preventDefault();
}
// 仅取消浏览器默认缩放，继续传递事件供 Vue Flow 缩放画布。
window.addEventListener("wheel", preventPageZoom, { capture: true, passive: false });
// 画布在捕获阶段先处理自己的快捷键，再在冒泡阶段取消浏览器缩放。
window.addEventListener("keydown", preventPageZoomShortcut);
onBeforeUnmount(() => {
  unlistenServerExit?.();
  window.removeEventListener("wheel", preventPageZoom, true);
  window.removeEventListener("keydown", preventPageZoomShortcut);
});

const { currentZIndex } = useZIndex();
watchEffect(() => document.documentElement.style.setProperty("--markdown-tooltip-z-index", String(currentZIndex.value + 1)));

onBeforeUnmount(registerAppearance());
</script>

<style lang="scss">
html {
  background-color: var(--el-bg-color);
  color: var(--el-text-color-primary);
}

.serviceExitDialog {
  --el-messagebox-width: 392px;
  --el-messagebox-border-radius: 12px;
  --el-messagebox-padding-primary: 16px;
  --el-messagebox-font-size: 15px;

  .el-message-box__btns {
    border-top: 1px solid var(--el-border-color-lighter);
    margin-top: 14px;
    padding-top: 12px;
  }
}

// ACT: RTL 只改变界面阅读方向，画布坐标、代码和技术值保留从左到右。
.vue-flow,
pre,
code,
input[type="url"],
input[type="email"],
input[type="password"],
input[type="number"],
input[inputmode="numeric"],
input[inputmode="decimal"],
.projectPath,
.locationPath {
  direction: ltr;
  unicode-bidi: isolate;
}

// 主题切换圆形扩散动效，坐标由触发点写入 --themeX/--themeY/--themeR。
::view-transition-old(root),
::view-transition-new(root) {
  animation: none;
  mix-blend-mode: normal;
}

::view-transition-new(root) {
  animation: themeReveal 0.4s ease-in forwards;
}

@keyframes themeReveal {
  from {
    clip-path: circle(0 at var(--themeX) var(--themeY));
  }
  to {
    clip-path: circle(var(--themeR) at var(--themeX) var(--themeY));
  }
}

.vue-flow {
  --vf-node-bg: var(--el-bg-color-overlay);
  --vf-node-text: var(--el-text-color-primary);
  --vf-node-color: var(--el-border-color-darker);
  --vf-connection-path: var(--el-text-color-secondary);
  --vf-handle: var(--el-text-color-secondary);

  .vue-flow__minimap {
    background-color: var(--el-bg-color);
  }
}
</style>

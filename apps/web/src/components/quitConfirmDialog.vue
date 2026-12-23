<template>
  <teleport to="body">
    <transition name="quitDialog">
      <div v-if="visible" class="quitOverlay" @mousedown.self="cancel">
        <div class="quitPanel" role="dialog" aria-modal="true" aria-label="Vidora" aria-describedby="quitDialogMessage" @keydown="onKeydown">
          <div class="quitBody">
            <brandLogo class="quitLogo" aria-hidden="true" />
            <p id="quitDialogMessage" class="quitMessage">{{ message }}</p>
          </div>
          <div class="quitActions">
            <el-button ref="cancelButton" class="quitButton" @click="cancel">{{ cancelText }}</el-button>
            <el-button class="quitButton" type="primary" @click="confirm">{{ confirmText }}</el-button>
          </div>
        </div>
      </div>
    </transition>
  </teleport>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, type ComponentPublicInstance } from "vue";
import { invoke } from "@tauri-apps/api/core";
import { translate } from "@vidora/i18n/vue";
import { isTauri } from "@/lib/apiUrl";
import brandLogo from "@/components/brandLogo.vue";

const visible = ref(false);
const cancelButton = ref<ComponentPublicInstance>();
const message = computed(() => translate("退出后，正在运行的任务将被中断。确定要退出吗？"));
const cancelText = computed(() => translate("取消"));
const confirmText = computed(() => translate("退出"));

let unlisten: (() => void) | undefined;
let confirming = false;
let previousFocus: HTMLElement | null = null;

function show() {
  if (visible.value) return;
  previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  visible.value = true;
  void nextTick(() => (cancelButton.value?.$el as HTMLElement | undefined)?.focus());
}

function cancel() {
  if (confirming) return;
  visible.value = false;
  previousFocus?.focus();
  previousFocus = null;
}

async function confirm() {
  if (confirming) return;
  confirming = true;
  try {
    await invoke("quit_app");
  } catch {
    confirming = false;
  }
}

function onKeydown(event: KeyboardEvent) {
  if (event.key === "Escape") {
    event.preventDefault();
    cancel();
    return;
  }
  if (event.key !== "Tab") return;
  const buttons = [...(event.currentTarget as HTMLElement).querySelectorAll<HTMLButtonElement>(".quitButton")];
  if (!buttons.length) return;
  const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
  const next = event.shiftKey
    ? buttons[index <= 0 ? buttons.length - 1 : index - 1]
    : buttons[index === buttons.length - 1 || index < 0 ? 0 : index + 1];
  event.preventDefault();
  next.focus();
}

onMounted(async () => {
  if (!isTauri()) return;
  const { getCurrentWindow } = await import("@tauri-apps/api/window");
  unlisten = await getCurrentWindow().onCloseRequested(async event => {
    event.preventDefault();
    show();
  });
});
onBeforeUnmount(() => { unlisten?.(); });
</script>

<style scoped lang="scss">
.quitOverlay {
  position: fixed;
  inset: 0;
  z-index: 3000;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
  background: var(--el-overlay-color-lighter);
}

.quitPanel {
  width: min(392px, calc(100vw - 32px));
  overflow: hidden;
  border: 1px solid var(--el-border-color-lighter);
  border-radius: var(--ui-radius-large);
  background: var(--el-bg-color-overlay);
  box-shadow: var(--el-box-shadow-dark);
}

.quitBody {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 19px 15px 16px;
}

.quitLogo {
  flex: none;
  width: 32px;
  height: 32px;
}

.quitMessage {
  min-width: 0;
  margin: 0;
  font-size: 13px;
  line-height: 1.55;
  color: var(--el-text-color-regular);
}

.quitActions {
  display: flex;
  justify-content: flex-end;
  gap: 6px;
  padding: 9px 15px;
  border-top: 1px solid var(--el-border-color-lighter);
}

.quitButton {
  height: 32px;
  border-radius: var(--ui-radius);

  & + & { margin-left: 0; }
}

.quitDialog-enter-active,
.quitDialog-leave-active {
  transition: opacity 0.16s ease;
}

.quitDialog-enter-active .quitPanel,
.quitDialog-leave-active .quitPanel {
  transition: opacity 0.16s ease, transform 0.18s cubic-bezier(0.23, 1, 0.32, 1);
}

.quitDialog-enter-from,
.quitDialog-leave-to {
  opacity: 0;
}

.quitDialog-enter-from .quitPanel,
.quitDialog-leave-to .quitPanel {
  opacity: 0;
  transform: scale(0.96);
}
@media (prefers-reduced-motion: reduce) {
  .quitDialog-enter-active, .quitDialog-leave-active, .quitDialog-enter-active .quitPanel, .quitDialog-leave-active .quitPanel { transition: none; }
}
</style>
